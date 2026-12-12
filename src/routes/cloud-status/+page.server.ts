import { env } from 'cloudflare:workers';
import type { CloudStatusData } from '@server-radar/core';
import { getUser } from '#lib/api/backend/user.ts';
import { buildCloudStatusInsights } from '#lib/cloud-insights.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, depends }) => {
	// The page re-runs this every minute while it is open.
	depends('app:cloud-status');

	let status: CloudStatusData | null = null;
	try {
		status = (await env?.RADAR_WORKER?.getStatus()) ?? null;
	} catch (error) {
		console.error('[cloud-status] engine status failed', error);
	}

	// The alert dialog offers the channels the user has set up.
	let channels = { discord: false, webhook: false };
	if (locals.user && env?.DB) {
		const user = await getUser(env.DB, String(locals.user.id)).catch(() => null);
		channels = { discord: Boolean(user?.discord_webhook_url), webhook: Boolean(user?.webhook_url) };
	}

	return {
		status,
		insights: buildCloudStatusInsights(status),
		signedIn: Boolean(locals.user),
		channels
	};
};
