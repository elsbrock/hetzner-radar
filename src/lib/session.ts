import { env } from 'cloudflare:workers';
import { dev } from '$app/env';
import { fail, type RequestEvent } from '@sveltejs/kit';

type ActionHandler<R> = (event: RequestEvent) => Promise<R>;

export function rateLimit<R>(handler: ActionHandler<R>, action: string = 'default') {
	if (dev) {
		return handler;
	}
	return async (event: RequestEvent) => {
		const fingerprint = await networkLimitKey(event);

		const rateLimitKey = `rate_limit:${action}:${fingerprint}`;
		const rateLimiter = env.RATE_LIMIT;

		if (!rateLimiter) {
			return handler(event);
		}

		const { success } = await rateLimiter.limit({
			key: rateLimitKey
		});
		const notRateLimited = success;

		if (notRateLimited) {
			return handler(event);
		}

		// A failure, so forms show the message rather than an unexpected result.
		return fail(429, {
			success: false,
			error: 'Too many attempts. Please wait a minute and try again.'
		});
	};
}

/**
 * The client network, as rate limits should see it: an IPv4 address, or an
 * IPv6 /64, which one machine usually controls whole. Headers a client sets
 * (user agent, language) would let it pick a fresh limit with every request.
 */
export function networkKey(ip: string): string {
	// IPv4, including IPv4-mapped IPv6 (::ffff:192.0.2.1).
	const v4 = ip.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
	if (v4) return v4[1];
	if (!ip.includes(':')) return ip;
	const [head, tail = ''] = ip.toLowerCase().split('::');
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const groups = ip.includes('::')
		? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right]
		: left;
	return `${groups
		.slice(0, 4)
		.map((g) => g.replace(/^0+(?=.)/, ''))
		.join(':')}::/64`;
}

/** The client's network, hashed, as a rate limit key. */
export async function networkLimitKey(event: RequestEvent): Promise<string> {
	let ip = '';
	try {
		ip = event.getClientAddress();
	} catch {
		// No address (some test and build contexts): one shared limit.
	}
	const rawFingerprint = networkKey(ip);

	// Generate a hash from the combined string (SHA256)
	const encoder = new TextEncoder();
	const data = encoder.encode(rawFingerprint);
	const hashBuffer = await crypto.subtle.digest('SHA-256', data);
	const hashArray = Array.from(new Uint8Array(hashBuffer));
	const fingerprint = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');

	return fingerprint;
}
