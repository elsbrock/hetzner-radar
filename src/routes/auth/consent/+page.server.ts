/**
 * OAuth consent screen.
 *
 * Better Auth redirects here (the mcp plugin's `consentPage`) with the pending
 * authorization request as signed query parameters (`sig`, `exp`). Approving
 * posts that query back to Better Auth, which verifies the signature and
 * returns the URI to send the user to: the client's callback carrying an
 * authorization code, or an error.
 */

import { getAuth } from '$lib/server/auth';
import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

/** Human-readable descriptions for the scopes this server issues. */
const SCOPE_LABELS: Record<string, string> = {
	openid: 'Confirm who you are',
	profile: 'Read your basic profile',
	email: 'Read your email address',
	offline_access: 'Stay connected when you are not using the app'
};

export const load: PageServerLoad = async (event) => {
	const clientId = event.url.searchParams.get('client_id');
	const scope = event.url.searchParams.get('scope') ?? '';

	if (!event.url.searchParams.get('sig') || !clientId) {
		error(
			400,
			'An app connecting to Server Radar opens this page, and this link is incomplete or has expired. Start the connection again from the app.'
		);
	}

	// Reaching consent without a session should be impossible — Better Auth sends
	// people to the login page first — but never render an approval prompt to an
	// anonymous visitor.
	if (!event.locals.user) {
		redirect(303, `/auth/login?${event.url.searchParams.toString()}`);
	}

	const db = event.platform?.env?.DB;
	const client = db
		? await db
				.prepare('SELECT name, icon FROM oauth_client WHERE clientId = ?')
				.bind(clientId)
				.first<{ name: string; icon: string | null }>()
		: null;

	const scopes = scope
		.split(' ')
		.filter(Boolean)
		.map((s) => ({ id: s, label: SCOPE_LABELS[s] ?? s }));

	return {
		// Posted back verbatim: Better Auth checks its signature.
		oauthQuery: event.url.search.slice(1),
		clientId,
		// Client names come from open dynamic registration, so treat them as
		// untrusted display text — anyone can register a client called anything.
		clientName: client?.name ?? 'An unknown application',
		clientKnown: !!client,
		scopes,
		userEmail: event.locals.user.email ?? null
	};
};

async function decide(event: Parameters<Actions[string]>[0], accept: boolean) {
	const env = event.platform?.env;
	if (!env?.DB) return fail(500, { error: 'Service unavailable.' });

	const formData = await event.request.formData();
	const oauthQuery = String(formData.get('oauth_query') ?? '');
	if (!oauthQuery) return fail(400, { error: 'Missing authorization request.' });

	// Better Auth answers a JSON request with `{ url }`; anything else gets a
	// thrown redirect, which would land in the catch below.
	const headers = new Headers(event.request.headers);
	headers.set('accept', 'application/json');

	let redirectURI: string;
	try {
		const result = await getAuth(env).api.oauth2Consent({
			body: { accept, oauth_query: oauthQuery },
			headers
		});
		redirectURI = (result as { url: string }).url;
	} catch (err) {
		console.error('oauth2Consent failed:', err);
		return fail(400, {
			error:
				'This authorization request is no longer valid. Start the connection again from the application.'
		});
	}

	if (!redirectURI) {
		return fail(500, { error: 'No redirect target was returned.' });
	}

	return { redirectTo: redirectURI };
}

export const actions: Actions = {
	approve: (event) => decide(event, true),
	deny: (event) => decide(event, false)
};
