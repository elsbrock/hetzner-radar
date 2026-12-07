import { describe, expect, it, vi } from 'vitest';
import { renderEmail, renderWebhook, type WebhookRequest } from '../notify/render';
import { dispatch, type Deliverers } from '../notify/dispatch';
import type { ChannelPrefs, Notification } from '../notify/types';

const APP = 'https://radar.iodev.org';

const priceAlert = (
	overrides: Partial<Extract<Notification, { kind: 'price-alert' }>> = {},
): Extract<Notification, { kind: 'price-alert' }> => ({
	kind: 'price-alert',
	recipient: { email: 'a@example.com', discordWebhookUrl: 'https://discord.com/api/webhooks/x', webhookUrl: 'https://hooks.example.com/r' },
	channels: { email: true, discord: true, webhook: true },
	alert: {
		alertId: 7,
		alertName: 'Cheap AX42',
		targetPrice: 100,
		vatRate: 19,
		includesIpv4: true,
		triggerPrice: 96.42,
		lowestAuctionPrice: 79.5,
		matches: [
			{ id: 3122274, price: 79.5, seen: '2026-12-07T10:00:00.000Z' },
			{ id: 3122275, price: 81, seen: '2026-12-07T10:00:00.000Z' },
		],
	},
	...overrides,
});

const cloudAlert = (channels: ChannelPrefs): Extract<Notification, { kind: 'cloud-availability' }> => ({
	kind: 'cloud-availability',
	recipient: { email: 'a@example.com', discordWebhookUrl: 'https://discord.com/api/webhooks/x', webhookUrl: 'https://hooks.example.com/r' },
	channels,
	matches: [
		{
			alert: { id: 'c1', name: 'CAX', notify: { email: true, discord: true, webhook: true } },
			change: { serverTypeId: 10, serverTypeName: 'cax11', locationId: 1, locationName: 'fsn1', eventType: 'available' },
		},
	],
});

function fakeDeliverers(overrides: Partial<Deliverers> = {}): Deliverers & { email: ReturnType<typeof vi.fn> } {
	return {
		email: vi.fn(async () => undefined),
		discord: vi.fn(async () => true),
		webhook: vi.fn(async () => true),
		...overrides,
	} as Deliverers & { email: ReturnType<typeof vi.fn> };
}

describe('webhook contracts', () => {
	it('price-alert JSON has the envelope and field names pinned by the contract', () => {
		const req = renderWebhook(priceAlert(), 'https://hooks.example.com/r', APP);
		const payload = JSON.parse(req.body);

		expect(Object.keys(payload)).toEqual(['event', 'version', 'alert', 'trigger', 'auctions', 'url', 'triggeredAt']);
		expect(payload).toMatchObject({
			event: 'price_alert.triggered',
			version: 1,
			alert: { id: 7, name: 'Cheap AX42', targetPrice: 100, vatRate: 19 },
			trigger: { price: 96.42, lowestAuctionPrice: 79.5 },
			auctions: [
				{ id: 3122274, price: 79.5, seen: '2026-12-07T10:00:00.000Z' },
				{ id: 3122275, price: 81, seen: '2026-12-07T10:00:00.000Z' },
			],
			url: 'https://radar.iodev.org/alerts?view=7',
		});
		expect(req.headers['Content-Type']).toBe('application/json');
	});

	it('cloud-alert JSON has the envelope and field names pinned by the contract', () => {
		const req = renderWebhook(cloudAlert({ email: true, discord: true, webhook: true }), 'https://hooks.example.com/r', APP);
		const payload = JSON.parse(req.body);

		expect(Object.keys(payload)).toEqual(['event', 'version', 'changes', 'url', 'triggeredAt']);
		expect(payload.changes).toEqual([
			{
				alert: { id: 'c1', name: 'CAX' },
				serverType: { id: 10, name: 'cax11' },
				location: { id: 1, name: 'fsn1' },
				eventType: 'available',
			},
		]);
		expect(payload.url).toBe('https://radar.iodev.org/alerts?tab=cloud-alerts');
	});

	it('sends ntfy.sh as a plain-text publish with X-* headers', () => {
		const req: WebhookRequest = renderWebhook(priceAlert(), 'https://ntfy.sh/topic', APP);

		expect(req.headers['Content-Type']).toBe('text/plain; charset=utf-8');
		expect(req.headers['X-Title']).toBe('Price alert: Cheap AX42');
		expect(req.headers['X-Click']).toBe('https://radar.iodev.org/alerts?view=7');
		expect(req.headers['X-Tags']).toBe('moneybag');
		expect(req.body).toBe('2 matching servers from €96.42 (target €100.00, incl. 19% VAT)');
		expect(() => JSON.parse(req.body)).toThrow();
	});

	it('uses the ntfy wording for a single cloud change', () => {
		const req = renderWebhook(cloudAlert({ email: true, discord: true, webhook: true }), 'https://ntfy.sh/topic', APP);
		expect(req.headers['X-Title']).toBe('Cloud availability');
		expect(req.body).toBe('cax11 is now available in fsn1');
		expect(req.headers['X-Tags']).toBe('cloud');
	});

	it('keeps the JSON envelope for self-hosted ntfy hosts', () => {
		const req = renderWebhook(priceAlert(), 'https://ntfy.example.com/topic', APP);
		expect(JSON.parse(req.body).event).toBe('price_alert.triggered');
	});
});

