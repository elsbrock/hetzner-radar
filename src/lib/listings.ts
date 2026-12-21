import { monthlyPrice, totalStorage, type Listing, type PriceView } from '@server-radar/core';
import { datacenterName } from './format';
import type { PriceVerdict } from './price-context';

export type SortKey =
	| 'price'
	| 'price-desc'
	| 'low'
	| 'low-desc'
	| 'cpu'
	| 'cpu-asc'
	| 'ram'
	| 'ram-asc'
	| 'storage'
	| 'storage-asc'
	| 'drop'
	| 'location'
	| 'location-desc';

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
	{ value: 'price', label: 'Lowest price' },
	{ value: 'price-desc', label: 'Highest price' },
	{ value: 'low', label: 'Closest to 90-day low' },
	{ value: 'low-desc', label: 'Furthest above 90-day low' },
	{ value: 'cpu', label: 'Fastest CPU' },
	{ value: 'cpu-asc', label: 'Slowest CPU' },
	{ value: 'ram', label: 'Most memory' },
	{ value: 'ram-asc', label: 'Least memory' },
	{ value: 'storage', label: 'Most storage' },
	{ value: 'storage-asc', label: 'Least storage' },
	{ value: 'drop', label: 'Next price drop' },
	{ value: 'location', label: 'Location, A to Z' },
	{ value: 'location-desc', label: 'Location, Z to A' }
];

function dropTime(l: Listing): number {
	return l.next_reduce_at && !l.fixed_price ? Date.parse(l.next_reduce_at) : Infinity;
}

/** `verdict` gives a listing's price comparison, which sorting by `low` needs. */
export function sortListings(
	listings: Listing[],
	key: SortKey,
	view: PriceView,
	verdict: (l: Listing) => PriceVerdict | null = () => null
): Listing[] {
	const price = (l: Listing) => monthlyPrice(l, view);
	const against = (l: Listing, ref: 'low' | 'usual', none = Infinity) => {
		const v = verdict(l);
		return v ? price(l) / v[ref] : none;
	};
	const location = (a: Listing, b: Listing) =>
		datacenterName(a.datacenter).localeCompare(datacenterName(b.datacenter), 'en', {
			numeric: true
		});
	const by: Record<SortKey, (a: Listing, b: Listing) => number> = {
		price: (a, b) => price(a) - price(b),
		'price-desc': (a, b) => price(b) - price(a),
		// At the low, the one further below its usual price leads; without a comparison, last.
		low: (a, b) =>
			against(a, 'low') - against(b, 'low') || against(a, 'usual') - against(b, 'usual'),
		'low-desc': (a, b) => against(b, 'low', -Infinity) - against(a, 'low', -Infinity),
		// Unknown scores sort last.
		cpu: (a, b) => (b.cpu_multicore_score ?? -1) - (a.cpu_multicore_score ?? -1),
		'cpu-asc': (a, b) => (a.cpu_multicore_score ?? Infinity) - (b.cpu_multicore_score ?? Infinity),
		ram: (a, b) => b.ram_size - a.ram_size,
		'ram-asc': (a, b) => a.ram_size - b.ram_size,
		storage: (a, b) => totalStorage(b) - totalStorage(a),
		'storage-asc': (a, b) => totalStorage(a) - totalStorage(b),
		drop: (a, b) => dropTime(a) - dropTime(b),
		location,
		'location-desc': (a, b) => location(b, a)
	};
	// Ties fall back to price, so equal machines list cheapest first.
	return [...listings].sort((a, b) => by[key](a, b) || price(a) - price(b) || a.id - b.id);
}

/** Everything that makes two listings the same machine, apart from where and how much. */
export function configKey(l: Listing): string {
	return [
		l.server_type,
		l.cpu,
		l.cpu_count,
		l.ram_size,
		l.is_ecc,
		l.nvme_drives.join('+'),
		l.sata_drives.join('+'),
		l.hdd_drives.join('+'),
		l.with_inic,
		l.with_gpu,
		l.with_hwr,
		l.with_rps
	].join('|');
}

/** The query parameter with the server open in the sidebar. */
export const SERVER_PARAM = 'server';

/** The id of the server an address opens, or null. */
export function serverIn(params: Pick<URLSearchParams, 'get'>): number | null {
	const id = Number(params.get(SERVER_PARAM));
	return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export interface ListingGroup {
	key: string;
	/** Members in the given order; the first represents the group. */
	listings: Listing[];
}

/** Groups identical configurations, keeping the order of their first member. */
export function groupListings(sorted: Listing[]): ListingGroup[] {
	const groups = new Map<string, Listing[]>();
	for (const l of sorted) {
		const key = configKey(l);
		groups.set(key, [...(groups.get(key) ?? []), l]);
	}
	return [...groups].map(([key, listings]) => ({ key, listings }));
}
