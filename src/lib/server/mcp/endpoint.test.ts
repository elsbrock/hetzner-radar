import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
import type { McpCaller } from './auth';

const { env } = vi.hoisted(() => ({ env: {} as Record<string, unknown> }));
vi.mock('cloudflare:workers', () => ({ env, waitUntil: () => {} }));
let caller: McpCaller = { kind: 'anonymous' };
vi.mock('#lib/server/mcp/auth.ts', () => ({ resolveMcpCaller: async () => caller }));

const { POST } = await import('../../../routes/mcp/+server');

async function post(body: unknown): Promise<Response> {
	const url = new URL('https://radar.example.test/mcp');
	const request = new Request(url, { method: 'POST', body: JSON.stringify(body) });
	const event = { url, request, getClientAddress: () => '192.0.2.1' } as unknown as RequestEvent;
	return (await POST(event as Parameters<typeof POST>[0])) as Response;
}
const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
const call = (name: string, args = {}) => ({
	...ping,
	method: 'tools/call',
	params: { name, arguments: args }
});

beforeEach(() => {
	for (const key of Object.keys(env)) delete env[key];
	caller = { kind: 'anonymous' };
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('POST /mcp', () => {
	it('answers small batches and refuses large ones', async () => {
		expect(await (await post(Array(20).fill(ping))).json()).toHaveLength(20);
		expect((await post(Array(21).fill(ping))).status).toBe(400);
	});

	it('limits by network, or by account when signed in', async () => {
		const limit = vi.fn(async (_options: { key: string }) => ({ success: false }));
		env.MCP_LIMIT = { limit };
		expect((await post(ping)).status).toBe(429);
		caller = { kind: 'user', userId: 'u1' };
		await post(ping);
		expect(limit.mock.calls[0][0].key).toMatch(/^mcp:[0-9a-f]{64}$/);
		expect(limit.mock.calls[1][0].key).toBe('mcp:user:u1');
	});

	it('keeps the text of unexpected errors to itself', async () => {
		env.RADAR_WORKER = {
			getStatus: async () => {
				throw new Error('D1_ERROR: no such table: secret');
			}
		};
		const { result } = await (await post(call('cloud_availability'))).json();
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toBe('The tool failed. Please try again later.');
	});

	it('refuses an alert whose parameters have the wrong type', async () => {
		caller = { kind: 'user', userId: 'u1' };
		const first = async () => ({ count: 0 });
		env.DB = { prepare: () => ({ bind: () => ({ first }) }) };
		for (const bad of [
			{ cpu_models: { length: 1 } },
			{ min_cpu_cores: 'x' },
			{ datacenters: [1] }
		]) {
			const args = { name: 'a', max_price_eur: 50, ...bad };
			const { result } = await (await post(call('create_alert', args))).json();
			expect(result.isError).toBe(true);
			expect(result.content[0].text).toContain('wrong type');
		}
	});
});
