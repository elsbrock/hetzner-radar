import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encryptPush, sendPush, vapidAuthorization, type PushTarget, type VapidKeys } from '../notify/push';

const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'base64url'));

// The example of RFC 8291, section 5 and appendix A.
const target: PushTarget = {
	endpoint: 'https://push.example.net/push/JzLQ3raZJfFBR0aqvOMsLrt54w4rJUsV',
	p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
	auth: 'BTBZMqHH6r4Tts7J_aSIgg',
};
const SENDER_PUBLIC = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
const SENDER_PRIVATE = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';

const keys: VapidKeys = { publicKey: SENDER_PUBLIC, privateKey: SENDER_PRIVATE, subject: 'https://radar.iodev.org' };

describe('encryptPush', () => {
	it("produces the RFC's example message", async () => {
		const body = await encryptPush(target, 'When I grow up, I want to be a watermelon', {
			salt: bytes('DGv6ra1nlYgDCS1FRnbzlw'),
			publicKey: bytes(SENDER_PUBLIC),
			privateKey: SENDER_PRIVATE,
		});
		expect(Buffer.from(body).toString('base64url')).toBe(
			'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
		);
	});

	it('uses new secrets for each message', async () => {
		const [a, b] = await Promise.all([encryptPush(target, 'x'), encryptPush(target, 'x')]);
		expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
	});

	it('fills a request to 4096 bytes and refuses more', async () => {
		expect((await encryptPush(target, 'x'.repeat(3993))).length).toBe(4096);
		await expect(encryptPush(target, 'x'.repeat(3994))).rejects.toThrow('too long');
	});
});

describe('vapidAuthorization', () => {
	it('signs a token for the push service', async () => {
		const now = Date.UTC(2026, 11, 22);
		const header = await vapidAuthorization(target.endpoint, keys, now);
		const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
		expect(k).toBe(SENDER_PUBLIC);

		const [head, claims, signature] = token.split('.');
		expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toEqual({
			aud: 'https://push.example.net',
			exp: now / 1000 + 12 * 60 * 60,
			sub: 'https://radar.iodev.org',
		});
		const key = await crypto.subtle.importKey('raw', bytes(SENDER_PUBLIC), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
		const signed = new TextEncoder().encode(`${head}.${claims}`);
		expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(signature), signed)).toBe(true);
	});
});

describe('sendPush', () => {
	beforeEach(() => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	const send = (response: () => Promise<Response>) => {
		const fetcher = vi.fn<typeof fetch>(response);
		return { fetcher, result: sendPush(target, 'hello', keys, { ttl: 600, topic: 'price-7' }, fetcher) };
	};

	it('posts the message with its lifetime and topic', async () => {
		const { fetcher, result } = send(async () => new Response(null, { status: 201 }));
		expect(await result).toEqual({ status: 'accepted' });
		const [url, init] = fetcher.mock.calls[0];
		expect(url).toBe(target.endpoint);
		expect(init?.headers).toMatchObject({ TTL: '600', Topic: 'price-7', Urgency: 'high', 'Content-Encoding': 'aes128gcm' });
	});

	describe('to a subscription called gone', () => {
		beforeEach(() => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			// At once: the wait is the only timer that matters here.
			vi.spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void) => void queueMicrotask(run)) as never);
		});
		afterEach(() => vi.restoreAllMocks());

		it.each([404, 410])('reports it when a second try says so too (%i)', async (status) => {
			const { fetcher, result } = send(async () => new Response(null, { status }));
			expect(await result).toEqual({ status: 'gone' });
			expect(fetcher).toHaveBeenCalledTimes(2);
		});

		it('gets the message through when the second try is taken', async () => {
			let tries = 0;
			const { result } = send(async () => new Response(null, { status: tries++ ? 201 : 410 }));
			expect(await result).toEqual({ status: 'accepted' });
		});
	});

	it('keeps the subscription on any other refusal', async () => {
		const { result } = send(async () => new Response('slow down', { status: 429 }));
		expect(await result).toEqual({ status: 'failed', httpStatus: 429, reason: 'slow down' });
	});

	it('reports a network error', async () => {
		const { result } = send(async () => {
			throw new Error('timed out');
		});
		expect(await result).toEqual({ status: 'failed', reason: 'timed out' });
	});

	it('reports unusable browser keys', async () => {
		const result = await sendPush({ ...target, p256dh: 'AAAA' }, 'hello', keys, { ttl: 600 }, vi.fn<typeof fetch>());
		expect(result.status).toBe('failed');
	});
});
