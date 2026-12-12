import { env } from 'cloudflare:workers';
import { parseHistoryRange, type HistoryRange } from '@server-radar/core';
import { getHistoryRange } from '#lib/server/data.ts';
import { computeStatisticsOver, type Statistics } from '#lib/statistics.ts';
import type { PageServerLoad } from './$types';

// The history changes at most hourly; compute once per range and version per isolate, and
// only once at a time: a long range is read a month at a time, which takes a moment.
const cache = new Map<HistoryRange, { at: string; stats: Promise<Statistics> }>();

export const load: PageServerLoad = async ({ url }) => {
	const requested = parseHistoryRange(url.searchParams.get('range'));
	const read = await getHistoryRange(env.DATA, requested);
	const { state, range, ranges, generated_at } = read;
	if (!generated_at) {
		return { stats: null, state, generatedAt: null, range, ranges, reconstructedThrough: null };
	}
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
		ranges,
		reconstructedThrough: read.reconstructed_through
	};
};
