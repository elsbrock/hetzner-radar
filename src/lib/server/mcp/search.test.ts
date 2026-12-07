import { describe, expect, it } from 'vitest';
import { matchesFilter, type Listing } from '@server-radar/core';
import { buildServerFilter } from './filter';
import { matchesQuery, searchAuctions, withVat, MAX_LIMIT, type AuctionQuery } from './search';
import { toAuction, type SnapshotAuction } from './snapshot';

function auction(overrides: Partial<SnapshotAuction> = {}): SnapshotAuction {
	return {
		id: 1,
		datacenter: 'FSN1-DC14',
		location: 'Germany',
		cpu: 'AMD Ryzen 9 3900',
		cpu_vendor: 'AMD',
		cpu_count: 1,
		cpu_cores: 12,
		cpu_threads: 24,
		cpu_generation: 'Zen 2',
		cpu_score: 1300,
		cpu_multicore_score: 9000,
		is_highio: false,
		ram_size: 64,
		is_ecc: true,
		nvme_count: 2,
		nvme_drives: [512, 512],
		nvme_size: 1024,
		sata_count: 0,
		sata_drives: [],
		sata_size: 0,
		hdd_count: 0,
		hdd_drives: [],
		hdd_size: 0,
		with_inic: false,
		with_hwr: false,
		with_gpu: false,
		with_rps: false,
		traffic: 'unlimited',
		bandwidth: 1000,
		information: [],
		seen: '2026-07-25T12:00:00.000Z',
		pricing: {
			currency: 'EUR',
			monthly_net: 38,
			ipv4_monthly: 1.7,
			setup_net: 0,
			total_monthly_net: 39.7,
			vat_included: false,
			fixed_price: false,
			next_reduce_at: '2026-07-26T00:00:00.000Z'
		},
		...overrides
	};
}

