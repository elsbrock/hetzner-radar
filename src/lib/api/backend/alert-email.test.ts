import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { d1, migrated } from '../../../test/d1.ts';
import { getEmailLink, keepWatching, stopAlert } from './alert-email.ts';

const TOKEN = '6f1c2a9e-1b2c-4d3e-8f40-5a6b7c8d9e0f';
const FILTER = '{"cpuCount":1}';

let sqlite: DatabaseSync;
let db: DB;
const all = (sql: string) =>
	sqlite
		.prepare(sql)
		.all()
		.map((row) => ({ ...row }));

/** A price alert email about firing 1000001 of alert 7, which closed it. */
function priceEmail({ sentDaysAgo = 0 } = {}) {
	sqlite.exec(
		`INSERT INTO price_alert_history (id, alert_id, name, filter, price, vat_rate, includes_ipv4_cost, trigger_price, user_id, created_at, triggered_at,
			email_notifications, discord_notifications, webhook_notifications)
		VALUES (1000001, 7, 'Cheap AX', '${FILTER}', 60, 19, 0, 55, 'u1', '2026-12-01', '2026-12-20', 1, 0, 1)`
	);
	sqlite.exec(
		`INSERT INTO alert_email_link (token, user_id, price_firing_id, created_at)
		VALUES ('${TOKEN}', 'u1', 1000001, datetime('now', '-${sentDaysAgo} days'))`
	);
}

function addPriceAlert(id: number, filter = FILTER, name = `Alert ${id}`, keep = 'NULL') {
	sqlite.exec(
		`INSERT INTO price_alert (id, user_id, name, filter, price, vat_rate, keep_until)
		VALUES (${id}, 'u1', '${name}', '${filter}', 60, 19, ${keep})`
	);
}

function addCloudAlert(id: string, { armed = 0, keep = 'NULL' } = {}) {
	sqlite.exec(
		`INSERT INTO cloud_availability_alert (id, user_id, name, server_type_ids, location_ids, alert_on, is_armed, keep_until)
		VALUES ('${id}', 'u1', 'Cloud ${id}', '[1]', '[1]', 'available', ${armed}, ${keep})`
	);
}

function cloudEmail(ids: string[]) {
	sqlite.exec(
		`INSERT INTO alert_email_link (token, user_id, cloud_alert_ids) VALUES ('${TOKEN}', 'u1', '${JSON.stringify(ids)}')`
	);
}

const answers = () => all('SELECT alert_id, answer FROM alert_email_answer');

beforeEach(() => {
	sqlite = migrated();
	db = d1(sqlite);
	sqlite.exec(
		`INSERT INTO user (id, email, name, email_verified, created_at, updated_at)
		VALUES ('u1', 'a@example.com', 'a', 1, '2026-01-01', '2026-01-01')`
	);
});

describe('a link', () => {
	it('that is malformed or unknown finds nothing', async () => {
		expect(await getEmailLink(db, 'not-a-token')).toBeNull();
		expect(await getEmailLink(db, TOKEN)).toBeNull();
		expect(await keepWatching(db, TOKEN, '7')).toMatchObject({ ok: false, status: 404 });
	});

	it('works for 30 days', async () => {
		priceEmail({ sentDaysAgo: 31 });
		expect(await getEmailLink(db, TOKEN)).toMatchObject({ expired: true });
		expect(await keepWatching(db, TOKEN, '7')).toMatchObject({ ok: false, status: 410 });
		expect(all('SELECT id FROM price_alert')).toEqual([]);
	});

	it('acts only on the alerts of its email', async () => {
		priceEmail();
		expect(await keepWatching(db, TOKEN, '8')).toMatchObject({ ok: false, status: 400 });
		expect(await stopAlert(db, TOKEN, '7', 'keep')).toMatchObject({ ok: false, status: 400 });
	});
});

describe('a price alert that closed when it fired', () => {
	it('is set up again from its firing, keeps watching, and can stop', async () => {
		priceEmail();
		expect((await getEmailLink(db, TOKEN))?.alerts).toEqual([
			{
				kind: 'price',
				key: '7',
				name: 'Cheap AX',
				state: 'closed',
				keepUntil: null,
				blocked: null,
				answer: null
			}
		]);

		expect(await keepWatching(db, TOKEN, '7')).toEqual({ ok: true });
		expect(
			all(
				`SELECT name, filter, price, vat_rate, includes_ipv4_cost, email_notifications, discord_notifications, webhook_notifications,
					keep_until > datetime('now', '+29 days') AS keeps FROM price_alert`
			)
		).toEqual([
			{
				name: 'Cheap AX',
				filter: FILTER,
				price: 60,
				vat_rate: 19,
				includes_ipv4_cost: 0,
				email_notifications: 1,
				discord_notifications: 0,
				webhook_notifications: 1,
				keeps: 1
			}
		]);
		const kept = (await getEmailLink(db, TOKEN))!.alerts[0];
		expect(kept.state).toBe('keeping');
		expect(kept.answer).toBe('keep');
		expect(kept.keepUntil).toBeInstanceOf(Date);
		expect(answers()).toEqual([{ alert_id: '7', answer: 'keep' }]);

		// A second click renews, and does not set it up twice.
		expect(await keepWatching(db, TOKEN, '7')).toEqual({ ok: true });
		expect(all('SELECT COUNT(*) AS n FROM price_alert')).toEqual([{ n: 1 }]);

		expect(await stopAlert(db, TOKEN, '7', 'got_one')).toEqual({ ok: true });
		expect(all('SELECT id FROM price_alert')).toEqual([]);
		expect((await getEmailLink(db, TOKEN))!.alerts[0].state).toBe('closed');
		expect(answers()).toEqual([{ alert_id: '7', answer: 'got_one' }]);
	});

	it('says why it cannot keep watching when five alerts are set up', async () => {
		priceEmail();
		for (let id = 1; id <= 5; id++) addPriceAlert(id, `{"cpuCount":${id + 1}}`);
		const { blocked } = (await getEmailLink(db, TOKEN))!.alerts[0];
		expect(blocked).toContain('You have 5 price alerts');
		expect(await keepWatching(db, TOKEN, '7')).toMatchObject({ ok: false, status: 409 });
		expect(answers()).toEqual([]);
	});

	it('says why it cannot keep watching when another alert has its name', async () => {
		priceEmail();
		addPriceAlert(1, '{"cpuCount":2}', 'Cheap AX');
		expect((await getEmailLink(db, TOKEN))!.alerts[0].blocked).toContain(
			'another alert named “Cheap AX”'
		);
	});

	it('shows the alert set up again for its filter since, and acts on that', async () => {
		priceEmail();
		addPriceAlert(9, FILTER, 'Renamed', "datetime('now', '+10 days')");
		expect((await getEmailLink(db, TOKEN))!.alerts[0]).toMatchObject({
			name: 'Renamed',
			state: 'keeping'
		});
		expect(await stopAlert(db, TOKEN, '7', 'not_looking')).toEqual({ ok: true });
		expect(all('SELECT id FROM price_alert')).toEqual([]);
	});
});

