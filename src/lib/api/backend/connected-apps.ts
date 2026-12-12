/**
 * Applications the user has connected over OAuth (MCP clients).
 *
 * These tables are owned by Better Auth's mcp plugin (migration 0018). Their
 * columns keep the library's camelCase names; arrays such as `scopes` are
 * stored as JSON text.
 */

export interface ConnectedApp {
	clientId: string;
	name: string;
	/** Scopes the user approved for this client. */
	scopes: string[];
	/** Most recent approval. */
	authorizedAt: string;
	/** Whether the client still holds a refresh token, i.e. can get access without asking again. */
	active: boolean;
	tokenCount: number;
}

type Row = {
	clientId: string;
	name: string | null;
	scopes: string | null;
	authorizedAt: string;
	expiresAt: string | null;
	tokenCount: number;
};

/**
 * Lists connected applications, newest first.
 *
 * One entry per recorded consent. Access tokens are JWTs with no row behind
 * them, and /mcp refuses any token whose consent is gone
 * (src/lib/server/mcp/auth.ts), so the consent is the grant.
 */
export async function getConnectedApps(db: DB, userId: string): Promise<ConnectedApp[]> {
	const live = `FROM oauth_refresh_token rt
	              WHERE rt.userId = c.userId AND rt.clientId = c.clientId
	                AND rt.revoked IS NULL AND rt.rotatedAt IS NULL`;
	const result = await db
		.prepare(
			`SELECT c.clientId                   AS clientId,
			        app.name                     AS name,
			        c.scopes                     AS scopes,
			        c.updatedAt                  AS authorizedAt,
			        (SELECT max(rt.expiresAt) ${live}) AS expiresAt,
			        (SELECT count(*) ${live})          AS tokenCount
			 FROM oauth_consent c
			 LEFT JOIN oauth_client app ON app.clientId = c.clientId
			 WHERE c.userId = ?
			 ORDER BY c.updatedAt DESC`
		)
		.bind(userId)
		.all<Row>();

	const now = Date.now();

	return (result.results ?? []).map((row) => ({
		clientId: row.clientId,
		// Names come from open dynamic registration, so this is untrusted text and
		// must be rendered as such.
		name: row.name ?? 'Unknown application',
		scopes: parseScopes(row.scopes),
		authorizedAt: row.authorizedAt,
		active: !!row.expiresAt && Date.parse(row.expiresAt) > now,
		tokenCount: row.tokenCount
	}));
}

function parseScopes(value: string | null): string[] {
	if (!value) return [];
	try {
		const parsed: unknown = JSON.parse(value);
		return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
	} catch {
		return [];
	}
}

/**
 * Revokes a client's access for one user.
 *
 * Deletes the tokens and the recorded consent, so a later authorization has to
 * be approved again rather than silently resumed. Access tokens already issued
 * are JWTs and outlive this, but /mcp refuses them once the consent is gone.
 * Scoped by user, so one account cannot revoke another's grants. The
 * `oauth_client` row is left alone: it may be shared with other users.
 */
export async function revokeConnectedApp(db: DB, userId: string, clientId: string): Promise<void> {
	await db.batch(
		['oauth_access_token', 'oauth_refresh_token', 'oauth_consent'].map((table) =>
			db.prepare(`DELETE FROM ${table} WHERE userId = ? AND clientId = ?`).bind(userId, clientId)
		)
	);
}
