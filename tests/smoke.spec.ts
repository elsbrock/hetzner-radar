import { globSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type Page } from '@playwright/test';

/**
 * Smoke tests over the whole local stack (`npm run dev`: fixture feeds, seeded
 * history). They check that every page renders and that the main paths work,
 * not the layout or the numbers.
 */

const PAGES = [
	'/',
	'/analyze',
	'/configurations',
	'/statistics',
	'/servers/cpu',
	'/cloud-status',
	'/guide',
	'/about',
	'/changelog',
	'/contact',
	'/privacy',
	'/imprint',
	'/terms',
	'/auth/login'
];

/** Fails the test on any uncaught error in the page. */
function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	return errors;
}

for (const path of PAGES) {
	test(`${path} renders`, async ({ page }) => {
		const errors = collectErrors(page);
		const response = await page.goto(path);
		expect(response?.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		expect(errors).toEqual([]);
	});
}

test('no page scrolls sideways on a phone', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	for (const path of PAGES) {
		await page.goto(path);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, path).toBeLessThanOrEqual(0);
	}
});

test('the news line stays away once dismissed', async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto('/', { waitUntil: 'networkidle' });
	const news = page.getByRole('complementary', { name: 'News' });
	await news.getByRole('button', { name: 'Dismiss' }).click();
	await expect(news).toBeHidden();
	// Hidden before the app starts, so nothing jumps.
	await page.goto('/about', { waitUntil: 'commit' });
	await expect(page.locator('#main')).toBeAttached();
	expect(await news.isVisible()).toBe(false);
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	await expect(news).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('a CPU page opens from the index', async ({ page }) => {
	await page.goto('/servers/cpu');
	const first = page.locator('main a[href^="/servers/cpu/"]').first();
	const href = await first.getAttribute('href');
	await first.click();
	await expect(page).toHaveURL(href!);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('an unknown CPU is a 404', async ({ page }) => {
	const response = await page.goto('/servers/cpu/no-such-cpu');
	expect(response?.status()).toBe(404);
});

test('an unreadable shared filter falls back to all servers', async ({ page }) => {
	await page.goto('/analyze?filter=garbage');
	await expect(page.getByText('could not be read')).toBeVisible();
});

test('account pages ask to sign in and come back', async ({ page }) => {
	await page.goto('/alerts');
	await expect(page).toHaveURL(/\/auth\/login\?destination=%2Falerts$/);
	await page.goto('/settings');
	await expect(page).toHaveURL(/\/auth\/login\?destination=%2Fsettings$/);
});

test('the cloud history opens from the matrix', async ({ page }) => {
	// The matrix buttons work once the app has started.
	await page.goto('/cloud-status', { waitUntil: 'networkidle' });
	await page.locator('table tbody th button').first().click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await expect(page).toHaveURL(/hist=/);
	await page.goBack();
	await expect(page.getByRole('dialog')).toBeHidden();
	await expect(page).toHaveURL(/cloud-status$/);
});

test('the cloud history sums up a type’s last 30 days', async ({ page }) => {
	// Out of stock 30 days ago, then back four times, each for half an hour.
	const start = Date.now() - 30 * 86_400_000;
	const at = (t: number) => new Date(t).toISOString().slice(0, 19).replace('T', ' ');
	const point = (t: number, available: boolean, seed = false) => ({
		timestamp: at(t),
		serverTypeId: 10,
		locationId: 1,
		serverTypeName: 'cax11',
		locationName: 'fsn1',
		available,
		availabilityRate: available ? 1 : 0,
		...(seed ? { seed: true } : {})
	});
	const data = [point(start, false, true)];
	for (const day of [3, 9, 15, 21]) {
		data.push(
			point(start + day * 86_400_000, true),
			point(start + day * 86_400_000 + 1_800_000, false)
		);
	}
	await page.route('**/api/cloud-status/history?*', (route) =>
		route.fulfill({ json: { success: true, data } })
	);
	await page.goto('/cloud-status?hist=st:10,loc:1');
	const record = page
		.getByRole('dialog')
		.getByRole('region', { name: 'Stock over the last 30 days' });
	await expect(record).toContainText(/Came back\s*4\s+times/);
	await expect(record).toContainText(/Usually stayed\s*30 min/);
	await expect(record).toContainText('an alert is the surest way to catch it');
});

test('the sitemap lists the pages and the CPUs', async ({ request }) => {
	const body = await (await request.get('/sitemap.xml')).text();
	expect(body).toContain('/analyze</loc>');
	expect(body).toMatch(/\/servers\/cpu\/[a-z0-9-]+<\/loc>/);
	expect(body).not.toContain('/design</loc>');
});

test('the dataset is a download with its terms', async ({ request }) => {
	const response = await request.get('/data/history.json');
	expect(response.status()).toBe(200);
	expect(response.headers()['content-disposition']).toMatch(/^attachment;/);
	expect(response.headers()['access-control-allow-origin']).toBeUndefined();
	const data = await response.json();
	expect(data.terms.length).toBeGreaterThan(0);
	expect(data.listings.length).toBeGreaterThan(0);
	expect(data.days.length).toBeGreaterThanOrEqual(30);
});

test('same configuration narrows the search, and Back restores it', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const rows = page.locator('tr.cursor-pointer');
	const all = await rows.count();
	await rows.first().click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('img', { name: /price of this configuration/ })).toBeVisible();
	await sheet.getByRole('link', { name: 'Same configuration' }).click();
	await expect(sheet).toBeHidden();
	await expect(page).toHaveURL(/filter=/);
	await expect.poll(() => rows.count()).toBeLessThan(all);
	await page.goBack();
	await expect.poll(() => rows.count()).toBe(all);
});

test('Back and Forward return to the server that was open', async ({ page }) => {
	const errors = collectErrors(page);
	const sheet = page.getByRole('dialog');
	const title = sheet.getByRole('heading', { level: 2 });
	const chips = page.getByRole('button', { name: /^Remove / });
	for (const path of ['/analyze', '/configurations']) {
		await page.goto('/guide');
		await page.goto(path, { waitUntil: 'networkidle' });
		if (path === '/analyze') await page.locator('tr.cursor-pointer').first().click();
		else await page.getByRole('listitem').getByRole('button').first().click();
		await expect(page).toHaveURL(/server=\d+$/);
		const address = page.url();
		const cpu = await title.innerText();

		// Out by a link in the sidebar, and back to it.
		await sheet.getByRole('link', { name: 'Same configuration' }).click();
		await expect(sheet).toBeHidden();
		await expect(page).toHaveURL(/analyze\?filter=/);
		await expect(chips.first()).toBeVisible();
		await page.goBack();
		await expect(page).toHaveURL(address);
		await expect(title).toHaveText(cpu);
		await page.goForward();
		await expect(sheet).toBeHidden();
		await expect(page).toHaveURL(/analyze\?filter=/);
		await expect(chips.first()).toBeVisible();
		await page.goBack();
		await expect(title).toHaveText(cpu);

		// Closed, Forward opens it again; Back closes it and then leaves.
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(page).toHaveURL(path);
		await expect(chips).toHaveCount(0);
		await page.goForward();
		await expect(title).toHaveText(cpu);
		await expect(page).toHaveURL(address);
		await page.goBack();
		await expect(sheet).toBeHidden();
		await page.goBack();
		await expect(page).toHaveURL(/\/guide$/);
	}
	expect(errors).toEqual([]);
});

test('the max price is part of the address, and Back restores it', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	// What narrows the search, not how many servers it finds: an import may change that.
	const limit = page.getByRole('button', { name: /^Remove ≤ €60 a month/ });
	await page.getByPlaceholder('Max price').fill('60');
	await expect(page).toHaveURL(/max=60/);
	await expect(limit).toBeVisible();

	await page.locator('tr.cursor-pointer').first().click();
	await page.getByRole('dialog').getByRole('link', { name: 'Same configuration' }).click();
	await expect(page).not.toHaveURL(/max=/);
	await expect(limit).toBeHidden();
	await page.goBack();
	await expect(page.getByPlaceholder('Max price')).toHaveValue('60');
	await expect(limit).toBeVisible();

	await page.reload({ waitUntil: 'networkidle' });
	await expect(limit).toBeVisible();
});

