import { getConnectedApps, revokeConnectedApp } from '$lib/api/backend/connected-apps';
import { SESSION_COOKIE_NAME } from '$lib/api/backend/session';
import { getAuth } from '$lib/server/auth';
import { sendMail } from '$lib/mail';
import { fail, redirect, error } from '@sveltejs/kit';
import {
	DEFAULT_NOTIFICATION_PREFERENCES,
	getUser,
	updateUserDiscordWebhook,
	updateUserNotificationPreferences,
	updateUserWebhookUrl,
	validateDiscordWebhookUrl,
	validateWebhookUrl,
	type UserNotificationPreferences
} from '$lib/api/backend/user';
import type { TestChannel } from '@server-radar/core';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) {
		throw redirect(302, '/auth/login');
	}

	const env = event.platform?.env;
	const db = env?.DB;
	if (!db) {
		error(500, { message: 'Database connection error.' });
	}

	const user = await getUser(db, event.locals.user.id.toString());
	if (!user) {
		error(404, { message: 'User not found.' });
	}

	return {
		user: {
			email: user.email,
			discord_webhook_url: user.discord_webhook_url,
			webhook_url: user.webhook_url,
			notification_preferences: user.notification_preferences || DEFAULT_NOTIFICATION_PREFERENCES
		},
		connectedApps: await getConnectedApps(db, event.locals.user.id.toString())
	};
};

/**
 * Shared handler for the per-channel notification forms: persists the
 * channel's endpoint URL and its enabled flag in one submit. The channel is
 * only marked enabled when a URL is present.
 */
async function updateChannelSettings(
	event: Parameters<NonNullable<Actions[string]>>[0],
	channel: {
		label: string;
		prefKey: 'discord' | 'webhook';
		urlField: string;
		enabledField: string;
		validate: (url: string) => boolean;
		invalidMessage: string;
		removedMessage: string;
		persistUrl: typeof updateUserWebhookUrl;
	}
) {
	if (!event.locals.user) {
		error(401, { message: 'Authentication required.' });
	}

	const env = event.platform?.env;
	const db = env?.DB;
	if (!db) {
		error(500, { message: 'Database connection error.' });
	}

	const formData = await event.request.formData();
	const url = (formData.get(channel.urlField) as string) || '';
	const enabled = formData.get(channel.enabledField) === 'on';

	if (url && !channel.validate(url)) {
		return { success: false, error: channel.invalidMessage };
	}

	const userId = event.locals.user.id.toString();

	try {
		await channel.persistUrl(db, userId, url || null);

		const user = await getUser(db, userId);
		const preferences: UserNotificationPreferences = {
			...DEFAULT_NOTIFICATION_PREFERENCES,
			...user?.notification_preferences,
			[channel.prefKey]: enabled && !!url
		};
		await updateUserNotificationPreferences(db, userId, preferences);

		return {
			success: true,
			message: url ? `${channel.label} settings updated successfully.` : channel.removedMessage
		};
	} catch (err) {
		console.error(`Error updating ${channel.label} settings:`, err);
		return {
			success: false,
			error: `Failed to update ${channel.label} settings. Please try again.`
		};
	}
}

/**
 * Sends a channel's test message through the engine, which owns every
 * outbound notification, and words the outcome for the page. The endpoint's
 * own answer is passed on: "check your URL" is wrong when the URL is fine and
 * the endpoint rejected the request.
 */
async function sendTest(env: App.Platform['env'] | undefined, channel: TestChannel, url: string) {
	if (!env?.RADAR_WORKER) {
		return {
			success: false,
			error: 'Test notifications are unavailable right now. Please try again later.'
		};
	}
	try {
		const result = await env.RADAR_WORKER.sendTestNotification(channel, url);
		if (result.success) {
			return {
				success: true,
				message:
					channel === 'discord'
						? 'Test notification sent. Check your Discord channel.'
						: 'Test notification sent. Check your endpoint.'
			};
		}
		const detail = result.status
			? `${result.status}${result.reason ? ` — ${result.reason}` : ''}`
			: result.reason;
		return {
			success: false,
			error: detail
				? `The endpoint rejected the test: ${detail}`
				: 'Could not send the test notification. Please check the URL.'
		};
	} catch (err) {
		console.error('test notification failed', err);
		return {
			success: false,
			error: 'Could not send the test notification. Please try again later.'
		};
	}
}

