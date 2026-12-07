import { parseHistoryRange, type HistoryRange } from '@server-radar/core';
import { getHistoryRange } from '$lib/server/data';
import { computeStatistics, type Statistics } from '$lib/statistics';
import type { PageServerLoad } from './$types';

// The history changes once per engine run; compute once per range and version per isolate.
const cache = new Map<HistoryRange, { at: string; stats: Statistics }>();

export const load: PageServerLoad = async ({ platform, url }) => {
	const requested = parseHistoryRange(url.searchParams.get('range'));
	const { history, state, range, ranges } = await getHistoryRange(platform?.env?.DATA, requested);
	if (!history) {
		return { stats: null, state, generatedAt: null, range, ranges, reconstructedThrough: null };
	}
	let entry = cache.get(range);
	if (entry?.at !== history.generated_at) {
		entry = { at: history.generated_at, stats: computeStatistics(history) };
		cache.set(range, entry);
	}
	return {
		stats: entry.stats,
		state,
		generatedAt: history.generated_at,
		range,
		ranges,
		reconstructedThrough: history.reconstructed_through ?? null
	};
};
