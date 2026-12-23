# Server Radar v2 architecture

**Status:** accepted, 2026-12
**Scope:** how listing data enters, is stored, matched and served; the UI stack;
the contracts that must survive the relaunch.

## Why

v1 grew two of everything. Two pipelines imported the same Hetzner feed: a
GitHub Action ran Python every 15 minutes to rebuild a DuckDB file for the
browser, and the worker imported into D1 every 5 minutes for alerts. Four
places answered "does this server match this filter?": DuckDB SQL in the
browser, SQLite SQL for alerts, an in-memory matcher for MCP, and an encoder.
A conformance harness kept them in agreement after they had already drifted
and silently broken alerts. There were two notification families with one
interface between them, and a UI library that kept forcing migrations.

The live dataset is small: about 230 listings at a time, about 30,000
listing-days over 90 days. Nothing here needs an analytical database.

## Decisions

### One ingest: the engine

`worker/` (the "engine") is the only thing that talks to Hetzner. Every
minute (`AUCTION_IMPORT_INTERVAL_MS`) `AuctionImportDO`:

1. fetches the auction feed and the fixed-price ("standard") catalogue,
2. normalises both into `Listing` records (`packages/core`), keeping
   Hetzner's next scheduled price reduction as `next_reduce_at` (null for a
   fixed price; the landing page counts down to it), and leaving out entries
   the feed gives a price of 0 for a while: they are no offer,
3. writes the **snapshot** to KV (`snapshot:v2`),
4. folds the listings into today's **day file** in R2
   (`history/days/YYYY-MM-DD.json`, lowest price per listing that UTC day),
5. hourly and on the first import of each UTC day, rebuilds the **90-day
   history** from the day files and writes it to KV (`history:90d`),
6. with that rebuild, and on every import while it is behind, builds the
   **long history** one calendar month at a time: each month is its own KV
   value (`history:month:YYYY-MM`, same format), and the small
   `history:months` records which months are built and what they cover. A
   month built after it ended is final; the current month is built again
   with each rebuild. This step never holds more than a month, reading its
   day files one at a time, so the history can grow without limit. A day file older
   than the first one (a backfill) makes it start over, and so does a new
   `HISTORY_MONTHS_VERSION`,
7. matches price alerts (below),
8. with that rebuild, once the months are built up to today, computes the
   **statistics** of each long range the months reach (1 year, All) and
   writes them to KV (`statistics:1y`, `statistics:all`, a few hundred KB
   each), stamped with the months' build time. It reads a month at a time
   but keeps every auction price of the range in compact form: about 35 MB
   for 600 days, growing with the history, against the isolate's 128 MB. So
   it runs last, after the alerts and after the import's state is saved: if
   it ever outgrew the isolate, that hour's statistics would be lost and the
   page would compute its own, but no import.

`CloudAvailabilityDO` polls the Hetzner Cloud API every 60 seconds, writes
state changes to Analytics Engine and matches cloud alerts. It keeps the
current price of each type in each location; cloud prices have no history.

Both objects re-arm their own alarms. A cron trigger every 15 minutes only
makes sure each chain is running, so a first deploy or a broken chain starts
again without a manual call.

The app reaches the engine only through the service binding's RPC
(`EngineRpc` in core): cloud status, cloud history, the key browsers
subscribe with, and the settings page's test notifications. The app sends no alert or cloud notifications itself; it
sends only its own account mail (sign-in codes, the account-deleted notice).

D1 holds only user data: users, sessions, OAuth, alerts, alert history, and
the browsers that take notifications with what was sent to them. It no longer stores listings. The v1 tables `auctions`, `current_auctions`,
`latest_batch` and `email_verification_code` are dropped after cutover, once
their data has been exported (the relaunch's merge commit on main lists the
cutover steps).

R2 day files are the archive: one per UTC day, rewritten during that day as
imports lower a listing's price, and left alone after it. They are readable
by hand and kept beyond 90 days (storage is negligible). The KV histories
are derived caches and can be rebuilt from them at any time. Files from
December 2026 hold some entries with a price of 0; `parseDayFile` leaves them
out on every read, so that filter must stay as long as those files do.

### One matcher: `packages/core`

`@server-radar/core` holds the domain model: `ServerFilter` (the stored filter
format), `Listing`, the snapshot and history formats, constants, pricing and
the CPU spec table. It exports one predicate:

