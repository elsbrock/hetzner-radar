import { env } from 'cloudflare:workers';
import { availableRanges } from '@server-radar/core';
import { getUser } from '#lib/api/backend/user.ts';
import { decodeFilterString } from '#lib/filter.ts';
import { getCloudStatus, getHistoryMeta, getSnapshot } from '#lib/server/data.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals, depends }) => {
	// The page re-runs this every minute while it is open.
	depends('app:listings');
	const [{ snapshot, state }, historyMeta, cloud] = await Promise.all([
		getSnapshot(env?.DATA),
		getHistoryMeta(env?.DATA),
		getCloudStatus(env?.RADAR_WORKER)
	]);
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
		/** For the closest cloud types; the page works without it. */
		cloud: cloud && { ...cloud, lastSeenAvailable: undefined },
		/** Known up front so the chart's range toggle does not appear late and move the page. */
		historyRanges: availableRanges(historyMeta),
		/** From a shared link; null when absent or unreadable (then local or default). */
		urlFilter: encoded ? decodeFilterString(encoded) : null,
		invalidFilter: Boolean(encoded) && !decodeFilterString(encoded!),
		signedIn: Boolean(locals.user),
		channels
	};
};
