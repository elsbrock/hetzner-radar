import { eligibleCpus, groupByCpu } from '$lib/cpu-pages';
import { getSnapshot } from '$lib/server/data';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, setHeaders }) => {
	setHeaders({ 'cache-control': 'public, max-age=300' });
	const { snapshot, state } = await getSnapshot(platform?.env?.DATA);
	const listings = snapshot?.listings ?? [];
	return {
		cpus: eligibleCpus(groupByCpu(listings)),
		listed: listings.length,
		generatedAt: snapshot?.generated_at ?? null,
		state
	};
};
