import { env } from 'cloudflare:workers';
import { SESSION_COOKIE_NAME } from '#lib/api/backend/session.ts';
import { removeSessionBrowsers } from '#lib/api/backend/push.ts';
import { getAuth } from '#lib/server/auth.ts';
import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({
	signedIn: Boolean(locals.user)
});

export const actions: Actions = {
	default: async (event) => {
		// Clear any leftover pre-Better-Auth cookie alongside the real sign-out.
		event.cookies.delete(SESSION_COOKIE_NAME, { path: '/' });

		if (env?.DB && event.locals.session) {
			await removeSessionBrowsers(env.DB, event.locals.session.id);
			// Revokes the session row and clears the Better Auth cookie via the
			// sveltekitCookies plugin.
			await getAuth(env).api.signOut({ headers: event.request.headers });
		}

		// Back to this page, which now renders the signed-out view.
		redirect(303, '/auth/logout');
	}
};
