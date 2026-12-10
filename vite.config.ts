import { execSync } from 'node:child_process';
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
		sveltekit(),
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
		include: ['src/**/*.{test,spec}.{js,ts}', 'packages/*/src/**/*.test.ts', 'scripts/**/*.test.ts']
	},
	define: {
		__BUILD_STAMP__: JSON.stringify(`${formattedDate}`),
		__APP_VERSION__: JSON.stringify(appVersion())
	}
}));
