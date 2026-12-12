// Stands in for the Workers runtime module in unit tests (`test.alias` in
// vite.config.ts). The adapter maps `cloudflare:workers` to an external stub
// that vi.mock cannot replace; tests that read bindings mock this one instead.
export const env: Partial<PlatformEnv> = {};

export function waitUntil(): void {}