test('the max price reads what people type, and says when it cannot', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const field = page.getByPlaceholder('Max price');
	const error = page.getByText('That is not a price');
	await field.fill('abc');
	await expect(error).toBeVisible();
	await expect(field).toHaveAttribute('aria-invalid', 'true');

	await field.fill('49,5');
	await expect(error).toBeHidden();
	await expect(page.getByRole('button', { name: /^Remove ≤ €49\.50 a month/ })).toBeVisible();
	await expect(page).toHaveURL(/max=49\.5/);
	await field.fill('1.000');
	await expect(page.getByRole('button', { name: /^Remove ≤ €1,000 a month/ })).toBeVisible();
	await expect(page).toHaveURL(/max=1000/);

	// The one before does not stay in the address.
	await field.fill('-5');
	await expect(error).toBeVisible();
	await expect(page).not.toHaveURL(/max=/);
});

test('a double-click on a server leaves its details open', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const row = (await page.locator('tr.cursor-pointer').first().boundingBox())!;
	await page.mouse.dblclick(row.x + 40, row.y + 20, { delay: 40 });
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.waitForTimeout(500);
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.mouse.click(20, 400);
	await expect(page.getByRole('dialog')).toBeHidden();
});

test('the search opens on all servers by price, whatever was searched before', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	// The filter's chip, not the count: an import may change that.
	const chip = page.getByRole('button', { name: /^Remove .*128 GB/ });
	await expect(chip).toBeHidden();
	await page.getByRole('button', { name: /^Lots of memory/ }).click();
	await page.getByRole('combobox', { name: 'Sort by' }).selectOption('Most memory');
	await expect(page).toHaveURL(/filter=.*sort=ram/);
	await expect(chip).toBeVisible();

	// The menu's link starts over, and Back brings the search back.
	await page
		.getByRole('navigation', { name: 'Main' })
		.getByRole('link', { name: 'Search' })
		.click();
	await expect(chip).toBeHidden();
	await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('price');
	await expect(page).toHaveURL(/\/analyze$/);
	await page.goBack();
	await expect(chip).toBeVisible();
	await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('ram');

	await page.goto('/analyze', { waitUntil: 'networkidle' });
	await expect(chip).toBeHidden();
	await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('price');
});

