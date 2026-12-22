import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ALERT_EMAILS_PER_DAY, createDefaultFilter, type Listing } from '@server-radar/core';
import { processAlerts } from '../auctions/alerts';
import type { Env } from '../env';
import type { Deliverers } from '../notify/dispatch';
import { d1, migrated } from './sqlite-d1';

const listing = (id: number, price = 50): Listing => ({
	id,
	server_type: 'auction',
	information: [],
	datacenter: 'FSN1-DC13',
	location: 'Germany',
	cpu: 'AMD Ryzen 7 7700',
	cpu_vendor: 'AMD',
	cpu_count: 1,
	cpu_cores: 8,
	cpu_threads: 16,
	cpu_generation: null,
	cpu_score: null,
	cpu_multicore_score: null,
	ram_size: 64,
	is_ecc: false,
	nvme_drives: [512, 512],
	sata_drives: [],
	hdd_drives: [],
	is_highio: false,
	with_inic: false,
	with_hwr: false,
	with_gpu: false,
	with_rps: false,
	traffic: 'Unlimited',
	bandwidth: 1000,
	price,
	ipv4_price: 1.7,
	setup_price: 0,
	fixed_price: false,
	next_reduce_at: null,
	seen: '2026-12-07T10:00:00.000Z',
});

let db: DatabaseSync;
let sent: string[];
let deliverers: Deliverers;

const run = (...listings: Listing[]) =>
	processAlerts({ DB: d1(db), MAIN_APP_URL: 'https://radar.iodev.org', ALERTS_MODE: 'live' } as Env, listings, deliverers);
const all = (sql: string) =>
	db
		.prepare(sql)
		.all()
		.map((row) => ({ ...row }));

/** An alert on any server; `keep` is SQL for keep_until, and `cpuCount` makes the filter another one. */
function addAlert({ id = 1, keep = 'NULL', discord = 0, price = 100, cpuCount = 0 } = {}) {
	db.prepare(
		`INSERT INTO price_alert (id, name, filter, price, vat_rate, user_id, email_notifications, discord_notifications, keep_until)
		VALUES (?, ?, ?, ?, 0, 'u1', 1, ?, ${keep})`,
	).run(id, `Alert ${id}`, JSON.stringify({ ...createDefaultFilter(), cpuCount }), price, discord);
}
const KEEP = "datetime('now', '+30 days')";

