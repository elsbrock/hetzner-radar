import { describe, expect, it, vi } from 'vitest';
import { renderEmail, renderWebhook } from '../notify/render';
import { dispatch, type Deliverers } from '../notify/dispatch';
import type { ChannelPrefs, Notification } from '../notify/types';

const APP = 'https://radar.iodev.org';

const priceAlert = (
	overrides: Partial<Extract<Notification, { kind: 'price-alert' }>> = {},
): Extract<Notification, { kind: 'price-alert' }> => ({
	kind: 'price-alert',
	recipient: {
		email: 'a@example.com',
		discordWebhookUrl: 'https://discord.com/api/webhooks/x',
		webhookUrl: 'https://hooks.example.com/r',
		browsers: [],
	},
	channels: { email: true, discord: true, webhook: true, push: false, emailIfUnreached: false },
	alert: {
		alertId: 7,
		firingId: 70,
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
		servers: [
			{
				id: 3122274,
				price: 96.42,
				spec: 'Intel Core i7-6700 · 64 GB · 2 × 512 GB NVMe · FSN1-DC14',
				url: 'https://www.hetzner.com/sb/?freetext=3122274',
			},
			{
				id: 3122275,
				price: 98.2,
				spec: 'Intel Xeon E3-1275 v6 · 64 GB ECC · 2 × 480 GB SATA · NBG1-DC3',
				url: 'https://www.hetzner.com/sb/?freetext=3122275',
			},
		],
		keepUntil: null,
		lastEmailToday: false,
	},
	...overrides,
});

const cloudAlert = (channels: ChannelPrefs): Extract<Notification, { kind: 'cloud-availability' }> => ({
	kind: 'cloud-availability',
	recipient: {
		email: 'a@example.com',
		discordWebhookUrl: 'https://discord.com/api/webhooks/x',
		webhookUrl: 'https://hooks.example.com/r',
		browsers: [],
	},
	channels,
	matches: [
		{
			alert: {
				id: 'c1',
				name: 'CAX',
				notify: { email: true, discord: true, webhook: true, push: false, emailIfUnreached: false },
				keepUntil: null,
			},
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
		const req = renderWebhook(priceAlert(), APP);
		const payload = JSON.parse(req.body);

		expect(Object.keys(payload)).toEqual(['event', 'version', 'alert', 'trigger', 'auctions', 'url', 'triggeredAt', 'title', 'message']);
		expect(payload).toMatchObject({
			event: 'price_alert.triggered',
			version: 1,
			alert: { id: 7, name: 'Cheap AX42', targetPrice: 100, vatRate: 19 },
			trigger: { price: 96.42, lowestAuctionPrice: 79.5 },
			auctions: [
				{ id: 3122274, price: 79.5, seen: '2026-12-07T10:00:00.000Z' },
				{ id: 3122275, price: 81, seen: '2026-12-07T10:00:00.000Z' },
			],
			url: 'https://radar.iodev.org/alerts?view=70',
		});
		expect(req.headers['Content-Type']).toBe('application/json');
	});

	it('price-alert JSON says it in a title and message, which Gotify requires', () => {
		const payload = JSON.parse(renderWebhook(priceAlert(), APP).body);

		expect(payload.title).toBe('Price alert "Cheap AX42"');
		expect(payload.message).toBe(
			[
				'2 servers from €96.42 a month (incl. 19% VAT and IPv4)',
				'Intel Core i7-6700 · 64 GB · 2 × 512 GB NVMe · FSN1-DC14',
				'https://radar.iodev.org/alerts?view=70',
			].join('\n'),
		);
	});

	it('cloud-alert JSON has the envelope and field names pinned by the contract', () => {
		const req = renderWebhook(cloudAlert({ email: true, discord: true, webhook: true, push: false, emailIfUnreached: false }), APP);
		const payload = JSON.parse(req.body);

		expect(Object.keys(payload)).toEqual(['event', 'version', 'changes', 'url', 'triggeredAt', 'title', 'message']);
		expect(payload.changes).toEqual([
			{
				alert: { id: 'c1', name: 'CAX' },
				serverType: { id: 10, name: 'cax11' },
				location: { id: 1, name: 'fsn1' },
				eventType: 'available',
			},
		]);
		expect(payload.url).toBe('https://radar.iodev.org/alerts?tab=cloud-alerts');
		expect(payload.title).toBe('CAX11 is in stock in FSN1');
		expect(payload.message).toBe('CAX11 is in stock in FSN1 (alert "CAX")\nhttps://radar.iodev.org/alerts?tab=cloud-alerts');
	});
});

