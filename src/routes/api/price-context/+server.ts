import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { configKey } from '#lib/listings.ts';
import { priceContexts } from '#lib/price-context.ts';
import { getHistory, getSnapshot } from '#lib/server/data.ts';
import type { RequestHandler } from './$types';

/**
 * What each auction machine listed right now usually costs, from the 90-day
 * history: `{ configs: { [configKey]: { usual, low, days, daily } } }`,
 * net EUR.
 * Machines with too little history are left out; with no history, `configs`
 * is empty and the search shows no comparison.
 */
export const GET: RequestHandler = async ({ setHeaders }) => {
	const kv = env.DATA;
	const [{ snapshot }, { history }] = await Promise.all([getSnapshot(kv), getHistory(kv)]);
	if (!snapshot || !history) return json({ configs: {} });

	setHeaders({ 'cache-control': 'public, max-age=300' });
	const keys = new Set(snapshot.listings.map(configKey));
	return json({ configs: priceContexts(history, keys) });
};
