import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import type { CloudHistoryQuery } from '@server-radar/core';
import type { RequestHandler } from './$types';

/**
 * Cloud availability transitions for a window, optionally narrowed to one
 * server type and/or location: the cloud status page's history heatmap.
 * The engine reads them from Analytics Engine.
 */
export const GET: RequestHandler = async ({ url }) => {
	const start = new Date(url.searchParams.get('startDate') ?? '');
	const end = new Date(url.searchParams.get('endDate') ?? '');
	if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
		return json({ error: 'startDate and endDate must be ISO 8601 dates.' }, { status: 400 });
	}
	if (start >= end) {
		return json({ error: 'startDate must be before endDate.' }, { status: 400 });
	}

	const engine = env.RADAR_WORKER;
	if (!engine) {
		return json({ error: 'Cloud history is unavailable.' }, { status: 503 });
	}

	const query: CloudHistoryQuery = { startDate: start.toISOString(), endDate: end.toISOString() };
	const id = (key: string) => {
		const value = Number.parseInt(url.searchParams.get(key) ?? '', 10);
		return Number.isNaN(value) ? undefined : value;
	};
	query.serverTypeId = id('serverTypeId');
	query.locationId = id('locationId');

	try {
		const result = await engine.getHistoricalAvailability(query);
		return json({ success: true, ...result });
	} catch (error) {
		console.error('[cloud-status/history] engine query failed', error);
		return json({ error: 'Failed to fetch cloud history.' }, { status: 502 });
	}
};
