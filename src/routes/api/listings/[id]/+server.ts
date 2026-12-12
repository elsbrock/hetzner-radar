import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { listingPrices } from '@server-radar/core';
import { getHistory, getSnapshot } from '#lib/server/data.ts';
import { viewFromQuery } from '#lib/view.ts';
import type { RequestHandler } from './$types';

/**
 * One listing: its current record if still offered (else its last
 * observation) and its lowest price per day it was seen.
 */
export const GET: RequestHandler = async ({ params, url, setHeaders }) => {
	const id = Number(params.id);
	if (!Number.isSafeInteger(id) || id <= 0) error(400, 'Invalid listing id');

	const [{ snapshot }, { history }] = await Promise.all([
		getSnapshot(env?.DATA),
		getHistory(env?.DATA)
	]);
	const current = snapshot?.listings.find((l) => l.id === id) ?? null;
	const last = current ?? history?.listings.find((l) => l.id === id) ?? null;
	if (!last) error(404, 'Listing not found');

	setHeaders({ 'cache-control': 'public, max-age=120' });
	return json({
		listing: last,
		available: current !== null,
		prices: history ? listingPrices(history, id, viewFromQuery(url.searchParams)) : []
	});
};
