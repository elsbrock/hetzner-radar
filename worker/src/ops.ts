import type { Env } from './env';

/** Consecutive failed imports before the owner is told. */
export const FAILURE_REPORT_THRESHOLD = 3;

/** Posts a plain-text alert to the owner's ntfy topic, if configured. Never throws. */
export async function reportImportFailures(
	env: Pick<Env, 'OPS_NTFY_URL' | 'OPS_NTFY_TOKEN'>,
	streak: number,
	error: string,
): Promise<void> {
	if (!env.OPS_NTFY_URL) return;
	try {
		await fetch(env.OPS_NTFY_URL, {
			method: 'POST',
			headers: {
				'Content-Type': 'text/plain; charset=utf-8',
				Title: 'Server Radar import failing',
				...(env.OPS_NTFY_TOKEN ? { Authorization: `Bearer ${env.OPS_NTFY_TOKEN}` } : {}),
			},
			body: `${streak} consecutive auction imports failed. Last error: ${error}`.slice(0, 500),
		});
	} catch (err) {
		console.error('[ops] could not report import failures', err);
	}
}
