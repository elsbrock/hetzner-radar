import { describe, expect, it } from 'vitest';
import { matchesFilter, type Listing } from '@server-radar/core';
import { comparableTo } from './comparable';
import { decodeFilterString } from './filter';

let id = 0;
function listing(cpu: string, score: number | null, price: number, extra: Partial<Listing> = {}) {
	return {
		id: ++id,
		price,
		ipv4_price: 1.7,
		server_type: 'auction',
		cpu,
		cpu_vendor: cpu.startsWith('AMD') ? 'AMD' : 'Intel',
		cpu_count: 1,
		cpu_cores: 6,
		cpu_threads: 12,
		cpu_multicore_score: score,
		ram_size: 64,
		is_ecc: false,
		nvme_drives: [512, 512],
		sata_drives: [],
		hdd_drives: [],
		with_inic: false,
		with_gpu: false,
		with_hwr: false,
		with_rps: false,
		location: 'Germany',
		datacenter: 'FSN1-DC1',
		next_reduce_at: null,
		fixed_price: false,
		...extra
	} as Listing;
}

const cost = (l: Listing) => l.price;
const server = listing('AMD Ryzen 5 3600', 7000, 50);
const twin = listing('AMD Ryzen 5 3600', 7000, 40);
const near = listing('Intel Xeon W-2145', 7800, 45);
const standard = listing('Intel Xeon W-2145', 7800, 44, { server_type: 'standard', ram_size: 128 });
const fast = listing('AMD Ryzen 9 5950X', 12000, 30);
const little = listing('Intel Core i7-8700', 6100, 20, { ram_size: 32 });
const spinning = listing('AMD Ryzen 5 3600', 7000, 35, { nvme_drives: [], hdd_drives: [4000] });
const big = listing('AMD Ryzen 5 3600', 7000, 60, { nvme_drives: [3840, 3840] });
const all = [server, twin, near, standard, fast, little, spinning, big];

describe('comparableTo', () => {
	const result = comparableTo(server, all, cost);

	it('finds other configurations that can do the same job, cheapest first', () => {
		expect(result.ram).toEqual([64, 128]);
		expect(result.configurations.rows.map((r) => r.listing.id)).toEqual([standard.id, near.id]);
	});

	it('leads with the CPU itself, then others near it in score that have the memory', () => {
		expect(result.cpus.rows.map((r) => [r.cpu, r.own, r.count, r.cheapest.id])).toEqual([
			['AMD Ryzen 5 3600', true, 4, spinning.id],
			['Intel Xeon W-2145', false, 2, standard.id]
		]);
		expect(result.cpus.rows[1].faster).toBeCloseTo(0.114, 3);
	});

	it('counts exactly what each search shows', () => {
		const shows = (filter: string) =>
			all.filter((l) => matchesFilter(decodeFilterString(filter)!, l)).length;
		expect(shows(result.configurations.filter)).toBe(result.configurations.total);
		expect(shows(result.cpus.filter)).toBe(result.cpus.total);
		for (const row of [...result.cpus.rows, ...result.configurations.rows])
			expect(shows(row.filter)).toBe(row.count);
	});

	it('keeps to the same CPU when its score is unknown', () => {
		const unknown = listing('Intel Xeon Gold 6731P', null, 300);
		const more = listing('Intel Xeon Gold 6731P', null, 350, { ram_size: 128 });
		const r = comparableTo(unknown, [...all, unknown, more], cost);
		expect(r.cpus.rows.map((c) => c.cpu)).toEqual(['Intel Xeon Gold 6731P']);
		expect(r.configurations.rows.map((c) => c.listing.id)).toEqual([more.id]);
	});

	it('works for a server that has since sold', () => {
		const r = comparableTo(server, [near], cost);
		expect(r.configurations.rows.map((c) => c.listing.id)).toEqual([near.id]);
		expect(r.cpus.rows.map((c) => c.cpu)).toEqual(['Intel Xeon W-2145']);
	});
});
