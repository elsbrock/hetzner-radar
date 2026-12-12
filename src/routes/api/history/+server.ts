import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import {
	createDefaultFilter,
	dailyPrices,
	matchesFilter,
	parseHistoryRange,
	type DailyPrice,
	type Listing
} from '@server-radar/core';
import { decodeFilterString } from '#lib/filter.ts';
import { getHistoryRange } from '#lib/server/data.ts';
import { viewFromQuery } from '#lib/view.ts';
import type { RequestHandler } from './$types';

/**
 * Lowest and median price per day for the listings a filter matches:
 * `?filter=<lz-string>&vat=19&ipv4=1&range=90d|1y|all`. `range` says which
 * range was served (90 days when the one asked for is not available) and
 * `ranges` which ones are worth offering.
 */
export const GET: RequestHandler = async ({ url, setHeaders }) => {
	const encoded = url.searchParams.get('filter');
	const filter = encoded ? decodeFilterString(encoded) : createDefaultFilter();
	if (!filter) return json({ error: 'invalid filter' }, { status: 400 });

	const read = await getHistoryRange(env.DATA, parseHistoryRange(url.searchParams.get('range')));
	const { state, range, ranges, generated_at } = read;
	if (!generated_at) return json({ state, range, ranges, days: [] });

	// A day belongs to one part, so each part's days are complete on their own.
	const include = (l: Listing) => matchesFilter(filter, l);
	const view = viewFromQuery(url.searchParams);
	const days: DailyPrice[] = [];
	for await (const part of read.parts()) days.push(...dailyPrices(part, include, view));

	setHeaders({ 'cache-control': 'public, max-age=300' });
	return json({
		state,
		range,
		ranges,
		generated_at,
		reconstructed_through: read.reconstructed_through,
		days
	});
};
