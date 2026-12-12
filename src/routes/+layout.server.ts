import { env } from 'cloudflare:workers';
import { getSnapshot } from '#lib/server/data.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	// Cached per isolate, so this costs a KV read at most once a minute.
	const { snapshot, state } = await getSnapshot(env.DATA);
	return {
		session: locals.session,
		data: { state, generatedAt: snapshot?.generated_at ?? null }
	};
};
