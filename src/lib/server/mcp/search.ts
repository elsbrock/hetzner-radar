/**
 * In-memory auction search over the KV snapshot.
 *
 * The whole live dataset is a few hundred records, so this is a linear scan —
 * no query planner, no D1 rows read, and simpler than the equivalent SQL.
 *
 * The query schema mirrors the UI's `ServerFilter` feature-for-feature (ranges,
 * per-disk vs total sizing, AND/OR disk matching) so anything expressible in the
 * web filter is expressible here, and an alert created via MCP behaves
 * identically to one created in the UI. Matching is `matchesFilter` in
 * `@server-radar/core`, the one predicate the site, the alert engine and MCP share,
 * applied to `buildServerFilter(query)`. Only the query fields a ServerFilter cannot
 * express are checked here.
 *
 * Units are plain and stated in the field names (GB, EUR, counts). The encoded
 * forms `ServerFilter` uses internally — log2 for RAM, 500 GB units for disks —
 * are an implementation detail handled in `filter.ts`.
 */

import type { SnapshotAuction } from './snapshot';
import { buildServerFilter } from './filter';
import { matchesFilter, type Listing } from '@server-radar/core';
import { CITY_PREFIXES } from '@server-radar/core/constants';

export type SizeMode = 'per-disk' | 'total';
export type DiskMode = 'and' | 'or';

export interface AuctionQuery {
	// ---- CPU ----
	/** Case-insensitive substring of the CPU name, e.g. "epyc" or "7302". */
	cpu?: string;
	/** Exact CPU model names; a server matches if it is any of them. */
	cpu_models?: string[];
	/** "Intel" or "AMD". Omit for either. */
	cpu_vendor?: string;
	/** Number of physical CPUs (sockets). */
	cpu_count?: number;
	min_cpu_cores?: number;
	max_cpu_cores?: number;
	min_cpu_threads?: number;
	max_cpu_threads?: number;
	/** Geekbench multi-core score. No ServerFilter equivalent — search only. */
	min_cpu_multicore_score?: number;

	// ---- Memory ----
	min_ram_gb?: number;
	max_ram_gb?: number;
	ecc?: boolean;

	// ---- Disks ----
	min_nvme_count?: number;
	max_nvme_count?: number;
	min_nvme_size_gb?: number;
	max_nvme_size_gb?: number;
	/** "total" sums the drives; "per-disk" requires every drive to fit the range. */
	nvme_size_mode?: SizeMode;

	min_sata_count?: number;
	max_sata_count?: number;
	min_sata_size_gb?: number;
	max_sata_size_gb?: number;
	sata_size_mode?: SizeMode;

	min_hdd_count?: number;
	max_hdd_count?: number;
	min_hdd_size_gb?: number;
	max_hdd_size_gb?: number;
	hdd_size_mode?: SizeMode;

	/**
	 * "and" (default) requires every disk constraint; "or" requires any drive type
	 * whose count is constrained (a size limit alone does not count).
	 */
	disk_mode?: DiskMode;

	/** Total drives across all types. No ServerFilter equivalent — search only. */
	min_drive_count?: number;
	max_drive_count?: number;

	// ---- Location ----
	/** Convenience for a single country; `locations` takes precedence. */
	location?: string;
	locations?: string[];
	/** Exact datacenters ("FSN1-DC14") or city prefixes ("FSN"). */
	datacenters?: string[];

	// ---- Extras ----
	inic?: boolean;
	hwr?: boolean;
	gpu?: boolean;
	rps?: boolean;

	// ---- Price ----
	/** Matched against pricing.total_monthly_net — server + IPv4, before VAT. */
	max_price_eur?: number;
	min_price_eur?: number;
}

export type SortKey = 'price' | 'cpu_score' | 'ram' | 'next_reduce';

export interface SearchOptions {
	limit?: number;
	sort?: SortKey;
	/** e.g. 0.19 for 19% German VAT. Adds a gross view; never changes filtering. */
	vat_rate?: number;
}

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 50;

export { CITY_PREFIXES };
export const LOCATIONS = ['Germany', 'Finland'];

function inRange(value: number, min?: number, max?: number): boolean {
	if (min !== undefined && value < min) return false;
	if (max !== undefined && value > max) return false;
	return true;
}

function totalDriveCount(auction: SnapshotAuction): number {
	return auction.nvme_count + auction.sata_count + auction.hdd_count;
}

/**
 * The listing shape `matchesFilter` reads, rebuilt from a snapshot auction.
 * Drive arrays are shared, not copied.
 */