test('Back closes the sidebar and keeps the search', async ({ page }) => {
	await page.clock.install();
	await page.goto('/');
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const chip = page.getByRole('button', { name: /^Remove .*128 GB/ });
	const sheet = page.getByRole('dialog');
	const row = page.locator('tr.cursor-pointer').first();
	const inEntry = () => page.evaluate(() => JSON.stringify(history.state).includes('dialogs'));
	await page.getByRole('button', { name: /^Lots of memory/ }).click();
	await page.clock.runFor(500);
	await expect(page).toHaveURL(/filter=/);
	await expect(chip).toBeVisible();

	await row.click();
	await page.clock.runFor(500);
	await expect.poll(inEntry).toBe(true);
	// The minute's refresh leaves it open.
	const refreshed = page.waitForResponse((r) => r.url().includes('/analyze/__data.json'));
	await page.clock.runFor(61_000);
	await refreshed;
	await expect(sheet).toBeVisible();
	await page.goBack();
	await expect(sheet).toBeHidden();
	await expect(page).toHaveURL(/analyze\?filter=/);
	await expect(chip).toBeVisible();

	// Closed by hand, it leaves no step behind.
	await row.click();
	await page.clock.runFor(500);
	await expect.poll(inEntry).toBe(true);
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect.poll(inEntry).toBe(false);
	await expect(chip).toBeVisible();
	await page.goBack();
	await expect(page).toHaveURL(/\/analyze$/);
	await expect(chip).toBeHidden();
	await page.goBack();
	await expect(page).toHaveURL(/\/$/);
});

test('a reload keeps the sidebar open, and leaves no step behind', async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto('/guide');
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const entries = await page.evaluate(() => history.length);
	const sheet = page.getByRole('dialog');
	await page.getByText('Group identical').first().click();
	await expect(page).toHaveURL(/group=1$/);
	await page
		.locator('tr.cursor-pointer', { hasText: /\+\d+ more/ })
		.first()
		.click();
	await expect(page).toHaveURL(/group=1&server=\d+$/);
	const first = page.url();
	await sheet.locator('tbody tr').nth(1).getByRole('button').click();
	await expect(page).not.toHaveURL(first);
	await expect(page).toHaveURL(/group=1&server=\d+$/);
	const address = page.url();
	const about = await sheet.locator('header').first().innerText();
	expect(about).toContain(`#${new URL(address).searchParams.get('server')}`);

	for (let i = 0; i < 2; i++) {
		await page.reload({ waitUntil: 'networkidle' });
		await expect(sheet.locator('header').first()).toHaveText(about, { useInnerText: true });
		await expect(sheet.getByRole('heading', { name: /^Identical servers/ })).toBeVisible();
		await expect(page).toHaveURL(address);
	}
	expect(await page.evaluate(() => history.length)).toBe(entries + 2);

	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(page).toHaveURL(/analyze\?group=1$/);
	// Other windows still open and close with Back.
	await page.getByRole('button', { name: /VAT/ }).click();
	await expect(sheet.getByRole('heading', { name: 'Price display' })).toBeVisible();
	await expect.poll(() => page.evaluate(() => history.length)).toBe(entries + 2);
	await page.goBack();
	await expect(sheet).toBeHidden();
	await page.goBack();
	await expect(page).toHaveURL(/\/analyze$/);
	await page.goBack();
	await expect(page).toHaveURL(/\/guide$/);
	expect(errors).toEqual([]);
});

