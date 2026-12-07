import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PLAYWRIGHT_PORT ?? 5187);

/**
 * Smoke tests against the whole local stack. `npm run dev` starts the engine
 * on fixtures and seeds the history, so the tests need no network or secrets.
 * A stack already running on the port is reused outside CI.
 */
export default defineConfig({
	testDir: './tests',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: `http://localhost:${port}`,
		trace: 'on-first-retry'
	},
	projects: [
		{
			name: 'chromium',
			use: {
				...devices['Desktop Chrome'],
				// Where Playwright's own browser cannot run (NixOS, say), point this at a system one.
				launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined }
			}
		}
	],
	webServer: {
		command: 'node scripts/dev.mjs',
		env: { PORT: String(port) },
		url: `http://localhost:${port}`,
		// First run: migrations, the engine, an import and 400 seeded days.
		timeout: 180_000,
		reuseExistingServer: !process.env.CI
	}
});
