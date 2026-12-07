import { describe, expect, it } from 'vitest';
import type { Listing } from '@server-radar/core';
import {
	cheapestListing,
	cpuBySlug,
	displayCpuName,
	eligibleCpus,
	groupByCpu,
	priceRange,
	relatedCpus,
	valueFrontier,
	variantsOf,
	vendorOf
} from './cpu-pages';

function listing(id: number, cpu: string, extra: Partial<Listing> = {}): Listing {
	return {
		id,
		server_type: 'auction',
		cpu,
		cpu_vendor: 'AMD',
		cpu_count: 1,
		cpu_cores: 16,
		cpu_threads: 32,
		cpu_generation: null,
		cpu_score: null,
		cpu_multicore_score: 20000,
		ram_size: 64,
		is_ecc: true,
		nvme_drives: [512, 512],
		sata_drives: [],
		hdd_drives: [],
		datacenter: 'FSN1-DC14',
		price: 40,
		ipv4_price: 1.7,
		seen: '2026-12-07T10:00:00Z',
		...extra
	} as Listing;
}

const epyc = 'AMD EPYC™ 7502P';
const xeon = 'Intel® Xeon® E-2288G';

describe('displayCpuName and vendorOf', () => {
	it('strips trademarks and the socket prefix', () => {
		expect(displayCpuName('2x Intel® Xeon® Gold 6438Y+')).toBe('Intel Xeon Gold 6438Y+');
		expect(displayCpuName(epyc)).toBe('AMD EPYC 7502P');
		expect(displayCpuName('Intel XEON E-2276G')).toBe('Intel Xeon E-2276G');
		expect(displayCpuName('Intel Xeon E3-1275V6')).toBe('Intel Xeon E3-1275 v6');
		expect(displayCpuName('Intel Xeon E3-1275v5')).toBe('Intel Xeon E3-1275 v5');
	});

	it('reads the vendor from the name', () => {
		expect(vendorOf('2x AMD EPYC 7502P')).toBe('AMD');
		expect(vendorOf(xeon)).toBe('Intel');
		expect(vendorOf('Ampere Altra')).toBe('Other');
	});
});

describe('groupByCpu', () => {
	it('merges "2x" variants into one model', () => {
		const models = groupByCpu([listing(1, epyc), listing(2, `2x ${epyc}`), listing(3, xeon)]);
		expect(models).toHaveLength(2);
		const epycModel = models.find((m) => m.slug === 'epyc-7502p');
		expect(epycModel?.listings.map((l) => l.id)).toEqual([1, 2]);
		expect(epycModel?.cpus).toEqual([epyc, `2x ${epyc}`]);
		expect(epycModel?.displayName).toBe('AMD EPYC 7502P');
	});

	it('takes the specs of the best-benchmarked listing', () => {
		const [model] = groupByCpu([
			listing(1, epyc, { cpu_cores: 8, cpu_multicore_score: 9000 }),
			listing(2, `2x ${epyc}`, { cpu_cores: 16, cpu_multicore_score: 18000 })
		]);
		expect(model.cores).toBe(16);
		expect(model.multicoreScore).toBe(18000);
	});

	it('skips listings whose CPU name slugifies to nothing', () => {
		expect(groupByCpu([listing(1, '®™')])).toEqual([]);
	});
});

describe('cpuBySlug', () => {
	it('finds the model for a slug', () => {
		const model = cpuBySlug([listing(1, epyc)], 'epyc-7502p');
		expect(model?.listings).toHaveLength(1);
	});

	it('returns null for an unknown slug', () => {
		expect(cpuBySlug([listing(1, epyc)], 'does-not-exist')).toBeNull();
	});
});

describe('eligibleCpus', () => {
	it('drops models without a multicore score and sorts the rest fastest first', () => {
		const models = groupByCpu([
			listing(1, epyc, { cpu_multicore_score: 15000 }),
			listing(2, xeon, { cpu_multicore_score: 22000 }),
			listing(3, 'Intel Unknown 9000', { cpu_multicore_score: null, cpu_cores: null })
		]);
		const eligible = eligibleCpus(models);
		expect(eligible.map((m) => m.slug)).toEqual(['xeon-e-2288g', 'epyc-7502p']);
	});
});

