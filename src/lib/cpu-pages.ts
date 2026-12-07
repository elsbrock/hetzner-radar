import { hdd, nvme, sata, slugifyCpu, type DriveTotals, type Listing } from '@server-radar/core';

/**
 * The browse-by-CPU pages: listings grouped by CPU model. Prices here are net
 * EUR as the engine publishes them; the caller passes `cost` to apply the
 * visitor's price view when choosing the cheapest listing.
 */

export type CpuVendor = 'AMD' | 'Intel' | 'Other';

/** Price of one listing per month, in whatever view the caller wants. */
export type Cost = (listing: Listing) => number;

export interface CpuModel {
	slug: string;
	vendor: CpuVendor;
	displayName: string;
	/** Raw CPU names from Hetzner that share this slug ("AMD EPYC 7502P", "2x AMD EPYC 7502P"). */
	cpus: string[];
	cores: number | null;
	threads: number | null;
	/** Best known Geekbench multicore score across the model's names; null when unknown. */
	multicoreScore: number | null;
	/** Current listings of this model, auction and standard alike. */
	listings: Listing[];
}

export interface CpuVariant {
	ramSize: number;
	isEcc: boolean;
	nvme: DriveTotals;
	sata: DriveTotals;
	hdd: DriveTotals;
	/** Listings with this configuration. */
	count: number;
	/** The cheapest of them. */
	cheapest: Listing;
}

export function vendorOf(cpu: string): CpuVendor {
	if (/^\s*(?:2x\s+)?Intel/i.test(cpu)) return 'Intel';
	if (/^\s*(?:2x\s+)?AMD/i.test(cpu)) return 'AMD';
	return 'Other';
}

/** "2x Intel® Xeon® Gold 6438Y+" → "Intel Xeon Gold 6438Y+". */
export function displayCpuName(cpu: string): string {
	return (
		cpu
			.replace(/®|™|\(R\)|\(TM\)/gi, '')
			.replace(/^\s*2\s*x\s+/i, '')
			// Hetzner writes "XEON" and "E3-1275V6" as often as "Xeon" and "E3-1275v5".
			.replace(/\bXEON\b/g, 'Xeon')
			.replace(/(\d)\s*[vV](\d)\b/g, '$1 v$2')
			.replace(/\s{2,}/g, ' ')
			.trim()
	);
}

/** Groups listings by CPU slug, so "2x" variants of a model share one page. */
export function groupByCpu(listings: Listing[]): CpuModel[] {
	const bySlug = new Map<string, Listing[]>();
	for (const listing of listings) {
		const slug = slugifyCpu(listing.cpu);
		if (!slug) continue;
		const group = bySlug.get(slug);
		if (group) group.push(listing);
		else bySlug.set(slug, [listing]);
	}
	return [...bySlug].map(([slug, group]) => model(slug, group));
}

function model(slug: string, group: Listing[]): CpuModel {
	// The listing with the best benchmark stands for the model's specs.
	let best = group[0];
	for (const listing of group) {
		if ((listing.cpu_multicore_score ?? -1) > (best.cpu_multicore_score ?? -1)) best = listing;
	}
	return {
		slug,
		vendor: vendorOf(best.cpu),
		displayName: displayCpuName(best.cpu),
		cpus: [...new Set(group.map((l) => l.cpu))],
		cores: best.cpu_cores,
		threads: best.cpu_threads,
		multicoreScore: best.cpu_multicore_score,
		listings: group
	};
}

/** The model for one slug, or null when no current listing has that CPU. */
export function cpuBySlug(listings: Listing[], slug: string): CpuModel | null {
	return groupByCpu(listings).find((m) => m.slug === slug) ?? null;
}

/** Models with a known benchmark, fastest first. */
export function eligibleCpus(models: CpuModel[]): CpuModel[] {
	return models
		.filter((m) => m.multicoreScore != null)
		.sort(
			(a, b) =>
				(b.multicoreScore ?? 0) - (a.multicoreScore ?? 0) ||
				a.displayName.localeCompare(b.displayName)
		);
}

export function cheapestListing(listings: Listing[], cost: Cost): Listing | null {
	let best: Listing | null = null;
	for (const listing of listings) {
		if (best === null || cost(listing) < cost(best)) best = listing;
	}
	return best;
}

/** Lowest and highest cost across the listings; null when there are none. */
export function priceRange(listings: Listing[], cost: Cost): { min: number; max: number } | null {
	if (listings.length === 0) return null;
	const costs = listings.map(cost);
	return { min: Math.min(...costs), max: Math.max(...costs) };
}

function drivesKey(drives: DriveTotals): string {
	return `${drives.count}x${drives.size}`;
}

/**
 * Configurations a model is listed in, most listings first. Each entry keeps
 * its cheapest listing.
 */
export function variantsOf(listings: Listing[], cost: Cost, limit = 5): CpuVariant[] {
	const byKey = new Map<string, Listing[]>();
	for (const listing of listings) {
		const key = [
			listing.ram_size,
			listing.is_ecc,
			drivesKey(nvme(listing)),
			drivesKey(sata(listing)),
			drivesKey(hdd(listing))
		].join('|');
		const group = byKey.get(key);
		if (group) group.push(listing);
		else byKey.set(key, [listing]);
	}
	return [...byKey.values()]
		.map((group) => {
			const cheapest = cheapestListing(group, cost) as Listing;
			return {
				ramSize: cheapest.ram_size,
				isEcc: cheapest.is_ecc,
				nvme: nvme(cheapest),
				sata: sata(cheapest),
				hdd: hdd(cheapest),
				count: group.length,
				cheapest
			};
		})
		.sort((a, b) => b.count - a.count || cost(a.cheapest) - cost(b.cheapest))
		.slice(0, limit);
}

/**
 * Up to four other models from the same vendor, nearest in multicore score.
 * Without a score on `current`, the first four of the vendor.
 */
export function relatedCpus(eligible: CpuModel[], current: CpuModel, limit = 4): CpuModel[] {
	const candidates = eligible.filter((m) => m.slug !== current.slug && m.vendor === current.vendor);
	if (current.multicoreScore == null) return candidates.slice(0, limit);
	const target = current.multicoreScore;
	return candidates
		.map((m) => ({ m, delta: Math.abs((m.multicoreScore ?? 0) - target) }))
		.sort((a, b) => a.delta - b.delta)
		.slice(0, limit)
		.map((entry) => entry.m);
}

/**
 * The fastest models for the money: those no cheaper (or equally priced)
 * model beats on score. Cheapest first; models without a price or score are
 * left out.
 */
export function valueFrontier<T>(
	items: T[],
	price: (item: T) => number | null,
	score: (item: T) => number | null
): T[] {
	const known = items.flatMap((item) => {
		const p = price(item);
		const s = score(item);
		return p == null || s == null ? [] : [{ item, p, s }];
	});
	known.sort((a, b) => a.p - b.p || b.s - a.s);
	const frontier: T[] = [];
	let best = -Infinity;
	for (const { item, s } of known) {
		if (s > best) {
			frontier.push(item);
			best = s;
		}
	}
	return frontier;
}
