/**
 * Notification to per-channel messages. Pure: the same input always renders the
 * same text, except for the `triggeredAt` timestamp in webhook JSON.
 *
 * The webhook JSON envelopes are a public contract (`price_alert.triggered`,
 * `cloud_alert.triggered`, version 1): keep field names and order.
 */

import { ALERT_EMAILS_PER_DAY, ALERT_KEEP_DAYS, CLOUD_ALERT_EMAIL_GAP_HOURS, consoleCreateUrl } from '@server-radar/core';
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

/** What the site's service worker shows (src/service-worker.ts reads these fields). */
export interface PushPayload {
	title: string;
	body: string;
	/** Path on the site that a click opens. */
	url: string;
	/** A notification replaces the one shown with the same tag. */
	tag?: string;
	/** The `push_message` a click reports. */
	id?: string;
}

export interface PushMessage {
	payload: PushPayload;
	/** Seconds after which it is no longer worth showing. */
	ttl: number;
	topic?: string;
}

/** Body and headers for an outbound webhook request, ready to hand to fetch. */
export interface WebhookRequest {
	body: string;
	headers: Record<string, string>;
}

const USER_AGENT = 'ServerRadar-Webhook/1.0 (+https://radar.iodev.org)';

function jsonRequest(payload: unknown): WebhookRequest {
	return {
		body: JSON.stringify(payload),
		headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
	};
}

function firingLink(appUrl: string, firingId: number): string {
	return `${appUrl}/alerts?view=${firingId}`;
}

function cloudStatusLink(appUrl: string): string {
	return `${appUrl}/alerts?tab=cloud-alerts`;
}

/** The page where an email's alerts can keep watching or stop, without signing in. */
function emailLink(appUrl: string, token: string): string {
	return `${appUrl}/alert-email/${token}`;
}

function describeAction(eventType: 'available' | 'unavailable'): string {
	return eventType === 'available' ? 'is now available' : 'is no longer available';
}

/** "CAX11 is in stock in FSN1" */
function what({ change }: CloudMatch): string {
	return `${change.serverTypeName.toUpperCase()} is ${change.eventType === 'available' ? 'in stock' : 'sold out'} in ${change.locationName.toUpperCase()}`;
}

/*
 * Email is plain text. Paragraphs are single lines, so mail clients wrap them
 * to the screen; only lists are laid out by hand. No line may end in
 * whitespace (DKIM body hash).
 */

/** The most servers a price alert email lists; the rest are on the site. */
const EMAIL_MAX_SERVERS = 10;

const euro = (value: number) => `€${value.toFixed(2)}`;

/** What an alert's prices include: "incl. 19% VAT and IPv4", "excl. VAT". */
function priceTerms(vatRate: number, includesIpv4: boolean): string {
	if (vatRate > 0) return `incl. ${vatRate}% VAT${includesIpv4 ? ' and IPv4' : ''}`;
	return includesIpv4 ? 'excl. VAT, incl. IPv4' : 'excl. VAT';
}

function signature(appUrl: string): string[] {
	return ['', '--', `Server Radar · ${appUrl}/`];
}

