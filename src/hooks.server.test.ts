import { describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';

/** What Better Auth's getSession does in each test. */
let lookup: () => Promise<unknown> = async () => null;
vi.mock('cloudflare:workers', () => ({ env: { DB: {} }, waitUntil: () => {} }));
vi.mock('#lib/server/auth.ts', () => ({
	getAuth: () => ({ api: { getSession: () => lookup() } })
}));
vi.mock('better-auth/svelte-kit', () => ({
	svelteKitHandler: ({
		event,
		resolve
	}: {
		event: RequestEvent;
		resolve: (e: RequestEvent) => unknown;
	}) => resolve(event)
}));

// SvelteKit's own sequence needs its request store; this one only chains the handlers.
type Step = (input: { event: RequestEvent; resolve: (e: RequestEvent) => unknown }) => unknown;
vi.mock('@sveltejs/kit/hooks', () => ({
	sequence:
		(...handlers: Step[]) =>
		({ event, resolve }: { event: RequestEvent; resolve: (e: RequestEvent) => unknown }) => {
			const step = (i: number, e: RequestEvent): unknown =>
				i < handlers.length
					? handlers[i]({ event: e, resolve: (next) => step(i + 1, next) })
					: resolve(e);
			return step(0, event);
		}
}));

const { handle, handleError } = await import('./hooks.server');

function event(): RequestEvent {
	const url = new URL('https://radar.example.test/analyze');
	return {
		url,
		request: new Request(url, { headers: { cookie: 'better-auth.session_token=t.s' } }),
		cookies: { get: () => undefined, delete: () => {} },
		locals: {},
		route: { id: '/analyze' }
	} as unknown as RequestEvent;
}

describe('session hook', () => {
	it('serves the request signed out when the session lookup throws', async () => {
		lookup = async () => {
			throw new Error('Failed to get session');
		};
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const e = event();
		const response = await handle({ event: e, resolve: async () => new Response('ok') });
		expect(response.status).toBe(200);
		expect(e.locals.user).toBeNull();
		expect(e.locals.session).toBeNull();
		expect(logged).toHaveBeenCalledOnce();
		logged.mockRestore();
	});

	it('signs the request in when the lookup succeeds', async () => {
		lookup = async () => ({
			session: { id: 's', userId: 'u', expiresAt: '2027-01-01T00:00:00Z' },
			user: { id: 'u', email: 'someone@example.test' }
		});
		const e = event();
		await handle({ event: e, resolve: async () => new Response('ok') });
		expect(e.locals.user).toEqual({ id: 'u', email: 'someone@example.test' });
	});
});

describe('handleError', () => {
	it('leaves expected errors alone, so error(...) and 404s keep their message', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const e = event();
		for (const kind of ['app', 'framework'] as const) {
			const result = await handleError({
				kind,
				error: { status: 404, message: 'User not found.' },
				event: e
			});
			expect(result).toBeUndefined();
		}
		expect(logged).not.toHaveBeenCalled();
		logged.mockRestore();
	});

	it('logs an unknown error and returns an id to quote', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const result = await handleError({ kind: 'unknown', error: new Error('boom'), event: event() });
		expect(result).toMatchObject({
			message: 'An unexpected error occurred',
			errorId: expect.any(String)
		});
		expect(logged).toHaveBeenCalledOnce();
		logged.mockRestore();
	});
});
