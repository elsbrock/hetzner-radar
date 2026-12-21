import { env } from 'cloudflare:workers';
import { error, fail, redirect, type Actions } from '@sveltejs/kit';
import {
	getEmailLink,
	keepWatching,
	stopAlert,
	type Answer
} from '#lib/api/backend/alert-email.ts';
import type { PageServerLoad } from './$types';

/**
 * The page behind the link in an alert email: no sign-in, the link is the key.
 * Opening it changes nothing, since mail scanners open links; only its buttons do.
 */
export const load: PageServerLoad = async ({ params, setHeaders }) => {
	if (!env?.DB) error(500, 'Database binding is not configured');
	setHeaders({
		'cache-control': 'private, no-store',
		// The token is in the path: it must not leave the site in a Referer.
		'referrer-policy': 'same-origin',
		'x-robots-tag': 'noindex, nofollow'
	});
	return { link: await getEmailLink(env.DB, params.token) };
};

// After a change, back to the page itself: Reload and Back then post nothing again.
export const actions: Actions = {
	keep: async ({ params, request, url }) => {
		if (!env?.DB) return fail(500, { key: null, error: 'Database binding is not configured.' });
		const key = String((await request.formData()).get('key') ?? '');
		const result = await keepWatching(env.DB, params.token!, key);
		if (!result.ok) return fail(result.status, { key, error: result.error });
		redirect(303, url.pathname);
	},

	stop: async ({ params, request, url }) => {
		if (!env?.DB) return fail(500, { key: null, error: 'Database binding is not configured.' });
		const form = await request.formData();
		const key = String(form.get('key') ?? '');
		const reason = String(form.get('reason') ?? '') as Answer;
		const result = await stopAlert(env.DB, params.token!, key, reason);
		if (!result.ok) return fail(result.status, { key, error: result.error });
		redirect(303, url.pathname);
	}
};
