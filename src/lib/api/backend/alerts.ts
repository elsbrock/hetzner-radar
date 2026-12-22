import { ALERT_KEEP_DAYS } from '@server-radar/core';
import { toDate } from '#lib/format.ts';
export const MAX_NAME_LENGTH = 100;
export const MAX_ALERTS = 5;
/** SQLite date modifier. Null instead makes datetime() null: the alert is one-shot. */
const KEEP = `+${ALERT_KEEP_DAYS} days`;

export interface PriceAlert {
	id: string;
	user_id: string;
	name: string;
	filter: string;
	price: number;
	vat_rate: number;
	/** Whether the target price includes the IPv4 address. */
	includes_ipv4_cost: boolean;
	email_notifications: boolean;
	discord_notifications: boolean;
	webhook_notifications: boolean;
	push_notifications: boolean;
	created_at: Date;
	/** Until when the alert stays after firing. Null or past: it fires once and closes. */
	keep_until: Date | null;
}

export interface PriceAlertHistory {
	id: string;
	user_id: string;
	alert_id: string;
	name: string;
	filter: string;
	price: number;
	trigger_price: number;
	vat_rate: number; // Added VAT rate
	email_notifications: boolean;
	discord_notifications: boolean;
	webhook_notifications: boolean;
	push_notifications: boolean;
	triggered_at: Date;
	/** How often the alert has fired in all; this row is the latest. */
	firings: number;
}

export interface UserAlerts {
	activeResults: PriceAlert[];
	triggeredResults: PriceAlertHistory[];
}

type PriceAlertRow = {
	id: string;
	user_id: string;
	name: string;
	filter: string;
	price: number;
	vat_rate: number;
	includes_ipv4_cost: number | boolean | null;
	email_notifications: number | boolean;
	discord_notifications: number | boolean;
	webhook_notifications: number | boolean;
	push_notifications: number | boolean;
	created_at: string;
	keep_until: string | null;
};

type PriceAlertHistoryRow = {
	id: string;
	user_id: string;
	alert_id: string;
	name: string;
	filter: string;
	price: number;
	trigger_price: number;
	vat_rate: number;
	email_notifications: number | boolean;
	discord_notifications: number | boolean;
	webhook_notifications: number | boolean;
	push_notifications: number | boolean;
	triggered_at: string;
	firings: number;
};

function parsePriceAlert(raw: PriceAlertRow): PriceAlert {
	return {
		...raw,
		// NULL predates the column; the column default is true.
		includes_ipv4_cost: raw.includes_ipv4_cost !== 0 && raw.includes_ipv4_cost !== false,
		email_notifications: Boolean(raw.email_notifications),
		discord_notifications: Boolean(raw.discord_notifications),
		webhook_notifications: Boolean(raw.webhook_notifications),
		push_notifications: Boolean(raw.push_notifications),
		created_at: toDate(raw.created_at),
		keep_until: raw.keep_until ? toDate(raw.keep_until) : null
	};
}

function parsePriceAlertHistory(raw: PriceAlertHistoryRow): PriceAlertHistory {
	return {
		...raw,
		email_notifications: Boolean(raw.email_notifications),
		discord_notifications: Boolean(raw.discord_notifications),
		webhook_notifications: Boolean(raw.webhook_notifications),
		push_notifications: Boolean(raw.push_notifications),
		triggered_at: toDate(raw.triggered_at)
	};
}

export async function getAlertsForUser(db: DB, userId: string): Promise<UserAlerts> {
	const activeResultsRaw = await db
		.prepare('SELECT * FROM price_alert WHERE user_id = ? ORDER BY created_at DESC')
		.bind(userId)
		.all<PriceAlertRow>();

	const triggeredResultsRaw = await db
		.prepare(
			// One row per alert, its latest firing: one that keeps watching would fill the list.
			`SELECT * FROM (
				SELECT h.*,
					COUNT(*) OVER (PARTITION BY COALESCE(alert_id, id)) AS firings,
					ROW_NUMBER() OVER (PARTITION BY COALESCE(alert_id, id) ORDER BY id DESC) AS newest
				FROM price_alert_history h WHERE user_id = ?
			) WHERE newest = 1 ORDER BY triggered_at DESC LIMIT 10`
		)
		.bind(userId)
		.all<PriceAlertHistoryRow>();

	const activeResults: PriceAlert[] = activeResultsRaw.results.map(parsePriceAlert);
	const triggeredResults: PriceAlertHistory[] =
		triggeredResultsRaw.results.map(parsePriceAlertHistory);

	return {
		activeResults,
		triggeredResults
	};
}

