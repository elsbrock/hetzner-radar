import { ALERT_KEEP_DAYS } from '@server-radar/core';
import { toDate } from '#lib/format.ts';

const KEEP = `+${ALERT_KEEP_DAYS} days`;
export const MAX_CLOUD_ALERTS = 3;
export const MAX_NAME_LENGTH = 100;
/** Far more than Hetzner has server types or locations. The engine reads every alert's lists. */
const MAX_IDS = 200;

/** Reads a list of Hetzner IDs from untrusted input, each once; null when it is none. */
export function parseIds(value: unknown): number[] | null {
	if (!Array.isArray(value) || value.length > MAX_IDS) return null;
	if (!value.every((id) => Number.isSafeInteger(id) && id > 0)) return null;
	return [...new Set<number>(value)];
}

export interface CloudAvailabilityAlert {
	id: string;
	user_id: string;
	name: string;
	server_type_ids: number[];
	location_ids: number[];
	alert_on: 'available' | 'unavailable' | 'both';
	email_notifications: boolean;
	discord_notifications: boolean;
	webhook_notifications: boolean;
	push_notifications: boolean;
	is_armed: boolean;
	created_at: Date;
	/** Until when the alert stays armed after firing. Null or past: it fires once and pauses. */
	keep_until: Date | null;
}

export interface CloudAlertHistory {
	id: string;
	alert_id: string;
	user_id: string;
	server_type_id: number;
	server_type_name: string;
	location_id: number;
	location_name: string;
	event_type: 'available' | 'unavailable';
	triggered_at: Date;
}

export interface UserCloudAlerts {
	activeAlerts: CloudAvailabilityAlert[];
	triggeredAlerts: CloudAlertHistory[];
}

type CloudAlertRow = {
	id: string;
	user_id: string;
	name: string;
	server_type_ids: string;
	location_ids: string;
	alert_on: 'available' | 'unavailable' | 'both';
	email_notifications: number | boolean;
	discord_notifications: number | boolean;
	webhook_notifications: number | boolean;
	push_notifications: number | boolean;
	is_armed: number | boolean;
	created_at: string;
	keep_until: string | null;
};

type CloudAlertHistoryRow = {
	id: string;
	alert_id: string;
	user_id: string;
	server_type_id: number;
	server_type_name: string;
	location_id: number;
	location_name: string;
	event_type: 'available' | 'unavailable';
	triggered_at: string;
};

function parseCloudAlert(raw: CloudAlertRow): CloudAvailabilityAlert {
	return {
		...raw,
		server_type_ids: JSON.parse(raw.server_type_ids),
		location_ids: JSON.parse(raw.location_ids),
		email_notifications: Boolean(raw.email_notifications),
		discord_notifications: Boolean(raw.discord_notifications),
		webhook_notifications: Boolean(raw.webhook_notifications),
		push_notifications: Boolean(raw.push_notifications),
		is_armed: Boolean(raw.is_armed),
		created_at: toDate(raw.created_at),
		keep_until: raw.keep_until ? toDate(raw.keep_until) : null
	};
}

function parseCloudAlertHistory(raw: CloudAlertHistoryRow): CloudAlertHistory {
	return {
		...raw,
		triggered_at: toDate(raw.triggered_at)
	};
}

export async function getCloudAlertsForUser(db: DB, userId: string): Promise<UserCloudAlerts> {
	const activeAlertsRaw = await db
		.prepare('SELECT * FROM cloud_availability_alert WHERE user_id = ? ORDER BY created_at DESC')
		.bind(userId)
		.all<CloudAlertRow>();

	const triggeredAlertsRaw = await db
		.prepare(
			'SELECT * FROM cloud_alert_history WHERE user_id = ? ORDER BY triggered_at DESC LIMIT 20'
		)
		.bind(userId)
		.all<CloudAlertHistoryRow>();

	const activeAlerts: CloudAvailabilityAlert[] = activeAlertsRaw.results.map(parseCloudAlert);
	const triggeredAlerts: CloudAlertHistory[] =
		triggeredAlertsRaw.results.map(parseCloudAlertHistory);

	return {
		activeAlerts,
		triggeredAlerts
	};
}

export async function getCloudAlertById(
	db: DB,
	userId: string,
	alertId: string
): Promise<CloudAvailabilityAlert | null> {
	const result = await db
		.prepare('SELECT * FROM cloud_availability_alert WHERE id = ? AND user_id = ?')
		.bind(alertId, userId)
		.first<CloudAlertRow>();

	if (!result) {
		return null;
	}

	return parseCloudAlert(result);
}

