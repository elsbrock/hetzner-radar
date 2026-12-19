import { env } from 'cloudflare:workers';
import { getUser } from '#lib/api/backend/user.ts';
import { offers } from '#lib/deals.ts';
import { getSnapshot } from '#lib/server/data.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, depends }) => {
	depends('app:listings');
	const { snapshot, state } = await getSnapshot(env.DATA);
	const listings = snapshot?.listings ?? [];

	let channels = { discord: false, webhook: false };
	if (locals.user && env.DB) {
		const user = await getUser(env.DB, String(locals.user.id)).catch(() => null);
		channels = { discord: Boolean(user?.discord_webhook_url), webhook: Boolean(user?.webhook_url) };
	}

	return {
		offers: offers(listings),
		gpuCount: listings.filter((l) => l.server_type === 'auction' && l.with_gpu).length,
		generatedAt: snapshot?.generated_at ?? null,
		listed: listings.length,
		state,
		signedIn: Boolean(locals.user),
		channels
	};
};
