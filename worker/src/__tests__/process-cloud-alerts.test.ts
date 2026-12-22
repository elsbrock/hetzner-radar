import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { processCloudChanges } from '../cloud/alerts';
import type { AvailabilityChange } from '../cloud/hetzner-cloud';
import type { Deliverers } from '../notify/dispatch';
import { d1, migrated } from './sqlite-d1';

let db: DatabaseSync;
/** Every email as "recipient: text". */
let sent: string[];
let deliverers: Deliverers;

const change = (serverTypeId = 10, eventType: 'available' | 'unavailable' = 'available') =>
	({ serverTypeId, serverTypeName: `cax${serverTypeId}`, locationId: 1, locationName: 'fsn1', eventType }) as AvailabilityChange;
/** One poll with these changes; `inStock` is everything available after it. */
const poll = (changes: AvailabilityChange[], inStock: AvailabilityChange[]) =>
	processCloudChanges(d1(db), changes, inStock, deliverers, 'https://radar.iodev.org');
const run = (...changes: AvailabilityChange[]) => poll(changes, []);
const all = (sql: string) =>
	db
		.prepare(sql)
		.all()
		.map((row) => ({ ...row }));
const armed = () => all('SELECT id FROM cloud_availability_alert WHERE is_armed = 1 ORDER BY id').map((r) => r.id);
const hoursPass = (hours: number) =>
	db.exec(
		`UPDATE cloud_availability_alert SET emailed_at = datetime(emailed_at, '-${hours} hours'), keep_until = datetime(keep_until, '-${hours} hours')`,
	);

const KEEP = "datetime('now', '+30 days')";
/** `keep` is SQL for keep_until. */
function addAlert({ id = 'a', user = 'u1', types = [10], on = 'available', keep = 'NULL', email = 1, discord = 0 } = {}) {
	db.prepare(
		`INSERT INTO cloud_availability_alert (id, user_id, name, server_type_ids, location_ids, alert_on, email_notifications, discord_notifications, keep_until)
		VALUES (?, ?, ?, ?, '[1]', ?, ?, ?, ${keep})`,
	).run(id, user, `Alert ${id}`, JSON.stringify(types), on, email, discord);
}
function addUser(id: string, discord: string | null = null) {
	db.prepare(
		`INSERT INTO user (id, email, name, email_verified, created_at, updated_at, discord_webhook_url)
		VALUES (?, ?, 'a', 1, '2026-01-01', '2026-01-01', ?)`,
	).run(id, `${id}@example.com`, discord);
}

