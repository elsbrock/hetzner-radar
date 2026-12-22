import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { findBrowser, removeBrowser } from '#lib/api/backend/push.ts';
import type { RequestHandler } from './$types';

/** Sends the test notification to one of the user's browsers. */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) error(401, 'Sign in first.');
	const userId = locals.user.id.toString();
	const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
	const browser =
		typeof body?.endpoint === 'string' ? await findBrowser(env.DB, userId, body.endpoint) : null;
	if (!browser) error(404, 'This browser is not set up.');
	if (!env.RADAR_WORKER) error(503, 'Tests are unavailable right now. Please try again later.');

	const result = await env.RADAR_WORKER.sendTestPush(browser);
	if (result.success) return json({ success: true });
	if (result.gone) {
		await removeBrowser(env.DB, userId, browser.endpoint);
		error(410, 'This browser no longer takes notifications, so it was removed. Turn it on again.');
	}
	const detail = [result.status, result.reason].filter(Boolean).join(': ');
	error(502, `The push service refused the test${detail ? ` (${detail})` : ''}.`);
};
