import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { d1, migrated } from '../../../test/d1.ts';
import {
	browserLabel,
	claimBrowser,
	listBrowsers,
	MAX_BROWSERS,
	parseSubscription,
	recordClick,
	removeBrowser,
	removeSessionBrowsers,
	renewBrowser,
	saveBrowser,
	turnOnPush
} from './push.ts';

const P256DH =
	'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
const AUTH = 'BTBZMqHH6r4Tts7J_aSIgg';
const browser = (n: number | string = 1) => ({
	endpoint: `https://push.example.com/${n}`,
	p256dh: P256DH,
	auth: AUTH
});

let sqlite: DatabaseSync;
let db: DB;
const endpoints = async (userId: string) => (await listBrowsers(db, userId)).map((b) => b.endpoint);

beforeEach(() => {
	sqlite = migrated();
	db = d1(sqlite);
	for (const id of ['u1', 'u2']) {
		sqlite.exec(
			`INSERT INTO user (id, email, name, email_verified, created_at, updated_at)
			VALUES ('${id}', '${id}@example.com', 'x', 1, '2026-01-01', '2026-01-01')`
		);
	}
});

describe('parseSubscription', () => {
	const raw = (endpoint: string, keys: unknown = { p256dh: P256DH, auth: AUTH }) =>
		parseSubscription({ endpoint, keys });

	it('reads what a browser gives', () => {
		expect(raw('https://push.example.com/1')).toEqual(browser());
	});

	it('refuses addresses the engine must not post to', () => {
		expect(raw('http://push.example.com/1')).toBeNull();
		expect(raw('https://127.0.0.1/1')).toBeNull();
		expect(raw('not a url')).toBeNull();
	});

	it('refuses missing or malformed keys', () => {
		expect(raw('https://push.example.com/1', null)).toBeNull();
		expect(raw('https://push.example.com/1', { p256dh: 'AAAA', auth: AUTH })).toBeNull();
		expect(raw('https://push.example.com/1', { p256dh: P256DH, auth: '!' })).toBeNull();
		expect(parseSubscription(null)).toBeNull();
	});
});

it('names browsers', () => {
	expect(browserLabel('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Firefox/140.0')).toBe(
		'Firefox on Linux'
	);
	expect(
		browserLabel(
			'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0'
		)
	).toBe('Edge on Windows');
	expect(browserLabel(null)).toBe('Browser');
});

describe('a browser', () => {
	const u1 = { userId: 'u1', sessionId: 's1' };

	it('goes to whoever turned it on last', async () => {
		await saveBrowser(db, u1, browser(), 'Firefox');
		await saveBrowser(db, { userId: 'u2', sessionId: 's2' }, browser(), 'Firefox');
		expect(await endpoints('u1')).toEqual([]);
		expect(await endpoints('u2')).toEqual([browser().endpoint]);
	});

	it('is refused beyond the most there can be, but can be saved again', async () => {
		for (let i = 0; i < MAX_BROWSERS; i++) {
			expect(await saveBrowser(db, u1, browser(i), 'x')).toBe(true);
		}
		expect(await saveBrowser(db, u1, browser('more'), 'x')).toBe(false);
		expect(await saveBrowser(db, u1, browser(0), 'x')).toBe(true);
		expect(await endpoints('u1')).toHaveLength(MAX_BROWSERS);
	});

	it('is removed by signing out where it was turned on, also after signing in again', async () => {
		await saveBrowser(db, u1, browser(1), 'x');
		await saveBrowser(db, { userId: 'u1', sessionId: 'other' }, browser(2), 'x');
		await claimBrowser(db, { userId: 'u1', sessionId: 's9' }, browser(1).endpoint);
		await removeSessionBrowsers(db, 's1');
		expect(await endpoints('u1')).toHaveLength(2);
		await removeSessionBrowsers(db, 's9');
		expect(await endpoints('u1')).toEqual([browser(2).endpoint]);
	});

	it('cannot be claimed or removed by somebody else', async () => {
		await saveBrowser(db, u1, browser(), 'x');
		await claimBrowser(db, { userId: 'u2', sessionId: 's2' }, browser().endpoint);
		await removeSessionBrowsers(db, 's2');
		await removeBrowser(db, 'u2', browser().endpoint);
		expect(await endpoints('u1')).toHaveLength(1);
	});

	it('keeps its owner under a new address, also when that is known already', async () => {
		await saveBrowser(db, u1, browser('old'), 'x');
		await saveBrowser(db, { userId: 'u2', sessionId: 's2' }, browser('new'), 'x');
		await renewBrowser(db, browser('old').endpoint, browser('new'));
		expect(await endpoints('u1')).toEqual([browser('new').endpoint]);
		expect(await endpoints('u2')).toEqual([]);
	});
});

it('turns push on only for the owner’s own alert', async () => {
	sqlite.exec(
		"INSERT INTO price_alert (id, user_id, name, filter, price, vat_rate) VALUES (1, 'u1', 'x', '{}', 60, 19)"
	);
	const on = () => sqlite.prepare('SELECT push_notifications AS p FROM price_alert').get()!.p;
	await turnOnPush(db, 'u2', [{ kind: 'price', id: '1' }]);
	expect(on()).toBe(0);
	await turnOnPush(db, 'u1', [{ kind: 'price', id: '1' }]);
	expect(on()).toBe(1);
});

it('counts the first click on a notification', async () => {
	sqlite.exec("INSERT INTO push_message (id, user_id, kind) VALUES ('m', 'u1', 'price')");
	const clicked = () => sqlite.prepare('SELECT clicked_at AS c FROM push_message').get()!.c;
	await recordClick(db, 'other');
	expect(clicked()).toBeNull();
	await recordClick(db, 'm');
	expect(clicked()).not.toBeNull();
});
