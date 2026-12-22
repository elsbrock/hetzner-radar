/**
 * The link in an alert email: whoever holds it may keep the email's alerts
 * watching or stop them, without signing in. The engine stores one per email
 * (`alert_email_link`); what its owner does with each alert is kept as an
 * answer (`alert_email_answer`), the latest one counting.
 */

import { ALERT_KEEP_DAYS } from '@server-radar/core';
import { toDate } from '#lib/format.ts';
import { MAX_ALERTS } from './alerts.ts';

/** How long a link works after its email. */
export const LINK_DAYS = 30;
const KEEP = `+${ALERT_KEEP_DAYS} days`;

export type Answer = 'keep' | 'got_one' | 'not_looking';
export const STOP_ANSWERS: readonly Answer[] = ['got_one', 'not_looking'];

/**
 * `keeping`: watches, and stays after firing until `keepUntil`.
 * `armed`: watches, and fires once.
 * `closed`: fired and closed (a price alert) or paused (a cloud alert).
 * `deleted`: its owner has deleted it.
 */
export type AlertState = 'keeping' | 'armed' | 'closed' | 'deleted';

export interface EmailAlert {
	kind: 'price' | 'cloud';
	/** The alert the email was about; its answer is stored under this. */
	key: string;
	/** Null for a cloud alert deleted since. */
	name: string | null;
	state: AlertState;
	keepUntil: Date | null;
	/** Why a closed alert cannot keep watching now. */
	blocked: string | null;
	/** What its owner last chose on this page. */
	answer: Answer | null;
}

export interface EmailLink {
	sentAt: Date;
	expired: boolean;
	alerts: EmailAlert[];
}

/** A link, with what the page needs to act on it. */
interface Resolved {
	token: string;
	userId: string;
	link: EmailLink;
	firing: FiringRow | null;
	/** The price alert that watches the firing's filter now, if any. */
	current: { id: number } | null;
}

type LinkRow = {
	user_id: string;
	price_firing_id: number | null;
	cloud_alert_ids: string | null;
	created_at: string;
	expired: number;
};

type FiringRow = {
	alert_id: number;
	name: string;
	filter: string;
	price: number;
	vat_rate: number;
	includes_ipv4_cost: number | null;
	email_notifications: number;
	discord_notifications: number;
	webhook_notifications: number;
	push_notifications: number;
};

type CloudRow = {
	id: string;
	name: string;
	is_armed: number;
	keep_until: string | null;
	keeps: number;
};

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Why the user cannot set this closed price alert up again, or null. */
async function priceBlock(db: DB, userId: string, firing: FiringRow): Promise<string | null> {
	const row = await db
		.prepare('SELECT COUNT(*) AS count, MAX(name = ?) AS named FROM price_alert WHERE user_id = ?')
		.bind(firing.name, userId)
		.first<{ count: number; named: number | null }>();
	if (row?.named) {
		return `You have another alert named “${firing.name}”. Rename that one under Alerts to keep this one watching.`;
	}
	if ((row?.count ?? 0) >= MAX_ALERTS) {
		return `You have ${MAX_ALERTS} price alerts, the most there can be. Delete one under Alerts to keep this one watching.`;
	}
	return null;
}

