import { describe, expect, it, vi } from 'vitest';
import { renderTestWebhook } from '../notify/render';
import { sendTest } from '../notify/test';

const APP = 'https://radar.iodev.org';

describe('test notifications', () => {
	it('speaks ntfy to ntfy.sh and the JSON envelope elsewhere', () => {
		const ntfy = renderTestWebhook('https://ntfy.sh/my-topic', APP);
		expect(ntfy.headers['X-Title']).toBe('Server Radar test');
		expect(ntfy.headers['X-Click']).toBe(`${APP}/alerts`);

		const json = JSON.parse(renderTestWebhook('https://hooks.example.com/x', APP).body);
		expect(json).toMatchObject({ event: 'test', version: 1 });
	});

	it('reports success with the status', async () => {
		const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
		await expect(sendTest('webhook', 'https://hooks.example.com/x', APP, fetcher)).resolves.toEqual({
			success: true,
			status: 204,
		});
		expect(fetcher).toHaveBeenCalledOnce();
	});

	it('passes on what a rejecting endpoint said', async () => {
		const fetcher = vi.fn(async () => new Response('rate limited', { status: 429 }));
		await expect(sendTest('discord', 'https://discord.com/api/webhooks/1/x', APP, fetcher)).resolves.toEqual({
			success: false,
			status: 429,
			reason: 'rate limited',
		});
	});

	it('refuses anything but HTTPS without sending', async () => {
		const fetcher = vi.fn();
		const result = await sendTest('webhook', 'http://hooks.example.com/x', APP, fetcher);
		expect(result.success).toBe(false);
		expect(fetcher).not.toHaveBeenCalled();
	});
});
