/**
 * Notification to per-channel messages. Pure: the same input always renders the
 * same text, except for the `triggeredAt` timestamp in webhook JSON.
 *
 * The webhook JSON envelopes are a public contract (`price_alert.triggered`,
 * `cloud_alert.triggered`, version 1): keep field names and order.
 */

import type { CloudMatch, Notification, PriceAlertEvent } from './types';

export interface EmailMessage {
	subject: string;
	text: string;
}

export interface DiscordEmbed {
	title: string;
	description?: string;
	color?: number;
	fields?: Array<{ name: string; value: string; inline?: boolean }>;
	footer?: { text: string };
	timestamp?: string;
	url?: string;
}

export interface DiscordPayload {
	content?: string;
	embeds?: DiscordEmbed[];
}

/** Body and headers for an outbound webhook request, ready to hand to fetch. */
export interface WebhookRequest {
	body: string;
	headers: Record<string, string>;
}

const USER_AGENT = 'ServerRadar-Webhook/1.0 (+https://radar.iodev.org)';

/**
 * Hosts served by the hosted ntfy instance. Self-hosted ntfy lives on arbitrary
 * domains and keeps receiving the JSON envelope.
 */
const NTFY_HOSTS = new Set(['ntfy.sh']);

export function isNtfyUrl(webhookUrl: string): boolean {
	try {
		return NTFY_HOSTS.has(new URL(webhookUrl).hostname.toLowerCase());
	} catch {
		return false;
	}
}

/**
 * HTTP header values are ISO-8859-1. Alert names are user-supplied, so anything
 * outside printable ASCII goes out as an RFC 2047 encoded word, which ntfy reads.
 */
function encodeHeaderValue(value: string): string {
	if (/^[\x20-\x7E]*$/.test(value)) return value;
	let binary = '';
	for (const byte of new TextEncoder().encode(value)) binary += String.fromCharCode(byte);
	return `=?UTF-8?B?${btoa(binary)}?=`;
}

/** Native ntfy publish: the message is the body, metadata goes in X-* headers. */
function ntfyRequest(title: string, message: string, click: string, tags: string[]): WebhookRequest {
	return {
		body: message,
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			'User-Agent': USER_AGENT,
			'X-Title': encodeHeaderValue(title),
			'X-Click': click,
			'X-Tags': tags.join(','),
		},
	};
}

function jsonRequest(payload: unknown): WebhookRequest {
	return {
		body: JSON.stringify(payload),
		headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
	};
}

function alertLink(appUrl: string, alertId: number | string): string {
	return `${appUrl}/alerts?view=${alertId}`;
}

function cloudStatusLink(appUrl: string): string {
	return `${appUrl}/alerts?tab=cloud-alerts`;
}

function describeAction(eventType: 'available' | 'unavailable'): string {
	return eventType === 'available' ? 'is now available' : 'is no longer available';
}

function priceAlertEmail(alert: PriceAlertEvent, appUrl: string): EmailMessage {
	const ipv4 = alert.includesIpv4 ? ' and IPv4 cost' : '';
	const text = [
		'Hi there,',
		'',
		'good news! The target price for one of your alerts has been reached.',
		'',
		`         Filter: ${alert.alertName}`,
		`   Target Price: ${alert.targetPrice.toFixed(2)} EUR (incl. ${alert.vatRate}% VAT)`,
		`  Trigger Price: ${alert.triggerPrice.toFixed(2)} EUR (incl. ${alert.vatRate}% VAT${ipv4})`,
		'',
		'View the matched auctions directly:',
		'',
		`  ${alertLink(appUrl, alert.alertId)}`,
		'',
		'Please note that Server Radar may notice prices with a delay of up to 5',
		'minutes and the server you are looking for may not be available anymore.',
		'',
		'Fingers crossed!',
		'',
		'Cheers,',
		'Server Radar',
		'--',
		`${appUrl}/`,
	];
	return { subject: 'Price Alert: Target Price Reached', text: text.join('\n') };
}

function cloudEmail(matches: CloudMatch[], appUrl: string): EmailMessage {
	const plural = matches.length > 1;
	const count = matches.length;
	const lines = [
		'Hi there,',
		'',
		`good news! The availability for ${plural ? 'some of your cloud alerts has' : 'one of your cloud alerts has'} changed.`,
		'',
	];
	for (const { alert, change } of matches) {
		lines.push(
			`         Alert: ${alert.name}`,
			`    Server Type: ${change.serverTypeName}`,
			`      Location: ${change.locationName}`,
			`        Status: ${describeAction(change.eventType)}`,
			'',
		);
	}
	lines.push(
		'View current availability status directly:',
		'',
		`  ${appUrl}/cloud-status`,
		'',
		'Please note that Server Radar may notice availability changes with a delay',
		'of up to 2 minutes and the server you are looking for may not be available',
		'anymore when you check.',
		'',
		'Fingers crossed!',
		'',
		'Cheers,',
		'Server Radar',
		'--',
		'',
		'You are receiving this because you have set up cloud alerts.',
		`To manage your alerts, visit: ${appUrl}/alerts`,
	);
	return {
		subject: `Cloud Alert - ${count} Change${plural ? 's' : ''}`,
		text: lines.join('\n'),
	};
}

