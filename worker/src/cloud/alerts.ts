/**
 * Cloud availability alerts: match this poll's changes to armed alerts, notify
 * each user once, then record it. An alert pauses when it fires; one that keeps
 * watching stays armed, with time between its emails. What came back into stock
 * in that time and still is afterwards is announced then. Browsers are told at
 * once also while the email waits.
 */

import { CLOUD_ALERT_EMAIL_GAP_HOURS } from '@server-radar/core';
import { hasBrowser, loadBrowsers, pushMessage, pushOutcome } from '../notify/browsers';
import type { Deliverers } from '../notify/dispatch';
import { dispatch } from '../notify/dispatch';
import type { PushTarget } from '../notify/push';
import type { ChannelPrefs, CloudMatch, Notification, Recipient } from '../notify/types';
import type { AvailabilityChange } from './hetzner-cloud';

/** One armed alert joined with its user. Booleans arrive as 0/1 from D1. */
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
	push_notifications: number;
	/** The user has a browser that takes notifications. */
	has_browser: number;
	keep_until: string | null;
	/** `keep_until` lies ahead: the alert stays armed after firing. */
	keeps_watching: number;
	/** Its last email is less than `CLOUD_ALERT_EMAIL_GAP_HOURS` old. */
	emailed_recently: number;
	missed: string | null;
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
	/** The channels it may use now. */
	notify: ChannelPrefs;
	/** Discord or a webhook is on and set up. */
	instant: boolean;
	/** Its email is on; `notify.email` is whether it may go out now. */
	emails: boolean;
	/** Its email must not go out yet, and no Discord or webhook takes its place. */
	emailWaits: boolean;
	/** Nothing may go out yet: it has no browser to tell meanwhile. */
	waits: boolean;
	/** Pairs that came back into stock while it waited, marked `PUSHED` where browsers were told. */
	missed: string[];
	keepUntil: string | null;
	recipient: Omit<Recipient, 'browsers'>;
}

function parseAlert(row: CloudAlertRow): ParsedAlert {
	// Only one that keeps watching waits: one that pauses must say so.
	const emailMustWait = Boolean(row.keeps_watching && row.emailed_recently);
	const instant = Boolean((row.discord_notifications && row.discord_webhook_url) || (row.webhook_notifications && row.webhook_url));
	const push = Boolean(row.push_notifications);
	const emailWaits = emailMustWait && !instant;
	return {
		id: row.id,
		userId: row.user_id,
		name: row.name,
		serverTypeIds: JSON.parse(row.server_type_ids) as number[],
		locationIds: JSON.parse(row.location_ids) as number[],
		alertOn: row.alert_on,
		notify: {
			email: Boolean(row.email_notifications) && !emailMustWait,
			discord: Boolean(row.discord_notifications),
			webhook: Boolean(row.webhook_notifications),
			push,
			emailIfUnreached: push && !row.email_notifications && !emailMustWait,
		},
		instant,
		emails: Boolean(row.email_notifications),
		emailWaits,
		waits: emailWaits && !(push && row.has_browser),
		missed: row.missed ? (JSON.parse(row.missed) as string[]) : [],
		keepUntil: row.keeps_watching ? row.keep_until : null,
		recipient: { email: row.email, discordWebhookUrl: row.discord_webhook_url, webhookUrl: row.webhook_url },
	};
}

