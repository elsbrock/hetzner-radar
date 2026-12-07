/**
 * The auction as the MCP tools see it: the engine's snapshot, cut to auction
 * listings and shaped as the tools' public result format.
 *
 * That format (`SnapshotAuction`) is a contract with MCP clients and predates
 * the v2 snapshot, so it is kept field for field: drive counts and totals
 * alongside the per-drive sizes, and prices grouped under `pricing`.
 */
import { hdd, nvme, sata, type Listing } from '@server-radar/core';
import { getSnapshot as readSnapshot, type DataNamespace } from '$lib/server/data';

export interface SnapshotPricing {
	currency: 'EUR';
	/** Monthly server price, net of VAT and excluding the IPv4 address. */
	monthly_net: number;
	/** Monthly cost of the included IPv4 address, net of VAT. */
	ipv4_monthly: number;
	/** One-off setup fee, net of VAT. */
	setup_net: number;
	/** monthly_net + ipv4_monthly. Still net: VAT is applied by the caller. */
	total_monthly_net: number;
	/** Always false. Stated explicitly so a model cannot assume otherwise. */
	vat_included: false;
	/** Fixed-price servers do not drop further. */
	fixed_price: boolean;
	/** When the price next drops, ISO 8601. Null for fixed-price servers. */
	next_reduce_at: string | null;
}

export interface SnapshotAuction {
	id: number;
	datacenter: string;
	location: string;
	cpu: string;
	cpu_vendor: string;
	cpu_count: number;
	cpu_cores: number | null;
	cpu_threads: number | null;
	cpu_generation: string | null;
	cpu_score: number | null;
	cpu_multicore_score: number | null;
	is_highio: boolean;
	ram_size: number;
	is_ecc: boolean;
	nvme_count: number;
	nvme_drives: number[];
	nvme_size: number;
	sata_count: number;
	sata_drives: number[];
	sata_size: number;
	hdd_count: number;
	hdd_drives: number[];
	hdd_size: number;
	with_inic: boolean;
	with_hwr: boolean;
	with_gpu: boolean;
	with_rps: boolean;
	traffic: string;
	bandwidth: number;
	information: string[];
	seen: string;
	pricing: SnapshotPricing;
}

export interface AuctionSnapshot {
	generated_at: string;
	count: number;
	auctions: SnapshotAuction[];
}

/** Two decimals, so float sums read as prices. */
const cents = (n: number) => Math.round(n * 100) / 100;

export function toAuction(listing: Listing): SnapshotAuction {
	const n = nvme(listing);
	const s = sata(listing);
	const h = hdd(listing);
	return {
		id: listing.id,
		datacenter: listing.datacenter,
		location: listing.location,
		cpu: listing.cpu,
		cpu_vendor: listing.cpu_vendor,
		cpu_count: listing.cpu_count,
		cpu_cores: listing.cpu_cores,
		cpu_threads: listing.cpu_threads,
		cpu_generation: listing.cpu_generation,
		cpu_score: listing.cpu_score,
		cpu_multicore_score: listing.cpu_multicore_score,
		is_highio: listing.is_highio,
		ram_size: listing.ram_size,
		is_ecc: listing.is_ecc,
		nvme_count: n.count,
		nvme_drives: listing.nvme_drives,
		nvme_size: n.size,
		sata_count: s.count,
		sata_drives: listing.sata_drives,
		sata_size: s.size,
		hdd_count: h.count,
		hdd_drives: listing.hdd_drives,
		hdd_size: h.size,
		with_inic: listing.with_inic,
		with_hwr: listing.with_hwr,
		with_gpu: listing.with_gpu,
		with_rps: listing.with_rps,
		traffic: listing.traffic,
		bandwidth: listing.bandwidth,
		information: listing.information,
		seen: listing.seen,
		pricing: {
			currency: 'EUR',
			monthly_net: listing.price,
			ipv4_monthly: listing.ipv4_price,
			setup_net: listing.setup_price,
			total_monthly_net: cents(listing.price + listing.ipv4_price),
			vat_included: false,
			fixed_price: listing.fixed_price,
			next_reduce_at: listing.next_reduce_at
		}
	};
}

export class SnapshotUnavailableError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'SnapshotUnavailableError';
	}
}

/** The mapped auction, reused until the engine publishes a new snapshot. */
let mapped: AuctionSnapshot | null = null;

/** Test seam: forgets the mapped snapshot. */
export function __resetSnapshotCache(): void {
	mapped = null;
}

/**
 * The current auction. Throws SnapshotUnavailableError when there is nothing
 * to serve: callers turn that into an MCP error rather than an empty list,
 * which a model would read as "no servers available".
 */
export async function getSnapshot(kv: DataNamespace | undefined): Promise<AuctionSnapshot> {
	if (!kv) throw new SnapshotUnavailableError('Auction data is not configured.');
	const { snapshot } = await readSnapshot(kv);
	if (!snapshot) {
		throw new SnapshotUnavailableError('Auction data has not been published yet.');
	}
	if (mapped?.generated_at !== snapshot.generated_at) {
		const auctions = snapshot.listings.filter((l) => l.server_type === 'auction').map(toAuction);
		mapped = { generated_at: snapshot.generated_at, count: auctions.length, auctions };
	}
	return mapped;
}
