import { hdd, nvme, sata, totalStorage, type Listing } from '@server-radar/core';

/**
 * Best deals: the auction ranked six ways, each by euros per unit of
 * something (benchmark points, cores, memory, storage). Ranks use the net
 * price with the IPv4 address, which every server needs; the page shows the
 * visitor's price view.
 */

export type DealCategoryId =
	'price-performance' | 'affordable' | 'per-core' | 'per-ram' | 'per-nvme' | 'per-bulk-storage';

export interface DealCategory {
	id: DealCategoryId;
	/** Fragment id, kept from the first site so old links land. */
	anchor: string;
	title: string;
	tagline: string;
	/** What one unit is, for "€0.42 per core". Null ranks on price alone. */
	unit: { label: string; of: (l: Listing) => number } | null;
	eligible: (l: Listing) => boolean;
}

export const DEALS_PER_CATEGORY = 4;

/** Below this Geekbench 5 multicore score, old Atom-class chips would win "cheapest". */
export const AFFORDABLE_SCORE_FLOOR = 4000;

const score = (l: Listing) => l.cpu_multicore_score ?? 0;
const bulk = (l: Listing) => sata(l).size + hdd(l).size;

export const DEAL_CATEGORIES: readonly DealCategory[] = [
	{
		id: 'price-performance',
		anchor: 'price-performance',
		title: 'Best price for performance',
		tagline:
			'Fewest euros per Geekbench 5 multicore point: the best all-round deals in the auction today.',
		unit: { label: '1,000 points', of: (l) => score(l) / 1000 },
		eligible: (l) => score(l) > 0
	},
	{
		id: 'affordable',
		anchor: 'affordable',
		title: 'Most affordable',
		tagline: `The lowest prices among CPUs scoring at least ${AFFORDABLE_SCORE_FLOOR.toLocaleString('en-US')} in Geekbench 5 multicore, so old Atom-class chips don’t take over.`,
		unit: null,
		eligible: (l) => score(l) >= AFFORDABLE_SCORE_FLOOR
	},
	{
		id: 'per-core',
		anchor: 'cores',
		title: 'Most cores for the money',
		tagline: 'Fewest euros per CPU core, for parallel work: CI runners, build farms, batch jobs.',
		unit: { label: 'core', of: (l) => l.cpu_cores ?? 0 },
		eligible: (l) => (l.cpu_cores ?? 0) > 0
	},
	{
		id: 'per-ram',
		anchor: 'ram',
		title: 'Most memory for the money',
		tagline: 'Fewest euros per GB of RAM, for virtual machines, databases and caches.',
		unit: { label: 'GB RAM', of: (l) => l.ram_size },
		eligible: () => true
	},
	{
		id: 'per-nvme',
		anchor: 'nvme',
		title: 'Most NVMe for the money',
		tagline: 'Fewest euros per TB of NVMe, for databases, CI and anything that waits on the disk.',
		unit: { label: 'TB NVMe', of: (l) => nvme(l).size / 1000 },
		eligible: (l) => nvme(l).size > 0
	},
	{
		id: 'per-bulk-storage',
		anchor: 'storage',
		title: 'Most bulk storage for the money',
		tagline: 'Fewest euros per TB of SATA and HDD capacity, for backups, media and archives.',
		unit: { label: 'TB', of: (l) => bulk(l) / 1000 },
		eligible: (l) => bulk(l) > 0
	}
];

/** Net monthly price with the IPv4 address. */
export const effectivePrice = (l: Listing) => l.price + l.ipv4_price;

/** What makes two listings the same deal for a buyer. */
function configKey(l: Listing) {
	return [l.cpu, l.ram_size, l.is_ecc, nvme(l).size, sata(l).size, hdd(l).size].join('|');
}

function metric(category: DealCategory, l: Listing) {
	return category.unit ? effectivePrice(l) / category.unit.of(l) : effectivePrice(l);
}

/** The top auction listings of every category, best first. */
export function bestDeals(listings: Listing[]): Record<DealCategoryId, Listing[]> {
	// One listing per configuration: the cheapest, then the most recently seen.
	const unique = new Map<string, Listing>();
	for (const l of listings) {
		if (l.server_type !== 'auction' || l.ram_size <= 0 || totalStorage(l) <= 0) continue;
		const key = configKey(l);
		const kept = unique.get(key);
		if (
			!kept ||
			effectivePrice(l) < effectivePrice(kept) ||
			(effectivePrice(l) === effectivePrice(kept) && l.seen > kept.seen)
		) {
			unique.set(key, l);
		}
	}
	const pool = [...unique.values()];

	return Object.fromEntries(
		DEAL_CATEGORIES.map((c) => [
			c.id,
			pool
				.filter(c.eligible)
				.toSorted(
					(a, b) =>
						metric(c, a) - metric(c, b) || effectivePrice(a) - effectivePrice(b) || a.id - b.id
				)
				.slice(0, DEALS_PER_CATEGORY)
		])
	) as Record<DealCategoryId, Listing[]>;
}
