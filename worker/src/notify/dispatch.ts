/**
 * Sends one notification through the user's enabled channels.
 *
 * Discord, webhook and push are instant and run in parallel. Email is the
 * fallback for Discord and webhook: it is sent only when it is enabled and
 * neither delivered. Push never replaces it, because a push service that took a
 * message does not say whether anybody saw it. Where push is on and email is
 * off, an email stands in when nothing got through (`emailIfUnreached`).
 */

import type { Env } from '../env';
import { sendEmail, type EmailBinding } from './email';
import { postDiscord } from './discord';
import { postWebhook } from './webhook';
import { sendPush, type PushResult, type PushTarget } from './push';
import {
	renderDiscord,
	renderEmail,
	renderPush,
	renderWebhook,
	type DiscordPayload,
	type EmailMessage,
	type PushMessage,
	type WebhookRequest,
} from './render';
import type { ChannelName, ChannelResult, Notification } from './types';

/** How messages leave the worker. Tests substitute fakes. */
export interface Deliverers {
	/** Throws on failure. */
	email(to: string, message: EmailMessage): Promise<void>;
	discord(webhookUrl: string, payload: DiscordPayload): Promise<boolean>;
	webhook(webhookUrl: string, request: WebhookRequest): Promise<boolean>;
	push(browser: PushTarget, message: PushMessage): Promise<PushResult>;
}

type PushEnv = Pick<Env, 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY' | 'MAIN_APP_URL'>;

/** Sends to one browser with the engine's key; refuses while none is configured. */
export async function pushTo(env: PushEnv, browser: PushTarget, message: PushMessage): Promise<PushResult> {
	if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return { status: 'failed', reason: 'Push is not configured' };
	const keys = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.MAIN_APP_URL };
	return sendPush(browser, JSON.stringify(message.payload), keys, message);
}

export function liveDeliverers(email: EmailBinding | undefined, env: PushEnv): Deliverers {
	return {
		email: (to, message) => sendEmail(email, to, message),
		discord: postDiscord,
		webhook: postWebhook,
		push: (browser, message) => pushTo(env, browser, message),
	};
}

export function deliverersFor(env: Pick<Env, 'EMAIL'> & PushEnv): Deliverers {
	return liveDeliverers(env.EMAIL, env);
}

async function attempt(channel: ChannelName, send: () => Promise<boolean>): Promise<ChannelResult> {
	try {
		const success = await send();
		return success ? { channel, success } : { channel, success, error: 'Webhook request failed' };
	} catch (error) {
		return { channel, success: false, error: error instanceof Error ? error.message : 'Unknown error' };
	}
}

async function pushToAll(browsers: PushTarget[], message: PushMessage, deliverers: Deliverers): Promise<ChannelResult> {
	const results = await Promise.all(
		browsers.map((b) => deliverers.push(b, message).catch((e): PushResult => ({ status: 'failed', reason: String(e) }))),
	);
	const having = (status: PushResult['status']) => browsers.filter((_, i) => results[i].status === status).map((b) => b.endpoint);
	const took = having('accepted');
	const accepted = took.length;
	return {
		channel: 'push',
		success: accepted > 0,
		accepted,
		took,
		gone: having('gone'),
		...(accepted ? {} : { error: 'No browser reached' }),
	};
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
		instant.push(attempt('webhook', () => deliverers.webhook(url, renderWebhook(notification, appUrl))));
	}

	const push = channels.push && recipient.browsers.length > 0 ? renderPush(notification) : null;
	if (push) instant.push(pushToAll(recipient.browsers, push, deliverers));

	const results = await Promise.all(instant);
	const replaced = results.some((r) => r.success && r.channel !== 'push');
	const unreached = !results.some((r) => r.success);

	if (recipient.email && ((channels.email && !replaced) || (channels.emailIfUnreached && unreached))) {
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
