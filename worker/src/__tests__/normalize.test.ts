import { describe, expect, it } from 'vitest';
import { createDefaultFilter, matchesFilter, type Listing } from '@server-radar/core';
import { normalizeAuction, normalizeStandard, fnv1a32 } from '../auctions/normalize';
import type { HetznerAuctionFeedServer, HetznerCatalogueProduct } from '../auctions/feed';
import { AUCTION_FIXTURES, STANDARD_FIXTURES } from '../dev/fixtures';

const NOW = new Date('2026-12-07T10:00:00.000Z');

function auctionRaw(overrides: Partial<HetznerAuctionFeedServer> = {}): HetznerAuctionFeedServer {
	return {
		Id: 3122274,
		Hardware: {
			CPU: { Name: '2x Intel® Xeon® E5-2680 v4', CoreCount: 2 },
			RAM: { Size: 128, ecc: true },
			Storage: { Details: { nvme: [], sata: [], hdd: [2000, 2000, 2000], general: [2000, 2000, 2000] } },
		},
		Prices: { monthly: { EUR: 157 }, setup: { EUR: 0 }, fixed: false },
		IPPrices: { monthly: { EUR: 1.19 } },
		Details: {
			Information: ['8 x RAM 16384 MB DDR4 ECC reg.'],
			Specials: ['iNIC', 'HighIO'],
			Traffic: 'unlimited',
			Bandwidth: 1000,
			Datacenter: { Name: 'FSN1-DC13' },
		},
		Timer: { ReduceNextTimestamp: 1801000000 },
		...overrides,
	};
}

function productRaw(overrides: Partial<HetznerCatalogueProduct> = {}): HetznerCatalogueProduct {
	return {
		product: { id: 1266 },
		name: 'AX42',
		cpuData: { cpu: 'AMD Ryzen™ 7 PRO 8700GE', cores: 8, threads: 16, cpuGeneration: 'Zen4' },
		priceData: { price: 98.7, setupPrice: 49 },
		filterData: { ramEcc: true },
		details: {
			datacenter: {
				FSN1: { datacenter: 'FSN1', countryShortCode: 'DE' },
				HEL1: { datacenter: 'HEL1', countryShortCode: 'FI' },
			},
			bandwidth: 1000,
			traffic: 'Unlimited',
		},
		variations: [
			{
				ram: [{ Size: 64, Amount: 1 }],
				drive: [{ RealSize: 512, Amount: 2, Type: 'NVME' }],
			},
		],
		specials: ['HWR'],
		...overrides,
	};
}

/** The fields the rest of the system relies on being well-typed. */
function assertListing(l: Listing): void {
	expect(Number.isSafeInteger(l.id)).toBe(true);
	expect(['auction', 'standard']).toContain(l.server_type);
	expect(['Germany', 'Finland']).toContain(l.location);
	expect(['Intel', 'AMD', 'Other']).toContain(l.cpu_vendor);
	for (const n of [l.cpu_count, l.ram_size, l.bandwidth, l.price, l.ipv4_price, l.setup_price]) {
		expect(Number.isFinite(n)).toBe(true);
	}
	for (const drives of [l.nvme_drives, l.sata_drives, l.hdd_drives]) {
		expect(drives.every((d) => Number.isFinite(d) && d > 0)).toBe(true);
	}
	expect(Number.isNaN(Date.parse(l.seen))).toBe(false);
	if (l.next_reduce_at !== null) expect(Number.isNaN(Date.parse(l.next_reduce_at))).toBe(false);
}