/** "18 January 2027", from a D1 timestamp. */
function longDay(at: string): string {
	return new Date(`${at.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	});
}

/** Whether the alert goes on, and how to change that. `link`: the email's page for that. */
function whatNext(alert: PriceAlertEvent, appUrl: string, link: string | null): string[] {
	if (!alert.keepUntil) {
		return link
			? [`This alert has fired and is now closed. To keep it watching for ${ALERT_KEEP_DAYS} days:`, `  ${link}`]
			: ['This alert has fired and is now closed. To keep watching, open the link above and choose "Watch again".'];
	}
	const until = `This alert keeps watching until ${longDay(alert.keepUntil)}.`;
	const lines = link
		? [`${until} Got one, or no longer looking? Stop it:`, `  ${link}`]
		: [`${until} Change or stop it at ${appUrl}/alerts`];
	if (alert.lastEmailToday) {
		lines.unshift(
			`This is the last email for this alert today: it sends at most ${ALERT_EMAILS_PER_DAY} a day. The next can come after midnight UTC.`,
			'',
		);
	}
	return lines;
}

function priceAlertEmail(alert: PriceAlertEvent, appUrl: string, link: string | null): EmailMessage {
	const count = alert.servers.length;
	const listed = alert.servers.slice(0, EMAIL_MAX_SERVERS);
	const width = Math.max(0, ...listed.map((s) => euro(s.price).length));
	const indent = ' '.repeat(2 + width + 2);

	const lines = [
		`Your price alert "${alert.alertName}" found ${count === 1 ? '1 server' : `${count} servers`} at or below ${euro(alert.targetPrice)} a month (${priceTerms(alert.vatRate, alert.includesIpv4)}).`,
		'',
	];
	for (const server of listed) {
		lines.push(`  ${euro(server.price).padStart(width)}  ${server.spec}`, `${indent}${server.url}`);
	}
	if (count > listed.length) lines.push(`  …and ${count - listed.length} more`);
	lines.push(
		'',
		'Still there? Check before you rush:',
		`  ${firingLink(appUrl, alert.firingId)}`,
		'',
		'Server Radar checks the auction every minute, but auctions move fast: a server may already be sold.',
		'',
		...whatNext(alert, appUrl, link),
		...signature(appUrl),
	);
	return {
		subject: `Price alert "${alert.alertName}": ${count === 1 ? '1 server' : `${count} servers`} from ${euro(alert.triggerPrice)}`,
		text: lines.join('\n'),
	};
}

/** Which of the alerts go on and which are paused, and how to change that. `page`: the email's page for that. */
function whatNextCloud(matches: CloudMatch[], appUrl: string, page: string | null): string[] {
	const alerts = [...new Map(matches.map((m) => [m.alert.id, m.alert])).values()];
	const paused = alerts.filter((a) => !a.keepUntil);
	const one = alerts.length === 1;
	if (page && paused.length === alerts.length) {
		return [
			one
				? `This alert has fired and is paused. To keep it watching for ${ALERT_KEEP_DAYS} days:`
				: `These alerts have fired and are paused. To keep them watching for ${ALERT_KEEP_DAYS} days:`,
			`  ${page}`,
		];
	}
	const link = `  ${cloudStatusLink(appUrl)}`;
	if (paused.length === alerts.length) {
		const rearmLink = alerts.length === 1 ? `${link}&rearm=${alerts[0].id}` : link;
		return [
			alerts.length === 1
				? `This alert has fired and is paused. Re-arm it for the next change, or let it keep watching for ${ALERT_KEEP_DAYS} days:`
				: `These alerts have fired and are paused. Re-arm them for the next change, or let them keep watching for ${ALERT_KEEP_DAYS} days:`,
			rearmLink,
		];
	}
	const name = (a: CloudMatch['alert']) => (alerts.length === 1 ? 'This alert' : `"${a.name}"`);
	const lines = alerts.map((a) =>
		a.keepUntil
			? `${name(a)} keeps watching until ${longDay(a.keepUntil)}, with at most one email every ${CLOUD_ALERT_EMAIL_GAP_HOURS} hours.`
			: `${name(a)} has fired and is paused.`,
	);
	if (page) {
		// "Got one?" only fits news of stock.
		const why = matches.some((m) => m.change.eventType === 'available') ? 'Got one, or no longer looking?' : 'No longer needed?';
		const ask = one ? `${why} Stop it:` : `${why} Stop them, or keep the paused ones watching:`;
		return [...lines, '', ask, `  ${page}`];
	}
	return [...lines, '', alerts.length === 1 ? 'Change or stop it:' : 'Change, stop or re-arm them:', link];
}

function cloudEmail(matches: CloudMatch[], appUrl: string, link: string | null): EmailMessage {
	const label = (state: 'available' | 'unavailable') => (state === 'available' ? 'In stock' : 'Sold out');
	const indent = ' '.repeat(2 + 'In stock'.length + 3);

	const lines = ['Hetzner Cloud availability changed:', ''];
	for (const { alert, change } of matches) {
		const type = change.serverTypeName.toUpperCase();
		const location = change.locationName.toUpperCase();
		lines.push(`  ${label(change.eventType)}   ${type} in ${location} (alert "${alert.name}")`);
		if (change.eventType === 'available') {
			lines.push(`${indent}Create it: ${consoleCreateUrl(change.serverTypeName, change.locationName)}`);
		}
	}

	lines.push(
		'',
		"Hetzner's stock report is a hint, not a guarantee, so a type can be gone again by the time you try. Server Radar checks once a minute.",
		'',
		`Current availability: ${appUrl}/cloud-status`,
		'',
		...whatNextCloud(matches, appUrl, link),
		...signature(appUrl),
	);

	let subject = `Hetzner Cloud: ${matches.length} availability changes`;
	if (matches.length === 1) {
		const { change } = matches[0];
		const state = change.eventType === 'available' ? 'in stock' : 'sold out';
		subject = `${change.serverTypeName.toUpperCase()} is ${state} in ${change.locationName.toUpperCase()}`;
	}
	return { subject, text: lines.join('\n') };
}

export function renderEmail(notification: Notification, appUrl: string): EmailMessage {
	const link = notification.emailToken ? emailLink(appUrl, notification.emailToken) : null;
	if (notification.kind === 'price-alert') return priceAlertEmail(notification.alert, appUrl, link);
	return cloudEmail(
		notification.matches.filter((m) => m.alert.notify.email || m.alert.notify.emailIfUnreached),
		appUrl,
		link,
	);
}

export function renderDiscord(notification: Notification, appUrl: string): DiscordPayload {
	if (notification.kind === 'price-alert') {
		const { firingId, alertName, targetPrice, vatRate, triggerPrice } = notification.alert;
		const auctionUrl = firingLink(appUrl, firingId);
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

/** Half of the announced servers are gone within 4 minutes, and nearly all within 10. */
const PRICE_PUSH_TTL = 10 * 60;
/** Half of the cloud restocks are sold out again within 20 minutes, 82% within an hour. */
const CLOUD_PUSH_TTL = 30 * 60;
/** The most cloud changes a push lists. */
const PUSH_MAX_CHANGES = 4;

/** The push notification; null when push has nothing new to say. */
export function renderPush(notification: Notification): PushMessage | null {
	const id = notification.pushId ?? undefined;
	if (notification.kind === 'price-alert') {
		const { alertId, firingId, alertName, triggerPrice, servers } = notification.alert;
		const topic = `price-${alertId}`;
		return {
			payload: {
				title: `${servers.length === 1 ? '1 server' : `${servers.length} servers`} from ${euro(triggerPrice)}`,
				body: `${servers[0].spec}\n${alertName}`,
				url: firingLink('', firingId),
				tag: topic,
				id,
			},
			ttl: PRICE_PUSH_TTL,
			topic,
		};
	}

	const matches = notification.matches.filter((m) => m.alert.notify.push && !m.pushedBefore);
	if (matches.length === 0) return null;
	const alerts = [...new Map(matches.map((m) => [m.alert.id, m.alert])).values()];
	const names = alerts.map((a) => a.name).join(', ');
	const listed = matches.slice(0, PUSH_MAX_CHANGES).map(what);
	if (matches.length > listed.length) listed.push(`…and ${matches.length - listed.length} more`);
	// Only one alert's news replaces older news: that of several may be about others.
	const topic = alerts.length === 1 ? alerts[0].id.replace(/[^\w]/g, '').slice(0, 32) : undefined;
	return {
		payload: {
			title: matches.length === 1 ? what(matches[0]) : `Hetzner Cloud: ${matches.length} availability changes`,
			body: matches.length === 1 ? names : [...listed, names].join('\n'),
			url: cloudStatusLink(''),
			tag: topic,
			id,
		},
		ttl: CLOUD_PUSH_TTL,
		topic,
	};
}

/**
 * The JSON envelope for a webhook. `title` and `message` say it in plain text,
 * for endpoints that show a message rather than read data: Gotify refuses a
 * request without `message` (#306).
 */
export function renderWebhook(notification: Notification, appUrl: string): WebhookRequest {
	if (notification.kind === 'price-alert') {
		const { alertId, firingId, alertName, targetPrice, vatRate, includesIpv4, triggerPrice, lowestAuctionPrice, matches, servers } =
			notification.alert;
		const url = firingLink(appUrl, firingId);
		const found = servers.length === 1 ? '1 server' : `${servers.length} servers`;
		return jsonRequest({
			event: 'price_alert.triggered',
			version: 1,
			alert: { id: alertId, name: alertName, targetPrice, vatRate },
			trigger: { price: Number(triggerPrice.toFixed(2)), lowestAuctionPrice },
			auctions: matches.map((m) => ({ id: m.id, price: m.price, seen: m.seen })),
			url,
			triggeredAt: new Date().toISOString(),
			title: `Price alert "${alertName}"`,
			message: `${found} from ${euro(triggerPrice)} a month (${priceTerms(vatRate, includesIpv4)})\n${servers[0].spec}\n${url}`,
		});
	}

	const { matches } = notification;
	const url = cloudStatusLink(appUrl);
	return jsonRequest({
		event: 'cloud_alert.triggered',
		version: 1,
		changes: matches.map(({ alert, change }) => ({
			alert: { id: alert.id, name: alert.name },
			serverType: { id: change.serverTypeId, name: change.serverTypeName },
			location: { id: change.locationId, name: change.locationName },
			eventType: change.eventType,
		})),
		url,
		triggeredAt: new Date().toISOString(),
		title: matches.length === 1 ? what(matches[0]) : `Hetzner Cloud: ${matches.length} availability changes`,
		message: [...matches.map((m) => `${what(m)} (alert "${m.alert.name}")`), url].join('\n'),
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

/** The push behind Settings' Test button. */
export function renderTestPush(): PushMessage {
	return {
		payload: {
			title: 'Browser notifications work',
			body: 'This is a test from Server Radar.',
			url: '/settings#notifications',
			tag: 'test',
		},
		ttl: 60,
	};
}

/** The webhook request behind Settings' Test button, in the same wire format as a real alert. */
export function renderTestWebhook(): WebhookRequest {
	return jsonRequest({ event: 'test', version: 1, message: TEST_MESSAGE, triggeredAt: new Date().toISOString() });
}