test('a link to a server opens it, and Back shows the page', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	await page.locator('tr.cursor-pointer').first().click();
	await expect(page).toHaveURL(/server=\d+$/);
	const query = new URL(page.url()).search;
	const sheet = page.getByRole('dialog');
	const title = await sheet.getByRole('heading', { level: 2 }).innerText();
	for (const path of ['/', '/analyze', '/configurations']) {
		await page.goto('/guide');
		await page.goto(path + query, { waitUntil: 'networkidle' });
		await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(title);
		await expect(page).toHaveURL(path + query);
		await page.goBack();
		await expect(sheet).toBeHidden();
		await expect(page).toHaveURL(path);
		await page.goBack();
		await expect(page).toHaveURL(/\/guide$/);
	}

	// Nothing to open.
	await page.goto('/analyze?server=abc', { waitUntil: 'networkidle' });
	await expect(page).toHaveURL(/\/analyze$/);
	await expect(page.getByText('The server in this link could not be read.')).toBeVisible();
	await expect(sheet).toBeHidden();
	await page.goto('/analyze?server=999999999', { waitUntil: 'networkidle' });
	await expect(sheet).toContainText('no record of a server');
});

test('a link to a server that has sold shows what it was', async ({ page, request }) => {
	const { listings } = await (await request.get('/data/history.json')).json();
	const sold = listings.reduce((a: { seen: string }, b: { seen: string }) =>
		b.seen < a.seen ? b : a
	);
	await page.goto(`/analyze?server=${sold.id}`, { waitUntil: 'networkidle' });
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('heading', { level: 2 })).toContainText(sold.cpu);
	await expect(sheet).toContainText(`#${sold.id}`);
	await expect(sheet).toContainText('No longer offered');
	await expect(sheet.getByRole('img', { name: /price of this configuration/ })).toBeVisible();
	await expect(sheet.getByRole('link', { name: 'Open at Hetzner' })).toBeHidden();

	await sheet.getByRole('button', { name: 'Alert me' }).click();
	await expect(sheet.getByRole('heading', { name: 'Create price alert' })).toBeVisible();
	await expect(page).toHaveURL(/\/analyze$/);
	// Signing in returns to the server; an alert for the whole search returns to that.
	await expect(sheet.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
		'href',
		`/auth/login?destination=${encodeURIComponent(`/analyze?server=${sold.id}`)}`
	);
	await page.goBack();
	await expect(sheet).toBeHidden();
	await page.getByRole('button', { name: 'Alert me' }).click();
	await expect(sheet.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
		'href',
		`/auth/login?destination=${encodeURIComponent('/analyze')}`
	);
	await page.goBack();
	await expect(sheet).toBeHidden();
	await expect(page).toHaveURL(/\/analyze$/);
});

test('a click on a column heading sorts by it, a second one the other way', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const table = page.getByRole('table').first();
	const column = (name: string) => table.getByRole('columnheader', { name });
	const select = page.getByRole('combobox', { name: 'Sort by' });
	const memory = async () =>
		(await table.locator('tbody td:nth-child(2)').allInnerTexts()).map(parseFloat);
	await expect(column('Price / month')).toHaveAttribute('aria-sort', 'ascending');

	await column('Memory').getByRole('button').click();
	await expect(column('Memory')).toHaveAttribute('aria-sort', 'descending');
	await expect(column('Price / month')).not.toHaveAttribute('aria-sort');
	await expect(select).toHaveValue('ram');
	const most = await memory();
	expect(most).toEqual(most.toSorted((a, b) => b - a));
	await expect(page).toHaveURL(/sort=ram$/);

	// Anywhere in the heading, not only on its text.
	const box = (await column('Memory').boundingBox())!;
	await column('Memory').click({ position: { x: box.width - 3, y: 3 } });
	await expect(column('Memory')).toHaveAttribute('aria-sort', 'ascending');
	const least = await memory();
	expect(least).toEqual(least.toSorted((a, b) => a - b));
	expect(least[0]).toBeLessThan(most[0]);
	await expect(page).toHaveURL(/sort=ram-asc$/);

	await page.reload({ waitUntil: 'networkidle' });
	await expect(column('Memory')).toHaveAttribute('aria-sort', 'ascending');
	for (const [name, first] of [
		['CPU', 'cpu'],
		['Storage', 'storage'],
		['Location', 'location'],
		['90 days', 'low'],
		['Price / month', 'price']
	]) {
		await column(name).getByRole('button', { name, exact: true }).click();
		await expect(select).toHaveValue(first);
	}
});

test('Back and Forward step through the changes to a search', async ({ page }) => {
	await page.goto('/guide');
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const memory = page.getByRole('button', { name: /^Remove .*128 GB/ });
	const limit = page.getByRole('button', { name: /^Remove ≤ €90 a month/ });
	const sort = page.getByRole('combobox', { name: 'Sort by' });
	const entries = await page.evaluate(() => history.length);

	await page.getByRole('button', { name: /^Lots of memory/ }).click();
	await expect(page).toHaveURL(/filter=/);
	await page.getByPlaceholder('Max price').fill('90');
	await expect(page).toHaveURL(/max=90/);
	await sort.selectOption('Most memory');
	await expect(page).toHaveURL(/sort=ram/);
	expect(await page.evaluate(() => history.length)).toBe(entries + 3);

	await page.goBack();
	await expect(sort).toHaveValue('price');
	await expect(limit).toBeVisible();
	await page.goBack();
	await expect(limit).toBeHidden();
	await expect(memory).toBeVisible();
	await page.goBack();
	await expect(memory).toBeHidden();
	await expect(page).toHaveURL(/\/analyze$/);

	// Going back writes nothing, so the steps ahead are still there.
	await page.waitForTimeout(500);
	await page.goForward();
	await expect(memory).toBeVisible();
	await page.goForward();
	await expect(limit).toBeVisible();

	for (let i = 0; i < 3; i++) await page.goBack();
	await expect(page).toHaveURL(/\/guide$/);
});