export async function isBelowMaxCloudAlerts(db: DB, userId: string): Promise<boolean> {
	const result = await db
		.prepare('SELECT COUNT(*) as count FROM cloud_availability_alert WHERE user_id = ?')
		.bind(userId)
		.first<{ count: number }>();

	return (result?.count ?? 0) < MAX_CLOUD_ALERTS;
}

export async function createCloudAlert(
	db: DB,
	userId: string,
	name: string,
	serverTypeIds: number[],
	locationIds: number[],
	alertOn: 'available' | 'unavailable' | 'both',
	emailNotifications: boolean = true,
	discordNotifications: boolean = false,
	webhookNotifications: boolean = false,
	keepWatching: boolean = false,
	pushNotifications: boolean = false
): Promise<string> {
	const alertId = crypto.randomUUID();

	await db
		.prepare(
			`INSERT INTO cloud_availability_alert 
        (id, user_id, name, server_type_ids, location_ids, alert_on, email_notifications, discord_notifications, webhook_notifications, push_notifications, keep_until) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`
		)
		.bind(
			alertId,
			userId,
			name.slice(0, MAX_NAME_LENGTH),
			JSON.stringify(serverTypeIds),
			JSON.stringify(locationIds),
			alertOn,
			emailNotifications ? 1 : 0,
			discordNotifications ? 1 : 0,
			webhookNotifications ? 1 : 0,
			pushNotifications ? 1 : 0,
			keepWatching ? KEEP : null
		)
		.run();

	return alertId;
}

export async function updateCloudAlert(
	db: DB,
	userId: string,
	alertId: string,
	updates: {
		name?: string;
		serverTypeIds?: number[];
		locationIds?: number[];
		alertOn?: 'available' | 'unavailable' | 'both';
		emailNotifications?: boolean;
		discordNotifications?: boolean;
		webhookNotifications?: boolean;
		pushNotifications?: boolean;
		/** True arms it and renews the time it keeps watching; false makes it fire once. */
		keepWatching?: boolean;
	}
): Promise<void> {
	const setClauses: string[] = [];
	const values: (string | number | boolean | null)[] = [];

	if (updates.name !== undefined) {
		setClauses.push('name = ?');
		values.push(updates.name.slice(0, MAX_NAME_LENGTH));
	}
	if (updates.serverTypeIds !== undefined) {
		setClauses.push('server_type_ids = ?');
		values.push(JSON.stringify(updates.serverTypeIds));
	}
	if (updates.locationIds !== undefined) {
		setClauses.push('location_ids = ?');
		values.push(JSON.stringify(updates.locationIds));
	}
	if (updates.alertOn !== undefined) {
		setClauses.push('alert_on = ?');
		values.push(updates.alertOn);
	}
	if (updates.emailNotifications !== undefined) {
		setClauses.push('email_notifications = ?');
		values.push(updates.emailNotifications ? 1 : 0);
	}
	if (updates.discordNotifications !== undefined) {
		setClauses.push('discord_notifications = ?');
		values.push(updates.discordNotifications ? 1 : 0);
	}
	if (updates.webhookNotifications !== undefined) {
		setClauses.push('webhook_notifications = ?');
		values.push(updates.webhookNotifications ? 1 : 0);
	}
	if (updates.pushNotifications !== undefined) {
		setClauses.push('push_notifications = ?');
		values.push(updates.pushNotifications ? 1 : 0);
	}
	if (updates.keepWatching !== undefined) {
		// Whoever saves it sees what is in stock: nothing left to announce late.
		setClauses.push("keep_until = datetime('now', ?)", 'missed = NULL');
		values.push(updates.keepWatching ? KEEP : null);
		// Its owner is here and asks for the next change: no wait after an earlier email.
		if (updates.keepWatching) {
			setClauses.push('is_armed = 1', 'emailed_at = NULL');
		}
	}

	if (setClauses.length === 0) return;

	values.push(alertId, userId);

	await db
		.prepare(
			`UPDATE cloud_availability_alert SET ${setClauses.join(', ')} WHERE id = ? AND user_id = ?`
		)
		.bind(...values)
		.run();
}

export async function deleteCloudAlert(db: DB, userId: string, alertId: string): Promise<void> {
	await db
		.prepare('DELETE FROM cloud_availability_alert WHERE id = ? AND user_id = ?')
		.bind(alertId, userId)
		.run();
}

export async function rearmCloudAlert(db: DB, userId: string, alertId: string): Promise<void> {
	await db
		.prepare('UPDATE cloud_availability_alert SET is_armed = 1 WHERE id = ? AND user_id = ?')
		.bind(alertId, userId)
		.run();
}
