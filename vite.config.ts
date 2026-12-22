import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import removeConsole from 'vite-plugin-remove-console';
import { defineConfig } from 'vitest/config';

const date = new Date();
const formattedDate = date.toLocaleDateString('de-DE', {
	day: '2-digit',
	month: '2-digit',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit',
	timeZone: 'Europe/Berlin'
});

/** The build's `git describe`; Cloudflare's build commit, or "dev", where git cannot say. */
function appVersion(): string {
	try {
		return execSync('git describe --tags --always --dirty', {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
	} catch {
		return process.env.WORKERS_CI_COMMIT_SHA?.slice(0, 8) ?? 'dev';
	}
}

export default defineConfig(({ mode }) => ({
	plugins: [
		tailwindcss(),
		sveltekit({
			// Consult https://kit.svelte.dev/docs/integrations#preprocessors
			// for more information about preprocessors
			preprocess: vitePreprocess(),

			/**
			 * SvelteKit's built-in CSRF origin check rejects any form-encoded POST
			 * whose Origin does not match, and treats a MISSING Origin as a mismatch.
			 * OAuth token and client-registration requests (RFC 6749 / RFC 7591) are
			 * exactly that: server-to-server, application/x-www-form-urlencoded, with
			 * no Origin header. The check runs before hooks, so Better Auth never saw
			 * them and MCP clients got a bare 403 from the token endpoint.
			 *
			 * `trustedOrigins` cannot express the exception — a missing Origin is
			 * forbidden regardless of what is trusted — so the built-in check is
			 * disabled here and re-implemented in hooks.server.ts, where it can exempt
			 * the OAuth endpoints alone instead of every form action in the app.
			 */
			csrf: { trustedOrigins: ['*'] },

			// Only for browsers whose user asks for notifications: src/lib/push.svelte.ts registers it.
			serviceWorker: { register: false },

			adapter: adapter({ config: 'wrangler.jsonc' })
		}),

		process.env.NODE_ENV === 'production'
			? removeConsole({
					includes: ['log', 'debug', 'table', 'info']
				})
			: undefined
	],
	build: {
		rollupOptions: {
			external: ['emailjs']
		}
	},
	test: {
		include: [
			'src/**/*.{test,spec}.{js,ts}',
			'packages/*/src/**/*.test.ts',
			'scripts/**/*.test.ts'
		],
		alias: {
			'cloudflare:workers': fileURLToPath(
				new URL('./src/test/cloudflare-workers.ts', import.meta.url)
			)
		}
	},
	define: {
		__BUILD_STAMP__: JSON.stringify(`${formattedDate}`),
		__APP_VERSION__: JSON.stringify(appVersion())
	}
}));