test('the filter and its bar stay in view down the list', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const filter = page.getByRole('complementary', { name: 'Filter' });
	await page.evaluate(() => window.scrollTo(0, 1500));
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
	await expect(filter.getByRole('heading', { name: 'Filter' })).toBeInViewport();
	await expect(page.getByRole('combobox', { name: 'Sort by' })).toBeInViewport();
	// Its end is reached by scrolling the filter itself.
	const last = filter.getByRole('button').last();
	await last.scrollIntoViewIfNeeded();
	await expect(last).toBeInViewport();
	// Its heading, with Reset, stays above.
	await expect(filter.getByRole('heading', { name: 'Filter' })).toBeInViewport();
});

test('Back closes a window and stays on the page', async ({ page }) => {
	const dialog = page.getByRole('dialog');
	const closes = async (title: string) => {
		await expect(dialog).toHaveCount(1);
		await expect(dialog.getByRole('heading', { name: title })).toBeVisible();
		await expect.poll(() => page.evaluate(() => history.length)).toBe(entries + 1);
		await page.goBack();
		await expect(dialog).toHaveCount(0);
		await expect(page).toHaveURL(/\/analyze$/);
	};
	await page.goto('/guide', { waitUntil: 'networkidle' });
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const entries = await page.evaluate(() => history.length);

	// From the sidebar: one closes as the other opens.
	await page.locator('tr.cursor-pointer').first().click();
	await expect.poll(() => page.evaluate(() => history.length)).toBe(entries + 1);
	await dialog.getByRole('button', { name: /lert me/ }).click();
	await closes('Create price alert');

	await page.getByRole('button', { name: /VAT/ }).click();
	await closes('Price display');

	// Closed by its own button, it goes back over its entry once, not twice.
	const inEntry = () => page.evaluate(() => JSON.stringify(history.state).includes('dialogs'));
	await page.getByRole('button', { name: /VAT/ }).click();
	await expect.poll(inEntry).toBe(true);
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect.poll(inEntry).toBe(false);

	await page.setViewportSize({ width: 390, height: 844 });
	// A double tap on "More" does not reach the button that appears under it.
	await page.getByRole('button', { name: 'More', exact: true }).dblclick({ delay: 40 });
	await page.waitForTimeout(600);
	await expect(dialog.getByRole('heading', { name: 'Server Radar' })).toBeVisible();
	await dialog.getByRole('button', { name: /^Prices/ }).click();
	await closes('Price display');

	// No entry is left behind: the next Back leaves the page.
	await page.goBack();
	await expect(page).toHaveURL(/\/guide$/);
});

test('a phone has its navigation at the bottom', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const nav = page.getByRole('navigation', { name: 'Main' });
	await expect(nav.getByRole('link', { name: 'Search' })).toHaveAttribute('aria-current', 'page');
	await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
	// In view down the page, with the search's own bar at the top.
	await page.evaluate(() => window.scrollTo(0, 1500));
	await expect(page.getByRole('combobox', { name: 'Sort by' })).toBeInViewport({ ratio: 1 });
	await nav.getByRole('link', { name: 'Cloud' }).click();
	await expect(page).toHaveURL(/\/cloud-status$/);

	// The rest is behind "More", which is marked on those pages.
	await nav.getByRole('button', { name: 'More', exact: true }).click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('link', { name: 'Cloud' })).toBeHidden();
	await sheet.getByText('Dark', { exact: true }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await sheet.getByRole('link', { name: 'Statistics' }).click();
	await expect(page).toHaveURL(/\/statistics$/);
	await expect(sheet).toBeHidden();
	await expect(nav.getByRole('button', { name: 'More', exact: true })).toHaveAttribute(
		'aria-current',
		'true'
	);

	// The end of the page is not under the bar.
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	const version = (await page.getByTitle('Version').boundingBox())!;
	expect(version.y + version.height).toBeLessThanOrEqual((await nav.boundingBox())!.y);

	// Signed out, Alerts leads to the sign-in and back.
	await nav.getByRole('link', { name: 'Alerts' }).click();
	await expect(page).toHaveURL(/\/auth\/login\?destination=%2Falerts$/);
});

