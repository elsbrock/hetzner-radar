/** The browsers that take push notifications, and the record of what was sent to them (D1). */

import type { PushTarget } from './push';
import type { ChannelResult } from './types';

/** SQL: whether the user in `userColumn` has a browser that takes notifications. */
export const hasBrowser = (userColumn: string) => `EXISTS (SELECT 1 FROM push_subscription s WHERE s.user_id = ${userColumn})`;

/** Each user's browsers. A failure is logged and leaves them out: the other channels must still go out. */
export async function loadBrowsers(db: D1Database, userIds: string[]): Promise<Map<string, PushTarget[]>> {
	const browsers = new Map<string, PushTarget[]>();
	if (userIds.length === 0) return browsers;
	try {
		const { results } = await db
			.prepare('SELECT user_id, endpoint, p256dh, auth FROM push_subscription WHERE user_id IN (SELECT value FROM json_each(?))')
			.bind(JSON.stringify([...new Set(userIds)]))
			.all<PushTarget & { user_id: string }>();
		for (const { user_id, ...target } of results) {
			browsers.set(user_id, [...(browsers.get(user_id) ?? []), target]);
		}
	} catch (error) {
		console.error('[push] could not load browsers', error);
	}
	return browsers;
}

/** Stored before sending, so a click can find it. */
export function pushMessage(db: D1Database, id: string, userId: string, kind: 'price' | 'cloud'): D1PreparedStatement {
	return db.prepare('INSERT INTO push_message (id, user_id, kind) VALUES (?, ?, ?)').bind(id, userId, kind);
}

/**
 * What to write after sending: who took the message, and which browsers no
 * longer exist. Google's push service has called working subscriptions gone, so
 * one is deleted only when it is still gone a day after the first time.
 */
export function pushOutcome(db: D1Database, id: string | null, results: ChannelResult[]): D1PreparedStatement[] {
	const push = results.find((r) => r.channel === 'push');
	if (!push) return [];
	const statements: D1PreparedStatement[] = [];
	if (id && push.accepted) {
		statements.push(db.prepare('UPDATE push_message SET accepted = ? WHERE id = ?').bind(push.accepted, id));
	}
	const these = 'endpoint IN (SELECT value FROM json_each(?))';
	if (push.took?.length) {
		const took = JSON.stringify(push.took);
		statements.push(db.prepare(`UPDATE push_subscription SET gone_at = NULL WHERE gone_at IS NOT NULL AND ${these}`).bind(took));
	}
	if (push.gone?.length) {
		const gone = JSON.stringify(push.gone);
		statements.push(
			db.prepare(`DELETE FROM push_subscription WHERE gone_at <= datetime('now', '-1 day') AND ${these}`).bind(gone),
			db.prepare(`UPDATE push_subscription SET gone_at = CURRENT_TIMESTAMP WHERE gone_at IS NULL AND ${these}`).bind(gone),
		);
	}
	return statements;
}
