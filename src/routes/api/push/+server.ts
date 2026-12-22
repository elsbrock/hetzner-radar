import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import {
	browserLabel,
	MAX_BROWSERS,
	parseSubscription,
	removeBrowser,
	saveBrowser,
	turnOnPush,
	type AlertRef
} from '#lib/api/backend/push.ts';
import type { RequestHandler } from './$types';

function readAlert(value: unknown): AlertRef | null {
	const { kind, id } = (value ?? {}) as Partial<AlertRef>;
	return (kind === 'price' || kind === 'cloud') && id ? { kind, id: String(id) } : null;
}

/** Notifies this browser from now on, and turns it on for `alert` when one is given. */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user || !locals.session) error(401, 'Sign in first.');
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const browser = parseSubscription(body?.subscription);
	if (!browser) error(400, 'This browser’s push service is not supported.');

	const owner = { userId: locals.user.id.toString(), sessionId: locals.session.id };
	const label = browserLabel(request.headers.get('user-agent'));
	if (!(await saveBrowser(env.DB, owner, browser, label))) {
		error(400, `You have ${MAX_BROWSERS} browsers, the most there can be. Remove one in Settings.`);
	}
	const alert = readAlert(body?.alert);
	if (alert) await turnOnPush(env.DB, owner.userId, alert);
	return json({ success: true });
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) error(401, 'Sign in first.');
	const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
	if (typeof body?.endpoint !== 'string') error(400, 'Which browser?');
	await removeBrowser(env.DB, locals.user.id.toString(), body.endpoint);
	return json({ success: true });
};
