/**
 * Resolves who is calling the MCP server.
 *
 * The MCP server is public by default: read tools work with no credentials at
 * all. Presenting a valid OAuth access token additionally unlocks alert
 * management. A token that is present but does not verify is `invalid`, and
 * the endpoint answers it with a 401 challenge: that is what tells an MCP
 * client to re-authorize (MCP authorization spec), where falling back to the
 * public surface would leave it holding a dead token with the alert tools
 * silently gone.
 */

import { env } from 'cloudflare:workers';
import { getAuth, mcpIssuer, mcpResource } from '#lib/server/auth.ts';
import { createDpopReplayStore, type DpopReplayAuthContext } from 'better-auth/oauth2';
import { oauthProviderResourceClient } from '@better-auth/oauth-provider/resource-client';
import type { RequestEvent } from '@sveltejs/kit';

export type McpCaller =
	{ kind: 'anonymous' } | { kind: 'user'; userId: string } | { kind: 'invalid' };

export async function resolveMcpCaller(event: RequestEvent): Promise<McpCaller> {
	// No Authorization header at all is the common case: the public surface.
	if (!event.request.headers.get('authorization')) return { kind: 'anonymous' };

	if (!env?.DB) return { kind: 'invalid' };

	try {
		const auth = getAuth(env);
		// Verified in-process: the signing keys are read from D1, not over HTTP.
		const claims = await oauthProviderResourceClient(auth)
			.getActions()
			.verifyAccessTokenRequest(event.request, {
				verifyOptions: { audience: mcpResource(env), issuer: mcpIssuer(env) },
				// DPoP proofs are remembered in the verification table, so a replayed
				// proof is refused across isolates. The cast is types-only: our
				// `verification` options map column names, which TypeScript's weak-type
				// check holds against the `{ storeInDatabase? }` this type declares.
				dpop: {
					replayStore: createDpopReplayStore((await auth.$context) as DpopReplayAuthContext)
				}
			});

		const userId = typeof claims.sub === 'string' ? claims.sub : null;
		const clientId = typeof claims.client_id === 'string' ? claims.client_id : claims.azp;
		// A client-credentials token names the client, not a user.
		if (!userId || typeof clientId !== 'string' || userId === clientId) {
			return { kind: 'invalid' };
		}

		// Access tokens are JWTs and stay valid until they expire. Revoking an app
		// in settings deletes its consent, so requiring the consent here makes the
		// revocation take effect immediately, as the guide promises.
		const consent = await env.DB.prepare(
			'SELECT 1 FROM oauth_consent WHERE userId = ? AND clientId = ? LIMIT 1'
		)
			.bind(userId, clientId)
			.first();
		if (!consent) return { kind: 'invalid' };

		return { kind: 'user', userId };
	} catch (error) {
		console.warn('[mcp] rejected access token:', error instanceof Error ? error.message : error);
		return { kind: 'invalid' };
	}
}
