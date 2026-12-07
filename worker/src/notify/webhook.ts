import type { WebhookRequest } from './render';

const REQUEST_TIMEOUT_MS = 10_000;

/** Posts a rendered webhook request. Resolves false on a non-2xx response, timeout or network error. */
export async function postWebhook(webhookUrl: string, request: WebhookRequest): Promise<boolean> {
	try {
		const response = await fetch(webhookUrl, {
			method: 'POST',
			headers: request.headers,
			body: request.body,
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (!response.ok) {
			console.error(`[webhook] returned ${response.status} ${response.statusText}`);
		}
		return response.ok;
	} catch (error) {
		console.error('[webhook] request failed', error);
		return false;
	}
}