describe('email text', () => {
	it('never ends a line with trailing whitespace (DKIM body hash)', () => {
		for (const text of [
			renderEmail(priceAlert(), APP).text,
			renderEmail(cloudAlert({ email: true, discord: false, webhook: false }), APP).text,
		]) {
			expect(text).not.toMatch(/[ \t]$/m);
			expect(text).not.toMatch(/\s$/);
		}
	});

	it('states the price-alert target and trigger', () => {
		const { subject, text } = renderEmail(priceAlert(), APP);
		expect(subject).toBe('Price Alert: Target Price Reached');
		expect(text).toContain('Target Price: 100.00 EUR (incl. 19% VAT)');
		expect(text).toContain('Trigger Price: 96.42 EUR (incl. 19% VAT and IPv4 cost)');
	});
});

describe('dispatch', () => {
	it('sends instant channels and skips email when one of them delivers', async () => {
		const d = fakeDeliverers();
		const results = await dispatch(priceAlert(), d, APP);

		expect(results.map((r) => [r.channel, r.success])).toEqual([
			['discord', true],
			['webhook', true],
		]);
		expect(d.email).not.toHaveBeenCalled();
	});

	it('falls back to email when every instant channel fails', async () => {
		const d = fakeDeliverers({
			discord: vi.fn(async () => false),
			webhook: vi.fn(async () => {
				throw new Error('boom');
			}),
		});
		const results = await dispatch(priceAlert(), d, APP);

		expect(results).toEqual([
			{ channel: 'discord', success: false, error: 'Webhook request failed' },
			{ channel: 'webhook', success: false, error: 'boom' },
			{ channel: 'email', success: true },
		]);
		expect(d.email).toHaveBeenCalledWith('a@example.com', expect.objectContaining({ subject: 'Price Alert: Target Price Reached' }));
	});

	it('does nothing for channels the user has not enabled', async () => {
		const d = fakeDeliverers();
		const results = await dispatch(priceAlert({ channels: { email: false, discord: false, webhook: false } }), d, APP);

		expect(results).toEqual([]);
		expect(d.discord).not.toHaveBeenCalled();
		expect(d.webhook).not.toHaveBeenCalled();
		expect(d.email).not.toHaveBeenCalled();
	});

	it('reports a failed email as an error, not a throw', async () => {
		const d = fakeDeliverers({
			email: vi.fn(async () => {
				throw new Error('Sender not allowed');
			}),
		});
		const results = await dispatch(priceAlert({ channels: { email: true, discord: false, webhook: false } }), d, APP);
		expect(results).toEqual([{ channel: 'email', success: false, error: 'Sender not allowed' }]);
	});
});
