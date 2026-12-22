import { env } from 'cloudflare:workers';
import type { RequestHandler } from '@sveltejs/kit';
import * as sitemap from 'super-sitemap/sveltekit';
import { eligibleCpus, groupByCpu } from '#lib/cpu-pages.ts';
import { getSnapshot } from '#lib/server/data.ts';

export const GET: RequestHandler = async () => {
	// One page per CPU model listed now, as /servers/cpu lists them.
	const { snapshot } = await getSnapshot(env.DATA);
	const cpuSlugs = eligibleCpus(groupByCpu(snapshot?.listings ?? [])).map((cpu) => cpu.slug);

	return await sitemap.response({
		origin: 'https://radar.iodev.org',
		// Account pages and the page behind an alert email's link carry noindex, and
		// the design gallery is for contributors. The imprint is kept out of search engines.
		// Patterns match route paths with layout groups such as (authed) removed.
		excludeRoutePatterns: [
			/^\/auth\//,
			/^\/alert-email\//,
			/^\/alerts$/,
			/^\/cloud-alerts$/,
			/^\/settings$/,
			/^\/design$/,
			/^\/imprint$/
		],
		paramValues: {
			'/servers/cpu/[slug]': cpuSlugs
		}
	});
};
