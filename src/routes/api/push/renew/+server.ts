import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { parseSubscription, renewBrowser } from '#lib/api/backend/push.ts';
import type { RequestHandler } from './$types';

/** From the service worker, also after the session expired: the browser's address has changed. */
export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const browser = parseSubscription(body?.subscription);
	if (!browser || typeof body?.old !== 'string') error(400, 'Not a subscription.');
	await renewBrowser(env.DB, body.old, browser);
	return new Response(null, { status: 204 });
};
