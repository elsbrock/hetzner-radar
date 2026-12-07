import { error } from '@sveltejs/kit';
import { cpuBySlug, eligibleCpus, groupByCpu, relatedCpus } from '$lib/cpu-pages';
import { getSnapshot } from '$lib/server/data';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, platform, setHeaders }) => {
	setHeaders({ 'cache-control': 'public, max-age=300' });
	const { snapshot, state } = await getSnapshot(platform?.env?.DATA);
	if (!snapshot) error(503, 'Data unavailable');

	const cpu = cpuBySlug(snapshot.listings, params.slug);
	if (!cpu) error(404, 'We don’t track that CPU');

	return {
		cpu,
		related: relatedCpus(eligibleCpus(groupByCpu(snapshot.listings)), cpu),
		generatedAt: snapshot.generated_at,
		state
	};
};
