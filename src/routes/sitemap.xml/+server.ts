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
		// Account pages carry noindex, and the design gallery is for contributors.
		// Patterns match route paths with layout groups such as (authed) removed.
		excludeRoutePatterns: [
			/^\/auth\//,
			/^\/alerts$/,
			/^\/cloud-alerts$/,
			/^\/settings$/,
			/^\/design$/
		],
		paramValues: {
			'/servers/cpu/[slug]': cpuSlugs
		}
	});
};
