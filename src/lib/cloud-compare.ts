/**
 * Hetzner Cloud next to the dedicated servers: the cloud types that would do
 * for a search, and what each size costs in either. Cloud types are never
 * listings: they have no CPU model, drives or price history to filter by.
 */
import {
	defaultFilter,
	monthlyPrice,
	type CloudPrice,
	type CloudStatusData,
	type Listing,
	type LocationInfo,
	type PriceView,
	type ServerFilter,
	type ServerTypeInfo
} from '@server-radar/core';
import { cellStatus, priceAt, statusState } from './cloud';
import { describeDrives } from './filter-summary';

/** A cloud type in the location that sells it cheapest. */
export interface CloudOffer {
	type: ServerTypeInfo;
	location: LocationInfo;
	price: CloudPrice;
}

/** What a cloud type must bring, and the cloud locations it may be in. */
export interface CloudNeed {
	/** GB. */
	memory: number;
	vcpus: number;
	/** Location names, such as "fsn1". */
	locations: string[];
}

/** The cloud locations in the countries that have dedicated servers. */
const GERMANY = ['fsn1', 'nbg1'];
const FINLAND = ['hel1'];

/**
 * What a search asks of a cloud server, or null when it asks for something
 * cloud types do not have or state: a CPU model or maker, a second socket,
 * drives, ECC, a GPU and the like. A vCPU is a thread, so a core counts as two.
 */
export function cloudNeed(filter: ServerFilter): CloudNeed | null {
	const wantsHardware =
		filter.selectedCpuModels.length > 0 ||
		filter.cpuAMD !== filter.cpuIntel ||
		filter.cpuCount > 1 ||
		(['nvme', 'sata', 'hdd'] as const).some((type) => describeDrives(filter, type) !== null) ||
		[
			filter.extrasECC,
			filter.extrasGPU,
			filter.extrasHWR,
			filter.extrasINIC,
			filter.extrasRPS
		].includes(true);
	if (wantsHardware || (!filter.showAuction && !filter.showStandard)) return null;

	const picked = filter.selectedDatacenters.map((dc) => dc.slice(0, 3).toLowerCase());
	const locations = [
		...(filter.locationGermany ? GERMANY : []),
		...(filter.locationFinland ? FINLAND : [])
	].filter((name) => picked.length === 0 || picked.includes(name.slice(0, 3)));
	if (locations.length === 0) return null;

	return {
		memory: 2 ** filter.ramInternalSize[0],
		vcpus: Math.max(filter.cpuThreads[0], filter.cpuCores[0] * 2),
		locations
	};
}

/** Whether a search says how big the server should be, rather than leaving memory and CPU open. */
export function statesSize(filter: ServerFilter): boolean {
	return (['ramInternalSize', 'cpuCores', 'cpuThreads'] as const).some(
		(key) => filter[key][0] !== defaultFilter[key][0] || filter[key][1] !== defaultFilter[key][1]
	);
}

/**
 * Every x86 type that meets the need, where it is cheapest, cheapest first.
 * Arm is left out: no dedicated server here is Arm, and not all software runs on it.
 */
function offers(
	status: CloudStatusData,
	need: CloudNeed,
	state: 'available' | 'supported',
	view: PriceView
): CloudOffer[] {
	const locations = status.locations.filter((l) => need.locations.includes(l.name));
	const cost = (o: CloudOffer) => monthlyPrice(o.price, view);
	return status.serverTypes
		.filter(
			(t) =>
				!t.deprecated &&
				t.architecture === 'x86' &&
				t.memory >= need.memory &&
				t.cores >= need.vcpus
		)
		.flatMap((type) => {
			const there = locations.flatMap((location) => {
				const price = priceAt(status, location.id, type.id);
				return price && cellStatus(status, location.id, type.id) === state
					? [{ type, location, price }]
					: [];
			});
			return there.toSorted((a, b) => cost(a) - cost(b)).slice(0, 1);
		})
		.toSorted((a, b) => cost(a) - cost(b));
}

export interface CloudMatch {
	/** In stock: the cheapest with shared vCPUs and the cheapest with dedicated ones, cheapest first. */
	inStock: CloudOffer[];
	/** A type that would be cheaper than those, but is sold out in all of Germany and Finland. */
	soldOut: CloudOffer | null;
}

/**
 * The closest cloud types for a need, or null when there is nothing to say.
 * `affordable` leaves out what is over the visitor's price limit.
 */
export function closestCloud(
	status: CloudStatusData | null,
	need: CloudNeed | null,
	view: PriceView,
	affordable: (price: CloudPrice) => boolean = () => true
): CloudMatch | null {
	// Old stock is worse than none: what it calls available may be long gone.
	if (!status || !need || statusState(status.lastUpdated) !== 'fresh') return null;

	const available = offers(status, need, 'available', view);
	const inStock = (['shared', 'dedicated'] as const)
		.flatMap((cpu) => available.find((o) => o.type.cpu_type === cpu && affordable(o.price)) ?? [])
		.toSorted((a, b) => monthlyPrice(a.price, view) - monthlyPrice(b.price, view));

	const anywhere = { ...need, locations: [...GERMANY, ...FINLAND] };
	const buyable = new Set(offers(status, anywhere, 'available', view).map((o) => o.type.id));
	const missing = offers(status, need, 'supported', view).find(
		(o) => affordable(o.price) && !buyable.has(o.type.id)
	);
	const cheaper =
		missing &&
		(!inStock.length || monthlyPrice(missing.price, view) < monthlyPrice(inStock[0].price, view));

	return inStock.length || cheaper ? { inStock, soldOut: cheaper ? missing : null } : null;
}

/* ------------------------------------------------------- cloud or auction */

/** Memory sizes worth comparing, GB: the RAM filter's steps that cloud types reach. */
export const COMPARED_MEMORY = [16, 32, 64, 128] as const;

/** The parts of a listing the comparison shows. */
export type AuctionOffer = Pick<
	Listing,
	'cpu' | 'cpu_cores' | 'cpu_threads' | 'ram_size' | 'price' | 'ipv4_price'
>;

/** The cheapest auction server with at least each compared size, for the sizes that have one. */
export function auctionsByMemory(listings: Listing[]): Record<number, AuctionOffer> {
	const out: Record<number, AuctionOffer> = {};
	const auctions = listings
		.filter((l) => l.server_type === 'auction')
		// At the same price the larger server is the better offer.
		.toSorted((a, b) => a.price - b.price || b.ram_size - a.ram_size);
	for (const memory of COMPARED_MEMORY) {
		const l = auctions.find((a) => a.ram_size >= memory);
		if (!l) continue;
		const { cpu, cpu_cores, cpu_threads, ram_size, price, ipv4_price } = l;
		out[memory] = { cpu, cpu_cores, cpu_threads, ram_size, price, ipv4_price };
	}
	return out;
}

export interface MemoryComparison {
	/** GB, at least. */
	memory: number;
	cloud: CloudOffer;
	auction: AuctionOffer;
}

/** Per memory size, the cheapest cloud type in stock against the cheapest auction server. */
export function compareByMemory(
	status: CloudStatusData,
	auctions: Record<number, AuctionOffer>,
	view: PriceView
): MemoryComparison[] {
	if (statusState(status.lastUpdated) !== 'fresh') return [];
	return COMPARED_MEMORY.flatMap((memory) => {
		const need = { memory, vcpus: 0, locations: [...GERMANY, ...FINLAND] };
		const cloud = offers(status, need, 'available', view)[0];
		const auction = auctions[memory];
		return cloud && auction ? [{ memory, cloud, auction }] : [];
	});
}