describe('normalizeAuction', () => {
	it('maps the nested Hetzner record onto a Listing', () => {
		const l = normalizeAuction(auctionRaw(), NOW);

		expect(l).toMatchObject({
			id: 3122274,
			server_type: 'auction',
			information: ['8 x RAM 16384 MB DDR4 ECC reg.'],
			datacenter: 'FSN1-DC13',
			location: 'Germany',
			cpu: '2x Intel® Xeon® E5-2680 v4',
			cpu_vendor: 'Intel',
			cpu_count: 2,
			ram_size: 128,
			is_ecc: true,
			hdd_drives: [2000, 2000, 2000],
			is_highio: true,
			with_inic: true,
			with_hwr: false,
			with_gpu: false,
			with_rps: false,
			traffic: 'unlimited',
			bandwidth: 1000,
			price: 157,
			ipv4_price: 1.19,
			setup_price: 0,
			fixed_price: false,
			seen: NOW.toISOString(),
		});
		expect(l.next_reduce_at).toBe(new Date(1801000000 * 1000).toISOString());
	});

	it('falls back to the IPv4 constant, and has no reduce time when fixed', () => {
		const l = normalizeAuction(auctionRaw({ IPPrices: undefined, Prices: { monthly: { EUR: 10 }, setup: { EUR: 0 }, fixed: true } }), NOW);
		expect(l.ipv4_price).toBe(1.7);
		expect(l.fixed_price).toBe(true);
		expect(l.next_reduce_at).toBeNull();
	});

	it('enriches the CPU from the spec table, scaled by socket count', () => {
		const l = normalizeAuction(
			auctionRaw({ Hardware: { ...auctionRaw().Hardware, CPU: { Name: '2x AMD Ryzen 7 7700', CoreCount: 1 } } }),
			NOW,
		);
		expect(l.cpu_cores).toBe(16);
		expect(l.cpu_threads).toBe(32);
	});

	it('leaves the spec fields null for an unknown CPU', () => {
		const l = normalizeAuction(auctionRaw(), NOW);
		expect(l.cpu_cores).toBeNull();
	});
});

describe('normalizeStandard', () => {
	it('counts CPUs, not cores', () => {
		const dual = { cpu: '2x Intel® Xeon® Gold 6438Y+', cores: 64, threads: 128, cpuGeneration: null };
		expect(normalizeStandard(productRaw(), NOW)[0]).toMatchObject({ cpu_count: 1, cpu_cores: 8 });
		expect(normalizeStandard(productRaw({ cpuData: dual }), NOW)[0].cpu_count).toBe(2);
	});

	it('emits one listing per datacenter, priced net of IPv4', () => {
		const listings = normalizeStandard(productRaw(), NOW);

		expect(listings.map((l) => l.datacenter)).toEqual(['FSN1', 'HEL1']);
		for (const l of listings) {
			expect(l).toMatchObject({
				server_type: 'standard',
				information: ['AX42'],
				cpu: 'AMD Ryzen 7 PRO 8700GE',
				cpu_vendor: 'AMD',
				ram_size: 64,
				is_ecc: true,
				nvme_drives: [512, 512],
				sata_drives: [],
				hdd_drives: [],
				with_hwr: true,
				fixed_price: true,
				next_reduce_at: null,
				setup_price: 49,
			});
		}
		// 98.70 catalogue price less the 1.70 IPv4 price; cents are kept.
		expect(listings[0].price).toBe(97);
		expect(listings[0].ipv4_price).toBe(1.7);
	});

	it('gives each datacenter a stable synthetic id above the auction range', () => {
		const [fsn, hel] = normalizeStandard(productRaw(), NOW);
		expect(fsn.id).toBe(10_000_000_000 + fnv1a32('1266-FSN1'));
		expect(hel.id).toBe(10_000_000_000 + fnv1a32('1266-HEL1'));
		expect(fsn.id).not.toBe(hel.id);
		expect(fsn.id).toBeLessThan(Number.MAX_SAFE_INTEGER);
	});

	it('adds GPU from gpuData when the specials do not say so', () => {
		const [l] = normalizeStandard(
			productRaw({ gpuData: { model: 'x' }, details: { datacenter: { FSN1: {} }, bandwidth: 1, traffic: 'x' } }),
			NOW,
		);
		expect(l.with_gpu).toBe(true);
		expect(l.datacenter).toBe('FSN1');
	});
});

describe('fixtures', () => {
	it('normalise into valid listings', () => {
		const auctions = AUCTION_FIXTURES.map((s) => normalizeAuction(s, NOW));
		const standard = STANDARD_FIXTURES.flatMap((p) => normalizeStandard(p, NOW));

		expect(auctions.length).toBe(AUCTION_FIXTURES.length);
		expect(standard.length).toBeGreaterThan(0);
		[...auctions, ...standard].forEach(assertListing);
	});

	it('keep matching a non-trivial share of listings (guards against fixture drift)', () => {
		const all = [...AUCTION_FIXTURES.map((s) => normalizeAuction(s, NOW)), ...STANDARD_FIXTURES.flatMap((p) => normalizeStandard(p, NOW))];
		const filter = { ...createDefaultFilter(), showStandard: true };
		const matched = all.filter((l) => matchesFilter(filter, l));

		expect(matched.length).toBeGreaterThan(all.length / 4);
	});
});
