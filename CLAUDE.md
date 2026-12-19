# Hetzner Server Radar Project Context

## Project Overview

Server Radar tracks Hetzner's dedicated server auction and Hetzner Cloud availability over time:
search with ninety days of price history, best deals, CPU pages, statistics, and alerts by email,
Discord or webhook. Who it is for and what it is not: `PRODUCT.md`. Architecture decisions:
`docs/specs/v2-architecture.md`.

## Technology Stack

- **App**: SvelteKit 3 with Svelte 5 (runes) and TypeScript, on Cloudflare (adapter-cloudflare)
- **Engine**: a Cloudflare Worker with two Durable Objects in `worker/` (see `worker/CLAUDE.md`)
- **Shared code**: `packages/core` (listing types, filter, alert matcher, CPU data, prices)
- **Data**: KV (current listings, 90-day history), R2 (one file per day), D1 (users and alerts only)
- **Auth**: Better Auth, email one-time codes, no passwords
- **Styling**: Tailwind CSS 4 with our own components in `src/lib/ui`; icons from `@lucide/svelte`
- **Testing**: Vitest for unit tests, Playwright smoke tests in `tests/`

## Key Commands

```bash
npm run dev          # Whole stack locally: migrations, engine on fixtures, seeded history, app
npm run dev:app      # The app alone
npm run build        # Build for production
npm run check        # svelte-check
npm run lint         # prettier and eslint
npm run format       # prettier --write
npx vitest run       # Unit tests: app and packages/core
npm test -w worker -- --run   # Unit tests: the engine
npx playwright test  # Smoke tests (PLAYWRIGHT_CHROMIUM=<path> where Playwright's browser cannot run)
npm run db:query -- "<sql>"   # Query the local D1
node scripts/update-cpu-specs.ts   # Regenerate packages/core/data/cpu-specs.json from Geekbench
```

## Project Structure

- `src/routes/` - pages and API routes (`(authed)/` needs a session)
- `src/lib/ui/` - UI primitives (Button, Panel, Dialog, Field, Segmented, ...); `/design` shows
  them in development
- `src/lib/charts/` - LineChart, BarList, Heatmap
- `src/lib/components/` - feature components (alerts, cloud, filter, listings, landing, shell)
- `src/lib/server/` - server-only code: data reads (`data.ts`), auth, the MCP server
- `src/lib/api/backend/` - D1 access for users and alerts
- `packages/core/` - code shared by app and engine
- `worker/` - the engine: the only code that talks to Hetzner
- `migrations/` - D1 migrations
- `scripts/` - `dev.mjs` (npm run dev) and `update-cpu-specs.ts`
- `tests/` - Playwright smoke tests

## Key Conventions

1. **TypeScript**: Strict mode enabled, use type annotations
2. **Svelte 5**: Uses runes syntax (`$state`, `$props`, `$derived`)
3. **Imports**: Use `#lib/` subpath imports for internal code; shared logic from `@server-radar/core`.
   Cloudflare bindings come from `import { env } from 'cloudflare:workers'` (there is no `event.platform`)
4. **UI**: Build from `src/lib/ui` and the tokens and classes in `src/app.css`, by the rules in
   `docs/design-system.md`: pages of live data open on a console (`ConsoleHeader`, `Readout`),
   everything else is ruled paper, and orange marks only meaning. No component libraries.
5. **API Routes**: Use `+server.ts` files with proper HTTP method exports
6. **Error Handling**: Use SvelteKit's error handling patterns
7. **Listing data**: The app reads the snapshot and history from KV (`#lib/server/data.ts`) and never
   writes listing data; only the engine does
8. **Commit Checklist**: Always run `npm run check` (and address any errors or warnings) before
   committing changes

## Important Notes

- Independent project, not officially affiliated with Hetzner
- The site must be responsive.
- The changelog page must only be updated whenever a new, noteworthy feature is committed (no
  layout changes, no minor features, fixes etc.)
