export interface UserNotificationPreferences {
	email: boolean;
	discord: boolean;
	webhook: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: UserNotificationPreferences = {
	email: true,
	discord: false,
	webhook: false
};

export interface User {
	id: string;
	email: string;
	discord_webhook_url?: string | null;
	webhook_url?: string | null;
	notification_preferences?: UserNotificationPreferences | null;
	created_at: string;
}

export async function getUser(db: DB, userId: string): Promise<User | null> {
	type UserRow = {
		id: string;
		email: string;
		discord_webhook_url?: string | null;
		webhook_url?: string | null;
		notification_preferences?: string | null;
		created_at: string;
	};

	const result = await db
		.prepare(
			'SELECT id, email, discord_webhook_url, webhook_url, notification_preferences, created_at FROM user WHERE id = ?'
		)
		.bind(userId)
		.first<UserRow>();

	if (!result) return null;

	return {
		...result,
		// Merge over defaults so preferences stored before a channel existed pick up its default
		notification_preferences: {
			...DEFAULT_NOTIFICATION_PREFERENCES,
			...(result.notification_preferences ? JSON.parse(result.notification_preferences) : {})
		}
	};
}

export async function updateUserDiscordWebhook(db: DB, userId: string, webhookUrl: string | null) {
	await db
		.prepare('UPDATE user SET discord_webhook_url = ? WHERE id = ?')
		.bind(webhookUrl, userId)
		.run();
}

export async function updateUserNotificationPreferences(
	db: DB,
	userId: string,
	preferences: UserNotificationPreferences
) {
	await db
		.prepare('UPDATE user SET notification_preferences = ? WHERE id = ?')
		.bind(JSON.stringify(preferences), userId)
		.run();
}

export async function updateUserWebhookUrl(db: DB, userId: string, webhookUrl: string | null) {
	await db.prepare('UPDATE user SET webhook_url = ? WHERE id = ?').bind(webhookUrl, userId).run();
}

export function validateDiscordWebhookUrl(url: string): boolean {
	try {
		const urlObj = new URL(url);
		if (urlObj.protocol !== 'https:') return false;
		return urlObj.hostname === 'discord.com' || urlObj.hostname === 'discordapp.com';
	} catch {
		return false;
	}
}

/** Loopback, private, link-local, carrier-grade NAT, multicast and reserved. */
const PRIVATE_IPV4 =
	/^(0|10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[345]\d)\./;

/**
 * Validate a generic webhook URL: https only, and no localhost or
 * private-range IP literals (basic SSRF hygiene for server-side delivery).
 * ntfy.sh is refused: it limits senders by IP, and the engine's are shared, so
 * nothing sent there arrives.
 */
export function validateWebhookUrl(url: string): boolean {
	try {
		const urlObj = new URL(url);
		if (urlObj.protocol !== 'https:') return false;

		// Without the root dot: "localhost." is localhost.
		const host = urlObj.hostname.toLowerCase().replace(/\.$/, '');
		if (host === 'localhost' || host.endsWith('.localhost')) return false;
		if (host === 'ntfy.sh') return false;

		// URL has already written any IPv4 spelling (hex, octal, one number) as four decimals.
		if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return !PRIVATE_IPV4.test(host);
		// Only global unicast (2000::/3): leaves out loopback, private, link-local and mapped IPv4.
		if (host.startsWith('[')) return /^\[[23][0-9a-f]{3}:/.test(host);
		return true;
	} catch {
		return false;
	}
}