describe('matchesQuery', () => {
	it('matches CPU as a case-insensitive substring', () => {
		expect(matchesQuery(auction(), { cpu: 'ryzen' })).toBe(true);
		expect(matchesQuery(auction(), { cpu: 'RYZEN 9' })).toBe(true);
		expect(matchesQuery(auction(), { cpu: 'epyc' })).toBe(false);
	});

	it('filters price against the net total, which includes IPv4', () => {
		// total_monthly_net is 39.7; the bare server price is 38.
		expect(matchesQuery(auction(), { max_price_eur: 39.7 })).toBe(true);
		expect(matchesQuery(auction(), { max_price_eur: 39 })).toBe(false);
		expect(matchesQuery(auction(), { max_price_eur: 38 })).toBe(false);
	});

	it('treats unknown CPU enrichment as not meeting a minimum', () => {
		const unknown = auction({ cpu_cores: null, cpu_multicore_score: null });
		expect(matchesQuery(unknown, { min_cpu_cores: 4 })).toBe(false);
		expect(matchesQuery(unknown, { min_cpu_multicore_score: 1 })).toBe(false);
		// ...but does not exclude it when no such minimum was asked for.
		expect(matchesQuery(unknown, { min_ram_gb: 32 })).toBe(true);
	});

	it('matches a datacenter city prefix as well as an exact name', () => {
		expect(matchesQuery(auction(), { datacenters: ['FSN'] })).toBe(true);
		expect(matchesQuery(auction(), { datacenters: ['fsn'] })).toBe(true);
		expect(matchesQuery(auction(), { datacenters: ['FSN1-DC14'] })).toBe(true);
		expect(matchesQuery(auction(), { datacenters: ['NBG'] })).toBe(false);
		// An exact name must not match a different datacenter in the same city.
		expect(matchesQuery(auction(), { datacenters: ['FSN1-DC15'] })).toBe(false);
	});

	it('compares drive capacity as a total across drives', () => {
		expect(matchesQuery(auction(), { min_nvme_size_gb: 1024 })).toBe(true);
		expect(matchesQuery(auction(), { min_nvme_size_gb: 2048 })).toBe(false);
	});

	it('counts drives across all types, not per type', () => {
		// 1 NVMe + 2 SATA is three disks; no per-type filter would find it.
		const mixed = auction({
			nvme_count: 1,
			nvme_drives: [512],
			sata_count: 2,
			sata_drives: [1000, 1000]
		});
		expect(matchesQuery(mixed, { min_drive_count: 3 })).toBe(true);
		expect(matchesQuery(mixed, { min_drive_count: 4 })).toBe(false);
		expect(matchesQuery(mixed, { min_nvme_count: 3 })).toBe(false);
	});

	it('matches an exact drive count when both bounds are given', () => {
		const three = auction({ nvme_count: 3, nvme_drives: [512, 512, 512] });
		const four = auction({ nvme_count: 4, nvme_drives: [512, 512, 512, 512] });
		const query = { min_drive_count: 3, max_drive_count: 3 };
		expect(matchesQuery(three, query)).toBe(true);
		expect(matchesQuery(four, query)).toBe(false);
	});

	/**
	 * Ported from src/lib/api/frontend/filter.ts, which is what the UI runs:
	 *   per-disk => array_filter(drives, in range).length === drives.length
	 *   total    => sum(drives) in range
	 */
	describe('size modes', () => {
		const mixed = auction({
			nvme_count: 2,
			nvme_drives: [512, 2048],
			nvme_size: 2560
		});

		it('sums the drives in total mode', () => {
			expect(
				matchesQuery(mixed, {
					min_nvme_size_gb: 2000,
					nvme_size_mode: 'total'
				})
			).toBe(true);
		});

		it('requires every drive to fit in per-disk mode', () => {
			// The 512 GB drive is below the floor, so the server does not qualify
			// even though the total is comfortably above it.
			expect(
				matchesQuery(mixed, {
					min_nvme_size_gb: 1000,
					nvme_size_mode: 'per-disk'
				})
			).toBe(false);
			expect(
				matchesQuery(mixed, {
					min_nvme_size_gb: 500,
					nvme_size_mode: 'per-disk'
				})
			).toBe(true);
		});

		it('passes per-disk trivially when the server has none of that type', () => {
			// Mirrors SQL where array_filter and array_length are both 0.
			expect(
				matchesQuery(auction(), {
					min_hdd_size_gb: 4000,
					hdd_size_mode: 'per-disk'
				})
			).toBe(true);
		});
	});

	describe('disk_mode', () => {
		// 2 NVMe, no HDDs.
		const nvmeOnly = auction();

		it('requires every constrained type in and mode', () => {
			expect(
				matchesQuery(nvmeOnly, {
					min_nvme_count: 2,
					min_hdd_count: 2,
					disk_mode: 'and'
				})
			).toBe(false);
		});

		it('accepts a server satisfying either type in or mode', () => {
			expect(
				matchesQuery(nvmeOnly, {
					min_nvme_count: 2,
					min_hdd_count: 2,
					disk_mode: 'or'
				})
			).toBe(true);
		});

		it('still rejects when no constrained type matches in or mode', () => {
			expect(
				matchesQuery(nvmeOnly, {
					min_nvme_count: 8,
					min_hdd_count: 2,
					disk_mode: 'or'
				})
			).toBe(false);
		});

		it('ignores unconstrained types in or mode', () => {
			// Only NVMe is constrained, so OR must not be satisfied by the absent
			// SATA/HDD clauses trivially passing.
			expect(matchesQuery(nvmeOnly, { min_nvme_count: 8, disk_mode: 'or' })).toBe(false);
		});
	});

	it('supports upper bounds, not just minimums', () => {
		expect(matchesQuery(auction(), { max_ram_gb: 64 })).toBe(true);
		expect(matchesQuery(auction(), { max_ram_gb: 32 })).toBe(false);
		expect(matchesQuery(auction(), { min_cpu_cores: 8, max_cpu_cores: 16 })).toBe(true);
		expect(matchesQuery(auction(), { max_cpu_cores: 8 })).toBe(false);
	});

	it('matches exact CPU models', () => {
		expect(matchesQuery(auction(), { cpu_models: ['AMD Ryzen 9 3900'] })).toBe(true);
		expect(matchesQuery(auction(), { cpu_models: ['Intel Core i7-6700'] })).toBe(false);
	});

	it('filters on socket count', () => {
		// A minimum, as in the UI and alerts.
		expect(matchesQuery(auction(), { cpu_count: 1 })).toBe(true);
		expect(matchesQuery(auction(), { cpu_count: 2 })).toBe(false);
		expect(matchesQuery(auction({ cpu_count: 2 }), { cpu_count: 1 })).toBe(true);
	});

	it('accepts multiple locations', () => {
		expect(matchesQuery(auction(), { locations: ['Germany', 'Finland'] })).toBe(true);
		expect(matchesQuery(auction(), { locations: ['Finland'] })).toBe(false);
	});

	it('only filters booleans when a preference is expressed', () => {
		expect(matchesQuery(auction(), {})).toBe(true);
		expect(matchesQuery(auction(), { ecc: true })).toBe(true);
		expect(matchesQuery(auction(), { ecc: false })).toBe(false);
		expect(matchesQuery(auction(), { gpu: false })).toBe(true);
		expect(matchesQuery(auction(), { gpu: true })).toBe(false);
	});

	it('requires every supplied criterion to hold', () => {
		expect(matchesQuery(auction(), { cpu: 'ryzen', min_ram_gb: 64 })).toBe(true);
		expect(matchesQuery(auction(), { cpu: 'ryzen', min_ram_gb: 128 })).toBe(false);
	});
});