/** The armed alerts; `onlyMissed`: those that missed something while they waited. */
async function loadArmedAlerts(db: D1Database, onlyMissed: boolean): Promise<ParsedAlert[]> {
	const { results } = await db
		.prepare(
			`SELECT a.id, a.user_id, a.name, a.server_type_ids, a.location_ids, a.alert_on,
				a.email_notifications, a.discord_notifications, a.webhook_notifications, a.push_notifications, a.keep_until,
				(a.keep_until IS NOT NULL AND a.keep_until > current_timestamp) AS keeps_watching,
				(a.emailed_at IS NOT NULL AND a.emailed_at > datetime('now', ?1)) AS emailed_recently, a.missed,
				u.email, u.discord_webhook_url, u.webhook_url, ${hasBrowser('u.id')} AS has_browser
			FROM cloud_availability_alert a
			INNER JOIN user u ON a.user_id = u.id
			WHERE a.is_armed = 1 ${onlyMissed ? 'AND a.missed IS NOT NULL' : 'ORDER BY a.created_at'}`,
		)
		.bind(`-${CLOUD_ALERT_EMAIL_GAP_HOURS} hours`)
		.all<CloudAlertRow>();
	return results.map(parseAlert);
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

interface Match {
	alert: ParsedAlert;
	change: AvailabilityChange;
	/** Its push went out when it happened, and was recorded; now the email says it. */
	pushedBefore?: boolean;
}

/** What is stored about a message before it is sent. */
interface Stored {
	emailToken: string | null;
	pushId: string | null;
}

/** Sends one message about these matches, which share a user. Returns the results per channel. */
function notify(matches: Match[], stored: Stored, browsers: PushTarget[], deliverers: Deliverers, appUrl: string) {
	const cloudMatches: CloudMatch[] = matches.map(({ alert, change, pushedBefore }) => ({
		alert: { id: alert.id, name: alert.name, notify: alert.notify, keepUntil: alert.keepUntil },
		change,
		pushedBefore,
	}));
	const notification: Notification = {
		kind: 'cloud-availability',
		...stored,
		recipient: { ...matches[0].alert.recipient, browsers },
		channels: {
			email: matches.some((m) => m.alert.notify.email),
			discord: matches.some((m) => m.alert.notify.discord),
			webhook: matches.some((m) => m.alert.notify.webhook),
			push: matches.some((m) => m.alert.notify.push),
			emailIfUnreached: matches.some((m) => m.alert.notify.emailIfUnreached),
		},
		matches: cloudMatches,
	};
	return dispatch(notification, deliverers, appUrl);
}

/** What to write once a message is out: its history, and what it means for each alert. */
function recordStatements(db: D1Database, matches: Match[], emailed: boolean): D1PreparedStatement[] {
	const history = matches
		.filter((m) => !m.pushedBefore)
		.map(({ alert, change }) =>
			db
				.prepare(
					// Nothing for an alert deleted meanwhile: an error would undo the whole batch.
					`INSERT INTO cloud_alert_history (id, alert_id, user_id, server_type_id, server_type_name, location_id, location_name, event_type)
				SELECT ?, id, user_id, ?, ?, ?, ?, ? FROM cloud_availability_alert WHERE id = ?`,
				)
				.bind(
					crypto.randomUUID(),
					change.serverTypeId,
					change.serverTypeName,
					change.locationId,
					change.locationName,
					change.eventType,
					alert.id,
				),
		);
	const alerts = [...new Set(matches.map((m) => m.alert))];
	return [
		...history,
		...alerts.map((alert) =>
			db
				.prepare(
					// Checks `keep_until` again, in case its owner has just asked it to keep watching.
					`UPDATE cloud_availability_alert SET
						is_armed = (keep_until IS NOT NULL AND keep_until > current_timestamp),
						emailed_at = CASE WHEN ? THEN current_timestamp ELSE emailed_at END
					WHERE id = ?`,
				)
				.bind(emailed && mayEmail(alert) ? 1 : 0, alert.id),
		),
	];
}

/** The email may go out now, or stand in when nothing else gets through. */
const mayEmail = (alert: ParsedAlert) => alert.notify.email || alert.notify.emailIfUnreached;

/** The alerts an email about these matches covers. */
const emailedAlerts = (matches: Match[]) => [...new Set(matches.filter((m) => mayEmail(m.alert)).map((m) => m.alert.id))];

/**
 * Stores a link for each message that may go out by email, before sending, so
 * the link works once it arrives. Null where none was stored: that email
 * points at the alerts page instead.
 */
async function storeEmailLinks(db: D1Database, groups: Match[][]): Promise<Array<string | null>> {
	const tokens = groups.map((matches) => (emailedAlerts(matches).length > 0 ? crypto.randomUUID() : null));
	const statements = groups.flatMap((matches, i) => {
		const token = tokens[i];
		if (!token) return [];
		return [
			db
				.prepare('INSERT INTO alert_email_link (token, user_id, cloud_alert_ids) VALUES (?, ?, ?)')
				.bind(token, matches[0].alert.userId, JSON.stringify(emailedAlerts(matches))),
		];
	});
	if (statements.length === 0) return tokens;
	try {
		await db.batch(statements);
		return tokens;
	} catch (error) {
		console.error('[cloud alerts] could not store email links', error);
		return tokens.map(() => null);
	}
}

/** Stores each push before it is sent, for its clicks. `userIds`: null where none goes out. */
async function storePushes(db: D1Database, userIds: Array<string | null>): Promise<Array<string | null>> {
	const ids = userIds.map((userId) => userId && crypto.randomUUID());
	const statements = userIds.flatMap((userId, i) => (userId ? [pushMessage(db, ids[i]!, userId, 'cloud')] : []));
	if (statements.length === 0) return ids;
	try {
		await db.batch(statements);
		return ids;
	} catch (error) {
		console.error('[cloud alerts] could not store pushes', error);
		return ids.map(() => null);
	}
}

/** Messages sent at the same time. One change can concern hundreds of users. */
const SEND_AT_ONCE = 20;

const pair = (change: AvailabilityChange) => `${change.serverTypeId}:${change.locationId}`;
/** Ends the note of a pair whose push went out, so it is not pushed or recorded again. */
const PUSHED = ':pushed';
const pairOf = (note: string) => (note.endsWith(PUSHED) ? note.slice(0, -PUSHED.length) : note);

/** Notes what came back into stock for alerts that have to wait. */
async function recordMissed(db: D1Database, waiting: Map<string, string[]>): Promise<void> {
	const statements = [...waiting].map(([id, missed]) =>
		db.prepare('UPDATE cloud_availability_alert SET missed = ? WHERE id = ?').bind(JSON.stringify(missed), id),
	);
	while (statements.length > 0) await db.batch(statements.splice(0, 100));
}

/**
 * Takes the notes of the alerts that no longer wait, to announce what is still
 * in stock. Before sending: a note that stayed would be sent again every minute.
 */
async function takeMissed(db: D1Database, alerts: ParsedAlert[]): Promise<Map<string, string[]>> {
	const over = alerts.filter((a) => !a.emailWaits && a.missed.length > 0);
	if (over.length === 0) return new Map();
	try {
		await db
			.prepare('UPDATE cloud_availability_alert SET missed = NULL WHERE id IN (SELECT value FROM json_each(?))')
			.bind(JSON.stringify(over.map((a) => a.id)))
			.run();
		return new Map(over.map((a) => [a.id, a.missed]));
	} catch (error) {
		// This poll's own changes must still go out.
		console.error('[cloud alerts] could not take missed restocks', error);
		return new Map();
	}
}

/** Runs on every poll, also without changes: a wait can be over. `inStock` is everything available now. */
export async function processCloudChanges(
	db: D1Database,
	changes: AvailabilityChange[],
	inStock: AvailabilityChange[],
	deliverers: Deliverers,
	appUrl: string,
): Promise<CloudAlertSummary> {
	// One poll sends a user one message per channel, not one per change. Alerts
	// that only send email get their own: a message that reached Discord replaces
	// the email, and would leave them out. Those with push only share one when
	// their emails go out under the same terms, for the same reason.
	const groups = new Map<string, Match[]>();
	const waiting = new Map<string, string[]>();
	const alerts = await loadArmedAlerts(db, changes.length === 0);
	const missed = await takeMissed(db, alerts);
	/** Notes what came back into stock, for the email to tell once it may. */
	const noteMissed = (alert: ParsedAlert, told: AvailabilityChange[], pushed: boolean) => {
		const back = new Map(alert.missed.map((note) => [pairOf(note), note]));
		for (const c of told) if (c.eventType === 'available') back.set(pair(c), pushed ? pair(c) + PUSHED : pair(c));
		const notes = [...back.values()];
		if (notes.join() !== alert.missed.join()) waiting.set(alert.id, notes);
	};
	let matched = 0;
	for (const alert of alerts) {
		const matching = changes.filter((change) => alertMatches(alert, change));
		if (alert.waits) {
			noteMissed(alert, matching, false);
			continue;
		}
		const notes = new Map(missed.get(alert.id)?.map((note) => [pairOf(note), note.endsWith(PUSHED)]));
		const changed = new Set(matching.map(pair));
		const late = inStock.filter((c) => notes.has(pair(c)) && !changed.has(pair(c)) && alertMatches(alert, c));
		const matches: Match[] = [
			...matching.map((change) => ({ alert, change })),
			...late.map((change) => ({ alert, change, pushedBefore: notes.get(pair(change)) && !alert.instant })),
		];
		if (matches.length === 0) continue;
		matched += matches.length;
		const { push, email, emailIfUnreached } = alert.notify;
		const terms = push ? `push:${email}:${emailIfUnreached}:` : '';
		const add = (key: string, some: Match[]) => {
			if (some.length > 0) groups.set(key, [...(groups.get(key) ?? []), ...some]);
		};
		const key = `${alert.instant ? 'instant' : 'email'}:${terms}${alert.userId}`;
		// An email that stands in goes out only when the message's push reached
		// nobody, so what nobody heard yet must not share one with fresh news.
		const alone = (m: Match) => Boolean(m.pushedBefore && emailIfUnreached);
		add(
			key,
			matches.filter((m) => !alone(m)),
		);
		add(`late:${key}`, matches.filter(alone));
	}

	let notified = 0;
	const queue = [...groups.values()];
	const browsers = await loadBrowsers(
		db,
		queue.filter((g) => g[0].alert.notify.push).map((g) => g[0].alert.userId),
	);
	const browsersOf = (matches: Match[]) => (matches[0].alert.notify.push ? (browsers.get(matches[0].alert.userId) ?? []) : []);
	while (queue.length > 0) {
		const chunk = queue.splice(0, SEND_AT_ONCE);
		const tokens = await storeEmailLinks(db, chunk);
		const pushIds = await storePushes(
			db,
			chunk.map((m) => (browsersOf(m).length > 0 && m.some((x) => !x.pushedBefore) ? m[0].alert.userId : null)),
		);
		const statements = await Promise.all(
			chunk.map(async (matches, i) => {
				const stored = { emailToken: tokens[i], pushId: pushIds[i] };
				const results = await notify(matches, stored, browsersOf(matches), deliverers, appUrl);
				notified += results.filter((r) => r.success).length;
				const emailed = results.some((r) => r.channel === 'email' && r.success);
				// Recorded, and paused, whether or not a message got through.
				const reached = results.some((r) => r.success);
				for (const alert of new Set(matches.map((m) => m.alert))) {
					// Told by push at most: the email still has to say it.
					if (alert.emailWaits && (alert.emails || !reached)) {
						noteMissed(
							alert,
							matches.filter((m) => m.alert === alert).map((m) => m.change),
							true,
						);
					}
				}
				return [...recordStatements(db, matches, emailed), ...pushOutcome(db, pushIds[i], results)];
			}),
		);
		try {
			await db.batch(statements.flat());
		} catch (error) {
			// The others must still hear about it.
			console.error('[cloud alerts] could not record sent messages', error);
		}
	}
	await recordMissed(db, waiting);
	return { matched, notified };
}
