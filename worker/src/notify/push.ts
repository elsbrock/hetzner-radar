/**
 * Web Push: encrypts a message for one browser (RFC 8291, aes128gcm), signs it
 * with the server's VAPID key (RFC 8292) and hands it to the browser's push
 * service. Delivery only; what the message says is up to the caller.
 */

import type { BrowserSubscription } from '@server-radar/core';

const REQUEST_TIMEOUT_MS = 5_000;
/** A VAPID token may live 24 hours at most. */
const TOKEN_LIFETIME_S = 12 * 60 * 60;
/** Every push service takes 4096 bytes: the header (86), the padding byte, the tag (16) and the text. */
const MAX_PLAINTEXT = 4096 - 86 - 1 - 16;
const RECORD_SIZE = 4096;

export type PushTarget = BrowserSubscription;

export interface VapidKeys {
	/** Uncompressed P-256 point, base64url: what the browser subscribes with. */
	publicKey: string;
	/** The private scalar, base64url. */
	privateKey: string;
	/** Who sends: an https: or mailto: address. */
	subject: string;
}

export interface PushOptions {
	/** Seconds the push service keeps the message for a browser it cannot reach. */
	ttl: number;
	/** A newer message replaces an undelivered one with the same topic: up to 32 base64url characters. */
	topic?: string;
}

/** `gone`: the push service says the subscription no longer exists. It can be wrong once: see `pushOutcome`. */
export type PushResult = { status: 'accepted' } | { status: 'gone' } | { status: 'failed'; httpStatus?: number; reason: string };

const utf8 = new TextEncoder();

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
	const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
	return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function toBase64Url(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

/** The P-256 key as a JWK, from its uncompressed point and, for a private key, its scalar. */
function p256Jwk(point: Uint8Array, privateKey?: string): JsonWebKey {
	if (point.length !== 65 || point[0] !== 4) throw new Error('Not an uncompressed P-256 public key');
	const jwk: JsonWebKey = { kty: 'EC', crv: 'P-256', x: toBase64Url(point.slice(1, 33)), y: toBase64Url(point.slice(33)) };
	return privateKey ? { ...jwk, d: privateKey } : jwk;
}

async function hkdf(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
	const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
	return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** The one-time values of a message. Random, except in the test against the RFC's example. */
export interface MessageSecrets {
	salt: Uint8Array<ArrayBuffer>;
	/** Uncompressed point and scalar of the sender's one-time key. */
	publicKey: Uint8Array<ArrayBuffer>;
	privateKey: string;
}

async function newSecrets(): Promise<MessageSecrets> {
	const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
	const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
	return {
		salt: crypto.getRandomValues(new Uint8Array(16)),
		publicKey: concat(Uint8Array.of(4), fromBase64Url(jwk.x!), fromBase64Url(jwk.y!)),
		privateKey: jwk.d!,
	};
}

/** The request body: header, then the message as a single encrypted record. */
export async function encryptPush(target: PushTarget, text: string, secrets?: MessageSecrets): Promise<Uint8Array<ArrayBuffer>> {
	const plaintext = utf8.encode(text);
	if (plaintext.length > MAX_PLAINTEXT) throw new Error(`Push message too long: ${plaintext.length} bytes`);
	const { salt, publicKey, privateKey } = secrets ?? (await newSecrets());
	const browserKey = fromBase64Url(target.p256dh);

	const curve = { name: 'ECDH', namedCurve: 'P-256' };
	const own = await crypto.subtle.importKey('jwk', p256Jwk(publicKey, privateKey), curve, false, ['deriveBits']);
	const theirs = await crypto.subtle.importKey('jwk', p256Jwk(browserKey), curve, false, []);
	// workers-types names this field `$public`; the runtime takes the standard one.
	const algorithm = { name: 'ECDH', public: theirs } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0];
	const shared = new Uint8Array(await crypto.subtle.deriveBits(algorithm, own, 256));

	const secret = await hkdf(shared, fromBase64Url(target.auth), concat(utf8.encode('WebPush: info\0'), browserKey, publicKey), 32);
	const contentKey = await hkdf(secret, salt, utf8.encode('Content-Encoding: aes128gcm\0'), 16);
	const nonce = await hkdf(secret, salt, utf8.encode('Content-Encoding: nonce\0'), 12);

	const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
	// 2 marks the last record; there is no further padding.
	const record = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(plaintext, Uint8Array.of(2)));

	const size = new Uint8Array(4);
	new DataView(size.buffer).setUint32(0, RECORD_SIZE);
	return concat(salt, size, Uint8Array.of(publicKey.length), publicKey, new Uint8Array(record));
}

/** The Authorization header that proves who sends, for one push service. */
export async function vapidAuthorization(endpoint: string, keys: VapidKeys, now = Date.now()): Promise<string> {
	const part = (value: unknown) => toBase64Url(utf8.encode(JSON.stringify(value)));
	const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + TOKEN_LIFETIME_S, sub: keys.subject };
	const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
	const jwk = p256Jwk(fromBase64Url(keys.publicKey), keys.privateKey);
	const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
	const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8.encode(unsigned));
	return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${keys.publicKey}`;
}

/** Google's push service can call a subscription gone in its first second or so. */
const GONE_RETRY_MS = 3000;

/** Sends one message to one browser, once more if it is called gone. Never throws. */
export async function sendPush(...args: Parameters<typeof sendOnce>): Promise<PushResult> {
	const result = await sendOnce(...args);
	if (result.status !== 'gone') return result;
	await new Promise((resolve) => setTimeout(resolve, GONE_RETRY_MS));
	return sendOnce(...args);
}

async function sendOnce(
	target: PushTarget,
	text: string,
	keys: VapidKeys,
	options: PushOptions,
	fetcher: typeof fetch = fetch,
): Promise<PushResult> {
	try {
		const headers: Record<string, string> = {
			Authorization: await vapidAuthorization(target.endpoint, keys),
			'Content-Encoding': 'aes128gcm',
			'Content-Type': 'application/octet-stream',
			TTL: String(options.ttl),
			Urgency: 'high',
		};
		if (options.topic) headers.Topic = options.topic;
		const response = await fetcher(target.endpoint, {
			method: 'POST',
			headers,
			body: await encryptPush(target, text),
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (response.ok) return { status: 'accepted' };
		if (response.status === 404 || response.status === 410) {
			console.warn(`[push] ${new URL(target.endpoint).host} returned ${response.status}: subscription gone`);
			return { status: 'gone' };
		}
		const reason = (await response.text().catch(() => '')).trim().slice(0, 200) || response.statusText;
		// The endpoint is a secret address: name only its service.
		console.error(`[push] ${new URL(target.endpoint).host} returned ${response.status}: ${reason}`);
		return { status: 'failed', httpStatus: response.status, reason };
	} catch (error) {
		console.error('[push] request failed', error);
		return { status: 'failed', reason: error instanceof Error ? error.message : String(error) };
	}
}