```ts
matchesFilter(filter: ServerFilter, listing: Listing, options?: MatchOptions): boolean
```

(`options` only lets the filter panel count what each CPU or datacenter
option would match without that option filtering itself out.)

The browser, the alert engine, MCP search and MCP alerts all call it. There is
no SQL matcher. MCP's `search_auctions` builds a `ServerFilter` from its query
and adds only what a `ServerFilter` cannot say (a CPU substring, a minimum
benchmark score, drive counts, a net price range) in
`src/lib/server/mcp/search.ts`. Alerts created through MCP are stored as
`ServerFilter` and matched the same way. MCP's `price_history` matches the
history with a `ServerFilter` alone and refuses the parameters it cannot say.
Its semantics are the v1 DuckDB matcher's (the reference implementation), and
it was proven equal to both v1 SQL matchers over the conformance cross-product
before they were deleted.

Alert matching runs every import: all active alerts × all current listings,
in TypeScript. With hundreds of listings and thousands of alerts this is a
loop of a few million cheap comparisons, well inside a DO alarm's CPU budget.
`ALERTS_MODE=dry-run` logs the matches it would act on and sends nothing; it
exists for the cutover and for debugging.

An alert fires once, unless its owner asks it to keep watching:

- On a match the engine first records the firing and the matched listings and,
  for a one-shot alert, deletes the alert, in one D1 batch. Then it sends. A
  failed write can therefore never send the same message again every minute;
  the price is that a crash between the two loses one message.
- An alert whose `keep_until` lies ahead stays, and fires again for listings it
  has not announced. No alert announces a listing twice, also not after its
  owner turns keep-watching off. What it announced is read from its history. One
  that keeps watching also skips what the same alert (owner, filter and price)
  announced before, so setting it up again repeats nothing.
- A firing has its own id, from 1,000,001 up, clear of the alert ids that
  firings used before. A firing's id must never name an alert: MCP lists both.
- `keep_until` is 30 days out and moves with every edit. After it the alert is
  one-shot again, so one its owner forgot ends by itself.
- An alert sends at most 3 emails per UTC day. The other channels are not
  limited. Once the emails are used up, an alert that has only email does not
  fire until the next day, and then announces what is still offered. (For
  browsers, see "One notification layer".) The limit exists because every new server by email would be
  thousands of mails a day, and a recipient who reports one as spam is blocked
  for the sending domain for good.

A cloud alert pauses when it fires and stays in the list, so its owner can
re-arm it. It can keep watching too, with these differences:

- `keep_until` works as above, and setting it also arms the alert. While it
  lies ahead, the alert stays armed after firing.
- Its emails are at least 8 hours apart, also at most 3 a day. Cloud stock
  changes all day, about 60 times in all: three emails per UTC day would be
  used up by 05:00 UTC for most. Saving the alert with keep-watching on ends
  the wait. An alert that pauses never waits: its one message must arrive.