export function renderEmail(notification: Notification, appUrl: string): EmailMessage {
	if (notification.kind === 'price-alert') return priceAlertEmail(notification.alert, appUrl);
	return cloudEmail(
		notification.matches.filter((m) => m.alert.notify.email),
		appUrl,
	);
}

export function renderDiscord(notification: Notification, appUrl: string): DiscordPayload {
	if (notification.kind === 'price-alert') {
		const { alertId, alertName, targetPrice, vatRate, triggerPrice } = notification.alert;
		const auctionUrl = alertLink(appUrl, alertId);
		return {
			embeds: [
				{
					title: `🚨 Price Alert Triggered: ${alertName}`,
					description:
						'Your target price has been reached! A Hetzner server matching your criteria is now available at or below your desired price.',
					color: 0x00ff00,
					fields: [
						{ name: '🎯 Target Price', value: `€${targetPrice.toFixed(2)} (incl. ${vatRate}% VAT)`, inline: true },
						{ name: '💰 Trigger Price', value: `€${triggerPrice.toFixed(2)} (incl. ${vatRate}% VAT)`, inline: true },
						{ name: '💾 Savings', value: `€${(targetPrice - triggerPrice).toFixed(2)}`, inline: true },
						{ name: '🔗 View Auction', value: `[Click here to view details](${auctionUrl})`, inline: false },
					],
					footer: { text: 'Server Radar • Price Alert' },
					timestamp: new Date().toISOString(),
					url: auctionUrl,
				},
			],
		};
	}

	let content = '**Cloud Alert**\n\n';
	for (const { alert, change } of notification.matches.filter((m) => m.alert.notify.discord)) {
		const emoji = change.eventType === 'available' ? '✅' : '❌';
		content += `${emoji} **${change.serverTypeName}** ${describeAction(change.eventType)} in **${change.locationName}** (Alert: ${alert.name})\n`;
	}
	content += `\n[View current availability status](${cloudStatusLink(appUrl)})`;
	return { content };
}

/** The wire format for a webhook: ntfy's for ntfy.sh, our JSON envelope otherwise. */
export function renderWebhook(notification: Notification, webhookUrl: string, appUrl: string): WebhookRequest {
	const ntfy = isNtfyUrl(webhookUrl);
	if (notification.kind === 'price-alert') {
		const { alertId, alertName, targetPrice, vatRate, triggerPrice, lowestAuctionPrice, matches } = notification.alert;
		if (ntfy) {
			const count = matches.length;
			return ntfyRequest(
				`Price alert: ${alertName}`,
				`${count} matching server${count === 1 ? '' : 's'} from €${triggerPrice.toFixed(2)} ` +
					`(target €${targetPrice.toFixed(2)}, incl. ${vatRate}% VAT)`,
				alertLink(appUrl, alertId),
				['moneybag'],
			);
		}
		return jsonRequest({
			event: 'price_alert.triggered',
			version: 1,
			alert: { id: alertId, name: alertName, targetPrice, vatRate },
			trigger: { price: Number(triggerPrice.toFixed(2)), lowestAuctionPrice },
			auctions: matches.map((m) => ({ id: m.id, price: m.price, seen: m.seen })),
			url: alertLink(appUrl, alertId),
			triggeredAt: new Date().toISOString(),
		});
	}

	const matches = notification.matches;
	const statusUrl = cloudStatusLink(appUrl);
	if (ntfy) {
		const lines = matches.map(({ change }) => `${change.serverTypeName} ${describeAction(change.eventType)} in ${change.locationName}`);
		return ntfyRequest(
			matches.length === 1 ? 'Cloud availability' : `Cloud availability: ${matches.length} changes`,
			lines.join('\n'),
			statusUrl,
			['cloud'],
		);
	}
	return jsonRequest({
		event: 'cloud_alert.triggered',
		version: 1,
		changes: matches.map(({ alert, change }) => ({
			alert: { id: alert.id, name: alert.name },
			serverType: { id: change.serverTypeId, name: change.serverTypeName },
			location: { id: change.locationId, name: change.locationName },
			eventType: change.eventType,
		})),
		url: statusUrl,
		triggeredAt: new Date().toISOString(),
	});
}

/* ---------------------------------------------------------------- tests */

const TEST_MESSAGE = 'This is a test notification from Server Radar. Your webhook is working.';

/** The Discord message behind Settings' Test button. */
export function renderTestDiscord(): DiscordPayload {
	return {
		embeds: [
			{
				title: '✅ Discord webhook test',
				description: 'This is a test notification from Server Radar. Your Discord webhook is working.',
				color: 0x5865f2,
				footer: { text: 'Server Radar • Test notification' },
				timestamp: new Date().toISOString(),
			},
		],
	};
}

/** The webhook request behind Settings' Test button, in the same wire format as a real alert. */
export function renderTestWebhook(webhookUrl: string, appUrl: string): WebhookRequest {
	if (isNtfyUrl(webhookUrl)) {
		return ntfyRequest('Server Radar test', TEST_MESSAGE, `${appUrl}/alerts`, ['white_check_mark']);
	}
	return jsonRequest({ event: 'test', version: 1, message: TEST_MESSAGE, triggeredAt: new Date().toISOString() });
}
