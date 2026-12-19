import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { usualPrices } from '#lib/deals.ts';
import { getHistory } from '#lib/server/data.ts';
import type { RequestHandler } from './$types';

/**
 * What the cheapest auction server for each need on Best deals usually costs:
 * `{ needs: { [need]: net EUR } }`. Apart from the page, which does not wait
 * for the 90-day history.
 */
export const GET: RequestHandler = async ({ setHeaders }) => {
	const { history } = await getHistory(env.DATA);
	if (!history) return json({ needs: {} });
	setHeaders({ 'cache-control': 'public, max-age=300' });
	return json({ needs: usualPrices(history) });
};
