import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import type { Listing } from '@server-radar/core';
import { getHistory, getSnapshot } from '#lib/server/data.ts';
import type { RequestHandler } from './$types';

/**
 * The servers a fired price alert matched, for `/alerts?view=<id>` (the link
 * in alert emails). Matches come from D1; their details from the current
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
};

type MatchRow = { auction_id: number; match_price: number; matched_at: string };

export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.user) error(401, 'Unauthorized');
	if (!env?.DB) error(500, 'Database binding is not configured');

	const alert = await env.DB.prepare(
		`SELECT id, name, filter, price, vat_rate, trigger_price, triggered_at
		 FROM price_alert_history WHERE id = ? AND user_id = ?`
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
