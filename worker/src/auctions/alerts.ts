/**
 * Price alerts: select the alerts a snapshot satisfies, record the firing, notify.
 * A one-shot alert closes when it fires; one that keeps watching stays.
 */

import {
	ALERT_EMAILS_PER_DAY,
	hetznerUrl,
	matchesFilter,
	meetsTarget,
	monthlyPrice,
	parseFilter,
	type Listing,
	type PriceView,
	type ServerFilter,
} from '@server-radar/core';
import type { Env } from '../env';
import { hasBrowser, loadBrowsers, pushMessage, pushOutcome } from '../notify/browsers';
import { dispatch, type Deliverers } from '../notify/dispatch';
import type { PushTarget } from '../notify/push';
import type { MatchedServer, Notification } from '../notify/types';

/** One `price_alert` row joined with its user. Booleans arrive as 0/1 from D1. */
export interface AlertRow {
	id: number;
	name: string;
	filter: string;
	price: number;
	vat_rate: number;
	includes_ipv4_cost: number;
	user_id: string;
	email_notifications: number;
	discord_notifications: number;
	webhook_notifications: number;
	push_notifications: number;
	/** The user has a browser that takes notifications. */
	has_browser: number;
	created_at: string;
	keep_until: string | null;
	/** `keep_until` lies ahead: the alert stays after firing. */
	keeps_watching: number;
	email: string | null;
	discord_webhook_url: string | null;
	webhook_url: string | null;
}

export interface TriggeredAlert {
	alert: AlertRow;
	filter: ServerFilter;
	matches: Listing[];
	lowest: Listing;
	triggerPrice: number;
}

/** A triggered alert that may send. */
export interface DueAlert extends TriggeredAlert {
	/** Emails it may still send today, this one included. */
	emailsLeft: number;
}

export interface AlertSummary {
	triggered: number;
	fired: number;
	failed: number;
}

function viewOf(alert: AlertRow): PriceView {
	return { vatRate: alert.vat_rate, includeIpv4: Boolean(alert.includes_ipv4_cost) };
}

/**
 * Pure. An alert fires on the listings that match its filter and meet its target.
 *
 * Price is compared as the alert sees it: VAT, and the listing's own IPv4 price
 * when the alert includes it. v1 charged a fixed €1.19 for IPv4 here; each
 * listing now carries its live `ipv4_price`, which `meetsTarget` and
 * `monthlyPrice` use.
 *
 * Listings in `announced` (by alert id) are left out: an alert never announces
 * one twice.
 */
export function selectTriggered(
	alerts: AlertRow[],
	listings: Listing[],
	announced: ReadonlyMap<number, ReadonlySet<number>> = new Map(),
): TriggeredAlert[] {
	const triggered: TriggeredAlert[] = [];
	const select = (alert: AlertRow) => {
		const filter = parseFilter(alert.filter);
		if (!filter) {
			console.warn(`[alerts] alert ${alert.id} has an unreadable filter; skipped`);
			return;
		}
		const old = announced.get(alert.id);
		const matches = listings.filter((l) => matchesFilter(filter, l) && meetsTarget(alert, l) && !old?.has(l.id));
		if (matches.length === 0) return;

		const view = viewOf(alert);
		const lowest = matches.reduce((best, l) => (monthlyPrice(l, view) < monthlyPrice(best, view) ? l : best));
		triggered.push({ alert, filter, matches, lowest, triggerPrice: monthlyPrice(lowest, view) });
	};
	for (const alert of alerts) {
		// All users' alerts share this loop: one that fails must not stop the others.
		try {
			select(alert);
		} catch (error) {
			console.error(`[alerts] alert ${alert.id} could not be matched; skipped`, error);
		}
	}
	return triggered;
}

export async function loadAlerts(db: D1Database): Promise<AlertRow[]> {
	const { results } = await db
		.prepare(
			`SELECT pa.id, pa.name, pa.filter, pa.price, pa.vat_rate, pa.includes_ipv4_cost, pa.user_id,
				pa.email_notifications, pa.discord_notifications, pa.webhook_notifications, pa.push_notifications, pa.created_at,
				pa.keep_until, (pa.keep_until IS NOT NULL AND pa.keep_until > current_timestamp) AS keeps_watching,
				u.email, u.discord_webhook_url, u.webhook_url, ${hasBrowser('u.id')} AS has_browser
			FROM price_alert pa
			INNER JOIN user u ON pa.user_id = u.id`,
		)
		.all<AlertRow>();
	return results;
}