async function priceAlertOf(db: DB, userId: string, firingId: number) {
	const firing = await db
		.prepare(
			`SELECT COALESCE(alert_id, id) AS alert_id, name, filter, price, vat_rate, includes_ipv4_cost,
				email_notifications, discord_notifications, webhook_notifications, push_notifications
			FROM price_alert_history WHERE id = ? AND user_id = ?`
		)
		.bind(firingId, userId)
		.first<FiringRow>();
	if (!firing) return null;
	// The alert of the firing, or the one set up again for its filter since.
	const current = await db
		.prepare(
			`SELECT id, name, keep_until, keep_until > current_timestamp AS keeps FROM price_alert
			WHERE user_id = ? AND (id = ? OR filter = ?) ORDER BY id = ? DESC LIMIT 1`
		)
		.bind(userId, firing.alert_id, firing.filter, firing.alert_id)
		.first<{ id: number; name: string; keep_until: string | null; keeps: number }>();
	const alert: EmailAlert = current
		? {
				kind: 'price',
				key: String(firing.alert_id),
				name: current.name,
				state: current.keeps ? 'keeping' : 'armed',
				keepUntil: current.keeps && current.keep_until ? toDate(current.keep_until) : null,
				blocked: null,
				answer: null
			}
		: {
				kind: 'price',
				key: String(firing.alert_id),
				name: firing.name,
				state: 'closed',
				keepUntil: null,
				blocked: await priceBlock(db, userId, firing),
				answer: null
			};
	return { firing, current: current ? { id: current.id } : null, alert };
}

async function cloudAlertsOf(db: DB, userId: string, ids: string[]): Promise<EmailAlert[]> {
	const { results } = await db
		.prepare(
			`SELECT id, name, is_armed, keep_until, keep_until > current_timestamp AS keeps
			FROM cloud_availability_alert WHERE user_id = ? AND id IN (SELECT value FROM json_each(?))`
		)
		.bind(userId, JSON.stringify(ids))
		.all<CloudRow>();
	const byId = new Map(results.map((r) => [r.id, r]));
	return ids.map((id) => {
		const row = byId.get(id);
		if (!row) {
			return {
				kind: 'cloud',
				key: id,
				name: null,
				state: 'deleted',
				keepUntil: null,
				blocked: null,
				answer: null
			};
		}
		const keeping = Boolean(row.is_armed && row.keeps);
		return {
			kind: 'cloud',
			key: id,
			name: row.name,
			state: keeping ? 'keeping' : row.is_armed ? 'armed' : 'closed',
			keepUntil: keeping && row.keep_until ? toDate(row.keep_until) : null,
			blocked: null,
			answer: null
		};
	});
}

async function resolve(db: DB, token: string): Promise<Resolved | null> {
	if (!TOKEN.test(token)) return null;
	const row = await db
		.prepare(
			`SELECT user_id, price_firing_id, cloud_alert_ids, created_at,
				created_at < datetime('now', ?) AS expired
			FROM alert_email_link WHERE token = ?`
		)
		.bind(`-${LINK_DAYS} days`, token)
		.first<LinkRow>();
	if (!row) return null;

	let alerts: EmailAlert[] = [];
	let firing: FiringRow | null = null;
	let current: { id: number } | null = null;
	if (row.price_firing_id !== null) {
		const found = await priceAlertOf(db, row.user_id, row.price_firing_id);
		if (!found) return null;
		({ firing, current } = found);
		alerts = [found.alert];
	} else if (row.cloud_alert_ids) {
		alerts = await cloudAlertsOf(db, row.user_id, JSON.parse(row.cloud_alert_ids) as string[]);
	}
	if (alerts.length === 0) return null;
	const { results: answers } = await db
		.prepare('SELECT alert_id, answer FROM alert_email_answer WHERE token = ?')
		.bind(token)
		.all<{ alert_id: string; answer: Answer }>();
	for (const a of answers) {
		const alert = alerts.find((x) => x.key === a.alert_id);
		if (alert) alert.answer = a.answer;
	}
	return {
		token,
		userId: row.user_id,
		firing,
		current,
		link: { sentAt: toDate(row.created_at), expired: Boolean(row.expired), alerts }
	};
}

/** The email's alerts as they are now; null for a link that does not exist. */
export async function getEmailLink(db: DB, token: string): Promise<EmailLink | null> {
	return (await resolve(db, token))?.link ?? null;
}

export type ActionResult = { ok: true } | { ok: false; status: number; error: string };

const refused = (status: number, error: string): ActionResult => ({ ok: false, status, error });