test('filters set in the phone sheet survive closing it with Back', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const tab = page.getByRole('tab', { name: /Available now/ });
	const all = await tab.innerText();
	await page.getByRole('button', { name: /^Filter/ }).click();
	const sheet = page.getByRole('dialog');
	await expect(sheet).toBeVisible();
	await sheet.getByText('Standard', { exact: false }).first().click();
	await expect(page).toHaveURL(/filter=/);
	await page.goBack();
	await expect(sheet).toBeHidden();
	await expect(tab).not.toHaveText(all);
	await expect(page).toHaveURL(/analyze\?filter=/);
	// What was set in the sheet is one step.
	await page.goBack();
	await expect(page).toHaveURL(/\/analyze$/);
	await expect(tab).toHaveText(all);
});

test('the page stays put while its sidebar scrolls', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	await page.locator('tr.cursor-pointer').first().click();
	const sheet = page.getByRole('dialog');
	await expect(sheet).toBeVisible();
	const before = await page.evaluate(() => window.scrollY);
	const box = (await sheet.boundingBox())!;
	// Over the content, past its end; over the sheet's header; over the page itself.
	for (const [x, y] of [
		[box.x + box.width / 2, box.height / 2],
		[box.x + box.width / 2, 20],
		[40, box.height / 2]
	]) {
		await page.mouse.move(x, y);
		for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 800);
		await page.waitForTimeout(150);
		expect(await page.evaluate(() => window.scrollY)).toBe(before);
	}
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	// Over the list: the filter beside it scrolls on its own first.
	await page.mouse.move(box.x - 40, box.height / 2);
	await page.mouse.wheel(0, 400);
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
});

test('picking an identical server updates the price in view', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	await page.getByText('Group identical').first().click();
	await page
		.locator('tr.cursor-pointer', { hasText: /\+\d+ more/ })
		.first()
		.click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('heading', { level: 3 })).toHaveText([
		/^Identical servers/,
		'Price history',
		'Comparable configurations',
		'Comparable CPUs',
		'Specification'
	]);
	const offer = sheet.locator('tbody tr').nth(1);
	const price = (await offer.locator('td').last().innerText()).trim();
	await offer.getByRole('button').click();
	await expect(sheet.getByText(price, { exact: true }).first()).toBeInViewport();
});

test('a best deal opens its details from anywhere in its row', async ({ page }) => {
	await page.goto('/configurations', { waitUntil: 'networkidle' });
	const winner = page.getByRole('region', { name: '16+ cores' }).getByRole('listitem').first();
	const cpu = await winner.getByRole('button').innerText();
	const box = (await winner.boundingBox())!;
	await winner.click({ position: { x: box.width - 4, y: box.height - 4 } });
	await expect(page.getByRole('dialog').getByRole('heading', { level: 2 })).toContainText(cpu);
});

test('best deals compares by need, and its counts are what the search shows', async ({ page }) => {
	await page.goto('/configurations', { waitUntil: 'networkidle' });
	const memory = page.getByRole('region', { name: '128 GB+ of memory' });
	const standard = memory.getByRole('listitem').filter({ hasText: 'Standard' });
	await expect(standard).toHaveCount(1);
	const product = (await standard.getByText(/^Standard /).innerText()).trim();
	await standard.getByRole('button').click();
	await expect(page.getByRole('dialog')).toContainText(
		product.replace('Standard', 'Standard server')
	);
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toBeHidden();

	await memory.getByRole('button', { name: 'Alert me' }).click();
	await expect(page.getByRole('dialog')).toContainText('a server with 128 GB+ of memory');
	await page.keyboard.press('Escape');

	const all = memory.getByRole('link', { name: /^Show all \d+ in the auction/ });
	const total = (await all.innerText()).match(/\d+/)![0];
	await all.click();
	await expect(
		page.getByRole('tab', { name: `Available now ${total}`, exact: true })
	).toBeVisible();
});

test('the price scale on best deals explains itself', async ({ page }) => {
	await page.goto('/configurations', { waitUntil: 'networkidle' });
	const scale = page.getByRole('button', { name: 'Prices for 128 GB+ of memory' });
	const tip = page.getByRole('tooltip').filter({ hasText: 'Auction now' });
	await expect(tip).toHaveCount(0);
	await scale.hover();
	await expect(tip).toHaveCount(1);
	await expect(tip).toContainText('Usually in the auction');
	await expect(tip).toContainText(/a month cheaper|about the same/);
	await page.mouse.move(0, 0);
	await expect(tip).toHaveCount(0);
	await scale.focus();
	await expect(tip).toHaveCount(1);
});

test('a comparable search shows as many servers as it says', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	await page.locator('tr.cursor-pointer').first().click();
	const all = page.getByRole('dialog').getByRole('link', { name: /^Show all \d+ servers with/ });
	const total = (await all.innerText()).match(/\d+/)![0];
	await all.click();
	await expect(page.getByRole('dialog')).toBeHidden();
	await expect(
		page.getByRole('tab', { name: `Available now ${total}`, exact: true })
	).toBeVisible();
});

