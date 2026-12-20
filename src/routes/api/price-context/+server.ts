import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import { slugifyCpu, type Listing } from '@server-radar/core';
import { configKey } from '#lib/listings.ts';
import { priceContexts } from '#lib/price-context.ts';
import { getHistory, getSnapshot } from '#lib/server/data.ts';
import type { RequestHandler } from './$types';

/**
 * What each auction machine listed right now usually costs, from the 90-day
 * history: `{ configs: { [configKey]: { usual, low, days, daily } } }`,
 * net EUR. With `?by=cpu`, the cheapest server of each CPU model listed right
 * now instead, keyed by its slug.
 * Machines with too little history are left out; with no history, `configs`
 * is empty and the search shows no comparison.
 */
export const GET: RequestHandler = async ({ url, setHeaders }) => {
	const kv = env.DATA;
	const [{ snapshot }, { history }] = await Promise.all([getSnapshot(kv), getHistory(kv)]);
	if (!snapshot || !history) return json({ configs: {} });

	setHeaders({ 'cache-control': 'public, max-age=300' });
	const by: (l: Listing) => string =
		url.searchParams.get('by') === 'cpu' ? (l) => slugifyCpu(l.cpu) : configKey;
	const keys = new Set(snapshot.listings.map(by));
	return json({ configs: priceContexts(history, keys, by) });
};