beforeEach(() => {
	db = migrated();
	db.exec(
		`INSERT INTO user (id, email, name, email_verified, created_at, updated_at, discord_webhook_url)
		VALUES ('u1', 'a@example.com', 'a', 1, '2026-01-01', '2026-01-01', 'https://discord.com/api/webhooks/x')`,
	);
	sent = [];
	deliverers = {
		email: vi.fn(async (_to, message) => void sent.push(message.text)),
		discord: vi.fn(async () => true),
		webhook: vi.fn(async () => true),
		push: vi.fn(async () => ({ status: 'accepted' as const })),
	};
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('a one-shot alert', () => {
	it('is recorded and closed before its message goes out', async () => {
		addAlert();
		deliverers.email = vi.fn(async (_to, message) => {
			expect(all('SELECT id FROM price_alert')).toEqual([]);
			expect(all('SELECT auction_id FROM alert_auction_matches')).toEqual([{ auction_id: 11 }, { auction_id: 12 }]);
			sent.push(message.text);
		});
		expect(await run(listing(11), listing(12))).toEqual({ triggered: 1, fired: 1, failed: 0 });
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('now closed');
		expect(all('SELECT alert_id, includes_ipv4_cost, emailed FROM price_alert_history')).toEqual([
			{ alert_id: 1, includes_ipv4_cost: 1, emailed: 1 },
		]);
		await run(listing(13));
		expect(sent).toHaveLength(1);
	});

	it('sends nothing and stays when the firing cannot be recorded', async () => {
		addAlert();
		db.exec("CREATE TRIGGER broken BEFORE INSERT ON alert_auction_matches BEGIN SELECT RAISE(ABORT, 'no'); END");
		expect(await run(listing(11))).toEqual({ triggered: 1, fired: 0, failed: 1 });
		expect(sent).toEqual([]);
		expect(all('SELECT id FROM price_alert_history')).toEqual([]);
		expect(all('SELECT id FROM price_alert')).toEqual([{ id: 1 }]);
	});

	it('gets a history id of its own, outside the range of alert ids', async () => {
		db.exec(
			`INSERT INTO price_alert_history (id, alert_id, name, filter, price, trigger_price, user_id, created_at, triggered_at)
			VALUES (40, 40, 'old', '{}', 1, 1, 'u1', '2026-01-01', '2026-01-01')`,
		);
		addAlert({ id: 41 });
		addAlert({ cpuCount: 1 });
		await run(listing(11));
		expect(all('SELECT id FROM price_alert_history ORDER BY id')).toEqual([{ id: 40 }, { id: 1_000_001 }, { id: 1_000_002 }]);
		for (const { id, alert_id } of all('SELECT id, alert_id FROM price_alert_history WHERE id > 40')) {
			expect(all(`SELECT auction_id FROM alert_auction_matches WHERE alert_history_id = ${id}`)).toEqual([{ auction_id: 11 }]);
			expect(sent.some((text) => text.includes(`"Alert ${alert_id}"`) && text.includes(`/alerts?view=${id}\n`))).toBe(true);
		}
	});
});

describe('an alert that keeps watching', () => {
	it('stays, and announces each server once', async () => {
		addAlert({ keep: KEEP });
		await run(listing(11));
		await run(listing(11));
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('keeps watching until');

		await run(listing(11), listing(12));
		expect(sent).toHaveLength(2);
		expect(sent[1]).toContain('found 1 server ');
		await run(listing(12));
		await run(listing(11, 40));
		expect(sent).toHaveLength(2);
		expect(all('SELECT id FROM price_alert')).toEqual([{ id: 1 }]);
	});

	it('stops emailing at the daily limit, and goes on the next day with what is still offered', async () => {
		addAlert({ keep: KEEP });
		for (let i = 1; i <= ALERT_EMAILS_PER_DAY; i++) await run(listing(i));
		expect(sent).toHaveLength(ALERT_EMAILS_PER_DAY);
		expect(sent.map((text) => text.includes('last email for this alert today'))).toEqual([false, false, true]);

		expect(await run(listing(20), listing(21))).toEqual({ triggered: 0, fired: 0, failed: 0 });
		expect(sent).toHaveLength(ALERT_EMAILS_PER_DAY);
		expect(all('SELECT id FROM price_alert_history')).toHaveLength(ALERT_EMAILS_PER_DAY);

		db.exec("UPDATE price_alert_history SET triggered_at = datetime('now', '-1 day')");
		await run(listing(21), listing(22));
		expect(sent).toHaveLength(ALERT_EMAILS_PER_DAY + 1);
		expect(sent.at(-1)).toContain('found 2 servers');
	});

	it('is not limited on Discord, and counts an email only when one was sent', async () => {
		addAlert({ keep: KEEP, discord: 1 });
		for (let i = 1; i <= 5; i++) await run(listing(i));
		expect(deliverers.discord).toHaveBeenCalledTimes(5);
		expect(sent).toEqual([]);

		deliverers.discord = vi.fn(async () => false);
		for (let i = 6; i <= 12; i++) await run(listing(i));
		expect(deliverers.discord).toHaveBeenCalledTimes(7);
		expect(sent).toHaveLength(ALERT_EMAILS_PER_DAY);
	});

	it('fires once more after its time is up, and closes', async () => {
		addAlert({ keep: KEEP });
		await run(listing(11));
		db.exec("UPDATE price_alert SET keep_until = datetime('now', '-1 minute')");
		await run(listing(11));
		expect(sent).toHaveLength(1);
		await run(listing(11), listing(12));
		expect(sent).toHaveLength(2);
		expect(sent[1]).toContain('found 1 server ');
		expect(sent[1]).toContain('now closed');
		expect(all('SELECT id FROM price_alert')).toEqual([]);
	});

	it('does not repeat what the same alert announced before it was set up again', async () => {
		addAlert();
		await run(listing(11));
		expect(all('SELECT id FROM price_alert')).toEqual([]);

		addAlert({ id: 2, keep: KEEP });
		await run(listing(11));
		expect(sent).toHaveLength(1);
		await run(listing(11), listing(12));
		expect(sent).toHaveLength(2);
		expect(sent[1]).toContain('found 1 server ');
	});

	it.each([
		['at another price', { keep: KEEP, price: 90 }],
		['to fire once', {}],
	])('announces everything on offer when set up again %s', async (_, options) => {
		addAlert();
		await run(listing(11));
		addAlert({ id: 2, ...options });
		await run(listing(11), listing(12));
		expect(sent).toHaveLength(2);
		expect(sent[1]).toContain('found 2 servers');
	});

	it('stays within the daily limit when keep-watching is turned off', async () => {
		addAlert({ keep: KEEP });
		for (let i = 1; i <= ALERT_EMAILS_PER_DAY; i++) await run(listing(i));
		db.exec('UPDATE price_alert SET keep_until = NULL');
		await run(listing(20));
		expect(sent).toHaveLength(ALERT_EMAILS_PER_DAY);
		expect(all('SELECT id FROM price_alert')).toEqual([{ id: 1 }]);

		db.exec("UPDATE price_alert_history SET triggered_at = datetime('now', '-1 day')");
		await run(listing(20));
		expect(sent.at(-1)).toContain('now closed');
		expect(all('SELECT id FROM price_alert')).toEqual([]);
	});

	it('does not announce a server again after keep-watching is turned off', async () => {
		addAlert({ keep: KEEP });
		await run(listing(11));
		db.exec('UPDATE price_alert SET keep_until = NULL');
		await run(listing(11));
		expect(sent).toHaveLength(1);
		expect(all('SELECT id FROM price_alert')).toEqual([{ id: 1 }]);
	});
});

describe('the link in its email', () => {
	it('is stored with the firing, before the email goes out', async () => {
		addAlert();
		await run(listing(11));
		const links = all(
			'SELECT l.token, l.user_id, h.alert_id FROM alert_email_link l INNER JOIN price_alert_history h ON h.id = l.price_firing_id',
		);
		expect(links).toEqual([{ token: expect.any(String), user_id: 'u1', alert_id: 1 }]);
		expect(sent[0]).toContain(`To keep it watching for 30 days:\n  https://radar.iodev.org/alert-email/${links[0].token}\n`);
	});

	it('is left out, and the email still sent, when it cannot be stored', async () => {
		addAlert();
		db.exec("CREATE TRIGGER broken BEFORE INSERT ON alert_email_link BEGIN SELECT RAISE(ABORT, 'no'); END");
		expect(await run(listing(11))).toEqual({ triggered: 1, fired: 1, failed: 0 });
		expect(sent).toHaveLength(1);
		expect(sent[0]).toContain('choose "Watch again"');
		expect(all('SELECT alert_id FROM price_alert_history')).toEqual([{ alert_id: 1 }]);
	});

	it('is not made for an alert without email', async () => {
		addAlert({ discord: 1 });
		db.exec('UPDATE price_alert SET email_notifications = 0');
		await run(listing(11));
		expect(all('SELECT token FROM alert_email_link')).toEqual([]);
	});
});

describe('an alert with browser notifications', () => {
	const KEEP = "datetime('now', '+30 days')";
	const addBrowser = (endpoint = 'https://push.example.com/1') =>
		db
			.prepare("INSERT INTO push_subscription (endpoint, user_id, p256dh, auth, label) VALUES (?, 'u1', 'k', 'a', 'Firefox')")
			.run(endpoint);
	const addPushAlert = ({ keep = 'NULL', email = 1 } = {}) => {
		addAlert({ keep });
		db.exec(`UPDATE price_alert SET push_notifications = 1, email_notifications = ${email}`);
	};
	/** The alert has sent all its emails of today. */
	const useUpEmails = () => {
		for (let i = 0; i < ALERT_EMAILS_PER_DAY; i++) {
			db.exec(`INSERT INTO price_alert_history (id, alert_id, name, filter, price, vat_rate, trigger_price, user_id, created_at, triggered_at, emailed)
				VALUES (${500 + i}, 1, 'x', '{}', 100, 0, 50, 'u1', '2026-01-01', current_timestamp, 1)`);
		}
	};
	const failed = async () => ({ status: 'failed' as const, reason: 'down' });
	const pushes = () => vi.mocked(deliverers.push).mock.calls;

	it('tells every browser and sends the email too', async () => {
		addBrowser();
		addBrowser('https://push.example.com/2');
		addPushAlert();
		await run(listing(1));
		expect(pushes().map(([b]) => b.endpoint)).toEqual(['https://push.example.com/1', 'https://push.example.com/2']);
		expect(deliverers.email).toHaveBeenCalledTimes(1);
		const [{ id, accepted }] = all('SELECT id, accepted FROM push_message');
		expect(accepted).toBe(2);
		expect(pushes()[0][1].payload).toMatchObject({ id, title: '1 server from €51.70', url: '/alerts?view=1000001' });
		expect(all('SELECT push_notifications, emailed FROM price_alert_history')).toEqual([{ push_notifications: 1, emailed: 1 }]);
	});

	it('goes on by push once the emails of the day are used up', async () => {
		addBrowser();
		addPushAlert({ keep: KEEP });
		useUpEmails();
		await run(listing(1));
		await run(listing(1));
		expect(pushes()).toHaveLength(1);
		expect(deliverers.email).not.toHaveBeenCalled();
	});

	it('is as if it had not fired when no email is left and no browser was reached', async () => {
		addBrowser();
		addPushAlert({ keep: KEEP });
		useUpEmails();
		deliverers.push = vi.fn(failed);
		await run(listing(1));
		expect(all('SELECT id FROM price_alert_history WHERE id > 1000')).toEqual([]);
		expect(all('SELECT * FROM alert_auction_matches')).toEqual([]);

		deliverers.push = vi.fn(async () => ({ status: 'accepted' as const }));
		await run(listing(1));
		expect(pushes()).toHaveLength(1);
		expect(all('SELECT auction_id FROM alert_auction_matches')).toEqual([{ auction_id: 1 }]);
	});

	it('waits for the next day when it would close without an email left', async () => {
		addBrowser();
		addPushAlert();
		useUpEmails();
		await run(listing(1));
		expect(pushes()).toHaveLength(0);
		expect(all('SELECT id FROM price_alert')).toHaveLength(1);
	});

	it.each([
		['no browser is subscribed', false],
		['no browser was reached', true],
	])('sends an email although that is off when %s', async (_, subscribed) => {
		if (subscribed) addBrowser();
		addPushAlert({ email: 0 });
		deliverers.push = vi.fn(failed);
		await run(listing(1));
		expect(deliverers.email).toHaveBeenCalledTimes(1);
	});

	it('sends no email when that is off and a browser was reached', async () => {
		addBrowser();
		addPushAlert({ email: 0 });
		await run(listing(1));
		expect(pushes()).toHaveLength(1);
		expect(deliverers.email).not.toHaveBeenCalled();
	});

	describe('a browser its push service calls gone', () => {
		const goneAt = () => all('SELECT gone_at FROM push_subscription ORDER BY endpoint').map((r) => r.gone_at);
		beforeEach(() => {
			addBrowser();
			addBrowser('https://push.example.com/2');
			addPushAlert();
			deliverers.push = vi.fn(async (b) => ({ status: b.endpoint.endsWith('2') ? ('gone' as const) : ('accepted' as const) }));
		});

		it('is kept the first time, and noted', async () => {
			await run(listing(1));
			expect(goneAt()).toEqual([null, expect.any(String)]);
		});

		it('is kept when it is called gone again within a day', async () => {
			db.exec("UPDATE push_subscription SET gone_at = datetime('now', '-23 hours') WHERE endpoint LIKE '%2'");
			await run(listing(1));
			expect(goneAt()).toHaveLength(2);
		});

		it('is deleted when it is still gone a day later, and the others stay', async () => {
			db.exec("UPDATE push_subscription SET gone_at = datetime('now', '-25 hours') WHERE endpoint LIKE '%2'");
			await run(listing(1));
			expect(all('SELECT endpoint FROM push_subscription')).toEqual([{ endpoint: 'https://push.example.com/1' }]);
		});

		it('starts afresh once it takes a message', async () => {
			db.exec("UPDATE push_subscription SET gone_at = datetime('now', '-25 hours')");
			deliverers.push = vi.fn(async () => ({ status: 'accepted' as const }));
			await run(listing(1));
			expect(goneAt()).toEqual([null, null]);
		});
	});

	it('leaves alerts without it alone', async () => {
		addBrowser();
		addAlert();
		await run(listing(1));
		expect(pushes()).toHaveLength(0);
	});
});