describe('variantsOf', () => {
	const cost = (l: Listing) => l.price + l.ipv4_price;

	it('groups by RAM, ECC and drives and keeps the cheapest of each', () => {
		const variants = variantsOf(
			[
				listing(1, epyc, { price: 50 }),
				listing(2, epyc, { price: 40 }),
				listing(3, epyc, { price: 30, is_ecc: false }),
				listing(4, epyc, { price: 35, nvme_drives: [512, 512, 512] })
			],
			cost
		);
		expect(variants).toHaveLength(3);
		const ecc = variants.find((v) => v.isEcc && v.nvme.count === 2);
		expect(ecc?.count).toBe(2);
		expect(ecc?.cheapest.id).toBe(2);
		expect(ecc?.nvme).toEqual({ count: 2, size: 1024 });
	});

	it('orders by listing count, then price', () => {
		const variants = variantsOf(
			[
				listing(1, epyc, { price: 90 }),
				listing(2, epyc, { price: 60, is_ecc: false }),
				listing(3, epyc, { price: 50, is_ecc: false }),
				listing(4, epyc, { price: 70, is_ecc: false, ram_size: 128 })
			],
			cost
		);
		expect(variants.map((v) => v.count)).toEqual([2, 1, 1]);
		expect(variants[0].cheapest.id).toBe(3);
	});

	it('limits the list', () => {
		const many = [1, 2, 3].map((i) => listing(i, epyc, { ram_size: 2 ** i }));
		expect(variantsOf(many, cost, 2)).toHaveLength(2);
	});
});

describe('cheapestListing and priceRange', () => {
	const cost = (l: Listing) => l.price + l.ipv4_price;

	it('picks the lowest cost, or null for none', () => {
		const listings = [listing(1, epyc, { price: 50 }), listing(2, epyc, { price: 45 })];
		expect(cheapestListing(listings, cost)?.id).toBe(2);
		expect(cheapestListing([], cost)).toBeNull();
	});

	it('spans the lowest to the highest cost', () => {
		const listings = [listing(1, epyc, { price: 50 }), listing(2, epyc, { price: 45 })];
		const range = priceRange(listings, cost);
		expect(range?.min).toBeCloseTo(46.7);
		expect(range?.max).toBeCloseTo(51.7);
		expect(priceRange([], cost)).toBeNull();
	});
});

describe('relatedCpus', () => {
	it('picks the nearest scores from the same vendor', () => {
		const models = eligibleCpus(
			groupByCpu([
				listing(1, 'AMD EPYC 9000', { cpu_multicore_score: 50000 }),
				listing(2, 'AMD EPYC 7502P', { cpu_multicore_score: 20000 }),
				listing(3, 'AMD EPYC 7302P', { cpu_multicore_score: 19000 }),
				listing(4, 'AMD EPYC 7402P', { cpu_multicore_score: 21000 }),
				listing(5, 'AMD EPYC 7003', { cpu_multicore_score: 30000 }),
				listing(6, 'AMD EPYC 7001', { cpu_multicore_score: 5000 }),
				listing(7, xeon, { cpu_multicore_score: 20500 })
			])
		);
		const current = models.find((m) => m.slug === 'epyc-7502p');
		expect(current).toBeDefined();
		const related = relatedCpus(models, current!, 2);
		expect(related.map((m) => m.slug)).toEqual(['epyc-7402p', 'epyc-7302p']);
	});

	it('falls back to the first candidates when the current model has no score', () => {
		const models = eligibleCpus(
			groupByCpu([
				listing(1, epyc, { cpu_multicore_score: 20000 }),
				listing(2, 'AMD EPYC 7001', { cpu_multicore_score: 5000 })
			])
		);
		const unscored = { ...models[0], multicoreScore: null };
		expect(relatedCpus(models, unscored).map((m) => m.slug)).toEqual(['epyc-7001']);
	});
});

describe('valueFrontier', () => {
	const cpu = (name: string, price: number | null, score: number | null) => ({
		name,
		price,
		score
	});
	const names = (items: { name: string }[]) => items.map((i) => i.name);
	const frontier = (items: ReturnType<typeof cpu>[]) =>
		valueFrontier(
			items,
			(i) => i.price,
			(i) => i.score
		);

	it('keeps each model no cheaper one beats, cheapest first', () => {
		const items = [
			cpu('fast', 300, 20_000),
			cpu('cheap', 40, 5_000),
			cpu('worse', 60, 4_000),
			cpu('mid', 100, 12_000),
			cpu('dear', 400, 15_000)
		];
		expect(names(frontier(items))).toEqual(['cheap', 'mid', 'fast']);
	});

	it('keeps the faster of two at the same price', () => {
		expect(names(frontier([cpu('slow', 50, 3_000), cpu('quick', 50, 6_000)]))).toEqual(['quick']);
	});

	it('leaves out models without a price or a score', () => {
		const items = [cpu('a', null, 9_000), cpu('b', 80, null), cpu('c', 90, 1_000)];
		expect(names(frontier(items))).toEqual(['c']);
	});
});