export async function isBelowMaxAlerts(db: DB, userId: string): Promise<boolean> {
	const result = await db
		.prepare('SELECT COUNT(*) as count FROM price_alert WHERE user_id = ?')
		.bind(userId)
		.first<{ count: number }>();

	return (result?.count ?? 0) < MAX_ALERTS;
}

export async function createAlert(
	db: DB,
	userId: string,
	name: string,
	filter: string,
	price: string,
	vatRate: number,
	emailNotifications: boolean = true,
	discordNotifications: boolean = false,
	webhookNotifications: boolean = false,
	includesIpv4: boolean = true,
	keepWatching: boolean = false,
	pushNotifications: boolean = false
): Promise<string> {
	try {
		// Whole euros.
		const priceInt = parseInt(price, 10);
		if (isNaN(priceInt)) {
			throw new Error('Invalid price value');
		}

		const created = await db
			.prepare(
				"INSERT INTO price_alert (user_id, name, filter, price, vat_rate, includes_ipv4_cost, email_notifications, discord_notifications, webhook_notifications, push_notifications, keep_until) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?)) RETURNING id"
			)
			.bind(
				userId,
				name,
				filter,
				priceInt,
				vatRate,
				includesIpv4 ? 1 : 0,
				emailNotifications,
				discordNotifications,
				webhookNotifications,
				pushNotifications,
				keepWatching ? KEEP : null
			)
			.first<{ id: number }>();
		return String(created!.id);
	} catch (error) {
		console.error(`Failed to create alert for user ${userId}:`, error);
		throw new Error('Could not create alert. Please try again later.', {
			cause: error
		});
	}
}

/** False when there is no such alert, e.g. because it has fired and closed. */
export async function updateAlert(
	db: DB,
	userId: string,
	alertId: string,
	name: string,
	price: string,
	emailNotifications?: boolean,
	discordNotifications?: boolean,
	webhookNotifications?: boolean,
	/** True renews the time it keeps watching; false makes it one-shot. */
	keepWatching?: boolean,
	pushNotifications?: boolean
): Promise<boolean> {
	try {
		// Convert price from string to integer (cents)
		const priceInt = parseInt(price, 10);
		if (isNaN(priceInt)) {
			throw new Error('Invalid price value');
		}

		let sql = 'UPDATE price_alert SET name = ?, price = ?';
		const params: Array<string | number | null> = [name, priceInt];

		// Add notification preferences if provided
		if (emailNotifications !== undefined) {
			sql += ', email_notifications = ?';
			params.push(emailNotifications ? 1 : 0);
		}
		if (discordNotifications !== undefined) {
			sql += ', discord_notifications = ?';
			params.push(discordNotifications ? 1 : 0);
		}
		if (webhookNotifications !== undefined) {
			sql += ', webhook_notifications = ?';
			params.push(webhookNotifications ? 1 : 0);
		}
		if (pushNotifications !== undefined) {
			sql += ', push_notifications = ?';
			params.push(pushNotifications ? 1 : 0);
		}
		if (keepWatching !== undefined) {
			sql += ", keep_until = datetime('now', ?)";
			params.push(keepWatching ? KEEP : null);
		}

		sql += ' WHERE user_id = ? AND id = ? RETURNING id';
		params.push(userId, alertId);

		const updated = await db
			.prepare(sql)
			.bind(...params)
			.first();
		return Boolean(updated);
	} catch (error) {
		console.error(`Failed to update alert ${alertId} for user ${userId}:`, error);
		throw new Error('Could not update alert. Please try again later.', {
			cause: error
		});
	}
}

export async function deleteAlert(db: DB, alertId: string, userId: string): Promise<void> {
	try {
		await db
			.prepare('DELETE FROM price_alert WHERE user_id = ? AND id = ?')
			.bind(userId, alertId)
			.run();
	} catch (error) {
		console.error(`Failed to delete alert ${alertId} for user ${userId}:`, error);
		throw new Error('Could not delete alert. Please try again later.', {
			cause: error
		});
	}
}