export const actions: Actions = {
	updateDiscordSettings: (event) =>
		updateChannelSettings(event, {
			label: 'Discord',
			prefKey: 'discord',
			urlField: 'discord_webhook_url',
			enabledField: 'discord_notifications',
			validate: validateDiscordWebhookUrl,
			invalidMessage: 'Invalid Discord webhook URL. Please provide a valid Discord webhook URL.',
			removedMessage: 'Discord webhook removed.',
			persistUrl: updateUserDiscordWebhook
		}),

	updateWebhookSettings: (event) =>
		updateChannelSettings(event, {
			label: 'Webhook',
			prefKey: 'webhook',
			urlField: 'webhook_url',
			enabledField: 'webhook_notifications',
			validate: validateWebhookUrl,
			invalidMessage: 'Invalid webhook URL. Please provide a public HTTPS endpoint.',
			removedMessage: 'Webhook removed.',
			persistUrl: updateUserWebhookUrl
		}),

	testDiscordWebhook: async (event) => {
		if (!event.locals.user) {
			error(401, { message: 'Authentication required.' });
		}
		const db = event.platform?.env?.DB;
		if (!db) {
			error(500, { message: 'Database connection error.' });
		}
		// As for testWebhook: test the URL in the field, falling back to the stored one.
		const submittedUrl = (await event.request.formData())
			.get('discord_webhook_url')
			?.toString()
			.trim();
		const discordUrl =
			submittedUrl || (await getUser(db, event.locals.user.id.toString()))?.discord_webhook_url;
		if (!discordUrl) {
			return {
				success: false,
				error: 'No Discord webhook URL configured. Please add one first.'
			};
		}
		if (!validateDiscordWebhookUrl(discordUrl)) {
			return {
				success: false,
				error: 'Invalid Discord webhook URL. Please provide a valid Discord webhook URL.'
			};
		}
		return sendTest(event.platform?.env, 'discord', discordUrl);
	},

	testWebhook: async (event) => {
		if (!event.locals.user) {
			error(401, { message: 'Authentication required.' });
		}
		const db = event.platform?.env?.DB;
		if (!db) {
			error(500, { message: 'Database connection error.' });
		}

		// The Test button lives in the same form as the URL input, so test the URL
		// the user is looking at and fall back to the stored one.
		const submittedUrl = (await event.request.formData()).get('webhook_url')?.toString().trim();
		const webhookUrl =
			submittedUrl || (await getUser(db, event.locals.user.id.toString()))?.webhook_url;

		if (!webhookUrl) {
			return {
				success: false,
				error: 'No webhook URL configured. Please add one first.'
			};
		}
		if (!validateWebhookUrl(webhookUrl)) {
			return {
				success: false,
				error: 'Invalid webhook URL. Please provide a public HTTPS endpoint.'
			};
		}
		return sendTest(event.platform?.env, 'webhook', webhookUrl);
	},

	/**
	 * Revokes an MCP client's access to this account: its access tokens and the
	 * stored consent, so a future authorization must be approved again rather
	 * than resumed silently. The oauthApplication row is left alone — it is
	 * shared with any other user who connected the same client.
	 */
	revokeApp: async (event) => {
		if (!event.locals.user) {
			error(401, { message: 'Authentication required.' });
		}
		const db = event.platform?.env?.DB;
		if (!db) {
			error(500, { message: 'Database connection error.' });
		}

		const formData = await event.request.formData();
		const clientId = String(formData.get('client_id') ?? '').trim();
		if (!clientId) {
			return fail(400, { success: false, error: 'Missing application.' });
		}

		try {
			await revokeConnectedApp(db, event.locals.user.id.toString(), clientId);
		} catch (err) {
			console.error('Failed to revoke connected app:', err);
			return fail(500, {
				success: false,
				error: 'Could not revoke access. Please try again.'
			});
		}

		return { success: true, revoked: clientId };
	},

	delete: async (event) => {
		if (!event.locals.user || !event.locals.session) {
			error(401, { message: 'Authentication required.' });
		}
		const env = event.platform?.env;
		const db = env?.DB;
		if (!db) {
			console.error('Database connection not available for delete action');
			error(500, { message: 'Database connection error.' });
		}

		const userRecord = await db
			.prepare('SELECT email FROM user WHERE id = ?')
			.bind(event.locals.user.id)
			.first<{ email: string }>();

		let userEmail: string | null = null;
		if (userRecord?.email) {
			userEmail = userRecord.email;
		}

		if (!userEmail) {
			console.error(`Could not find email for user ${event.locals.user.id}`);
			error(500, { message: 'Could not retrieve user email.' });
		}

		// Sign out first so Better Auth revokes the session and clears its cookie;
		// deleting the user afterwards cascades away any rows that remain.
		await getAuth(env).api.signOut({ headers: event.request.headers });
		event.cookies.delete(SESSION_COOKIE_NAME, { path: '/' });
		await db.prepare('DELETE FROM user WHERE id = ?').bind(event.locals.user.id).run();

		await sendMail(env, {
			from: {
				name: 'Server Radar',
				email: 'mail@radar.iodev.org'
			},
			to: userEmail,
			subject: 'Your Server Radar account has been deleted',
			text: `Your Server Radar account has been deleted, together with your alerts, alert history and notification settings.

If you have a minute, tell us why: reply to this email, or write via https://radar.iodev.org/contact

--
Server Radar · https://radar.iodev.org/`
		});

		throw redirect(302, '/');
	}
};
