import { getUser } from '$lib/api/backend/user';
import { decodeFilterString } from '$lib/filter';
import { getSnapshot } from '$lib/server/data';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, platform, locals, depends }) => {
	// The page re-runs this every minute while it is open.
	depends('app:listings');
	const env = platform?.env;
	const { snapshot, state } = await getSnapshot(env?.DATA);
	const encoded = url.searchParams.get('filter');

	let channels = { discord: false, webhook: false };
	if (locals.user && env?.DB) {
		const user = await getUser(env.DB, locals.user.id.toString());
		channels = { discord: Boolean(user?.discord_webhook_url), webhook: Boolean(user?.webhook_url) };
	}

	return {
		listings: snapshot?.listings ?? [],
		generatedAt: snapshot?.generated_at ?? null,
		state,
		/** From a shared link; null when absent or unreadable (then local or default). */
		urlFilter: encoded ? decodeFilterString(encoded) : null,
		invalidFilter: Boolean(encoded) && !decodeFilterString(encoded!),
		signedIn: Boolean(locals.user),
		channels
	};
};
