import { monthlyPrice, totalStorage, type Listing, type PriceView } from '@server-radar/core';

export type SortKey = 'price' | 'price-desc' | 'cpu' | 'ram' | 'storage' | 'drop';

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
	{ value: 'price', label: 'Lowest price' },
	{ value: 'price-desc', label: 'Highest price' },
	{ value: 'cpu', label: 'Fastest CPU' },
	{ value: 'ram', label: 'Most memory' },
	{ value: 'storage', label: 'Most storage' },
	{ value: 'drop', label: 'Next price drop' }
];

function dropTime(l: Listing): number {
	return l.next_reduce_at && !l.fixed_price ? Date.parse(l.next_reduce_at) : Infinity;
}

export function sortListings(listings: Listing[], key: SortKey, view: PriceView): Listing[] {
	const price = (l: Listing) => monthlyPrice(l, view);
	const by: Record<SortKey, (a: Listing, b: Listing) => number> = {
		price: (a, b) => price(a) - price(b),
		'price-desc': (a, b) => price(b) - price(a),
		// Unknown scores sort last.
		cpu: (a, b) => (b.cpu_multicore_score ?? -1) - (a.cpu_multicore_score ?? -1),
		ram: (a, b) => b.ram_size - a.ram_size,
		storage: (a, b) => totalStorage(b) - totalStorage(a),
		drop: (a, b) => dropTime(a) - dropTime(b)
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