function hasInstantChannel(alert: AlertRow): boolean {
	return Boolean((alert.discord_notifications && alert.discord_webhook_url) || (alert.webhook_notifications && alert.webhook_url));
}

/**
 * Push alone lets an alert fire without an email left only while it keeps
 * watching: such a firing can be undone when no browser was reached. One that
 * closes could not be, and waits for the next day.
 */
function firesByPushAlone(alert: AlertRow): boolean {
	return Boolean(alert.push_notifications && alert.has_browser && alert.keeps_watching);
}

/** The email is on, or stands in when push reaches nobody. */
function mayEmail(t: DueAlert): boolean {
	return Boolean((t.alert.email_notifications || t.alert.push_notifications) && t.alert.email) && t.emailsLeft > 0;
}

interface Stored {
	emailToken: string | null;
	pushId: string | null;
}

function notificationFor(t: DueAlert, firingId: number, stored: Stored, browsers: PushTarget[]): Notification {
	const { alert } = t;
	return {
		kind: 'price-alert',
		...stored,
		recipient: {
			email: alert.email,
			discordWebhookUrl: alert.discord_webhook_url,
			webhookUrl: alert.webhook_url,
			browsers,
		},
		channels: {
			email: Boolean(alert.email_notifications) && t.emailsLeft > 0,
			discord: Boolean(alert.discord_notifications),
			webhook: Boolean(alert.webhook_notifications),
			push: Boolean(alert.push_notifications),
			emailIfUnreached: Boolean(alert.push_notifications && !alert.email_notifications) && t.emailsLeft > 0,
		},
		alert: {
			alertId: alert.id,
			firingId,
			alertName: alert.name,
			targetPrice: alert.price,
			vatRate: alert.vat_rate,
			includesIpv4: Boolean(alert.includes_ipv4_cost),
			triggerPrice: t.triggerPrice,
			lowestAuctionPrice: t.lowest.price,
			matches: t.matches.map((l) => ({ id: l.id, price: l.price, seen: l.seen })),
			servers: matchedServers(t.matches, viewOf(alert)),
			keepUntil: alert.keeps_watching ? alert.keep_until : null,
			lastEmailToday: t.emailsLeft === 1,
		},
	};
}

/** "1 TB", "512 GB", as the site writes drive sizes. */
function formatSize(gb: number): string {
	if (gb < 1000) return `${gb} GB`;
	const tb = gb / 1000;
	return `${Number.isInteger(tb) ? tb : Number(tb.toFixed(2))} TB`;
}

/** "2 × 512 GB" for equal drives, "512 GB + 1 TB" otherwise. */
function formatDrives(sizes: number[]): string {
	if (sizes.every((s) => s === sizes[0])) {
		return sizes.length === 1 ? formatSize(sizes[0]) : `${sizes.length} × ${formatSize(sizes[0])}`;
	}
	return sizes.map(formatSize).join(' + ');
}

/** "Intel Core i7-6700 · 64 GB · 2 × 512 GB NVMe · FSN1-DC14" */
export function specLine(l: Listing): string {
	const parts = [l.cpu_count > 1 ? `${l.cpu_count} × ${l.cpu}` : l.cpu, `${l.ram_size} GB${l.is_ecc ? ' ECC' : ''}`];
	if (l.nvme_drives.length) parts.push(`${formatDrives(l.nvme_drives)} NVMe`);
	if (l.sata_drives.length) parts.push(`${formatDrives(l.sata_drives)} SATA`);
	if (l.hdd_drives.length) parts.push(`${formatDrives(l.hdd_drives)} HDD`);
	parts.push(l.datacenter);
	return parts.join(' · ');
}

function matchedServers(listings: Listing[], view: PriceView): MatchedServer[] {
	return listings
		.map((l) => ({ id: l.id, price: monthlyPrice(l, view), spec: specLine(l), url: hetznerUrl(l, 'alert email') }))
		.sort((a, b) => a.price - b.price);
}

/**
 * Firings number from above this. Until migration 0019 a firing took the id of
 * its alert, so ids in the alerts' range could be mistaken for one: by the MCP
 * tool that deletes alerts, or by an engine rolled back to before it.
 */