describe('a price alert that keeps watching', () => {
	it('stops, and the reason is kept', async () => {
		priceEmail();
		addPriceAlert(7, FILTER, 'Cheap AX', "datetime('now', '+10 days')");
		expect((await getEmailLink(db, TOKEN))!.alerts[0].state).toBe('keeping');
		expect(await stopAlert(db, TOKEN, '7', 'not_looking')).toEqual({ ok: true });
		expect(all('SELECT id FROM price_alert')).toEqual([]);
		expect(answers()).toEqual([{ alert_id: '7', answer: 'not_looking' }]);
	});
});

describe('a cloud alert email', () => {
	it('shows each alert as it is now', async () => {
		addCloudAlert('a');
		addCloudAlert('b', { armed: 1, keep: "datetime('now', '+10 days')" });
		addCloudAlert('c', { armed: 1 });
		cloudEmail(['a', 'b', 'c', 'gone']);
		const states = (await getEmailLink(db, TOKEN))!.alerts.map((a) => [a.key, a.state, a.name]);
		expect(states).toEqual([
			['a', 'closed', 'Cloud a'],
			['b', 'keeping', 'Cloud b'],
			['c', 'armed', 'Cloud c'],
			['gone', 'deleted', null]
		]);
		expect(await keepWatching(db, TOKEN, 'gone')).toMatchObject({ ok: false, status: 409 });
	});

	it('keeps a paused alert watching, and stops one that watches', async () => {
		addCloudAlert('a');
		addCloudAlert('b', { armed: 1, keep: "datetime('now', '+10 days')" });
		sqlite.exec(
			`UPDATE cloud_availability_alert SET missed = '["1:1"]', emailed_at = datetime('now')`
		);
		cloudEmail(['a', 'b']);

		expect(await keepWatching(db, TOKEN, 'a')).toEqual({ ok: true });
		expect(await stopAlert(db, TOKEN, 'b', 'got_one')).toEqual({ ok: true });
		expect(
			all(
				`SELECT id, is_armed, keep_until > datetime('now', '+29 days') AS keeps, missed, emailed_at IS NULL AS fresh
				FROM cloud_availability_alert ORDER BY id`
			)
		).toEqual([
			{ id: 'a', is_armed: 1, keeps: 1, missed: null, fresh: 1 },
			{ id: 'b', is_armed: 0, keeps: null, missed: null, fresh: 0 }
		]);
		expect(all('SELECT alert_id, answer FROM alert_email_answer ORDER BY alert_id')).toEqual([
			{ alert_id: 'a', answer: 'keep' },
			{ alert_id: 'b', answer: 'got_one' }
		]);
	});

	it("never touches another user's alert", async () => {
		sqlite.exec(
			`INSERT INTO user (id, email, name, email_verified, created_at, updated_at)
			VALUES ('u2', 'b@example.com', 'b', 1, '2026-01-01', '2026-01-01')`
		);
		sqlite.exec(
			`INSERT INTO cloud_availability_alert (id, user_id, name, server_type_ids, location_ids, alert_on, is_armed)
			VALUES ('x', 'u2', 'Theirs', '[1]', '[1]', 'available', 0)`
		);
		cloudEmail(['x']);
		expect((await getEmailLink(db, TOKEN))!.alerts[0].state).toBe('deleted');
		expect(await keepWatching(db, TOKEN, 'x')).toMatchObject({ ok: false, status: 409 });
		expect(all("SELECT is_armed FROM cloud_availability_alert WHERE id = 'x'")).toEqual([
			{ is_armed: 0 }
		]);
	});
});

describe('deleting the account', () => {
	it('deletes its links and answers', async () => {
		priceEmail();
		await keepWatching(db, TOKEN, '7');
		sqlite.exec("DELETE FROM user WHERE id = 'u1'");
		expect(all('SELECT token FROM alert_email_link')).toEqual([]);
		expect(answers()).toEqual([]);
	});
});
