# Engine (worker) context

The engine is the only thing that talks to Hetzner. It is a Cloudflare Worker with two
Durable Objects. See `docs/specs/v2-architecture.md` for the decisions behind it.

## Layout

```
src/
├── index.ts              WorkerEntrypoint: RPC (`EngineRpc` in core) and /dev/* routes
├── env.ts                Env, the single source for bindings and variables
├── ops.ts                Reports three consecutive failed imports to OPS_NTFY_URL
├── metrics.ts            Alarm runs over OTLP for the infra dashboard (job server-radar-worker)
├── auctions/
│   ├── import-do.ts      AuctionImportDO: alarm loop, failure streak, hourly statistics
│   ├── run-import.ts     One import: fetch, normalise, publish, history cadence, alerts
│   ├── feed.ts           Fetches the Hetzner feeds (raw shapes)
│   ├── normalize.ts      Raw records to Listing (pure)
│   ├── publish.ts        Snapshot to KV, day file to R2, history and statistics to KV
│   └── alerts.ts         Price alerts: select (pure), record in one D1 batch, then notify
├── cloud/
│   ├── availability-do.ts  CloudAvailabilityDO: poll, detect changes, record, alert
│   ├── hetzner-cloud.ts    Hetzner Cloud client, matrices, change detection
│   ├── history.ts          Analytics Engine write and query; memory in development
│   └── alerts.ts           Cloud alerts: match, notify per user, record, pause
├── notify/
│   ├── types.ts            Notification union and recipient/channel types
│   ├── render.ts           Notification to per-channel messages (contracts live here)
│   ├── dispatch.ts         Instant channels, then email (push never replaces it)
│   ├── push.ts             Web Push: encryption (RFC 8291), VAPID, delivery
│   ├── browsers.ts         Subscribed browsers and sent pushes in D1
│   ├── test.ts             Settings' test sends, reporting the endpoint's answer
│   └── email.ts discord.ts webhook.ts   Delivery only
├── dev/
│   ├── fixtures.ts         Development feeds with deterministic drift
│   └── seed.ts             Synthesises day files for local history
fixtures/                   auction-feed.json, standard-feed.json, cloud.json
```

## Data

- **KV `DATA`**: `snapshot:v2` (every listing now offered), `history:90d`, and the long history:
  one `history:month:YYYY-MM` per calendar month with the small `history:months` record (all
  derived from the day files, rebuildable), and `statistics:1y` / `statistics:all`, computed from the
  months with the hourly rebuild. `history:all` and `history:all:meta` are left over from before
  the months; nothing reads or writes them.
- **R2 `ARCHIVE`** (bucket `server-radar`): `history/days/YYYY-MM-DD.json`, one per UTC day,
  lowest price per listing. The archive; never deleted by the engine.
- **D1 `DB`**: user data only (users, alerts, alert history, cloud alerts, the links in alert
  emails, browsers that take notifications). No listings.
- **Analytics Engine** `cloud_availability_v2`: availability state changes.
- **Durable Object storage**: failure streak, last import, history build time, how far the all-time
  history reaches, cloud matrices.

## Import (every `AUCTION_IMPORT_INTERVAL_MS`, default 1 min)

