import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { claimBrowser, listBrowsers } from '#lib/api/backend/push.ts';
import type { RequestHandler } from './$types';

/** Null also while the engine cannot be reached: the page then leaves push out. */
async function pushKey(): Promise<string | null> {
	try {
		// Awaited here: what an RPC call returns is no real promise, and has no `catch`.
		return (await env.RADAR_WORKER?.getPushKey()) ?? null;
	} catch (e) {
		console.error('push key unavailable', e);
		return null;
	}
}

/** The key to subscribe with, null while push is off, and the user's browsers. */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user || !locals.session) error(401, 'Sign in first.');
	const userId = locals.user.id.toString();
	const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
	if (typeof body?.endpoint === 'string') {
		await claimBrowser(env.DB, { userId, sessionId: locals.session.id }, body.endpoint);
	}
	const [key, browsers] = await Promise.all([pushKey(), listBrowsers(env.DB, userId)]);
	return json({ key, browsers });
};