function asListing(auction: SnapshotAuction): Listing {
	return {
		id: auction.id,
		server_type: 'auction',
		information: auction.information,
		datacenter: auction.datacenter,
		location: auction.location,
		cpu: auction.cpu,
		cpu_vendor: auction.cpu_vendor,
		cpu_count: auction.cpu_count,
		cpu_cores: auction.cpu_cores,
		cpu_threads: auction.cpu_threads,
		cpu_generation: auction.cpu_generation,
		cpu_score: auction.cpu_score,
		cpu_multicore_score: auction.cpu_multicore_score,
		ram_size: auction.ram_size,
		is_ecc: auction.is_ecc,
		nvme_drives: auction.nvme_drives,
		sata_drives: auction.sata_drives,
		hdd_drives: auction.hdd_drives,
		is_highio: auction.is_highio,
		with_inic: auction.with_inic,
		with_hwr: auction.with_hwr,
		with_gpu: auction.with_gpu,
		with_rps: auction.with_rps,
		traffic: auction.traffic,
		bandwidth: auction.bandwidth,
		price: auction.pricing.monthly_net,
		ipv4_price: auction.pricing.ipv4_monthly,
		setup_price: auction.pricing.setup_net,
		fixed_price: auction.pricing.fixed_price,
		next_reduce_at: auction.pricing.next_reduce_at,
		seen: auction.seen
	};
}

/**
 * The AuctionQuery fields a `ServerFilter` cannot express. `matchesQuery` checks
 * these on top of `matchesFilter`.
 */
function matchesExtras(auction: SnapshotAuction, query: AuctionQuery): boolean {
	if (query.cpu && !auction.cpu.toLowerCase().includes(query.cpu.toLowerCase())) return false;

	// An unknown score does not meet a stated minimum.
	if (query.min_cpu_multicore_score !== undefined) {
		if (
			auction.cpu_multicore_score === null ||
			auction.cpu_multicore_score < query.min_cpu_multicore_score
		)
			return false;
	}

	if (!inRange(totalDriveCount(auction), query.min_drive_count, query.max_drive_count))
		return false;

	return inRange(auction.pricing.total_monthly_net, query.min_price_eur, query.max_price_eur);
}

/**
 * `matchesFilter` decides everything the query expresses as a ServerFilter, so
 * an MCP alert and an MCP search agree on it. `matchesExtras` decides the rest.
 */
export function matchesQuery(auction: SnapshotAuction, query: AuctionQuery): boolean {
	return matcherFor(query)(auction);
}

/** The predicate for one query, with its ServerFilter built once. */
function matcherFor(query: AuctionQuery): (auction: SnapshotAuction) => boolean {
	const filter = buildServerFilter(query);
	return (auction) => matchesFilter(filter, asListing(auction)) && matchesExtras(auction, query);
}

function compare(a: SnapshotAuction, b: SnapshotAuction, sort: SortKey): number {
	switch (sort) {
		case 'cpu_score':
			// Unknown scores sort last rather than winning by comparing as 0.
			return (b.cpu_multicore_score ?? -1) - (a.cpu_multicore_score ?? -1);
		case 'ram':
			return b.ram_size - a.ram_size;
		case 'next_reduce': {
			// Soonest price drop first; servers that will never drop sort last.
			const at = a.pricing.next_reduce_at ? Date.parse(a.pricing.next_reduce_at) : Infinity;
			const bt = b.pricing.next_reduce_at ? Date.parse(b.pricing.next_reduce_at) : Infinity;
			return at - bt;
		}
		case 'price':
		default:
			return a.pricing.total_monthly_net - b.pricing.total_monthly_net;
	}
}

export interface PricedAuction extends SnapshotAuction {
	pricing: SnapshotAuction['pricing'] & {
		vat_rate?: number;
		total_monthly_gross?: number;
	};
}

/** Adds a gross view without ever mutating the cached snapshot object. */
export function withVat(auction: SnapshotAuction, vatRate: number | undefined): PricedAuction {
	if (vatRate === undefined) return auction as PricedAuction;

	return {
		...auction,
		pricing: {
			...auction.pricing,
			vat_rate: vatRate,
			total_monthly_gross: Math.round(auction.pricing.total_monthly_net * (1 + vatRate) * 100) / 100
		}
	};
}

export interface SearchResult {
	total_matched: number;
	returned: number;
	truncated: boolean;
	auctions: PricedAuction[];
}

export function searchAuctions(
	auctions: SnapshotAuction[],
	query: AuctionQuery,
	options: SearchOptions = {}
): SearchResult {
	const limit = Math.min(Math.max(1, options.limit ?? DEFAULT_LIMIT), MAX_LIMIT);

	const matched = auctions.filter(matcherFor(query));
	matched.sort((a, b) => compare(a, b, options.sort ?? 'price'));

	const page = matched.slice(0, limit);

	return {
		// Reported separately so a model can tell "these are the only 3" from
		// "these are the cheapest 20 of 300".
		total_matched: matched.length,
		returned: page.length,
		truncated: matched.length > page.length,
		auctions: page.map((a) => withVat(a, options.vat_rate))
	};
}
