import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { dailyPrices, listingPrices, monthlyPrice } from '@server-radar/core';
import { comparableTo } from '#lib/comparable.ts';
import { configKey } from '#lib/listings.ts';
import { getHistory, getMonthsOf, getSnapshot } from '#lib/server/data.ts';
import { viewFromQuery } from '#lib/view.ts';
import type { RequestHandler } from './$types';

/**
 * One listing: its current record if still offered (else its last
 * observation), its lowest price per day it was seen, and the lowest price per
 * day of its configuration. Most servers sell within days, so the
 * configuration is what has a history. Prices cover the last 90 days, or for a
 * server gone before them the months it was last listed in. `comparable` is what
 * else is listed that could do its job. `state` tells a missing history from an
 * empty one.
 */
export const GET: RequestHandler = async ({ params, url, setHeaders }) => {
	const id = Number(params.id);
	if (!Number.isSafeInteger(id) || id <= 0) error(400, 'Invalid listing id');

	const [{ snapshot }, { history, state }] = await Promise.all([
		getSnapshot(env?.DATA),
		getHistory(env?.DATA)
	]);
	const current = snapshot?.listings.find((l) => l.id === id) ?? null;
	const recent = current ?? history?.listings.find((l) => l.id === id) ?? null;
	const months = recent ? [] : await getMonthsOf(env?.DATA, id, history?.days[0]);
	const last = recent ?? months?.at(-1)?.listings.find((l) => l.id === id) ?? null;
	if (!last) {
		if (!snapshot || !history || !months) error(503, 'Listings are unavailable right now');
		error(404, 'Listing not found');
	}

	const parts = (recent ? history && [history] : months) ?? [];
	const view = viewFromQuery(url.searchParams);
	const key = configKey(last);
	setHeaders({ 'cache-control': 'public, max-age=120' });
	return json({
		listing: last,
		/** Null while the live listings are unavailable. */
		available: snapshot ? current !== null : null,
		state: months?.length ? 'available' : state,
		comparable: snapshot
			? comparableTo(last, snapshot.listings, (l) => monthlyPrice(l, view))
			: null,
		prices: parts.flatMap((h) => listingPrices(h, id, view)),
		configuration: parts.flatMap((h) =>
			dailyPrices(h, (l) => configKey(l) === key, view).map((d) => ({ day: d.day, price: d.min }))
		)
	});
};