const FIRING_IDS_FROM = 1_000_000;

/**
 * Records the firing and its matches and closes a one-shot alert, in one batch.
 * Returns the id of the history row.
 */
async function record(db: D1Database, t: TriggeredAlert): Promise<number> {
	const { alert } = t;
	const [firing] = await db.batch<{ id: number }>([
		db
			.prepare(
				`INSERT INTO price_alert_history (id, alert_id, name, filter, price, vat_rate, includes_ipv4_cost, trigger_price, user_id, created_at, triggered_at, email_notifications, discord_notifications, webhook_notifications, push_notifications)
				VALUES ((SELECT MAX(COALESCE(MAX(id), 0), ?) + 1 FROM price_alert_history), ?, ?, ?, ?, ?, ?, ?, ?, ?, current_timestamp, ?, ?, ?, ?)
				RETURNING id`,
			)
			.bind(
				FIRING_IDS_FROM,
				alert.id,
				alert.name,
				alert.filter,
				alert.price,
				alert.vat_rate,
				alert.includes_ipv4_cost ? 1 : 0,
				t.triggerPrice,
				alert.user_id,
				alert.created_at,
				alert.email_notifications ? 1 : 0,
				alert.discord_notifications ? 1 : 0,
				alert.webhook_notifications ? 1 : 0,
				alert.push_notifications ? 1 : 0,
			),
		// The row just inserted is the alert's newest: ids only go up.
		...t.matches.map((l) =>
			db
				.prepare(
					`INSERT OR IGNORE INTO alert_auction_matches (alert_history_id, auction_id, auction_seen_at, match_price)
					VALUES ((SELECT MAX(id) FROM price_alert_history WHERE alert_id = ?), ?, ?, ?)`,
				)
				.bind(alert.id, l.id, l.seen, l.price),
		),
		// Checks again, in case its owner has just asked it to keep watching.
		db.prepare('DELETE FROM price_alert WHERE id = ? AND (keep_until IS NULL OR keep_until <= current_timestamp)').bind(alert.id),
	]);
	return firing.results[0].id;
}

/**
 * Records first, sends second: the other way round, a failed write would send
 * the same message again on every import.
 */
/**
 * Stores the link for the email about a firing, before it is sent. Null when
 * that fails: the email then points at the alerts page, and still goes out.
 */
async function storeEmailLink(db: D1Database, userId: string, firingId: number): Promise<string | null> {
	const token = crypto.randomUUID();
	try {
		await db.prepare('INSERT INTO alert_email_link (token, user_id, price_firing_id) VALUES (?, ?, ?)').bind(token, userId, firingId).run();
		return token;
	} catch (error) {
		console.error(`[alerts] could not store the email link of firing ${firingId}`, error);
		return null;
	}
}

/** Stores the push before it is sent, for its clicks. Null when that fails: clicks then go uncounted. */
async function storePush(db: D1Database, userId: string): Promise<string | null> {
	const id = crypto.randomUUID();
	try {
		await pushMessage(db, id, userId, 'price').run();
		return id;
	} catch (error) {
		console.error('[alerts] could not store a push', error);
		return null;
	}
}

async function fire(db: D1Database, t: DueAlert, browsers: PushTarget[], deliverers: Deliverers, appUrl: string): Promise<void> {
	const { alert } = t;
	const firingId = await record(db, t);
	const stored: Stored = {
		// Only for a message that may go out by email; it does when no Discord or webhook delivers.
		emailToken: mayEmail(t) ? await storeEmailLink(db, alert.user_id, firingId) : null,
		pushId: alert.push_notifications && browsers.length > 0 ? await storePush(db, alert.user_id) : null,
	};
	const results = await dispatch(notificationFor(t, firingId, stored, browsers), deliverers, appUrl);

	const after = pushOutcome(db, stored.pushId, results);
	if (results.some((r) => r.channel === 'email' && r.success)) {
		after.push(db.prepare('UPDATE price_alert_history SET emailed = 1 WHERE id = ?').bind(firingId));
	}
	// Nobody heard, and there was no email left to send: as if it had not fired, so
	// its servers are announced once somebody can.
	const pushedInVain = t.emailsLeft === 0 && !hasInstantChannel(alert) && !results.some((r) => r.success);
	if (pushedInVain) {
		after.push(
			db.prepare('DELETE FROM alert_auction_matches WHERE alert_history_id = ?').bind(firingId),
			db.prepare('DELETE FROM price_alert_history WHERE id = ?').bind(firingId),
		);
	}
	if (after.length > 0) await db.batch(after);
}

