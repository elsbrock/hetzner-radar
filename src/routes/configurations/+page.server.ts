import { bestDeals } from '$lib/deals';
import { getSnapshot } from '$lib/server/data';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ depends, platform }) => {
	depends('app:listings');
	const { snapshot, state } = await getSnapshot(platform?.env?.DATA);
	const listings = snapshot?.listings ?? [];
	return {
		deals: bestDeals(listings),
		gpuCount: listings.filter((l) => l.server_type === 'auction' && l.with_gpu).length,
		generatedAt: snapshot?.generated_at ?? null,
		listed: listings.length,
		state
	};
};
