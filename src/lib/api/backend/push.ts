/**
 * The browsers a user gets notifications in (`push_subscription`) and the
 * clicks on what was sent there. The engine sends; see `worker/src/notify`.
 */

import type { BrowserSubscription } from '@server-radar/core';
import { ToolError } from '#lib/server/mcp/error.ts';
import { validateWebhookUrl } from './user.ts';

export const MAX_BROWSERS = 10;

export interface Browser {
	/** Its address at the push service, by which a browser recognises itself. */
	endpoint: string;
	/** "Firefox on Linux" */
	label: string;
	created_at: string;
}

/** Which alert to turn browser notifications on for. */
export interface AlertRef {
	kind: 'price' | 'cloud';
	id: string;
}

/** The number of bytes a base64url text stands for; -1 when it is none. */
function byteLength(text: unknown): number {
	if (typeof text !== 'string' || !/^[\w-]+$/.test(text)) return -1;
	return Math.floor((text.length * 3) / 4);
}

/** Reads what `PushSubscription.toJSON()` gives; null when it is not one we could send to. */
export function parseSubscription(value: unknown): BrowserSubscription | null {
	const raw = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
	const { endpoint, keys } = raw ?? {};
	if (typeof endpoint !== 'string' || endpoint.length > 2000) return null;
	// The engine posts there, so the rules for webhooks apply.
	if (!validateWebhookUrl(endpoint)) return null;
	if (byteLength(keys?.p256dh) !== 65 || byteLength(keys?.auth) !== 16) return null;
	return { endpoint, p256dh: keys!.p256dh as string, auth: keys!.auth as string };
}

/** "Firefox on Linux", to tell the browsers in Settings apart. */
export function browserLabel(userAgent: string | null): string {
	const ua = userAgent ?? '';
	const first = (names: Array<[RegExp, string]>) => names.find(([re]) => re.test(ua))?.[1];
	const browser = first([
		[/Edg/, 'Edge'],
		[/OPR|Opera/, 'Opera'],
		[/SamsungBrowser/, 'Samsung Internet'],
		[/Firefox|FxiOS/, 'Firefox'],
		[/Chrome|CriOS/, 'Chrome'],
		[/Safari/, 'Safari']
	]);
	const system = first([
		[/iPhone/, 'iPhone'],
		[/iPad/, 'iPad'],
		[/Android/, 'Android'],
		[/Windows/, 'Windows'],
		[/Macintosh/, 'Mac'],
		[/Linux|X11/, 'Linux']
	]);
	return `${browser ?? 'Browser'}${system ? ` on ${system}` : ''}`;
}

export async function listBrowsers(db: DB, userId: string): Promise<Browser[]> {
	const { results } = await db
		.prepare(
			'SELECT endpoint, label, created_at FROM push_subscription WHERE user_id = ? ORDER BY created_at, endpoint'
		)
		.bind(userId)
		.all<Browser>();
	return results;
}

/** For alerts made elsewhere, over MCP: push needs a browser that was set up on the site. */
export async function requireBrowser(db: DB, userId: string): Promise<void> {
	if ((await listBrowsers(db, userId)).length > 0) return;
	throw new ToolError(
		'No browser is set up for notifications. The user can set one up at https://radar.iodev.org/settings, in the browser that should show them.'
	);
}

export async function findBrowser(
	db: DB,
	userId: string,
	endpoint: string
): Promise<BrowserSubscription | null> {
	return db
		.prepare(
			'SELECT endpoint, p256dh, auth FROM push_subscription WHERE endpoint = ? AND user_id = ?'
		)
		.bind(endpoint, userId)
		.first<BrowserSubscription>();
}

/**
 * Adds a browser, or takes it over: a browser has one subscription, so whoever
 * signed in last and asked for notifications gets them. False when the user has
 * the most there can be.
 */
export async function saveBrowser(
	db: DB,
	owner: { userId: string; sessionId: string },
	browser: BrowserSubscription,
	label: string
): Promise<boolean> {
	const others = await db
		.prepare('SELECT COUNT(*) AS count FROM push_subscription WHERE user_id = ? AND endpoint <> ?')
		.bind(owner.userId, browser.endpoint)
		.first<{ count: number }>();
	if ((others?.count ?? 0) >= MAX_BROWSERS) return false;
	await db
		.prepare(
			`INSERT INTO push_subscription (endpoint, user_id, p256dh, auth, session_id, label)
			VALUES (?, ?, ?, ?, ?, ?)
			ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh,
				auth = excluded.auth, session_id = excluded.session_id, label = excluded.label,
				gone_at = NULL`
		)
		.bind(browser.endpoint, owner.userId, browser.p256dh, browser.auth, owner.sessionId, label)
		.run();
	return true;
}

export async function removeBrowser(db: DB, userId: string, endpoint: string): Promise<void> {
	await db
		.prepare('DELETE FROM push_subscription WHERE endpoint = ? AND user_id = ?')
		.bind(endpoint, userId)
		.run();
}

/** Ties a browser to the current sign-in, after an earlier one expired: signing out then removes it. */
export async function claimBrowser(
	db: DB,
	owner: { userId: string; sessionId: string },
	endpoint: string
): Promise<void> {
	await db
		.prepare(
			'UPDATE push_subscription SET session_id = ? WHERE endpoint = ? AND user_id = ? AND session_id IS NOT ?'
		)
		.bind(owner.sessionId, endpoint, owner.userId, owner.sessionId)
		.run();
}

/** On signing out: whoever uses the browser next must not see this user's alerts. */
export async function removeSessionBrowsers(db: DB, sessionId: string): Promise<void> {
	await db.prepare('DELETE FROM push_subscription WHERE session_id = ?').bind(sessionId).run();
}

/** The push service gave a browser a new address. Knowing the old one is the proof: only the browser does. */
export async function renewBrowser(
	db: DB,
	oldEndpoint: string,
	browser: BrowserSubscription
): Promise<void> {
	await db
		.prepare(
			'UPDATE OR REPLACE push_subscription SET endpoint = ?, p256dh = ?, auth = ? WHERE endpoint = ?'
		)
		.bind(browser.endpoint, browser.p256dh, browser.auth, oldEndpoint)
		.run();
}

export async function turnOnPush(db: DB, userId: string, alerts: AlertRef[]): Promise<void> {
	for (const { kind, id } of alerts) {
		const table = kind === 'price' ? 'price_alert' : 'cloud_availability_alert';
		await db
			.prepare(`UPDATE ${table} SET push_notifications = 1 WHERE id = ? AND user_id = ?`)
			.bind(id, userId)
			.run();
	}
}

/** The first click on a notification counts. Its id is the proof: only the browsers it went to know it. */
export async function recordClick(db: DB, id: string): Promise<void> {
	await db
		.prepare(
			'UPDATE push_message SET clicked_at = current_timestamp WHERE id = ? AND clicked_at IS NULL'
		)
		.bind(id)
		.run();
}