async function answer(db: DB, token: string, key: string, value: Answer): Promise<void> {
	await db
		.prepare(
			`INSERT INTO alert_email_answer (token, alert_id, answer) VALUES (?, ?, ?)
			ON CONFLICT (token, alert_id) DO UPDATE SET answer = excluded.answer, answered_at = current_timestamp`
		)
		.bind(token, key, value)
		.run();
}

/** The link and the alert it acts on, or why it cannot act. */
async function target(db: DB, token: string, key: string) {
	const found = await resolve(db, token);
	if (!found) return refused(404, 'This link does not work.');
	if (found.link.expired)
		return refused(410, `This link has expired: links work for ${LINK_DAYS} days.`);
	const alert = found.link.alerts.find((a) => a.key === key);
	if (!alert) return refused(400, 'This alert is not in the email.');
	if (alert.state === 'deleted') return refused(409, 'You have deleted this alert.');
	return { found, alert };
}

/** Lets the alert keep watching for `ALERT_KEEP_DAYS` days: renewed, re-armed, or set up again. */
export async function keepWatching(db: DB, token: string, key: string): Promise<ActionResult> {
	const t = await target(db, token, key);
	if ('ok' in t) return t;
	const { found, alert } = t;
	const { userId } = found;

	if (alert.kind === 'cloud') {
		// As saving it with keep-watching on: its owner sees what is in stock now.
		await db
			.prepare(
				`UPDATE cloud_availability_alert SET keep_until = datetime('now', ?), missed = NULL, is_armed = 1, emailed_at = NULL
				WHERE id = ? AND user_id = ?`
			)
			.bind(KEEP, key, userId)
			.run();
	} else if (found.current) {
		await db
			.prepare(
				"UPDATE price_alert SET keep_until = datetime('now', ?) WHERE id = ? AND user_id = ?"
			)
			.bind(KEEP, found.current.id, userId)
			.run();
	} else {
		const firing = found.firing!;
		if (alert.blocked) return refused(409, alert.blocked);
		try {
			await db
				.prepare(
					`INSERT INTO price_alert (user_id, name, filter, price, vat_rate, includes_ipv4_cost,
						email_notifications, discord_notifications, webhook_notifications, push_notifications, keep_until)
					VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`
				)
				.bind(
					userId,
					firing.name,
					firing.filter,
					firing.price,
					firing.vat_rate,
					// NULL was not recorded; the column's default is to include it.
					firing.includes_ipv4_cost === 0 ? 0 : 1,
					firing.email_notifications ? 1 : 0,
					firing.discord_notifications ? 1 : 0,
					firing.webhook_notifications ? 1 : 0,
					firing.push_notifications ? 1 : 0,
					KEEP
				)
				.run();
		} catch (e) {
			// Set up meanwhile, from the alerts page or another click.
			const text = e instanceof Error ? `${e.message} ${String(e.cause ?? '')}` : String(e);
			if (text.includes('UNIQUE constraint failed')) {
				return refused(
					409,
					'You already have an alert for this, or one with its name. See Alerts.'
				);
			}
			throw e;
		}
	}
	await answer(db, token, key, 'keep');
	return { ok: true };
}

/** Stops the alert: a price alert closes, a cloud alert pauses. `reason` is stored. */
export async function stopAlert(
	db: DB,
	token: string,
	key: string,
	reason: Answer
): Promise<ActionResult> {
	if (!STOP_ANSWERS.includes(reason)) return refused(400, 'Say why it should stop.');
	const t = await target(db, token, key);
	if ('ok' in t) return t;
	const { found, alert } = t;

	if (alert.kind === 'cloud') {
		await db
			.prepare(
				'UPDATE cloud_availability_alert SET is_armed = 0, keep_until = NULL, missed = NULL WHERE id = ? AND user_id = ?'
			)
			.bind(key, found.userId)
			.run();
	} else if (found.current) {
		await db
			.prepare('DELETE FROM price_alert WHERE id = ? AND user_id = ?')
			.bind(found.current.id, found.userId)
			.run();
	}
	await answer(db, token, key, reason);
	return { ok: true };
}
