import { describe, expect, it } from 'vitest';
import type { Listing } from '@server-radar/core';
import { bestDeals } from './deals';

function listing(id: number, price: number, extra: Partial<Listing> = {}): Listing {
	return {
		id,
		price,
		ipv4_price: 1.7,
		server_type: 'auction',
		cpu: `CPU ${id}`,
		cpu_count: 1,
		cpu_cores: 8,
		ram_size: 64,
		is_ecc: false,
		nvme_drives: [512, 512],
		sata_drives: [],
		hdd_drives: [],
		cpu_multicore_score: 8000,
		seen: '2026-12-07T10:00:00Z',
		...extra
	} as Listing;
}

describe('bestDeals', () => {
	it('ranks by euros per unit, with the IPv4 address included', () => {
		const deals = bestDeals([
			listing(1, 40, { cpu_cores: 4 }), // 41.7 / 4 = 10.4 per core
			listing(2, 60, { cpu_cores: 16 }), // 61.7 / 16 = 3.9 per core
			listing(3, 50, { cpu_cores: 8 }) // 51.7 / 8 = 6.5 per core
		]);
		expect(deals['per-core'].map((l) => l.id)).toEqual([2, 3, 1]);
		expect(deals['affordable'].map((l) => l.id)).toEqual([1, 3, 2]);
	});

	it('keeps one listing per configuration, the cheapest', () => {
		const deals = bestDeals([
			listing(1, 45, { cpu: 'Same' }),
			listing(2, 40, { cpu: 'Same' }),
			listing(3, 50)
		]);
		expect(deals['affordable'].map((l) => l.id)).toEqual([2, 3]);
	});

	it('leaves out standard servers, weak CPUs from "affordable" and drive-less categories', () => {
		const deals = bestDeals([
			listing(1, 20, { server_type: 'standard' }),
			listing(2, 25, { cpu_multicore_score: 1500 }),
			listing(3, 30)
		]);
		expect(deals['affordable'].map((l) => l.id)).toEqual([3]);
		expect(deals['price-performance'].map((l) => l.id)).toEqual([3, 2]);
		expect(deals['per-bulk-storage']).toEqual([]);
	});

	it('returns at most four per category', () => {
		const deals = bestDeals(Array.from({ length: 9 }, (_, i) => listing(i + 1, 30 + i)));
		expect(deals['per-ram']).toHaveLength(4);
	});
});
