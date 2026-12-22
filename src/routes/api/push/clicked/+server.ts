import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { recordClick } from '#lib/api/backend/push.ts';
import type { RequestHandler } from './$types';

/** From the service worker, also after the session expired. */
export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
	if (typeof body?.id !== 'string') error(400, 'Which notification?');
	await recordClick(env.DB, body.id);
	return new Response(null, { status: 204 });
};
