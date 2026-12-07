import { json } from '@sveltejs/kit';
import {
	createDefaultFilter,
	dailyPrices,
	matchesFilter,
	parseHistoryRange
} from '@server-radar/core';
import { decodeFilterString } from '$lib/filter';
import { getHistoryRange } from '$lib/server/data';
import { viewFromQuery } from '$lib/view';
import type { RequestHandler } from './$types';

/**
 * Lowest and median price per day for the listings a filter matches:
 * `?filter=<lz-string>&vat=19&ipv4=1&range=90d|1y|all`. `range` says which
 * range was served (90 days when the one asked for is not available) and
 * `ranges` which ones are worth offering.
 */
export const GET: RequestHandler = async ({ url, platform, setHeaders }) => {
	const encoded = url.searchParams.get('filter');
	const filter = encoded ? decodeFilterString(encoded) : createDefaultFilter();
	if (!filter) return json({ error: 'invalid filter' }, { status: 400 });

	const { history, state, range, ranges } = await getHistoryRange(
		platform?.env?.DATA,
		parseHistoryRange(url.searchParams.get('range'))
	);
	if (!history) return json({ state, range, ranges, days: [] });

	setHeaders({ 'cache-control': 'public, max-age=300' });
	return json({
		state,
		range,
		ranges,
		generated_at: history.generated_at,
		reconstructed_through: history.reconstructed_through ?? null,
		days: dailyPrices(history, (l) => matchesFilter(filter, l), viewFromQuery(url.searchParams))
	});
};
