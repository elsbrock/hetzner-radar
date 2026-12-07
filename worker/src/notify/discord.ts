import type { DiscordPayload } from './render';

/** Posts to a Discord webhook. Resolves false on a non-2xx response. */
export async function postDiscord(webhookUrl: string, payload: DiscordPayload): Promise<boolean> {
	try {
		const response = await fetch(webhookUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload),
		});
		if (!response.ok) {
			console.error(`[discord] webhook returned ${response.status} ${response.statusText}`);
		}
		return response.ok;
	} catch (error) {
		console.error('[discord] request failed', error);
		return false;
	}
}
