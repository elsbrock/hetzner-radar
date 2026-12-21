import { describe, expect, it } from 'vitest';
import type { Listing } from '@server-radar/core';
import { configKey, groupListings, sortListings } from './listings';
import { priceVerdict, type PriceContext } from './price-context';

function listing(id: number, price: number, extra: Partial<Listing> = {}): Listing {
	return {
		id,
		price,
		ipv4_price: 1.7,
		server_type: 'auction',
		cpu: 'AMD Ryzen 5 3600',
		cpu_count: 1,
		ram_size: 64,
		is_ecc: false,
		nvme_drives: [512, 512],
		sata_drives: [],
		hdd_drives: [],
		with_inic: false,
		with_gpu: false,
		with_hwr: false,
		with_rps: false,
		cpu_multicore_score: null,
		next_reduce_at: null,
		fixed_price: false,
		...extra
	} as Listing;
}

const view = { vatRate: 0, includeIpv4: false };

describe('listings', () => {
	it('sorts by price, then by id for ties', () => {
		const sorted = sortListings([listing(3, 40), listing(1, 30), listing(2, 40)], 'price', view);
		expect(sorted.map((l) => l.id)).toEqual([1, 2, 3]);
	});

	it('sorts by how far above its 90-day low a price is', () => {
		const far = listing(1, 60, { ram_size: 32 });
		const near = listing(2, 110, { ram_size: 64 });
		const flat = listing(3, 30, { ram_size: 128 });
		const atLow = listing(4, 80, { ram_size: 256 });
		const unknown = listing(5, 10, { ram_size: 512 });
		const contexts: Record<string, PriceContext> = {
			[configKey(far)]: { usual: 55, low: 40, days: 30, daily: [] },
			[configKey(near)]: { usual: 105, low: 100, days: 30, daily: [] },
			[configKey(flat)]: { usual: 30, low: 30, days: 30, daily: [] },
			[configKey(atLow)]: { usual: 90, low: 80, days: 30, daily: [] }
		};
		const verdict = (l: Listing) => priceVerdict(l, contexts[configKey(l)], view);
		const all = [unknown, far, near, flat, atLow];
		expect(sortListings(all, 'low', view, verdict).map((l) => l.id)).toEqual([4, 3, 2, 1, 5]);
		expect(sortListings(all, 'low-desc', view, verdict).map((l) => l.id)).toEqual([1, 2, 3, 4, 5]);
		// With nothing to compare, by price.
		expect(sortListings(all, 'low', view).map((l) => l.id)).toEqual([5, 3, 1, 4, 2]);
	});

	it('sorts by location, datacenters by their number', () => {
		const at = ['HEL1-DC2', 'FSN1-DC14', 'FSN1-DC2', 'FSN1', 'NBG1-DC3'].map((datacenter, i) =>
			listing(i + 1, 40, { datacenter })
		);
		expect(sortListings(at, 'location', view).map((l) => l.id)).toEqual([4, 3, 2, 1, 5]);
		expect(sortListings(at, 'location-desc', view).map((l) => l.id)).toEqual([5, 1, 2, 3, 4]);
	});

	it('puts unknown CPU scores last', () => {
		const both = [listing(1, 30), listing(2, 40, { cpu_multicore_score: 9000 })];
		for (const key of ['cpu', 'cpu-asc'] as const) {
			expect(sortListings(both, key, view).map((l) => l.id)).toEqual([2, 1]);
		}
	});

	it('puts fixed-price servers last when sorting by next drop', () => {
		const sorted = sortListings(
			[
				listing(1, 30, { fixed_price: true, next_reduce_at: '2026-12-07T10:00:00Z' }),
				listing(2, 40, { next_reduce_at: '2026-12-07T12:00:00Z' })
			],
			'drop',
			view
		);
		expect(sorted.map((l) => l.id)).toEqual([2, 1]);
	});

	it('groups identical machines and keeps sort order', () => {
		const groups = groupListings([
			listing(1, 30),
			listing(2, 31, { ram_size: 128 }),
			listing(3, 35)
		]);
		expect(groups.map((g) => g.listings.map((l) => l.id))).toEqual([[1, 3], [2]]);
	});
});
