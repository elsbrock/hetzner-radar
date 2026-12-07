import { eligibleCpus, groupByCpu } from '$lib/cpu-pages';
import { getSnapshot } from '$lib/server/data';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ depends, platform, setHeaders }) => {
	depends('app:listings');
	// No longer than the page's own refresh, or it would re-read a stale copy.
	setHeaders({ 'cache-control': 'public, max-age=60' });
	const { snapshot, state } = await getSnapshot(platform?.env?.DATA);
	const listings = snapshot?.listings ?? [];
	return {
		cpus: eligibleCpus(groupByCpu(listings)),
		listed: listings.length,
		generatedAt: snapshot?.generated_at ?? null,
		state
	};
};