interface FiredBefore {
	/**
	 * Listing ids each alert has announced, among those asked about. One that
	 * keeps watching also knows what the same alert (owner, filter and price)
	 * announced before it was set up again.
	 */
	announced: Map<number, Set<number>>;
	/** Emails each alert has sent this UTC day. */
	emailsToday: Map<number, number>;
}

async function loadFiredBefore(db: D1Database, triggered: TriggeredAlert[]): Promise<FiredBefore> {
	const alertIds = JSON.stringify(triggered.map((t) => t.alert.id));
	const listingIds = JSON.stringify([...new Set(triggered.flatMap((t) => t.matches.map((l) => l.id)))]);
	const [matches, emails] = await db.batch<{ alert_id: number; n: number }>([
		db
			.prepare(
				`SELECT DISTINCT a.id AS alert_id, m.auction_id AS n
				FROM price_alert a
				INNER JOIN price_alert_history h
					ON h.user_id = a.user_id AND (h.alert_id = a.id OR (a.keep_until IS NOT NULL AND h.filter = a.filter AND h.price = a.price))
				INNER JOIN alert_auction_matches m ON m.alert_history_id = h.id
				WHERE a.id IN (SELECT value FROM json_each(?)) AND m.auction_id IN (SELECT value FROM json_each(?))`,
			)
			.bind(alertIds, listingIds),
		db
			.prepare(
				`SELECT alert_id, COUNT(*) AS n
				FROM price_alert_history
				WHERE alert_id IN (SELECT value FROM json_each(?)) AND emailed = 1 AND triggered_at >= date('now')
				GROUP BY alert_id`,
			)
			.bind(alertIds),
	]);
	const announced = new Map<number, Set<number>>();
	for (const { alert_id, n } of matches.results) {
		announced.set(alert_id, (announced.get(alert_id) ?? new Set()).add(n));
	}
	return { announced, emailsToday: new Map(emails.results.map((r) => [r.alert_id, r.n])) };
}

/**
 * Pure. What is left to announce: drops the listings an alert has announced
 * before, and alerts that could only send an email but have none left today.
 * The latter are not recorded, so the next day still announces what is offered.
 */
export function selectDue(triggered: TriggeredAlert[], listings: Listing[], before: FiredBefore): DueAlert[] {
	const due = selectTriggered(
		triggered.map((t) => t.alert),
		listings,
		before.announced,
	).map((t) => ({
		...t,
		emailsLeft: Math.max(0, ALERT_EMAILS_PER_DAY - (before.emailsToday.get(t.alert.id) ?? 0)),
	}));
	return due.filter((t) => t.emailsLeft > 0 || hasInstantChannel(t.alert) || firesByPushAlone(t.alert));
}

export async function processAlerts(env: Env, listings: Listing[], deliverers: Deliverers): Promise<AlertSummary> {
	const triggered = selectTriggered(await loadAlerts(env.DB), listings);
	if (triggered.length === 0) return { triggered: 0, fired: 0, failed: 0 };
	const due = selectDue(triggered, listings, await loadFiredBefore(env.DB, triggered));

	if (env.ALERTS_MODE === 'dry-run') {
		for (const t of due) {
			console.log(`[alerts] dry-run: alert ${t.alert.id} would fire with ${t.matches.length} matches at €${t.triggerPrice.toFixed(2)}`);
		}
		return { triggered: due.length, fired: 0, failed: 0 };
	}

	const browsers = await loadBrowsers(
		env.DB,
		due.filter((t) => t.alert.push_notifications && t.alert.has_browser).map((t) => t.alert.user_id),
	);
	// Independent: one failing alert must not stop the others.
	const settled = await Promise.allSettled(
		due.map((t) => fire(env.DB, t, browsers.get(t.alert.user_id) ?? [], deliverers, env.MAIN_APP_URL)),
	);
	let failed = 0;
	settled.forEach((result, i) => {
		if (result.status === 'rejected') {
			failed++;
			console.error(`[alerts] alert ${due[i].alert.id} failed`, result.reason);
		}
	});
	return { triggered: due.length, fired: due.length - failed, failed };
}