describe('searchAuctions', () => {
	const cheap = auction({
		id: 1,
		pricing: { ...auction().pricing, total_monthly_net: 20 }
	});
	const mid = auction({
		id: 2,
		pricing: { ...auction().pricing, total_monthly_net: 40 }
	});
	const dear = auction({
		id: 3,
		pricing: { ...auction().pricing, total_monthly_net: 60 }
	});

	it('sorts cheapest first by default', () => {
		const result = searchAuctions([dear, cheap, mid], {});
		expect(result.auctions.map((a) => a.id)).toEqual([1, 2, 3]);
	});

	it('reports total matches separately from the returned page', () => {
		const result = searchAuctions([cheap, mid, dear], {}, { limit: 2 });
		expect(result.total_matched).toBe(3);
		expect(result.returned).toBe(2);
		expect(result.truncated).toBe(true);
	});

	it('does not claim truncation when everything fits', () => {
		const result = searchAuctions([cheap, mid], {}, { limit: 10 });
		expect(result.truncated).toBe(false);
	});

	it('caps the limit regardless of what was requested', () => {
		const many = Array.from({ length: 80 }, (_, i) => auction({ id: i }));
		expect(searchAuctions(many, {}, { limit: 500 }).returned).toBe(MAX_LIMIT);
	});

	it('sorts unknown CPU scores last rather than treating them as zero', () => {
		const known = auction({ id: 1, cpu_multicore_score: 5000 });
		const unknown = auction({ id: 2, cpu_multicore_score: null });
		const result = searchAuctions([unknown, known], {}, { sort: 'cpu_score' });
		expect(result.auctions.map((a) => a.id)).toEqual([1, 2]);
	});

	it('sorts servers that never drop in price last', () => {
		const soon = auction({
			id: 1,
			pricing: {
				...auction().pricing,
				next_reduce_at: '2026-07-26T00:00:00.000Z'
			}
		});
		const never = auction({
			id: 2,
			pricing: {
				...auction().pricing,
				fixed_price: true,
				next_reduce_at: null
			}
		});
		const result = searchAuctions([never, soon], {}, { sort: 'next_reduce' });
		expect(result.auctions.map((a) => a.id)).toEqual([1, 2]);
	});
});

describe('withVat', () => {
	it('leaves pricing untouched when no rate is given', () => {
		const priced = withVat(auction(), undefined);
		expect(priced.pricing.total_monthly_gross).toBeUndefined();
		expect(priced.pricing.vat_included).toBe(false);
	});

	it('adds a gross figure without claiming the net one includes VAT', () => {
		const priced = withVat(auction(), 0.19);
		expect(priced.pricing.total_monthly_gross).toBe(47.24);
		expect(priced.pricing.total_monthly_net).toBe(39.7);
		expect(priced.pricing.vat_included).toBe(false);
	});

	it('does not mutate the cached snapshot object', () => {
		const original = auction();
		withVat(original, 0.19);
		expect(
			(original.pricing as { total_monthly_gross?: number }).total_monthly_gross
		).toBeUndefined();
	});
});

/** A listing as the engine publishes it, for checks against `matchesFilter`. */
function listing(id: number, overrides: Partial<Listing> = {}): Listing {
	return {
		id,
		server_type: 'auction',
		information: [],
		datacenter: 'FSN1-DC14',
		location: 'Germany',
		cpu: 'AMD Ryzen 9 3900',
		cpu_vendor: 'AMD',
		cpu_count: 1,
		cpu_cores: 12,
		cpu_threads: 24,
		cpu_generation: 'Zen 2',
		cpu_score: 1300,
		cpu_multicore_score: 9000,
		ram_size: 64,
		is_ecc: true,
		nvme_drives: [512, 512],
		sata_drives: [],
		hdd_drives: [],
		is_highio: false,
		with_inic: false,
		with_hwr: false,
		with_gpu: false,
		with_rps: false,
		traffic: 'unlimited',
		bandwidth: 1000,
		price: 38,
		ipv4_price: 1.7,
		setup_price: 0,
		fixed_price: false,
		next_reduce_at: '2026-07-26T00:00:00.000Z',
		seen: '2026-07-25T12:00:00.000Z',
		...overrides
	};
}