test('a group in the filter tree opens by its row, and is picked by its checkbox', async ({
	page
}) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const tree = page.getByRole('tree', { name: 'Locations' }).first();
	const germany = tree.getByRole('treeitem').first();
	const box = germany.getByRole('checkbox', { name: 'Germany' });
	await germany.locator('> div').click();
	await expect(germany).toHaveAttribute('aria-expanded', 'true');
	await expect(box).toBeChecked();
	await box.click();
	await expect(box).not.toBeChecked();
	await expect(germany).toHaveAttribute('aria-expanded', 'true');
});

test('the search opens on servers, and can show only the ones below usual', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	const tab = page.getByRole('tab', { name: /Available now/ });
	await expect(tab).toHaveAttribute('aria-selected', 'true');
	const rows = page.locator('tr.cursor-pointer');
	await expect(rows.first()).toBeInViewport();
	const all = await tab.innerText();
	await page.getByRole('button', { name: /^Show only th/ }).click();
	await expect(tab).not.toHaveText(all);
	await expect(page).toHaveURL(/deals=1/);
	await page.reload({ waitUntil: 'networkidle' });
	await expect(page.getByRole('button', { name: /^Remove Below usual price/ })).toBeVisible();
	await expect(tab).not.toHaveText(all);
	for (const text of await rows.allInnerTexts()) expect(text).toMatch(/90-day low|below usual/);
	await page.getByRole('button', { name: /^Remove Below usual price/ }).click();
	await expect(page.getByRole('button', { name: /^Show only th/ })).toBeVisible();
	await page.getByRole('combobox', { name: 'Sort by' }).selectOption('Closest to 90-day low');
	await expect(page).toHaveURL(/sort=low/);
	await expect(rows.first()).toContainText('90-day low');
});

test('Back from another page restores the search', async ({ page }) => {
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	await page.getByRole('slider', { name: /RAM/ }).first().focus();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	const chip = page.getByRole('main').getByText('≥ 64 GB RAM');
	await expect(chip).toBeVisible();
	await expect(page).toHaveURL(/filter=/);
	await page.getByRole('banner').getByRole('link', { name: 'Cloud', exact: true }).click();
	await expect(page).toHaveURL(/cloud-status/);
	await page.goBack();
	await expect(chip).toBeVisible();
	await expect(page).toHaveURL(/filter=/);
});

test('the price history and statistics show longer ranges', async ({ page }) => {
	// npm run dev seeds 400 days, so the history offers 1 year and All.
	const errors = collectErrors(page);
	await page.goto('/analyze', { waitUntil: 'networkidle' });
	await page.getByRole('tab', { name: 'Price history' }).click();
	await expect(page).toHaveURL(/view=history/);
	const ranges = page.getByRole('radiogroup', { name: 'Price history range' });
	await expect(ranges).toBeVisible();
	const all = page.waitForResponse(
		(r) => r.url().includes('/api/history') && r.url().includes('range=all')
	);
	await ranges.getByText('All', { exact: true }).click();
	expect((await all).status()).toBe(200);

	await page.goto('/statistics?range=1y', { waitUntil: 'networkidle' });
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'The auction over the last year'
	);
	expect(errors).toEqual([]);
});

test('the bars on statistics are as long as their numbers say', async ({ page }) => {
	await page.goto('/statistics');
	const bars = await page
		.getByRole('list', { name: /CPU models/ })
		.getByRole('listitem')
		.evaluateAll((rows) =>
			rows.map((row) => {
				// Name, then bar and number; a row may end with a line after them.
				const [bar, number] = row.children[1].children;
				return {
					width: bar.getBoundingClientRect().width,
					value: Number(number.textContent!.replace(/\D/g, ''))
				};
			})
		);
	expect(bars.length).toBeGreaterThan(2);
	for (const { width, value } of bars)
		expect(Math.abs(width / bars[0].width - value / bars[0].value)).toBeLessThan(0.02);
});

test('the buttons of a server stay in view down its details', async ({ page }) => {
	for (const [width, height] of [
		[1440, 900],
		[390, 844]
	]) {
		await page.setViewportSize({ width, height });
		await page.goto('/analyze', { waitUntil: 'networkidle' });
		await page
			.locator('tr.cursor-pointer, li button.font-medium')
			.locator('visible=true')
			.first()
			.click();
		const sheet = page.getByRole('dialog');
		// Loaded, or what comes above would still push it out of view.
		await expect(sheet.getByRole('heading', { name: 'Comparable CPUs' })).toBeVisible();
		await sheet.getByRole('heading', { name: 'Specification' }).scrollIntoViewIfNeeded();
		await expect(sheet.getByRole('heading', { name: 'Specification' })).toBeInViewport();
		await expect(sheet.getByRole('link', { name: 'Open at Hetzner' })).toBeInViewport({ ratio: 1 });
		await expect(sheet.getByRole('button', { name: 'Alert me' })).toBeInViewport({ ratio: 1 });
	}
});

