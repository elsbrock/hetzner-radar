import { env } from 'cloudflare:workers';
import { HISTORY_VERSION } from '@server-radar/core';
import { error, json } from '@sveltejs/kit';
import { getHistory } from '#lib/server/data.ts';
import { DATASET_TERMS } from '#lib/dataset.ts';
import type { RequestHandler } from './$types';

/**
 * The 90-day history as an open dataset: every server seen, auction and
 * standard, with its lowest net monthly price per UTC day. `points` holds
 * three parallel arrays; entry i says listing `listings[points.listing[i]]`
 * cost `points.price[i]` EUR (net of VAT, without IPv4) on `days[points.day[i]]`.
 * It replaces the SQL console and the sb.duckdb download.
 */
export const GET: RequestHandler = async () => {
	const { history } = await getHistory(env.DATA);
	if (!history) error(503, 'The history is not available right now.');

	return json(
		{
			description:
				'Hetzner server auction and standard catalogue, last 90 days. Prices are monthly, EUR, net of VAT and without the IPv4 address. points: parallel arrays; entry i means listings[points.listing[i]] cost points.price[i] on days[points.day[i]]. Independent project, not affiliated with Hetzner.',
			source: 'https://radar.iodev.org/statistics',
			terms: DATASET_TERMS,
			...history,
			version: HISTORY_VERSION
		},
		{
			headers: {
				// The engine rebuilds the history at most hourly.
				'cache-control': 'public, max-age=900, s-maxage=3600',
				// A download, not a page; and no CORS header, so other sites
				// cannot load it from the browser.
				'content-disposition': 'attachment; filename="server-radar-history.json"'
			}
		}
	);
};