beforeEach(() => {
	db = migrated();
	addUser('u1');
	sent = [];
	deliverers = {
		email: vi.fn(async (to, message) => void sent.push(`${to}: ${message.text}`)),
		discord: vi.fn(async () => true),
		webhook: vi.fn(async () => true),
		push: vi.fn(async () => ({ status: 'accepted' as const })),
	};
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('an alert that fires once', () => {
	it('sends one email, is recorded and pauses', async () => {
		addAlert();
		expect(await run(change())).toEqual({ matched: 1, notified: 1 });
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('fired and is paused');
		expect(armed()).toEqual([]);
		expect(all('SELECT alert_id, user_id, server_type_id, location_name, event_type FROM cloud_alert_history')).toEqual([
			{ alert_id: 'a', user_id: 'u1', server_type_id: 10, location_name: 'fsn1', event_type: 'available' },
		]);
		await run(change());
		expect(sent).toHaveLength(1);
	});

	it('emails right away after it was re-armed, however recent its last email', async () => {
		addAlert();
		await run(change());
		db.exec('UPDATE cloud_availability_alert SET is_armed = 1');
		await run(change());
		expect(sent).toHaveLength(2);
		expect(armed()).toEqual([]);
	});

	it('pauses also when nothing could be delivered', async () => {
		addAlert();
		deliverers.email = vi.fn(async () => Promise.reject(new Error('rejected')));
		expect(await run(change())).toEqual({ matched: 1, notified: 0 });
		expect(armed()).toEqual([]);
		expect(all('SELECT emailed_at FROM cloud_availability_alert')).toEqual([{ emailed_at: null }]);
	});
});

describe('an alert that keeps watching', () => {
	it('stays armed and waits 8 hours between its emails', async () => {
		addAlert({ keep: KEEP });
		await run(change());
		expect(sent[0]).toContain('keeps watching until');
		expect(sent[0]).not.toContain('paused');
		expect(armed()).toEqual(['a']);

		// Nobody was told, so it is not among what the owner was told about either.
		expect(await run(change())).toEqual({ matched: 0, notified: 0 });
		hoursPass(7);
		await run(change());
		expect(sent).toHaveLength(1);
		expect(all('SELECT id FROM cloud_alert_history')).toHaveLength(1);

		hoursPass(1);
		await run(change());
		expect(sent).toHaveLength(2);
		expect(armed()).toEqual(['a']);
	});

	it('tells after the wait what came back during it and is still in stock', async () => {
		addAlert({ keep: KEEP, types: [10, 11, 12] });
		await run(change(10));
		// 11 and 12 come back while it waits; 12 is gone again later. 13 is not watched.
		await poll([change(11)], [change(11)]);
		await poll([change(12)], [change(11), change(12)]);
		await poll([change(12, 'unavailable')], [change(11), change(13)]);
		hoursPass(7);
		expect(await poll([], [change(11), change(13)])).toEqual({ matched: 0, notified: 0 });
		hoursPass(1);
		expect(await poll([], [change(11), change(13)])).toEqual({ matched: 1, notified: 1 });
		expect(sent).toHaveLength(2);
		expect(sent[1]).toContain('CAX11');
		expect(sent[1]).not.toMatch(/CAX10|CAX12|CAX13/);
		// Once, and then it waits again.
		hoursPass(8);
		await poll([], [change(11), change(13)]);
		expect(sent).toHaveLength(2);
	});

	it('tells what it missed also when its 30 days end during the wait, and pauses', async () => {
		addAlert({ keep: KEEP });
		await run(change());
		await poll([change()], [change()]);
		db.exec("UPDATE cloud_availability_alert SET keep_until = datetime('now', '-1 minute')");
		await poll([], [change()]);
		expect(sent).toHaveLength(2);
		expect(sent[1]).toContain('fired and is paused');
		expect(armed()).toEqual([]);
	});

	it('never repeats a late email while the database refuses writes', async () => {
		const real = d1(db);
		const refuse = () => Promise.reject(new Error('D1 is down'));
		const readOnly = (ids: string) =>
			({
				prepare: (sql: string) => (sql.startsWith('UPDATE') && ids ? { bind: () => ({ run: refuse }) } : real.prepare(sql)),
				batch: refuse,
			}) as unknown as D1Database;
		addAlert({ keep: KEEP });
		await run(change());
		await poll([change()], [change()]);
		hoursPass(8);
		for (let i = 0; i < 3; i++) await processCloudChanges(readOnly('all'), [], [change()], deliverers, 'https://radar.iodev.org');
		expect(sent).toHaveLength(1);
		// Only the record after sending fails: sent once, not every minute.
		for (let i = 0; i < 3; i++) await processCloudChanges(readOnly(''), [], [change()], deliverers, 'https://radar.iodev.org');
		expect(sent).toHaveLength(2);
	});

	it('does not try a late email again when it fails', async () => {
		addAlert({ keep: KEEP });
		await run(change());
		await poll([change()], [change()]);
		hoursPass(8);
		deliverers.email = vi.fn(async () => Promise.reject(new Error('blocked')));
		await poll([], [change()]);
		await poll([], [change()]);
		expect(deliverers.email).toHaveBeenCalledTimes(1);
	});

	it('says nothing on a poll without changes when nothing was missed', async () => {
		addAlert({ id: 'a', keep: KEEP });
		addAlert({ id: 'b' });
		await poll([], [change()]);
		expect(sent).toEqual([]);
		expect(armed()).toEqual(['a', 'b']);
	});

	it('emails once for a poll with several changes', async () => {
		addAlert({ keep: KEEP, types: [10, 11] });
		expect(await run(change(10), change(11))).toEqual({ matched: 2, notified: 1 });
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('CAX10');
		expect(sent[0]).toContain('CAX11');
		expect(all('SELECT id FROM cloud_alert_history')).toHaveLength(2);
	});

	it('does not wait after an email that failed', async () => {
		addAlert({ keep: KEEP });
		const email = deliverers.email;
		deliverers.email = vi.fn(async () => Promise.reject(new Error('quota')));
		await run(change());
		deliverers.email = email;
		await run(change());
		expect(sent).toHaveLength(1);
	});

	it('has no wait on Discord, and sends no email while that works', async () => {
		addUser('u2', 'https://discord.com/api/webhooks/x');
		addAlert({ user: 'u2', keep: KEEP, discord: 1 });
		for (let i = 0; i < 5; i++) await run(change());
		expect(deliverers.discord).toHaveBeenCalledTimes(5);
		expect(sent).toEqual([]);
		expect(all('SELECT id FROM cloud_alert_history')).toHaveLength(5);
	});

	it('fires once more after its time is up, also within the wait, and pauses', async () => {
		addAlert({ keep: KEEP });
		await run(change());
		db.exec("UPDATE cloud_availability_alert SET keep_until = datetime('now', '-1 minute')");
		await run(change());
		expect(sent).toHaveLength(2);
		expect(sent[1]).toContain('fired and is paused');
		expect(armed()).toEqual([]);
	});

	it('stays armed when its owner asked for it while the message went out', async () => {
		addAlert();
		deliverers.email = vi.fn(async () => db.exec(`UPDATE cloud_availability_alert SET keep_until = ${KEEP}`));
		await run(change());
		expect(armed()).toEqual(['a']);
	});
});

describe('several alerts in one poll', () => {
	it('leaves an alert that has to wait out of the email about another', async () => {
		addAlert({ id: 'a', keep: KEEP });
		await run(change());
		addAlert({ id: 'b' });
		await run(change());
		expect(sent).toHaveLength(2);
		expect(sent[1]).toContain('Alert b');
		expect(sent[1]).not.toContain('Alert a');
		expect(armed()).toEqual(['a']);
	});

	it('says in one email which alert goes on and which is paused', async () => {
		addAlert({ id: 'a', keep: KEEP });
		addAlert({ id: 'b' });
		await run(change());
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('"Alert a" keeps watching until');
		expect(sent[0]).toContain('"Alert b" has fired and is paused.');
	});

	it('emails about an email-only alert when another one went to Discord', async () => {
		addUser('u2', 'https://discord.com/api/webhooks/x');
		addAlert({ id: 'a', user: 'u2', discord: 1 });
		addAlert({ id: 'b', user: 'u2' });
		await run(change());
		expect(deliverers.discord).toHaveBeenCalledTimes(1);
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('Alert b');
		expect(sent[0]).not.toContain('Alert a');
	});

	it('reaches and records everybody, also when an alert is deleted meanwhile', async () => {
		for (let i = 0; i < 45; i++) {
			addUser(`many${i}`);
			addAlert({ id: `m${i}`, user: `many${i}` });
		}
		deliverers.email = vi.fn(async (to) => {
			if (to === 'many3@example.com') db.exec("DELETE FROM cloud_availability_alert WHERE id = 'm3'");
			sent.push(to);
		});
		expect(await run(change())).toEqual({ matched: 45, notified: 45 });
		expect(new Set(sent).size).toBe(45);
		expect(all('SELECT id FROM cloud_alert_history')).toHaveLength(44);
		expect(armed()).toEqual([]);
	});

	it('still reaches the others when a group cannot be recorded', async () => {
		for (let i = 0; i < 25; i++) {
			addUser(`many${i}`);
			addAlert({ id: `m${i}`, user: `many${i}` });
		}
		const real = d1(db);
		let batches = 0;
		// The second batch records the first 20 messages; the first stored their links.
		const flaky = {
			prepare: real.prepare.bind(real),
			batch: (statements: D1PreparedStatement[]) => (++batches === 2 ? Promise.reject(new Error('D1 is down')) : real.batch(statements)),
		} as unknown as D1Database;
		await processCloudChanges(flaky, [change()], [], deliverers, 'https://radar.iodev.org');
		expect(sent).toHaveLength(25);
		expect(armed()).toHaveLength(20);
	});
});

describe('the link in its email', () => {
	it('is stored before the email goes out, with the alerts it covers', async () => {
		addAlert();
		addAlert({ id: 'b', types: [11] });
		await run(change(10), change(11));
		const links = all('SELECT token, user_id, cloud_alert_ids FROM alert_email_link');
		expect(links).toEqual([{ token: expect.any(String), user_id: 'u1', cloud_alert_ids: expect.any(String) }]);
		expect(JSON.parse(String(links[0].cloud_alert_ids)).sort()).toEqual(['a', 'b']);
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain(`https://radar.iodev.org/alert-email/${links[0].token}`);
		expect(sent[0]).not.toContain('rearm=');
	});

	it('is left out, and the email still sent, when it cannot be stored', async () => {
		addAlert();
		const real = d1(db);
		let batches = 0;
		const flaky = {
			prepare: real.prepare.bind(real),
			batch: (statements: D1PreparedStatement[]) => (++batches === 1 ? Promise.reject(new Error('D1 is down')) : real.batch(statements)),
		} as unknown as D1Database;
		await processCloudChanges(flaky, [change()], [], deliverers, 'https://radar.iodev.org');
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('/alerts?tab=cloud-alerts&rearm=a');
		expect(armed()).toEqual([]);
	});

	it('is not made for a message without email', async () => {
		addUser('u2', 'https://discord.com/api/webhooks/x');
		addAlert({ id: 'd', user: 'u2', email: 0, discord: 1 });
		await run(change());
		expect(all('SELECT token FROM alert_email_link')).toEqual([]);
	});
});

describe('an alert with browser notifications', () => {
	const addPushAlert = (options: Parameters<typeof addAlert>[0] = {}) => {
		addAlert(options);
		db.prepare('UPDATE cloud_availability_alert SET push_notifications = 1 WHERE id = ?').run(options.id ?? 'a');
	};
	const pushes = () => vi.mocked(deliverers.push).mock.calls.map(([, message]) => message.payload.title);
	const missed = () => all('SELECT missed FROM cloud_availability_alert')[0].missed;
	const history = () => all('SELECT id FROM cloud_alert_history');

	beforeEach(() => {
		db.exec(
			"INSERT INTO push_subscription (endpoint, user_id, p256dh, auth, label) VALUES ('https://push.example.com/1', 'u1', 'k', 'a', 'Firefox')",
		);
	});

	it('is pushed and emailed, and pauses', async () => {
		addPushAlert();
		await run(change());
		expect(pushes()).toEqual(['CAX10 is in stock in FSN1']);
		expect(sent).toHaveLength(1);
		expect(armed()).toEqual([]);
		expect(all('SELECT kind, accepted FROM push_message')).toEqual([{ kind: 'cloud', accepted: 1 }]);
	});

	it('is pushed while its email waits, which tells it later without a second push', async () => {
		addPushAlert({ keep: KEEP });
		await run(change());
		await run(change());
		expect(pushes()).toHaveLength(2);
		expect(sent).toHaveLength(1);
		expect(missed()).toBe('["10:1:pushed"]');
		expect(history()).toHaveLength(2);

		hoursPass(8);
		await poll([], [change()]);
		expect(sent).toHaveLength(2);
		expect(pushes()).toHaveLength(2);
		expect(missed()).toBeNull();
		expect(history()).toHaveLength(2);
	});

	it('tells old and new in one email after the wait, and pushes only the new', async () => {
		addPushAlert({ keep: KEEP, types: [10, 20] });
		await run(change());
		await run(change());
		hoursPass(8);
		await poll([change(20)], [change(), change(20)]);
		expect(sent).toHaveLength(2);
		expect(sent[1]).toContain('CAX10');
		expect(sent[1]).toContain('CAX20');
		expect(pushes().at(-1)).toBe('CAX20 is in stock in FSN1');
	});

	it('sends no late email when only push is on and it arrived', async () => {
		addPushAlert({ keep: KEEP, email: 0 });
		db.exec("UPDATE cloud_availability_alert SET emailed_at = datetime('now')");
		await run(change());
		expect(pushes()).toHaveLength(1);
		expect(missed()).toBeNull();
	});

	it('keeps to the wait when an email has to stand in, and then tells', async () => {
		addPushAlert({ keep: KEEP, email: 0 });
		deliverers.push = vi.fn(async () => ({ status: 'failed' as const, reason: 'down' }));
		await run(change());
		expect(sent).toHaveLength(1);
		await run(change());
		expect(sent).toHaveLength(1);
		expect(missed()).toBe('["10:1:pushed"]');
		hoursPass(8);
		await poll([], [change()]);
		expect(sent).toHaveLength(2);
	});

	it('waits as without push while no browser is subscribed, and is recorded once told', async () => {
		db.exec('DELETE FROM push_subscription');
		addPushAlert({ keep: KEEP });
		await run(change());
		await run(change());
		expect(history()).toHaveLength(1);
		hoursPass(8);
		await poll([], [change()]);
		expect(sent).toHaveLength(2);
		expect(history()).toHaveLength(2);
	});

	it('leaves an alert without push out of the push about another', async () => {
		addPushAlert({ id: 'a' });
		addAlert({ id: 'b', types: [20] });
		await run(change(), change(20));
		expect(pushes()).toEqual(['CAX10 is in stock in FSN1']);
		expect(sent).toHaveLength(2);
	});

	it('is still told and paused when the push cannot be stored', async () => {
		addPushAlert();
		db.exec('DROP TABLE push_message');
		await run(change());
		expect(pushes()).toHaveLength(1);
		expect(armed()).toEqual([]);
	});

	it('records a restock once when its browser is gone before the email tells it', async () => {
		addPushAlert({ keep: KEEP });
		await run(change());
		deliverers.push = vi.fn(async () => ({ status: 'gone' as const }));
		await run(change());
		hoursPass(8);
		await poll([], [change()]);
		expect(sent).toHaveLength(2);
		expect(history()).toHaveLength(2);
	});

	it('pushes and records after the wait what no browser was there for', async () => {
		db.exec('DELETE FROM push_subscription');
		addPushAlert({ keep: KEEP });
		await run(change());
		await run(change());
		db.exec(
			"INSERT INTO push_subscription (endpoint, user_id, p256dh, auth, label) VALUES ('https://push.example.com/2', 'u1', 'k', 'a', 'x')",
		);
		hoursPass(8);
		await poll([], [change()]);
		expect(pushes()).toHaveLength(1);
		expect(sent).toHaveLength(2);
		expect(history()).toHaveLength(2);
	});

	it('still emails what nobody heard when newer news gets through', async () => {
		addPushAlert({ keep: KEEP, types: [10, 20], email: 0 });
		db.exec("UPDATE cloud_availability_alert SET emailed_at = datetime('now')");
		deliverers.push = vi.fn(async () => ({ status: 'failed' as const, reason: 'down' }));
		await run(change());
		hoursPass(8);
		deliverers.push = vi.fn(async () => ({ status: 'accepted' as const }));
		await poll([change(20)], [change(), change(20)]);
		expect(pushes()).toEqual(['CAX20 is in stock in FSN1']);
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('CAX10');
		expect(sent[0]).not.toContain('CAX20');
	});
});
