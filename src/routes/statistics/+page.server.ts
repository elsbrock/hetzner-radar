import { env } from 'cloudflare:workers';
import {
	computeStatisticsOver,
	parseHistoryRange,
	type HistoryRange,
	type Statistics
} from '@server-radar/core';
import { getHistoryRange, getStoredStatistics } from '#lib/server/data.ts';
import type { PageServerLoad } from './$types';

/**
 * Statistics the engine stored this long before the history this isolate has
 * read are still served: they differ by an hour or two of the newest day. The
 * isolate's copy of the months lags up to ten minutes, the stored statistics
 * follow the months by a moment, and a failed computation leaves the last.
 */
const STORED_GRACE_MS = 3 * 60 * 60_000;

// The history changes at most hourly; compute once per range and version per isolate, and
// only once at a time: a long range is read a month at a time, which takes a moment.
const cache = new Map<HistoryRange, { at: string; stats: Promise<Statistics> }>();

export const load: PageServerLoad = async ({ url }) => {
	const requested = parseHistoryRange(url.searchParams.get('range'));
	const read = await getHistoryRange(env.DATA, requested);
	const { state, range, ranges, generated_at } = read;
	if (!generated_at) {
		return { stats: null, state, generatedAt: null, range, ranges };
	}
	const stored = await getStoredStatistics(env.DATA, range);
	if (stored && Date.parse(stored.generated_at) >= Date.parse(generated_at) - STORED_GRACE_MS) {
		return { stats: stored.stats, state, generatedAt: stored.generated_at, range, ranges };
	}
	// Not stored yet, or too old: compute them from the months, as before the engine stored them.
	let entry = cache.get(range);
	if (entry?.at !== generated_at) {
		const stats = computeStatisticsOver(read.parts());
		entry = { at: generated_at, stats };
		cache.set(range, entry);
		stats.catch(() => cache.get(range)?.stats === stats && cache.delete(range));
	}
	const stats = await entry.stats.catch(() => {
		// Started by a request that ended before it finished, its promise can never settle here
		// (Workers keep promises to their request): compute it in this one.
		const own = computeStatisticsOver(read.parts());
		cache.set(range, { at: generated_at, stats: own });
		return own;
	});
	return {
		stats,
		state,
		generatedAt: generated_at,
		range,
		ranges
	};
};
