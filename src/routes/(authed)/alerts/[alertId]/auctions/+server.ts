import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import type { Listing } from '@server-radar/core';
import { getHistory, getSnapshot } from '#lib/server/data.ts';
import type { RequestHandler } from './$types';

/**
 * The servers one firing of a price alert matched, for `/alerts?view=<id>` (the
 * link in alert emails; the id is the firing's). Matches come from D1; their details from the current
 * snapshot when still offered, else from the 90-day history.
 */

type HistoryRow = {
	id: string;
	name: string;
	filter: string;
	price: number;
	vat_rate: number;
	trigger_price: number;
	triggered_at: string;
	includes_ipv4_cost: number | null;
	email_notifications: number;
	discord_notifications: number;
	webhook_notifications: number;
	push_notifications: number;
	/** An active alert has this filter, so it cannot be set up again. */
	watching: number;
};

type MatchRow = { auction_id: number; match_price: number; matched_at: string };

export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) error(401, 'Unauthorized');
	if (!env?.DB) error(500, 'Database binding is not configured');

	const alert = await env.DB.prepare(
		`SELECT h.id, h.name, h.filter, h.price, h.vat_rate, h.trigger_price, h.triggered_at,
			h.includes_ipv4_cost, h.email_notifications, h.discord_notifications, h.webhook_notifications, h.push_notifications,
			EXISTS (SELECT 1 FROM price_alert a WHERE a.user_id = h.user_id AND a.filter = h.filter) AS watching
		 FROM price_alert_history h WHERE h.id = ? AND h.user_id = ?`
	)
		.bind(params.alertId, locals.user.id)
		.first<HistoryRow>();
	if (!alert) error(404, 'Alert not found');

	const [{ results }, { snapshot }, { history }] = await Promise.all([
		env.DB.prepare(
			`SELECT auction_id, match_price, matched_at FROM alert_auction_matches
			 WHERE alert_history_id = ? ORDER BY match_price ASC`
		)
			.bind(alert.id)
			.all<MatchRow>(),
		getSnapshot(env.DATA),
		getHistory(env.DATA)
	]);

	const current = new Map<number, Listing>(snapshot?.listings.map((l) => [l.id, l]) ?? []);
	const past = new Map<number, Listing>(history?.listings.map((l) => [l.id, l]) ?? []);

	return json({
		alert,
		matches: results.map((m) => ({
			id: m.auction_id,
			/** Net price when matched. */
			price: m.match_price,
			matched_at: m.matched_at,
			available: current.has(m.auction_id),
			listing: current.get(m.auction_id) ?? past.get(m.auction_id) ?? null
		}))
	});
};
