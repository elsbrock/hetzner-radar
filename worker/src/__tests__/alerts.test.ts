import { describe, expect, it } from 'vitest';
import { createDefaultFilter, type Listing } from '@server-radar/core';
import { selectTriggered, type AlertRow } from '../auctions/alerts';

function listing(id: number, price: number, overrides: Partial<Listing> = {}): Listing {
	return {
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
		ipv4_price: 1.19,
		setup_price: 0,
		fixed_price: false,
		next_reduce_at: null,
		seen: '2026-12-07T10:00:00.000Z',
		...overrides,
	};
}

function alert(overrides: Partial<AlertRow> = {}): AlertRow {
	return {
		id: 1,
		name: 'Ryzen',
		filter: JSON.stringify(createDefaultFilter()),
		price: 100,
		vat_rate: 0,
		includes_ipv4_cost: 0,
		user_id: 'u1',
		email_notifications: 1,
		discord_notifications: 0,
		webhook_notifications: 0,
		push_notifications: 0,
		has_browser: 0,
		created_at: '2026-12-01T00:00:00.000Z',
		keep_until: null,
		keeps_watching: 0,
		email: 'a@example.com',
		discord_webhook_url: null,
		webhook_url: null,
		...overrides,
	};
}

describe('selectTriggered', () => {
	it('skips an alert it cannot match, and still fires the others', () => {
		const bad = [
			alert({ id: 2, filter: '{"selectedCpuModels":null}' }),
			alert({ id: 3, filter: '{"ramInternalSize":null}' }),
			// Not a filter problem: whatever fails, the loop goes on.
			Object.defineProperty(alert({ id: 4 }), 'price', {
				get: () => {
					throw new Error('boom');
				},
			}),
		];
		const triggered = selectTriggered([...bad, alert({ id: 1 })], [listing(1, 50)]);
		expect(triggered.map((t) => t.alert.id)).toEqual([1]);
	});

	it('fires on matching listings at or under the target, with the lowest as trigger', () => {
		const listings = [listing(1, 99), listing(2, 95), listing(3, 120)];
		const [t] = selectTriggered([alert()], listings);

		expect(t.matches.map((l) => l.id)).toEqual([1, 2]);
		expect(t.lowest.id).toBe(2);
		expect(t.triggerPrice).toBe(95);
	});

	it('does not fire when nothing meets the target', () => {
		expect(selectTriggered([alert({ price: 50 })], [listing(1, 99)])).toEqual([]);
	});

	it('does not fire for listings that do not match the filter', () => {
		const filter = { ...createDefaultFilter(), locationGermany: false, locationFinland: true };
		expect(selectTriggered([alert({ filter: JSON.stringify(filter) })], [listing(1, 50)])).toEqual([]);
	});

	it('includes each listing IPv4 price when the alert asks for it', () => {
		// 99 + 1.19 = 100.19 is over the 100 target; without the IPv4 cost it is under.
		const listings = [listing(1, 99)];
		expect(selectTriggered([alert({ includes_ipv4_cost: 0 })], listings)).toHaveLength(1);
		expect(selectTriggered([alert({ includes_ipv4_cost: 1 })], listings)).toEqual([]);
	});

	it('applies VAT in the alert price view', () => {
		// 90 * 1.19 = 107.10 is over 100.
		expect(selectTriggered([alert({ vat_rate: 19 })], [listing(1, 90)])).toEqual([]);
		const [t] = selectTriggered([alert({ vat_rate: 19, price: 110 })], [listing(1, 90)]);
		expect(t.triggerPrice).toBe(107.1);
	});

	it('skips alerts whose filter cannot be read', () => {
		expect(selectTriggered([alert({ filter: 'not json' })], [listing(1, 1)])).toEqual([]);
	});

	it('leaves out listings the alert has announced', () => {
		const listings = [listing(1, 50), listing(2, 60)];
		const [t] = selectTriggered([alert()], listings, new Map([[1, new Set([1])]]));
		expect(t.matches.map((l) => l.id)).toEqual([2]);
		expect(t.triggerPrice).toBe(60);
		expect(selectTriggered([alert()], listings, new Map([[1, new Set([1, 2])]]))).toEqual([]);
	});

	it('handles several alerts independently', () => {
		const alerts = [alert({ id: 1 }), alert({ id: 2, price: 10 })];
		const triggered = selectTriggered(alerts, [listing(1, 50)]);
		expect(triggered.map((t) => t.alert.id)).toEqual([1]);
	});
});
