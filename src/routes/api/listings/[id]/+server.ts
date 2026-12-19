import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { dailyPrices, listingPrices, monthlyPrice } from '@server-radar/core';
import { comparableTo } from '#lib/comparable.ts';
import { configKey } from '#lib/listings.ts';
import { getHistory, getSnapshot } from '#lib/server/data.ts';
import { viewFromQuery } from '#lib/view.ts';
import type { RequestHandler } from './$types';

/**
 * One listing: its current record if still offered (else its last
 * observation), its lowest price per day it was seen, and the lowest price per
 * day of its configuration. Most servers sell within days, so the
 * configuration is what has a history. `comparable` is what else is listed
 * that could do its job. `state` tells a missing history from an empty one.
 */
export const GET: RequestHandler = async ({ params, url, setHeaders }) => {
	const id = Number(params.id);
	if (!Number.isSafeInteger(id) || id <= 0) error(400, 'Invalid listing id');

	const [{ snapshot }, { history, state }] = await Promise.all([
		getSnapshot(env?.DATA),
		getHistory(env?.DATA)
	]);
	const current = snapshot?.listings.find((l) => l.id === id) ?? null;
	const last = current ?? history?.listings.find((l) => l.id === id) ?? null;
	if (!last) error(404, 'Listing not found');

	const view = viewFromQuery(url.searchParams);
	const key = configKey(last);
	setHeaders({ 'cache-control': 'public, max-age=120' });
	return json({
		listing: last,
		available: current !== null,
		state,
		comparable: snapshot
			? comparableTo(last, snapshot.listings, (l) => monthlyPrice(l, view))
			: null,
		prices: history ? listingPrices(history, id, view) : [],
		configuration: history
			? dailyPrices(history, (l) => configKey(l) === key, view).map((d) => ({
					day: d.day,
					price: d.min
				}))
			: []
	});
};
