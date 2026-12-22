# Server Radar

Server Radar tracks Hetzner's [dedicated server auction](https://www.hetzner.com/sb/) and Hetzner
Cloud availability over time. Hetzner's own pages show what is on offer right now; Server Radar
keeps every day's prices, so you can tell a real deal from a normal day, and tells you when a
server reaches your price or a cloud server type comes back in stock.

It runs at **[radar.iodev.org](https://radar.iodev.org)**.

> [!NOTE]
> This is an independent project and is not officially affiliated with Hetzner. "Hetzner" is a
> trademark owned by its respective owners. This project does not claim any official endorsement
> by Hetzner, nor does it guarantee correctness of the data. Use at your own risk.

## Features

- **Search** every auction and standard server by CPU, memory, drives, location and price, with
  the price history of any filter over 90 days, a year or all of it.
- **Best deals**: whether the auction is worth it right now. The cheapest servers for storage,
  memory, NVMe, many cores and a fast CPU, next to Hetzner's standard servers.
- **CPU pages**: every CPU model seen in the auction, with prices, history and common
  configurations.
- **Cloud availability**: which Hetzner Cloud server types can be ordered where, checked every
  minute, with the history of when capacity came and went.
- **Alerts** by email, browser notification, Discord or webhook when a server matches your search at your price, or when
  a cloud server type becomes available.
- **Statistics** on prices and volume over the same periods, and the last ninety days' prices as
  an [open dataset](https://radar.iodev.org/data/history.json).
- An **[MCP server](https://radar.iodev.org/mcp)**, so an AI assistant can search the auction.

## Running it locally

You need Node.js 24 or later. Nothing else: no accounts, no API tokens, no database to install.

```sh
npm install
npm run dev
```

Open http://localhost:5173. `npm run dev` runs the whole stack:

1. It applies the database migrations to a local D1 database.
2. It starts the engine (`worker/`) in development mode. The engine never calls Hetzner there; it
   reads recorded feeds from `worker/fixtures/` that drift a little over time, and it simulates
   cloud availability.
3. On the first run, it imports the auction once and makes up 400 days of history from the
   fixtures, enough for the 1 year and All ranges on the search and statistics pages.
4. It starts the app.

To sign in, use any made-up address, such as `you@example.test`. No mail is sent in development:
the email, sign-in code included, is printed in the terminal.

All local state (D1, KV, R2) lives in `.wrangler/state`. Delete that folder to start from scratch.

`PORT` and `ENGINE_PORT` choose other ports, and arguments after `--` go to Vite, for example
`npm run dev -- --host 0.0.0.0`. Run one stack at a time: a second `npm run dev` reuses an engine
already running on `ENGINE_PORT`, and on another port both engines register under the same name
with Wrangler, so either app may end up talking to the other checkout's engine.

On NixOS, `nix develop` gives a shell in which the binaries that npm installs can run.

When something fails:

- **"the migrations failed"**: the local database comes from an older checkout. Stop
  `npm run dev`, delete `.wrangler/state` and start again.
- **"the engine did not come up within 90 s"**: the lines starting with `[engine]` above it say
  why; often the port is taken, which `ENGINE_PORT` changes.
- **The app's port is in use**: start with another one, for example `PORT=5174 npm run dev`.
- **No 1 year or All range**: the local history is shorter than a year. Restart `npm run dev`; it
  seeds again when the history is short.

### Checks

```sh
npm run lint                  # prettier and eslint (npm run format fixes the formatting)
npm run check                 # svelte-check
npx vitest run                # unit tests: app and packages/core
npm run lint -w worker        # the engine: prettier and eslint
npm run check -w worker       # the engine: types
npm test -w worker -- --run   # the engine: unit tests
npx playwright test           # smoke tests against npm run dev
```

CI runs the same commands. Before the first smoke test run, install Playwright's browser with
`npx playwright install chromium` (add `--with-deps` on a fresh Linux machine). Where that browser
does not run, as on NixOS, set `PLAYWRIGHT_CHROMIUM` to the path of a system Chromium instead. The
smoke tests start their own stack on port 5187 (`PLAYWRIGHT_PORT`) unless one is already running
there.

Other scripts: `npm run dev:app` starts only the app; `npm run db:migrate` and
`npm run db:query -- "select count(*) from user"` work on the local database.

## How it works

```
Hetzner ──▶ engine (worker/) ──▶ KV: snapshot, 90-day history ──▶ app (SvelteKit)
              │                  R2: one file per day                │
              │                  D1: users, alerts ◀────────────────┘
              └──▶ alerts by email, browser, Discord or webhook
```

- **The engine** (`worker/`) is the only part that talks to Hetzner. Every minute it imports the
  auction, publishes the current listings to KV and the day's prices to R2, rebuilds the 90-day
  history, and matches price alerts. A second Durable Object polls Hetzner Cloud availability and
  sends cloud alerts.
- **The app** (`src/`) is a SvelteKit site on Cloudflare. It reads the snapshot and history from
  KV and keeps accounts and alerts in D1. It never writes listing data.
- **`packages/core`** holds what both share: listing types, the filter, the alert matcher, CPU data
  and prices.

The decisions behind this are in [docs/specs/v2-architecture.md](docs/specs/v2-architecture.md),
and the engine is described in [worker/CLAUDE.md](worker/CLAUDE.md).

## Contributions

Contributions are welcome! Whether it's fixing a bug, adding a feature or improving performance,
feel free to open an issue or a pull request. If you are unsure whether an idea fits the project,
start a discussion in the issues first.

## Behind the Scenes

The initial version of Server Radar was entirely hand-crafted, serving as a learning project for
SvelteKit and DuckDB. As the project evolved, we began incorporating AI tools to accelerate
development - first using Roo, and now primarily Claude Code. This blend of manual craftsmanship
and AI assistance has made the project what it is today.

## Disclaimer

This project was created by a satisfied Hetzner customer and is intended in good faith. The
project is designed to be beneficial for all parties involved. If you have any concerns, please
reach out.

Please note that this is an independent project and is not officially affiliated with Hetzner.
"Hetzner" is a trademark owned by its respective owners. This project does not claim any official
endorsement by Hetzner, nor does it guarantee correctness of the data. Use at your own risk.
