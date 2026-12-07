import { json } from '@sveltejs/kit';
import { createDefaultFilter, dailyPrices, matchesFilter } from '@server-radar/core';
import { decodeFilterString } from '$lib/filter';
import { getHistory } from '$lib/server/data';
import { viewFromQuery } from '$lib/view';
import type { RequestHandler } from './$types';

/**
 * Lowest and median price per day over the last 90 days for the listings a
 * filter matches: `?filter=<lz-string>&vat=19&ipv4=1`.
 */
export const GET: RequestHandler = async ({ url, platform, setHeaders }) => {
	const encoded = url.searchParams.get('filter');
	const filter = encoded ? decodeFilterString(encoded) : createDefaultFilter();
	if (!filter) return json({ error: 'invalid filter' }, { status: 400 });

	const { history, state } = await getHistory(platform?.env?.DATA);
	if (!history) return json({ state, days: [] });

	setHeaders({ 'cache-control': 'public, max-age=300' });
	return json({
		state,
		generated_at: history.generated_at,
		days: dailyPrices(history, (l) => matchesFilter(filter, l), viewFromQuery(url.searchParams))
	});
};
