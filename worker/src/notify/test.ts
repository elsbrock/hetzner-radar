import type { TestChannel, TestNotificationResult } from '@server-radar/core';
import { renderTestDiscord, renderTestWebhook, type WebhookRequest } from './render';

const REQUEST_TIMEOUT_MS = 10_000;
/** Response bodies can be large; only the head is useful as a reason. */
const MAX_REASON = 200;

/**
 * Sends a channel's test message and reports what the endpoint said, so the
 * user learns why a test failed (rate limit, auth, format) instead of a bare
 * "check your URL". The app validates the URL; this refuses anything not HTTPS.
 */
export async function sendTest(
	channel: TestChannel,
	url: string,
	appUrl: string,
	fetcher: typeof fetch = fetch,
): Promise<TestNotificationResult> {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return { success: false, reason: 'Not a valid URL.' };
	}
	if (parsed.protocol !== 'https:') return { success: false, reason: 'Only HTTPS endpoints are supported.' };

	const request: WebhookRequest =
		channel === 'discord'
			? { body: JSON.stringify(renderTestDiscord()), headers: { 'Content-Type': 'application/json' } }
			: renderTestWebhook(url, appUrl);

	try {
		const response = await fetcher(url, {
			method: 'POST',
			headers: request.headers,
			body: request.body,
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (response.ok) return { success: true, status: response.status };
		let body = '';
		try {
			body = (await response.text()).trim().slice(0, MAX_REASON);
		} catch {
			// The status is enough without the body.
		}
		console.error(`[notify] test ${channel} returned ${response.status}`);
		return { success: false, status: response.status, reason: body || response.statusText || `HTTP ${response.status}` };
	} catch (error) {
		console.error(`[notify] test ${channel} failed`, error);
		return { success: false, reason: error instanceof Error ? error.message : String(error) };
	}
}
