/**
 * Price alerts: select the alerts a snapshot satisfies, notify, and retire them.
 */

import {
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
import { dispatch, type Deliverers } from '../notify/dispatch';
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
	created_at: string;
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
 */
export function selectTriggered(alerts: AlertRow[], listings: Listing[]): TriggeredAlert[] {
	const triggered: TriggeredAlert[] = [];
	for (const alert of alerts) {
		const filter = parseFilter(alert.filter);
		if (!filter) {
			console.warn(`[alerts] alert ${alert.id} has an unreadable filter; skipped`);
			continue;
		}
		const matches = listings.filter((l) => matchesFilter(filter, l) && meetsTarget(alert, l));
		if (matches.length === 0) continue;

		const view = viewOf(alert);
		const lowest = matches.reduce((best, l) => (monthlyPrice(l, view) < monthlyPrice(best, view) ? l : best));
		triggered.push({ alert, filter, matches, lowest, triggerPrice: monthlyPrice(lowest, view) });
	}
	return triggered;
}

export async function loadAlerts(db: D1Database): Promise<AlertRow[]> {
	const { results } = await db
		.prepare(
			`SELECT pa.id, pa.name, pa.filter, pa.price, pa.vat_rate, pa.includes_ipv4_cost, pa.user_id,
				pa.email_notifications, pa.discord_notifications, pa.webhook_notifications, pa.created_at,
				u.email, u.discord_webhook_url, u.webhook_url
			FROM price_alert pa
			INNER JOIN user u ON pa.user_id = u.id`,
		)
		.all<AlertRow>();
	return results;
}

function notificationFor(t: TriggeredAlert): Notification {
	const { alert } = t;
	return {
		kind: 'price-alert',
		recipient: {
			email: alert.email,
			discordWebhookUrl: alert.discord_webhook_url,
			webhookUrl: alert.webhook_url,
		},
		channels: {
			email: Boolean(alert.email_notifications),
			discord: Boolean(alert.discord_notifications),
			webhook: Boolean(alert.webhook_notifications),
		},
		alert: {
			alertId: alert.id,
			alertName: alert.name,
			targetPrice: alert.price,
			vatRate: alert.vat_rate,
			includesIpv4: Boolean(alert.includes_ipv4_cost),
			triggerPrice: t.triggerPrice,
			lowestAuctionPrice: t.lowest.price,
			matches: t.matches.map((l) => ({ id: l.id, price: l.price, seen: l.seen })),
			servers: matchedServers(t.matches, viewOf(alert)),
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

/** Notifies, then records history and matches and deletes the alert, in one batch. */
async function fire(db: D1Database, t: TriggeredAlert, deliverers: Deliverers, appUrl: string): Promise<void> {
	const { alert } = t;
	await dispatch(notificationFor(t), deliverers, appUrl);

	const statements = [
		db
			.prepare(
				`INSERT INTO price_alert_history (id, name, filter, price, vat_rate, trigger_price, user_id, created_at, triggered_at, email_notifications, discord_notifications, webhook_notifications)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, current_timestamp, ?, ?, ?)`,
			)
			.bind(
				alert.id,
				alert.name,
				alert.filter,
				alert.price,
				alert.vat_rate,
				t.triggerPrice,
				alert.user_id,
				alert.created_at,
				alert.email_notifications ? 1 : 0,
				alert.discord_notifications ? 1 : 0,
				alert.webhook_notifications ? 1 : 0,
			),
		...t.matches.map((l) =>
			db
				.prepare(
					'INSERT OR IGNORE INTO alert_auction_matches (alert_history_id, auction_id, auction_seen_at, match_price) VALUES (?, ?, ?, ?)',
				)
				.bind(alert.id, l.id, l.seen, l.price),
		),
		db.prepare('DELETE FROM price_alert WHERE id = ?').bind(alert.id),
	];
	await db.batch(statements);
}

export async function processAlerts(env: Env, listings: Listing[], deliverers: Deliverers): Promise<AlertSummary> {
	const triggered = selectTriggered(await loadAlerts(env.DB), listings);

	if (env.ALERTS_MODE === 'dry-run') {
		for (const t of triggered) {
			console.log(`[alerts] dry-run: alert ${t.alert.id} would fire with ${t.matches.length} matches at €${t.triggerPrice.toFixed(2)}`);
		}
		return { triggered: triggered.length, fired: 0, failed: 0 };
	}

	// Independent: one failing alert must not stop the others.
	const settled = await Promise.allSettled(triggered.map((t) => fire(env.DB, t, deliverers, env.MAIN_APP_URL)));
	let failed = 0;
	settled.forEach((result, i) => {
		if (result.status === 'rejected') {
			failed++;
			console.error(`[alerts] alert ${triggered[i].alert.id} failed`, result.reason);
		}
	});
	return { triggered: triggered.length, fired: triggered.length - failed, failed };
}
