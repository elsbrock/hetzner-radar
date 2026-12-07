/**
 * Sends one notification through the user's enabled channels.
 *
 * Discord and webhook are instant and run in parallel. Email is the fallback:
 * it is sent only when it is enabled and neither instant channel delivered.
 */

import type { Env } from '../env';
import { sendEmail, type EmailBinding } from './email';
import { postDiscord } from './discord';
import { postWebhook } from './webhook';
import { renderDiscord, renderEmail, renderWebhook, type DiscordPayload, type EmailMessage, type WebhookRequest } from './render';
import type { ChannelName, ChannelResult, Notification } from './types';

/** How messages leave the worker. Tests substitute fakes. */
export interface Deliverers {
	/** Throws on failure. */
	email(to: string, message: EmailMessage): Promise<void>;
	discord(webhookUrl: string, payload: DiscordPayload): Promise<boolean>;
	webhook(webhookUrl: string, request: WebhookRequest): Promise<boolean>;
}

export function liveDeliverers(email: EmailBinding | undefined): Deliverers {
	return {
		email: (to, message) => sendEmail(email, to, message),
		discord: postDiscord,
		webhook: postWebhook,
	};
}

export function deliverersFor(env: Pick<Env, 'EMAIL'>): Deliverers {
	return liveDeliverers(env.EMAIL);
}

async function attempt(channel: ChannelName, send: () => Promise<boolean>): Promise<ChannelResult> {
	try {
		const success = await send();
		return success ? { channel, success } : { channel, success, error: 'Webhook request failed' };
	} catch (error) {
		return { channel, success: false, error: error instanceof Error ? error.message : 'Unknown error' };
	}
}

export async function dispatch(notification: Notification, deliverers: Deliverers, appUrl: string): Promise<ChannelResult[]> {
	const { recipient, channels } = notification;
	const instant: Array<Promise<ChannelResult>> = [];

	if (channels.discord && recipient.discordWebhookUrl) {
		const url = recipient.discordWebhookUrl;
		instant.push(attempt('discord', () => deliverers.discord(url, renderDiscord(notification, appUrl))));
	}
	if (channels.webhook && recipient.webhookUrl) {
		const url = recipient.webhookUrl;
		instant.push(attempt('webhook', () => deliverers.webhook(url, renderWebhook(notification, url, appUrl))));
	}

	const results = await Promise.all(instant);
	const instantDelivered = results.some((r) => r.success);

	if (channels.email && recipient.email && !instantDelivered) {
		const to = recipient.email;
		results.push(
			await attempt('email', async () => {
				await deliverers.email(to, renderEmail(notification, appUrl));
				return true;
			}),
		);
	}

	if (!results.some((r) => r.success)) {
		console.warn(`[notify] nothing delivered (${notification.kind}): all channels disabled or failed`);
	}
	return results;
}
