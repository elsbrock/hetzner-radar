import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';

/** What token verification does in each test: resolve to claims or throw. */
const verify = vi.fn();
/** The Worker bindings; each test's D1 stub goes in here. */
const workers = vi.hoisted(() => ({ env: {} as { DB?: unknown } }));
vi.mock('cloudflare:workers', () => workers);
vi.mock('#lib/server/auth.ts', () => ({
	getAuth: () => ({ $context: Promise.resolve({}) }),
	mcpIssuer: () => 'https://radar.test',
	mcpResource: () => 'https://radar.test/mcp'
}));
vi.mock('@better-auth/oauth-provider/resource-client', () => ({
	oauthProviderResourceClient: () => ({ getActions: () => ({ verifyAccessTokenRequest: verify }) })
}));
vi.mock('better-auth/oauth2', () => ({ createDpopReplayStore: () => ({}) }));

const { resolveMcpCaller } = await import('./auth');

/** An /mcp request, and a D1 stub whose consent lookup finds a row or not. */
function call(authorization: string | null, consent = true) {
	const bind = vi.fn(() => ({ first: async () => (consent ? { 1: 1 } : null) }));
	workers.env.DB = { prepare: () => ({ bind }) };
	const event = {
		request: new Request('https://radar.test/mcp', {
			method: 'POST',
			headers: authorization ? { authorization } : {}
		})
	} as unknown as RequestEvent;
	return { event, bind };
}

const userClaims = { sub: 'user-1', client_id: 'client-1', azp: 'client-1' };

describe('resolveMcpCaller', () => {
	beforeEach(() => {
		verify.mockReset();
		vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	it('treats a request without Authorization as anonymous', async () => {
		const { event } = call(null);
		expect(await resolveMcpCaller(event)).toEqual({ kind: 'anonymous' });
		expect(verify).not.toHaveBeenCalled();
	});

	it('resolves the user of a verified token with a recorded consent', async () => {
		verify.mockResolvedValue(userClaims);
		const { event, bind } = call('Bearer t');
		expect(await resolveMcpCaller(event)).toEqual({ kind: 'user', userId: 'user-1' });
		expect(bind).toHaveBeenCalledWith('user-1', 'client-1');
	});

	it('checks the token against the /mcp audience and the origin issuer', async () => {
		verify.mockResolvedValue(userClaims);
		await resolveMcpCaller(call('Bearer t').event);
		expect(verify.mock.calls[0][1].verifyOptions).toEqual({
			audience: 'https://radar.test/mcp',
			issuer: 'https://radar.test'
		});
	});

	it('refuses a verified token whose consent was revoked', async () => {
		verify.mockResolvedValue(userClaims);
		expect(await resolveMcpCaller(call('Bearer t', false).event)).toEqual({ kind: 'invalid' });
	});

	it('refuses a token that does not verify', async () => {
		verify.mockRejectedValue(new Error('invalid audience'));
		expect(await resolveMcpCaller(call('Bearer t').event)).toEqual({ kind: 'invalid' });
	});

	it('refuses a client-credentials token, which names no user', async () => {
		verify.mockResolvedValue({ sub: 'client-1', client_id: 'client-1' });
		expect(await resolveMcpCaller(call('Bearer t').event)).toEqual({ kind: 'invalid' });
	});

	it('falls back to azp when the token carries no client_id', async () => {
		verify.mockResolvedValue({ sub: 'user-1', azp: 'client-2' });
		const { event, bind } = call('Bearer t');
		expect(await resolveMcpCaller(event)).toEqual({ kind: 'user', userId: 'user-1' });
		expect(bind).toHaveBeenCalledWith('user-1', 'client-2');
	});
});