- While an alert waits and has only email, changes are neither sent nor
  recorded as told. (With a browser to tell, they are both; see "One
  notification layer".) What came back into stock is noted on the
  alert (`missed`) and announced when the wait is over, if it is still in
  stock; also when the 30 days end during the wait. Saving the alert clears the
  note: its owner sees what is in stock. A sell-out during the wait is dropped.
  Without the note, most restocks lasting hours would go unannounced.
- The engine runs the alerts on every poll, also without changes, because a
  wait can be over. It sends first and records second, 20 messages at a time. It stores the
  new availability before either, so a failed write cannot repeat a message
  every minute; the alert only stays armed and may email again too early. Notes of missed
  restocks outlive a poll, so they are cleared before they are sent.
- A user's alerts share one message per poll, except that alerts which only
  send email get their own: one that reached Discord replaces the email.
  Alerts with browser notifications also get their own, by whether their email
  may go out, so a user can get more than one message for a poll.

An alert email links to a page that keeps its alerts watching or stops them
without signing in, `/alert-email/<token>`:

- The engine stores an `alert_email_link` row for each message that may go out
  by email, before sending it: after recording the firing for a price alert,
  before sending for cloud alerts. (The email goes out only when no Discord or
  webhook message got through, so some links are never sent.) Where that write
  fails, the email points at the alerts page as before.
  Discord and webhook messages carry no link; the webhook JSON is a contract.
- The token is the key, so the page needs no session. Opening it changes
  nothing, because mail scanners open links: only its buttons do. A link works
  for 30 days, and the page sends `Referrer-Policy: same-origin` so the token
  stays on the site.
- "Keep watching" renews the 30 days of an alert that watches, re-arms a paused
  cloud alert, or sets a closed price alert up again from its firing (within
  the limit of five, and unless another alert has its name). Once set up again,
  the page acts on the alert that watches the firing's filter now, whatever its
  name. "Stop" closes a price alert and pauses a cloud alert. The
  choice is stored in `alert_email_answer` (`keep`, `got_one` or
  `not_looking`; the latest counts), to tell users who got a server from those
  who gave up.

`recentlySeen` stays in the stored format and is ignored: matching is always
against the current snapshot.

### The app reads, never writes, listing data

The SvelteKit app reads the snapshot and the history from KV (`DATA`
binding), caches the parsed values per isolate (the snapshot for 30 seconds),
and computes everything —
filtering, price series, statistics, CPU pages — with `packages/core`, on the
server, except the statistics of 1 year and All, which the engine stores
(below). The browser receives the current listings (tens of KB) and filters
them locally for instant feedback. History aggregates come from small JSON
endpoints with edge caching: `/api/history` for a filter's price series,
`/api/listings/[id]` for one server, sold ones included (its own and its
configuration's daily prices, and what else is listed that compares with it;
for one gone before the 90-day history, from the months it was last listed in,
found by reading them back one at a time once they are built up to today), `/api/price-context`
for what each listed machine usually costs (the median of its cheapest price
per day over 90 days, and those daily prices for the line beside each server; with `?by=cpu`, the
same for the cheapest server of each CPU model), and `/api/usual-prices` for the same over every auction
server that meets a need on Best deals. There is no WASM and no client-side
database. Pages showing live data re-run their loaders every minute while
visible, except a CPU's own page: once its last server sold, a refresh would
turn it into a 404 under the visitor.

History views default to 90 days. The search page's price chart and the
statistics page also offer All once the long history reaches past 90 days,
and 1 year once it reaches past a year, while its months are built up to
today (read from `history:months`).
A longer range is read a month at a time and folded as it goes: the price
chart's daily prices per month, the statistics through one pass that keeps
only what they need of each point. No request holds the whole range. A range
that is not available falls back to 90 days rather than an empty chart. The
statistics page reads the engine's `statistics:<range>` instead while it is at
most three hours older than the months it has read; otherwise, as before the
engine stored them and after a change to `STATISTICS_VERSION`, it computes
them itself, once per isolate.

The 90-day history is published as a dataset at `/data/history.json`: the
history format with a description, its source and the fair-use terms, served
as a download, cached for 15 minutes by clients and an hour at the edge. It
sends no CORS header, so other sites cannot load it from the browser; it is
for scripts and downloads, which credit the site. It replaces both the
in-browser SQL console and the public `sb.duckdb` file on
static.radar.iodev.org, which is no longer updated and stays served there as
a frozen snapshot.

Each data source has explicit states and the UI renders each differently:
the snapshot is `fresh`, `stale` (older than 10 minutes) or `unavailable`;
the history is `available` or `unavailable`. A missing history never renders
as a flat chart. The engine reports three consecutive failed imports to the
owner's ntfy topic when `OPS_NTFY_URL` is set.

### Prices are net; the view is the visitor's

Listings and history hold net EUR prices. The UI shows them in the visitor's
price view: EUR or USD (at Hetzner's fixed rate of 1.10), with or without a
country's VAT and the IPv4 address. Each alert stores its own VAT and IPv4
settings, which is what the alert price rule below uses.

### One notification layer

One set of deliverers in the engine (`worker/src/notify`): email, Discord,
webhook and browser notifications (Web Push). Price alerts and cloud alerts are two event types sent through the same
channels. ntfy.sh is not supported: it limits senders without a paid account by
IP address, and Workers share theirs, so messages were refused. Settings rejects
its URLs. Self-hosted ntfy gets the JSON envelope like any other webhook. Each
alert envelope also says what happened in a plain-text `title` and `message`, which
services that show messages need: Gotify refuses a request without `message`.

Browser notifications exist because offers are short-lived: half of the
announced auction servers are gone within 4 minutes. They follow these rules:

- Push never replaces the email, as Discord and webhooks do. A push service that
  took a message does not say whether anybody saw it.
- Push does not wait for the email's limits. While a cloud alert's email waits,
  its browsers are told at once, and the restock is noted in `missed` as well:
  the email tells it after the wait if it is still in stock, without a second
  push or history entry. The note says whether browsers were told
  (`<type>:<location>:pushed`): one may be added or removed meanwhile.
- Push counts as a channel only while the user has a browser subscribed. Where
  push is on and email is off, an email stands in when nothing got through,
  within the email's limits.
- A price alert that keeps watching and has no email left today fires by push
  alone. When no browser was reached, the firing is undone, so its servers are
  announced later. A one-shot alert closes with its firing, which cannot be
  undone, so it waits for the next day instead.
- A push expires after 10 minutes for auctions and 30 for cloud: an offer long
  gone is not worth a notification. A newer one about
  the same alert replaces it, except a cloud push about several alerts.
- A subscription (`push_subscription`) belongs to one browser and is removed when
  its push service still answers 404 or 410 a day after it first did, with no
  message taken in between, or when its owner signs out there. (Google's has
  answered so for a working subscription in its first second, so the engine
  also tries once more after 3 seconds.)
  It outlives a session that merely expires; the first page after signing in
  again ties it to the new one.
- The engine alone holds the private VAPID key. Without it push is off and the
  app does not offer it. A lost key ends every subscription.
- `push_message` records each message, how many push services took it and its
  first click, to tell whether pushes are of use.

### UI stack

SvelteKit 3 with Svelte 5 (runes only) and Tailwind 4, with no component library. The
design system is in-house: tokens in `src/app.css`, primitives in
`src/lib/ui/`, SVG charts in `src/lib/charts/`, built on native elements
(`<dialog>`, `<details>`, popover, form controls). Icons from `@lucide/svelte`,
fonts self-hosted (IBM Plex Sans and Mono).

The look keeps v1's monitoring character, modernised: a scope grid behind
page headers, monospace telemetry labels and figures, a live signal dot,
signal orange, and panels that read as instrument readouts. The landing page
shows the auction as blips on a radar scope.

Pickers with many options are trees over the flat `ServerFilter` fields:
country ▸ city ▸ datacenter and vendor ▸ family ▸ model. The stored and shared
format does not change.

### Local development

`npm install && npm run dev` (`scripts/dev.mjs`) applies the migrations,
starts the engine and the app, and seeds local data on the first run, with no
secrets. CI runs the smoke tests against the same stack. With `ENVIRONMENT=development` the engine reads bundled
fixtures instead of Hetzner, keeps cloud availability history in memory
instead of Analytics Engine, and exposes `/dev/*` routes (seed history, run an
import). Without an email binding, mail (including login codes) is printed to
the console. Production never takes those paths.

### History from before the relaunch

The archive starts with a backfill from v1 by `npm run backfill`
(`scripts/backfill-history.ts`). It ran at cutover on 7 December 2026, and
again later that month with more exact days and a better estimate; `--until`
keeps it off the days the engine wrote itself:

- Exact days come from three places: `sb.duckdb` at cutover (v1 kept about the
  last 90 days, every listing each day), an export of the same database from
  March 2026 (cut to 11 January and later, as older days there only repeat
  D1), and archived copies of the auction feed from May to August 2025. That
  day's own price changes are folded in. The first and last day of each source
  are partial, so they are rebuilt like the days without one.
- The other days, back to May 2025, come from v1's D1 tables `auctions` and
  `current_auctions`, exported once with `wrangler d1 export` (one read of
  each row). The site never reads D1 for history. `auctions` has a row only
  when a listing appeared, came back or changed its price, and none when it
  left. These day files are marked `reconstructed`.
- A reconstructed day counts a listing as present between two price changes
  at most four days apart, the later one lower. After a longer gap, or at a
  price no lower, it had left and come back, unless a day between saw it. How
  long it stayed after its last change is an estimate: the share of such
  listings (by price, vendor, country and number of changes) still there in
  the exact weeks before and after.
- The converter writes reconstructed days only when asked (`--reconstruct`).
  First it hides about four weeks of exact days at a time and rebuilds them
  from the rest. If the median daily error of the server count, the lowest or
  the median price is over 5 % in any of them, it refuses and writes nothing.
  Days on which v1 wrote no row are not judged. For December's run nine days in
  ten were within 8 % for all servers, and within 14 % for one vendor or country.
  `--force` overrides the check, for an exception someone has looked at.
- A history lists its reconstructed days (`reconstructed_days`), since exact
  days lie between them. Line charts of server counts and departures shade them
  as estimates, and the pages say so. Prices are shown like any other day's.
- v1 kept no history of standard servers, so backfilled days hold auctions
  only.
- Finished months do not see rewritten day files. So a rerun uploads the day
  files first; then the months start over, by a new `HISTORY_MONTHS_VERSION`
  deployed with the engine or by deleting `history:months`; then the app
  follows. An engine deployed first would finish the months from the old files.
  Until the last month is built, one per import, the site offers 90 days only.

## Contracts that must not break

- **Stored filter JSON** (`price_alert.filter`, `ServerFilter`, version 1):
  field names, units (RAM as log2 GB, disk sizes in 500 GB units) and the
  defaults for missing fields (`per-disk`, `and`, `showStandard: false`).
  `parseFilter` refuses a filter with a field of the wrong type and drops
  unknown fields. The engine skips an alert it cannot read or match: all
  users' alerts share one loop, and one must not stop the others.
- **Shared URLs**: `?filter=` holds an lz-string-compressed `ServerFilter`
  and keeps decoding. Public page URLs stay the same.
- **Alert price rule**: an alert fires when
  `target ≥ (price + IPv4 if included) × (1 + VAT)`, prices net of VAT and
  the right-hand side rounded to cents.
- **MCP tool names and result shapes**. The v1 result shapes are mapped
  from `Listing`.
- **MCP OAuth discovery**: the resource URL `/mcp` and the documents at
  `/.well-known/oauth-authorization-server` and
  `/.well-known/oauth-protected-resource` (the latter also with `/mcp`
  appended). Clients find the authorize, token and registration endpoints
  in those documents, so the endpoint paths themselves may move. Moving to
  better-auth 1.7 (December 2026) did not migrate the grants made under
  1.6: every MCP client has to be approved once more.
- **MCP consent**: client registration is open, so no client gets a token
  until the signed-in user approves it on `/auth/consent`. A token counts
  only while that consent exists, which makes revoking an app in settings
  take effect at once even though access tokens are JWTs.
- **MCP limits**: a request holds at most 20 calls, and an account (or,
  signed out, a network) gets about 300 requests a minute. Cloudflare counts
  rate limits per location, so they are approximate.
- **Sign-in codes** have eight digits. Anyone can have a code sent to an
  address about once a minute per Cloudflare location and guess three times
  each, so the length is what keeps guessing impractical. A daily cap per
  address was rejected: anyone could use it up and lock the address out.
- **Snapshot and history formats** carry a `version`. A reader rejects a
  version it does not know rather than misreading it.

## Rejected

- **DuckDB in the worker.** 7 MB of WASM to filter a few hundred rows.
- **Keeping DuckDB in the browser.** It is the reason for the second
  pipeline and the second matcher, costs a 7 MB download, and cannot render
  on the server.
- **Listing history in D1.** Every history view would read tens of thousands
  of rows per request; a 90-day blob read once per isolate costs nothing.
  For the same reason v1's history is exported from D1 once, not queried.
- **Rebuilding the all-time history from every day file.** Hundreds of R2
  reads and over 100 MB of JSON per rebuild, growing every day.
- **One all-time history value** (`history:all`, extended 30 days at a time).
  With v1's history from May 2025 it encodes to 28.6 MiB, over KV's 25 MiB
  per value, and decodes to about 241 MiB of heap, where a Worker has 128
  MB. A month is at most a few MB stored and about 23 MB to build.
- **A UI component library** (Flowbite, bits-ui). We need about twenty
  primitives. Native elements cover the hard accessibility parts, and an
  in-house set does not force migrations on us.
- **Chart.js.** It draws on canvas, so charts cannot render on the server or
  follow CSS theme tokens. Our four chart types are small SVG components.
