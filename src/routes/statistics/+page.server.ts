import { getHistory } from '$lib/server/data';
import { computeStatistics, type Statistics } from '$lib/statistics';
import type { PageServerLoad } from './$types';

// The history changes once per engine run; compute once per version per isolate.
let cached: { at: string; stats: Statistics } | null = null;

export const load: PageServerLoad = async ({ platform }) => {
	const { history, state } = await getHistory(platform?.env?.DATA);
	if (!history) return { stats: null, state, generatedAt: null };
	if (cached?.at !== history.generated_at) {
		cached = { at: history.generated_at, stats: computeStatistics(history) };
	}
	return { stats: cached.stats, state, generatedAt: history.generated_at };
};