test('each server shows its price over 90 days, and the list still fits', async ({ page }) => {
	for (const width of [1280, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/analyze', { waitUntil: 'networkidle' });
		const table = page.getByRole('table').first();
		await expect(table.getByRole('columnheader', { name: /90 days/ })).toBeVisible();
		await expect(table.getByRole('img', { name: /^Price over 90 days/ }).first()).toBeVisible();
		// Its explanation reads as text, not as the column heading it sits in.
		await table.getByRole('button', { name: 'About the price lines' }).click();
		const tip = page.getByRole('tooltip').filter({ hasText: 'usually costs' });
		await expect(tip).toBeVisible();
		await expect(tip).toHaveCSS('text-transform', 'none');
		await expect(tip).toHaveCSS('white-space', 'normal');
		await page.keyboard.press('Escape');
		expect(
			await table.evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)
		).toBeLessThanOrEqual(0);
	}
});

/** Signs in as somebody new, with the code from the local database: no mail is sent there. */
async function signIn(page: Page) {
	const email = `smoke-${crypto.randomUUID()}@example.com`;
	await page.goto('/auth/login', { waitUntil: 'networkidle' });
	await page.locator('input[name=email]').first().fill(email);
	await page.locator('input[name=tosagree]').first().check();
	await page.locator('input[name=cookieconsent]').first().check();
	await page.locator('form:has(input[name=tosagree]) button[type=submit]').first().click();
	await page.locator('input[name=code]').waitFor();
	const code = globSync('.wrangler/state/v3/d1/**/*.sqlite')
		.map((file) => {
			const db = new DatabaseSync(file, { readOnly: true });
			try {
				const row = db
					.prepare('SELECT value FROM verification WHERE identifier LIKE ? ORDER BY rowid DESC')
					.get(`%${email}`);
				return /^\d{6}/.exec(String(row?.value))?.[0];
			} catch {
				return undefined; // Another of the files, without that table.
			} finally {
				db.close();
			}
		})
		.find(Boolean);
	await page.locator('input[name=code]').fill(code!);
	await page.keyboard.press('Enter');
	await page.waitForURL((url) => !url.pathname.startsWith('/auth/login'));
}

test('a new alert offers this browser, and Settings lists it until signing out', async ({
	page
}) => {
	const errors = collectErrors(page);
	// Test browsers have no push service, and the headless one denies notifications even when
	// they are granted: this stands in for the permission and the subscription.
	await page.addInitScript(() => {
		Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
		Notification.requestPermission = async () => 'granted';
		const subscription = {
			endpoint: `https://push.invalid/${crypto.randomUUID()}`,
			options: { applicationServerKey: null },
			keys: {
				p256dh:
					'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
				auth: 'BTBZMqHH6r4Tts7J_aSIgg'
			},
			unsubscribe: async () => true
		};
		subscription.endpoint = localStorage.getItem('stub-endpoint') ?? subscription.endpoint;
		const as = () => subscription as unknown as PushSubscription;
		PushManager.prototype.getSubscription = async () =>
			localStorage.getItem('stub-endpoint') ? as() : null;
		PushManager.prototype.subscribe = async () => {
			localStorage.setItem('stub-endpoint', subscription.endpoint);
			return as();
		};
	});
	await signIn(page);

	await page.goto('/analyze', { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Alert me' }).click();
	const dialog = page.getByRole('dialog', { name: 'Create price alert' });
	await dialog.getByLabel('Name').fill('Smoke');
	await dialog.getByLabel('Target price per month').fill('31');
	await expect(dialog.getByLabel('Browser')).not.toBeChecked();
	await dialog.getByRole('button', { name: 'Create alert' }).click();
	// Taken on the page that already lists the alert, which must then show it.
	await expect(page.getByRole('group', { name: /in this browser as well/ })).toBeFocused();
	await page.locator('header a[href="/alerts"]:visible').first().click();
	await page.waitForURL('**/alerts');
	await page.getByRole('button', { name: 'Notify this browser' }).click();
	await expect(page.getByText('This browser notifies you about the new alert.')).toBeVisible();
	await expect(page.getByText('Email, Browser')).toBeVisible();

	await page.goto('/settings', { waitUntil: 'networkidle' });
	await expect(page.getByText('This browser', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page.getByRole('heading', { name: 'You’re signed out.' })).toBeVisible();

	await signIn(page);
	await page.goto('/settings', { waitUntil: 'networkidle' });
	await expect(page.getByRole('button', { name: 'Notify this browser' })).toBeVisible();
	expect(errors).toEqual([]);
});
