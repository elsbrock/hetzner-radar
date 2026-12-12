// The Workers runtime module that SvelteKit's Cloudflare adapter provides in
// place of `event.platform`. Typed by hand against the bindings in app.d.ts,
// which keeps @cloudflare/workers-types out of the app's DOM-typed program.
declare module 'cloudflare:workers' {
	export const env: PlatformEnv;
	export function waitUntil(promise: Promise<unknown>): void;
}
