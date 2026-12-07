import type { RequestHandler } from '@sveltejs/kit';
import * as sitemap from 'super-sitemap';
import { eligibleCpus, groupByCpu } from '$lib/cpu-pages';
import { getSnapshot } from '$lib/server/data';

export const GET: RequestHandler = async ({ platform }) => {
	// One page per CPU model listed now, as /servers/cpu lists them.
	const { snapshot } = await getSnapshot(platform?.env?.DATA);
	const cpuSlugs = eligibleCpus(groupByCpu(snapshot?.listings ?? [])).map((cpu) => cpu.slug);

	return await sitemap.response({
		origin: 'https://radar.iodev.org',
		// Account pages carry noindex, and the design gallery is for contributors.
		// Patterns cover both route IDs (with the layout group) and paths.
		excludeRoutePatterns: [
			'^/auth/.*',
			'.*\\(authed\\).*',
			'^/alerts$',
			'^/cloud-alerts$',
			'^/settings$',
			'^/design$'
		],
		paramValues: {
			'/servers/cpu/[slug]': cpuSlugs
		}
	});
};