1. Fetch the auction feed (required; no server with a price is an error) and the standard catalogue
   (optional; on failure the previous snapshot's standard listings are kept for the tick).
2. Normalise, leaving out entries with a price of 0, publish the snapshot, fold today's day file.
3. Rebuild the history from the last 90 day files at most hourly, and on the first import of
   each UTC day. With each rebuild, and on every import while it is behind, build one month of
   the long history (`extendMonthlyHistory`): the oldest month missing or built before it ended,
   else the current month on a rebuild. Day files are read one at a time, so this step never
   holds more than a month. A day file older than the first (a backfill) or a new
   `HISTORY_MONTHS_VERSION` makes it start over; a day file it cannot read stops it until fixed.
   A final month does not see a rewritten day file: delete `history:months` and every month rebuilds, starting with the next history rebuild.
   Failures are logged and do not fail the import.
4. Match price alerts with `packages/core` (`matchesFilter`, `meetsTarget`). Each firing is
   recorded in one D1 batch, which also deletes a one-shot alert, and then sent. An email gets a
   link to keep the alert watching or stop it, stored before sending (`alert_email_link`).
   `ALERTS_MODE=dry-run` only logs.
5. With a rebuild, once the months are built up to today, and after the import's state is saved:
   compute the statistics of 1 year and All from the months and store them
   (`publishStatistics`). It keeps every auction price of the range at once, about 35 MB for 600
   days and growing with the history, so it runs last: if it fails, the statistics page computes
   its own until the next hour.

An alert is one-shot unless its `keep_until` lies ahead: then it stays. No alert announces a listing
twice or sends more than `ALERT_EMAILS_PER_DAY` emails per UTC day. The IPv4 cost is each listing's own `ipv4_price`, not a fixed figure.

## Cloud availability (every `FETCH_INTERVAL_MS`, default 60 s)

Change detection compares the stored matrices with the new poll. Changes go to Analytics
Engine and to cloud alerts. One that fires is disarmed, unless its `keep_until` lies ahead; its emails
are then at least `CLOUD_ALERT_EMAIL_GAP_HOURS` apart.

Prices come with the same poll: each type's monthly net price per location from
`server_types[].prices`, and the IPv4 address, which that price leaves out, from
`GET /v1/pricing`. Availability does not depend on them: when the pricing request fails, the last
prices stay. Hetzner answers in the account's currency, so anything but EUR is ignored.

### Which Hetzner endpoints are authoritative

`hetzner-cloud.ts` reads cloud availability from **`GET /v1/server_types`**, using
`server_type.locations[]`: `available` for the availability matrix, and mere presence in the list
for the supported matrix. Location metadata (city, country, coordinates) comes from
**`GET /v1/locations`**.

We read these rather than `GET /v1/datacenters` because Hetzner deprecated
`datacenter.server_types.{supported, available, available_for_migration}` on 2026-04-01, stating the
fields are "no longer guaranteed" to be accurate, and deprecated the endpoint itself on 2026-06-02;
it returns `410 Gone` after 2026-10-01.

The inaccuracy was not hypothetical. On 2026-08-22 the deprecated field reported all four CAX (ARM)
types as available in fsn1/nbg1/hel1 while `/v1/server_types` reported all twelve pairs unavailable,
and it omitted `cpx12` from `supported` altogether (#287).

Note that even the current field is a hint: Hetzner describes it as "only an indicator whether
resources are currently available and is no guarantee". A creation attempt returning `412
resource_unavailable` is the only ground truth, and we do not make one.

`AVAILABILITY_ALGORITHM_VERSION` is bumped whenever this source or algorithm changes shape, so the
switch itself is not reported as availability changes.

## Configuration

Variables are in `wrangler.jsonc`: `ENVIRONMENT`, `ALERTS_MODE`, `FETCH_INTERVAL_MS`,
`AUCTION_IMPORT_INTERVAL_MS`, `MAIN_APP_URL`, `HETZNER_AUCTION_API_URL`, `HETZNER_STANDARD_API_URL`,
`VAPID_PUBLIC_KEY`.

Secrets (`wrangler secret put`, all optional): `HETZNER_API_TOKEN`, `CF_ACCOUNT_ID`,
`CF_BEARER_TOKEN` (Analytics Engine SQL API, needed to read cloud history), `OTLP_ENDPOINT`,
`OTLP_AUTH_TOKEN`, `OPS_NTFY_URL`, `OPS_NTFY_TOKEN`, `VAPID_PRIVATE_KEY` (browser notifications;
off without it). `node scripts/vapid-keys.mjs` makes the VAPID pair; a new pair ends every
browser's subscription.

The Durable Object names are fixed: `singleton-cloud-availability-v1` and
`singleton-auction-import-v1`. Do not change the migrations block.

## Development

`npm run dev` at the repo root runs the whole stack (`scripts/dev.mjs`): it applies the D1
migrations, starts this worker, imports and seeds on first run, then starts the app. Here,
`npm run dev` runs only `wrangler dev` with `ENVIRONMENT=development` and state in
`../.wrangler/state`. In development:

- Hetzner is never called. Auction and catalogue feeds come from `fixtures/` with deterministic
  drift. Cloud availability flips every few minutes.
- Cloud history is kept in memory instead of Analytics Engine.
- Email without an `EMAIL` binding is printed to the console. This is also where login codes show up.
- `/dev/*` routes are the only HTTP surface. Every other request, and every request in production, is a 404:
  - `POST /dev/import` runs one import now.
  - `POST /dev/seed?days=N` writes N day files ending yesterday, rebuilds both histories and stores the statistics (N up to 730).
  - `POST /dev/cloud/tick` runs one cloud poll now.
  - `GET /dev/state` returns the snapshot, history, and import status.

## Checks

- `npm run check`: `tsc --noEmit` over the whole worker, tests included.
- `npm test`: vitest. Tests cover normalisation (including fixtures), alert selection, publish and
  history, notification contracts, dispatch fallback, cloud change detection and dev seed determinism.
- `npm run lint`: prettier and eslint.

## Conventions

- Import listing types and the snapshot, history and day-file formats from `@server-radar/core`. Do not re-implement them.
- Keep pure logic out of files that import `cloudflare:workers`, so it can be tested under node.
- Log with a prefix naming the module. Never let the ops reporter throw.
