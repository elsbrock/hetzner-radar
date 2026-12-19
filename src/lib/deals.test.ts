import { describe, expect, it } from 'vitest';
import { buildHistory, cpusScoring, type Listing } from '@server-radar/core';
import { answer, NEEDS, offers, priceLevel, usualPrices } from './deals';

/** Meets no need: 64 GB, small drives, eight cores, a slow CPU. */
function listing(id: number, price: number, extra: Partial<Listing> = {}): Listing {
	return {
		id,
		price,
		ipv4_price: 1.7,
		server_type: 'auction',
		information: [],
		datacenter: 'FSN1-DC1',
		location: 'Germany',
		cpu: `AMD Ryzen ${id}`,
		cpu_vendor: 'AMD',
		cpu_count: 1,
		cpu_cores: 8,
		cpu_threads: 16,
		cpu_multicore_score: 8000,
		ram_size: 64,
		is_ecc: false,
		nvme_drives: [512, 512],
		sata_drives: [],
		hdd_drives: [],
		seen: '2026-12-07T10:00:00Z',
		...extra
	} as Listing;
}
const disks = (id: number, price: number, each: number[], extra: Partial<Listing> = {}) =>
	listing(id, price, { hdd_drives: each, ...extra });
const standard = { server_type: 'standard' as const };

describe('offers', () => {
	it('takes the cheapest that meets the need, however much more another gives', () => {
		const { storage } = offers([
			disks(1, 101, [8000, 8000]),
			disks(2, 60, [4000, 4000]),
			disks(3, 272, [22000, 22000, 22000, 22000], standard),
			disks(4, 447, Array(8).fill(22000), standard)
		]);
		expect(storage.auction.map((l) => l.id)).toEqual([1]);
		expect(storage.standard?.id).toBe(3);
		expect(storage.cheaper).toBe('auction');
	});

	it('shows three configurations, and counts every server', () => {
		const same = { cpu: 'AMD Same', ram_size: 128 };
		const { memory } = offers([
			listing(1, 50, same),
			listing(2, 45, same),
			...[60, 70, 80].map((price, i) => listing(10 + i, price, { ram_size: 256 }))
		]);
		expect(memory.auction.map((l) => l.id)).toEqual([2, 10, 11]);
		expect(memory.count).toBe(5);
		expect(memory.standard).toBeNull();
		expect(memory.cheaper).toBeNull();
	});

	it('finds a fast CPU by name, as the search does', () => {
		const fast = listing(1, 150, { cpu: 'AMD Ryzen 7 7700' });
		const { cpu } = offers([
			fast,
			listing(2, 40, { cpu: 'Intel Core i7-6700', cpu_vendor: 'Intel' }),
			listing(3, 97, { cpu: 'AMD Ryzen 7 PRO 8700GE', ...standard })
		]);
		expect(cpu.auction).toEqual([fast]);
		expect(cpu.standard?.id).toBe(3);
		expect(cpu.cheaper).toBe('standard');
		expect(cpusScoring(12_000)).not.toContain('Intel Core i7-6700');
	});

	it('calls a gap under 5% even', () => {
		const big = { ram_size: 128 };
		const cheaper = (price: number) =>
			offers([listing(1, 100, big), listing(2, price, { ...big, ...standard })]).memory.cheaper;
		expect([cheaper(104), cheaper(97), cheaper(120), cheaper(80)]).toEqual([
			'even',
			'even',
			'auction',
			'standard'
		]);
	});

	it('only offers auction servers for alerts and searches', () => {
		for (const need of NEEDS) {
			expect(need.filter().showAuction).toBe(true);
			expect(need.filter().showStandard).toBe(false);
		}
	});
});

describe('answer', () => {
	const memory = { ram_size: 128 };
	const cores = { cpu_cores: 16 };

	it('names what the auction is worth it for, and what not', () => {
		expect(
			answer(
				offers([
					listing(1, 50, memory),
					listing(2, 200, { ...memory, ...standard }),
					listing(3, 270, cores),
					listing(4, 147, { ...cores, ...standard })
				])
			)
		).toBe(
			'It’s cheaper than a standard server for memory, but not for many cores. It has nothing for storage, NVMe or a fast CPU.'
		);
	});

	it('says no when the auction wins nothing', () => {
		expect(
			answer(offers([listing(1, 300, memory), listing(2, 200, { ...memory, ...standard })]))
		).toMatch(/^Not on price: a standard server is cheaper for memory\./);
	});

	it('has none without both sides', () => {
		expect(answer(offers([]))).toBeNull();
		expect(answer(offers([listing(1, 50, memory)]))).toBeNull();
	});
});

describe('priceLevel', () => {
	it('compares the middle need with its usual price', () => {
		const result = offers([listing(1, 90, { ram_size: 128 }), listing(2, 100, { cpu_cores: 16 })]);
		expect(priceLevel(result, { memory: 50, cores: 60 })).toContain('well above usual');
		expect(priceLevel(result, { memory: 90 })).toContain('about as usual');
		expect(priceLevel(result, { memory: 130 })).toContain('well below usual');
		expect(priceLevel(result, {})).toBeNull();
		expect(priceLevel(offers([]), { memory: 50 })).toBeNull();
	});
});

describe('usualPrices', () => {
	const day = (i: number, listings: Listing[]) => ({
		version: 1 as const,
		day: `2026-12-${String(i).padStart(2, '0')}`,
		updated_at: '2026-12-31T00:00:00Z',
		listings
	});

	it('is the median of the daily lows, and needs a week of them', () => {
		const days = [50, 52, 54, 56, 58, 60, 90].map((low, i) =>
			day(i + 1, [
				listing(100 + i, low, { ram_size: 128 }),
				listing(200 + i, low + 30, { ram_size: 128 }),
				listing(300 + i, 10)
			])
		);
		const at = '2026-12-31T00:00:00Z';
		expect(usualPrices(buildHistory(days, at))).toEqual({ memory: 56 });
		expect(usualPrices(buildHistory(days.slice(1), at))).toEqual({});
	});
});