describe('MCP search agrees with matchesFilter', () => {
	const listings: Listing[] = [
		listing(1),
		listing(2, {
			cpu: 'Intel Xeon E5-1650V3',
			cpu_vendor: 'Intel',
			cpu_count: 2,
			cpu_cores: 6,
			cpu_threads: 12,
			cpu_multicore_score: 4000,
			datacenter: 'HEL1-DC2',
			location: 'Finland',
			ram_size: 96,
			nvme_drives: [],
			hdd_drives: [4000, 4000, 4000, 4000],
			price: 50,
			with_gpu: true
		}),
		// Unknown CPU enrichment, 100 GB RAM: a power of two's neighbour, which the
		// RAM encoding must not round out of range.
		listing(3, {
			cpu: 'Mystery CPU',
			cpu_cores: null,
			cpu_threads: null,
			cpu_multicore_score: null,
			ram_size: 100,
			nvme_drives: [3840, 3840],
			sata_drives: [1000, 1000, 1000, 1000],
			datacenter: 'NBG1-DC1',
			price: 20
		}),
		listing(4, { ram_size: 32, sata_drives: [1000, 1000, 1000, 1000], nvme_drives: [] })
	];
	const auctions = listings.map(toAuction);

	/** The extras: what `matchesFilter` cannot see. */
	function extrasHold(l: Listing, q: AuctionQuery): boolean {
		const total = l.nvme_drives.length + l.sata_drives.length + l.hdd_drives.length;
		if (q.cpu && !l.cpu.toLowerCase().includes(q.cpu.toLowerCase())) return false;
		if (q.min_cpu_multicore_score !== undefined) {
			if (l.cpu_multicore_score === null || l.cpu_multicore_score < q.min_cpu_multicore_score)
				return false;
		}
		if (q.min_drive_count !== undefined && total < q.min_drive_count) return false;
		if (q.max_drive_count !== undefined && total > q.max_drive_count) return false;
		const net = l.price + l.ipv4_price;
		if (q.min_price_eur !== undefined && net < q.min_price_eur) return false;
		if (q.max_price_eur !== undefined && net > q.max_price_eur) return false;
		return true;
	}

	function viaFilter(q: AuctionQuery): number[] {
		const filter = buildServerFilter(q);
		return listings.filter((l) => matchesFilter(filter, l) && extrasHold(l, q)).map((l) => l.id);
	}

	function viaSearch(q: AuctionQuery): number[] {
		return searchAuctions(auctions, q, { limit: MAX_LIMIT })
			.auctions.map((a) => a.id)
			.sort((a, b) => a - b);
	}

	const queries: AuctionQuery[] = [
		{},
		{ cpu: 'ryzen' },
		{ cpu_models: ['Intel Xeon E5-1650V3'] },
		{ cpu_vendor: 'intel' },
		{ cpu_count: 1 },
		{ cpu_count: 2 },
		{ min_cpu_cores: 8 },
		{ min_cpu_cores: 4, max_cpu_cores: 12 },
		{ min_cpu_threads: 16, max_cpu_threads: 32 },
		{ min_cpu_multicore_score: 5000 },
		{ min_ram_gb: 96 },
		{ min_ram_gb: 100, max_ram_gb: 100 },
		{ max_ram_gb: 64 },
		{ min_ram_gb: 64, max_ram_gb: 15 },
		{ ecc: false },
		{ min_nvme_size_gb: 1000 },
		{ min_nvme_size_gb: 1000, nvme_size_mode: 'per-disk' },
		{ min_hdd_count: 4, max_hdd_size_gb: 4000 },
		{ min_sata_count: 4, min_nvme_count: 2, disk_mode: 'or' },
		{ min_sata_count: 4, min_nvme_count: 2, disk_mode: 'and' },
		{ min_drive_count: 6 },
		{ max_drive_count: 2 },
		{ locations: ['finland'] },
		{ location: 'Germany', datacenters: ['NBG'] },
		{ datacenters: ['fsn1-dc14'] },
		{ datacenters: ['HEL'] },
		{ inic: false, gpu: true },
		{ max_price_eur: 40 },
		{ min_price_eur: 40, max_price_eur: 60 }
	];

	it.each(queries.map((q) => [JSON.stringify(q), q] as const))('%s', (_, q) => {
		expect(viaSearch(q)).toEqual(viaFilter(q));
	});

	it('matches exactly the servers the stated ranges describe', () => {
		expect(viaSearch({ min_ram_gb: 100, max_ram_gb: 100 })).toEqual([3]);
		expect(viaSearch({ min_ram_gb: 64, max_ram_gb: 15 })).toEqual([]);
		expect(viaSearch({ datacenters: ['fsn1-dc14'] })).toEqual([1, 4]);
	});
});
