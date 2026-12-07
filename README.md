# Server Radar

Server Radar tracks Hetzner's [dedicated server auction](https://www.hetzner.com/sb/) and Hetzner
Cloud availability over time. Hetzner's own pages show what is on offer right now; Server Radar
keeps ninety days of prices, so you can tell a real deal from a normal day, and tells you when a
server reaches your price or a cloud server type comes back in stock.

It runs at **[radar.iodev.org](https://radar.iodev.org)**.

> [!NOTE]
> This is an independent project and is not officially affiliated with Hetzner. "Hetzner" is a
> trademark owned by its respective owners. This project does not claim any official endorsement
> by Hetzner, nor does it guarantee correctness of the data. Use at your own risk.

## Features

- **Search** every auction and standard server by CPU, memory, drives, location and price, with
  ninety days of price history for any filter.
- **Best deals**: the auction ranked by price per benchmark point, per core, per GB of memory and
  per TB of storage.
- **CPU pages**: every CPU model seen in the auction, with prices, history and common
  configurations.
- **Cloud availability**: which Hetzner Cloud server types can be ordered where, checked every
  minute, with the history of when capacity came and went.
- **Alerts** by email, Discord or webhook when a server matches your search at your price, or when
  a cloud server type becomes available.
- **Statistics** on prices and volume over ninety days, and the daily prices as an
  [open dataset](https://radar.iodev.org/data/history.json).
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
3. On the first run, it imports the auction once and creates ninety days of history.
4. It starts the app.

To sign in, use any made-up address, such as `you@example.test`. No mail is sent in development:
the sign-in code is printed in the terminal.

All local state (D1, KV, R2) lives in `.wrangler/state`. Delete that folder to start from scratch.

`PORT` and `ENGINE_PORT` choose other ports, and arguments after `--` go to Vite, for example
`npm run dev -- --host 0.0.0.0`. Run one stack at a time: two checkouts running `npm run dev`
register the same engine name with Wrangler and take each other's place.

On NixOS, `nix develop` gives a shell in which the binaries that npm installs can run.

### Checks

```sh
npm run lint              # prettier and eslint
npm run check             # svelte-check
npx vitest run            # unit tests: app and packages/core
npm test -w worker -- --run   # unit tests: the engine
npx playwright test       # smoke tests against npm run dev
```

The smoke tests start their own stack on port 5187 unless one is already running there. Where
Playwright's own browser does not run, set `PLAYWRIGHT_CHROMIUM` to the path of a system Chromium.

Other scripts: `npm run dev:app` starts only the app; `npm run db:migrate` and
`npm run db:query -- "select count(*) from user"` work on the local database.

## How it works

```
Hetzner ──▶ engine (worker/) ──▶ KV: snapshot, 90-day history ──▶ app (SvelteKit)
              │                  R2: one file per day                │
              │                  D1: users, alerts ◀────────────────┘
              └──▶ alerts by email, Discord or webhook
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
