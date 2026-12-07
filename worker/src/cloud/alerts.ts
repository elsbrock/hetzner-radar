/**
 * Cloud availability alerts: match this poll's changes to armed alerts, notify
 * each user once, then record the trigger and disarm the alert. Alerts are one-shot.
 */

import type { Deliverers } from '../notify/dispatch';
import { dispatch } from '../notify/dispatch';
import type { ChannelPrefs, CloudMatch, Notification, Recipient } from '../notify/types';
import type { AvailabilityChange } from './hetzner-cloud';

interface CloudAlertRow {
	id: string;
	user_id: string;
	name: string;
	server_type_ids: string;
	location_ids: string;
	alert_on: 'available' | 'unavailable' | 'both';
	email_notifications: number;
	discord_notifications: number;
	webhook_notifications: number;
	created_at: string;
}

interface CloudUserRow {
	id: string;
	email: string;
	discord_webhook_url: string | null;
	webhook_url: string | null;
}

interface ParsedAlert {
	id: string;
	userId: string;
	name: string;
	serverTypeIds: number[];
	locationIds: number[];
	alertOn: CloudAlertRow['alert_on'];
	notify: ChannelPrefs;
}

function parseAlert(row: CloudAlertRow): ParsedAlert {
	return {
		id: row.id,
		userId: row.user_id,
		name: row.name,
		serverTypeIds: JSON.parse(row.server_type_ids) as number[],
		locationIds: JSON.parse(row.location_ids) as number[],
		alertOn: row.alert_on,
		notify: {
			email: Boolean(row.email_notifications),
			discord: Boolean(row.discord_notifications),
			webhook: Boolean(row.webhook_notifications),
		},
	};
}

function alertMatches(alert: ParsedAlert, change: AvailabilityChange): boolean {
	return (
		alert.serverTypeIds.includes(change.serverTypeId) &&
		alert.locationIds.includes(change.locationId) &&
		(alert.alertOn === 'both' || alert.alertOn === change.eventType)
	);
}

export interface CloudAlertSummary {
	matched: number;
	notified: number;
}

export async function processCloudChanges(
	db: D1Database,
	changes: AvailabilityChange[],
	deliverers: Deliverers,
	appUrl: string,
): Promise<CloudAlertSummary> {
	if (changes.length === 0) return { matched: 0, notified: 0 };

	const { results } = await db
		.prepare('SELECT * FROM cloud_availability_alert WHERE is_armed = 1 ORDER BY created_at')
		.all<CloudAlertRow>();
	const alerts = results.map(parseAlert);
	if (alerts.length === 0) return { matched: 0, notified: 0 };

	const pairs: Array<{ alert: ParsedAlert; change: AvailabilityChange }> = [];
	for (const change of changes) {
		for (const alert of alerts) {
			if (alertMatches(alert, change)) pairs.push({ alert, change });
		}
	}
	if (pairs.length === 0) return { matched: 0, notified: 0 };

	// Group by user so one poll sends one message per channel, not one per change.
	const usersById = new Map<string, CloudUserRow | null>();
	const byUser = new Map<string, CloudMatch[]>();
	for (const { alert, change } of pairs) {
		if (!usersById.has(alert.userId)) {
			usersById.set(
				alert.userId,
				await db
					.prepare('SELECT id, email, discord_webhook_url, webhook_url FROM user WHERE id = ?')
					.bind(alert.userId)
					.first<CloudUserRow>(),
			);
		}
		if (!usersById.get(alert.userId)) continue;
		const list = byUser.get(alert.userId) ?? [];
		list.push({ alert: { id: alert.id, name: alert.name, notify: alert.notify }, change });
		byUser.set(alert.userId, list);
	}

	let notified = 0;
	for (const [userId, matches] of byUser) {
		const user = usersById.get(userId)!;
		const recipient: Recipient = {
			email: user.email,
			discordWebhookUrl: user.discord_webhook_url,
			webhookUrl: user.webhook_url,
		};
		const notification: Notification = {
			kind: 'cloud-availability',
			recipient,
			channels: {
				email: matches.some((m) => m.alert.notify.email),
				discord: matches.some((m) => m.alert.notify.discord),
				webhook: matches.some((m) => m.alert.notify.webhook),
			},
			matches,
		};
		const results = await dispatch(notification, deliverers, appUrl);
		notified += results.filter((r) => r.success).length;
	}

	// History and disarm are recorded whether or not a message got through.
	const historyStmt = db.prepare(
		'INSERT INTO cloud_alert_history (id, alert_id, user_id, server_type_id, server_type_name, location_id, location_name, event_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
	);
	const disarmStmt = db.prepare('UPDATE cloud_availability_alert SET is_armed = 0 WHERE id = ?');
	const statements: D1PreparedStatement[] = [];
	const disarmed = new Set<string>();
	for (const { alert, change } of pairs) {
		statements.push(
			historyStmt.bind(
				crypto.randomUUID(),
				alert.id,
				alert.userId,
				change.serverTypeId,
				change.serverTypeName,
				change.locationId,
				change.locationName,
				change.eventType,
			),
		);
		if (!disarmed.has(alert.id)) {
			disarmed.add(alert.id);
			statements.push(disarmStmt.bind(alert.id));
		}
	}
	await db.batch(statements);

	return { matched: pairs.length, notified };
}
