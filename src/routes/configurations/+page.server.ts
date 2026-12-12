import { env } from 'cloudflare:workers';
import { bestDeals } from '#lib/deals.ts';
import { getSnapshot } from '#lib/server/data.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ depends }) => {
	depends('app:listings');
	const { snapshot, state } = await getSnapshot(env.DATA);
	const listings = snapshot?.listings ?? [];
	return {
		deals: bestDeals(listings),
		gpuCount: listings.filter((l) => l.server_type === 'auction' && l.with_gpu).length,
		generatedAt: snapshot?.generated_at ?? null,
		listed: listings.length,
		state
	};
};