describe('email text', () => {
	it('never ends a line with trailing whitespace (DKIM body hash)', () => {
		for (const text of [
			renderEmail(priceAlert(), APP).text,
			renderEmail(cloudAlert({ email: true, discord: false, webhook: false, push: false, emailIfUnreached: false }), APP).text,
		]) {
			expect(text).not.toMatch(/[ \t]$/m);
			expect(text).not.toMatch(/\s$/);
		}
	});

	it('names the price alert, its target and the matched servers', () => {
		const { subject, text } = renderEmail(priceAlert(), APP);
		expect(subject).toBe('Price alert "Cheap AX42": 2 servers from €96.42');
		expect(text).toContain('found 2 servers at or below €100.00 a month (incl. 19% VAT and IPv4).');
		expect(text).toContain(
			'  €96.42  Intel Core i7-6700 · 64 GB · 2 × 512 GB NVMe · FSN1-DC14\n          https://www.hetzner.com/sb/?freetext=3122274',
		);
		expect(text).toContain(`Still there? Check before you rush:\n  ${APP}/alerts?view=70\n`);
		expect(text).toContain('This alert has fired and is now closed.');
	});

	it('says until when an alert keeps watching, and when its emails for the day are used up', () => {
		const kept = { ...priceAlert().alert, keepUntil: '2027-01-18 19:45:19' };
		const { text } = renderEmail(priceAlert({ alert: kept }), APP);
		expect(text).toContain(`This alert keeps watching until 18 January 2027. Change or stop it at ${APP}/alerts`);
		expect(text).not.toContain('now closed');
		expect(text).not.toContain('last email');

		const last = renderEmail(priceAlert({ alert: { ...kept, lastEmailToday: true } }), APP).text;
		expect(last).toContain('This is the last email for this alert today: it sends at most 3 a day.');
	});

	it('writes net prices as excl. VAT', () => {
		const base = priceAlert().alert;
		const { text } = renderEmail(priceAlert({ alert: { ...base, vatRate: 0, includesIpv4: false } }), APP);
		expect(text).toContain('(excl. VAT).');
	});

	it('lists at most ten servers and counts the rest', () => {
		const base = priceAlert().alert;
		const servers = Array.from({ length: 13 }, (_, i) => ({ id: i, price: 90 + i, spec: `Server ${i}`, url: `https://h/${i}` }));
		const { subject, text } = renderEmail(priceAlert({ alert: { ...base, servers } }), APP);
		expect(subject).toBe('Price alert "Cheap AX42": 13 servers from €96.42');
		expect(text).toContain('Server 9');
		expect(text).not.toContain('Server 10');
		expect(text).toContain('…and 3 more');
	});

	it('names one cloud change in the subject and links to the Console when in stock', () => {
		const { subject, text } = renderEmail(
			cloudAlert({ email: true, discord: false, webhook: false, push: false, emailIfUnreached: false }),
			APP,
		);
		expect(subject).toBe('CAX11 is in stock in FSN1');
		expect(text).toContain('  In stock   CAX11 in FSN1 (alert "CAX")');
		expect(text).toContain('Create it: https://console.hetzner.com/create/server?type=cax11&');
		expect(text).toContain(
			`This alert has fired and is paused. Re-arm it for the next change, or let it keep watching for 30 days:\n  ${APP}/alerts?tab=cloud-alerts&rearm=c1\n`,
		);
	});

	it('says until when a cloud alert keeps watching and when it can email again', () => {
		const notification = cloudAlert({ email: true, discord: false, webhook: false, push: false, emailIfUnreached: false });
		notification.matches[0].alert.keepUntil = '2027-01-18 19:45:19';
		const { text } = renderEmail(notification, APP);
		expect(text).toContain('This alert keeps watching until 18 January 2027, with at most one email every 8 hours.');
		expect(text).not.toContain('paused');
	});

	it('reports a sold-out type without good news or a Console link', () => {
		const notification = cloudAlert({ email: true, discord: false, webhook: false, push: false, emailIfUnreached: false });
		notification.matches[0].change.eventType = 'unavailable';
		const { subject, text } = renderEmail(notification, APP);
		expect(subject).toBe('CAX11 is sold out in FSN1');
		expect(text).toContain('  Sold out   CAX11 in FSN1 (alert "CAX")');
		expect(text).not.toContain('console.hetzner.com');
		expect(text.toLowerCase()).not.toContain('good news');
	});

	it("links to the email's page to keep watching or stop, when it has one", () => {
		const token = 'f0e1d2c3-0000-4000-8000-000000000000';
		const page = `${APP}/alert-email/${token}`;
		const closed = renderEmail({ ...priceAlert(), emailToken: token }, APP).text;
		expect(closed).toContain(`This alert has fired and is now closed. To keep it watching for 30 days:\n  ${page}\n`);
		const kept = priceAlert({ alert: { ...priceAlert().alert, keepUntil: '2027-01-18 19:45:19' } });
		expect(renderEmail({ ...kept, emailToken: token }, APP).text).toContain(
			`This alert keeps watching until 18 January 2027. Got one, or no longer looking? Stop it:\n  ${page}\n`,
		);
		const paused = renderEmail(
			{ ...cloudAlert({ email: true, discord: false, webhook: false, push: false, emailIfUnreached: false }), emailToken: token },
			APP,
		).text;
		expect(paused).toContain(`This alert has fired and is paused. To keep it watching for 30 days:\n  ${page}\n`);
		expect(paused).not.toContain('rearm=');
		const watching = cloudAlert({ email: true, discord: false, webhook: false, push: false, emailIfUnreached: false });
		watching.matches[0].alert.keepUntil = '2027-01-18 19:45:19';
		expect(renderEmail({ ...watching, emailToken: token }, APP).text).toContain(`Got one, or no longer looking? Stop it:\n  ${page}\n`);
		watching.matches[0].change.eventType = 'unavailable';
		expect(renderEmail({ ...watching, emailToken: token }, APP).text).toContain(`No longer needed? Stop it:\n  ${page}\n`);
	});

	it('counts several cloud changes in the subject', () => {
		const notification = cloudAlert({ email: true, discord: false, webhook: false, push: false, emailIfUnreached: false });
		const first = notification.matches[0];
		notification.matches.push({
			alert: { ...first.alert, id: 'c2', name: 'Arm' },
			change: { ...first.change, locationId: 2, locationName: 'hel1' },
		});
		const { subject, text } = renderEmail(notification, APP);
		expect(subject).toBe('Hetzner Cloud: 2 availability changes');
		expect(text).toContain('These alerts have fired and are paused.');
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
		expect(d.email).toHaveBeenCalledWith(
			'a@example.com',
			expect.objectContaining({ subject: 'Price alert "Cheap AX42": 2 servers from €96.42' }),
		);
	});

	it('does nothing for channels the user has not enabled', async () => {
		const d = fakeDeliverers();
		const results = await dispatch(
			priceAlert({ channels: { email: false, discord: false, webhook: false, push: false, emailIfUnreached: false } }),
			d,
			APP,
		);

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
		const results = await dispatch(
			priceAlert({ channels: { email: true, discord: false, webhook: false, push: false, emailIfUnreached: false } }),
			d,
			APP,
		);
		expect(results).toEqual([{ channel: 'email', success: false, error: 'Sender not allowed' }]);
	});
});
