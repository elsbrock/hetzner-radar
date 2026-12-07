import { describe, expect, it } from 'vitest';
import type { Listing } from '@server-radar/core';
import { groupListings, sortListings } from './listings';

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

	it('puts unknown CPU scores last', () => {
		const sorted = sortListings(
			[listing(1, 30), listing(2, 40, { cpu_multicore_score: 9000 })],
			'cpu',
			view
		);
		expect(sorted.map((l) => l.id)).toEqual([2, 1]);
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
