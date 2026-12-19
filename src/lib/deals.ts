import { hdd, nvme, sata, totalStorage, type Listing } from '@server-radar/core';

/**
 * Best deals: is the auction worth it right now, and which server would you
 * pick? It is ranked six ways, each by euros per unit of something (benchmark
 * points, cores, memory, storage), next to the best of Hetzner's standard
 * servers, which is what makes the figure mean something. Ranks use the net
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
	/** The need in a word or two, as the summary names it. */
	need: string;
	/** One line on who it is for; the table's heading names the unit. */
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
		need: 'performance',
		tagline: 'The best all-rounders, by Geekbench 5 multi-core score.',
		unit: { label: '1k points', of: (l) => score(l) / 1000 },
		eligible: (l) => score(l) > 0
	},
	{
		id: 'affordable',
		anchor: 'affordable',
		title: 'Most affordable',
		need: 'lowest price',
		tagline: `The lowest prices, for CPUs with at least ${AFFORDABLE_SCORE_FLOOR.toLocaleString('en-US')} points in Geekbench 5.`,
		unit: null,
		eligible: (l) => score(l) >= AFFORDABLE_SCORE_FLOOR
	},
	{
		id: 'per-core',
		anchor: 'cores',
		title: 'Most cores for the money',
		need: 'cores',
		tagline: 'For parallel work: CI runners, build farms and batch jobs.',
		unit: { label: 'core', of: (l) => l.cpu_cores ?? 0 },
		eligible: (l) => (l.cpu_cores ?? 0) > 0
	},
	{
		id: 'per-ram',
		anchor: 'ram',
		title: 'Most memory for the money',
		need: 'memory',
		tagline: 'For virtual machines, databases and caches.',
		unit: { label: 'GB RAM', of: (l) => l.ram_size },
		eligible: () => true
	},
	{
		id: 'per-nvme',
		anchor: 'nvme',
		title: 'Most NVMe for the money',
		need: 'NVMe',
		tagline: 'For databases, CI and anything that waits on the disk.',
		unit: { label: 'TB NVMe', of: (l) => nvme(l).size / 1000 },
		eligible: (l) => nvme(l).size > 0
	},
	{
		id: 'per-bulk-storage',
		anchor: 'storage',
		title: 'Most bulk storage for the money',
		need: 'bulk storage',
		tagline: 'SATA and HDD capacity, for backups, media and archives.',
		unit: { label: 'TB', of: (l) => bulk(l) / 1000 },
		eligible: (l) => bulk(l) > 0
	}
];

/** Net monthly price with the IPv4 address. */
const effectivePrice = (l: Listing) => l.price + l.ipv4_price;

/** What makes two listings the same deal for a buyer. */
function configKey(l: Listing) {
	return [l.cpu, l.ram_size, l.is_ecc, nvme(l).size, sata(l).size, hdd(l).size].join('|');
}

function metric(category: DealCategory, l: Listing) {
	return category.unit ? effectivePrice(l) / category.unit.of(l) : effectivePrice(l);
}

/** The eligible listings, best first. */
function ranked(category: DealCategory, pool: Listing[]): Listing[] {
	return pool
		.filter(category.eligible)
		.toSorted(
			(a, b) =>
				metric(category, a) - metric(category, b) ||
				effectivePrice(a) - effectivePrice(b) ||
				a.id - b.id
		);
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
		DEAL_CATEGORIES.map((c) => [c.id, ranked(c, pool).slice(0, DEALS_PER_CATEGORY)])
	) as Record<DealCategoryId, Listing[]>;
}

/** Closer than this, the two are about even: a setup fee alone can make the difference. */
const EVEN = 0.05;

export interface Comparison {
	cheaper: 'auction' | 'standard' | 'even';
	/** How much less the cheaper one costs per unit, in percent. */
	pct: number;
}

export interface Ranking {
	/** The auction's best, with the best standard server where its price puts it. */
	rows: Listing[];
	/** The auction's first against that standard server; null when either is missing. */
	comparison: Comparison | null;
}

/** Every category ranked, next to the standard server the auction has to beat there. */
export function rankings(listings: Listing[]): Record<DealCategoryId, Ranking> {
	const deals = bestDeals(listings);
	const catalogue = listings.filter((l) => l.server_type === 'standard' && l.ram_size > 0);
	return Object.fromEntries(
		DEAL_CATEGORIES.map((c): [DealCategoryId, Ranking] => {
			const rows = deals[c.id];
			const standard = ranked(c, catalogue)[0];
			if (!rows.length || !standard) return [c.id, { rows, comparison: null }];
			const price = metric(c, standard);
			const worse = rows.findIndex((l) => metric(c, l) > price);
			return [
				c.id,
				{
					rows: rows.toSpliced(worse === -1 ? rows.length : worse, 0, standard),
					comparison: compare(metric(c, rows[0]), price)
				}
			];
		})
	) as Record<DealCategoryId, Ranking>;
}

function compare(auction: number, standard: number): Comparison {
	const less = 1 - Math.min(auction, standard) / Math.max(auction, standard);
	return {
		cheaper: less < EVEN ? 'even' : auction < standard ? 'auction' : 'standard',
		pct: Math.round(less * 100)
	};
}

const list = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** "Is the auction worth it right now?", answered. Null when there is nothing to compare with. */
export function answer(results: Record<DealCategoryId, Ranking>): string | null {
	const needs = (cheaper: Comparison['cheaper']) =>
		list.format(
			DEAL_CATEGORIES.filter((c) => results[c.id].comparison?.cheaper === cheaper).map(
				(c) => c.need
			)
		);
	const [auction, standard, even] = [needs('auction'), needs('standard'), needs('even')];
	if (!auction && !standard && !even) return null;
	return [
		auction ? `Yes for ${auction}.` : standard && 'Not right now.',
		standard && `For ${standard}, one of Hetzner’s standard servers gives you more for the money.`,
		even && `About the same for ${even}.`
	]
		.filter(Boolean)
		.join(' ');
}
