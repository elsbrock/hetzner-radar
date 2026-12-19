import {
	cpusScoring,
	createDefaultFilter,
	dailyPrices,
	matchesFilter,
	type History,
	type Listing,
	type ServerFilter
} from '@server-radar/core';
import { configKey } from './listings';
import { MIN_DAYS } from './price-context';
import { SETUPS } from './setups';

/**
 * Best deals: is the auction worth it right now, and which server would you
 * pick? For five needs, the cheapest servers in the auction that meet each,
 * next to the cheapest of Hetzner's standard servers that does. A need is a
 * search filter, so its counts are what the search shows. Comparing by need
 * and not by price per core or TB keeps a server ten times too big from
 * winning.
 */
export type NeedId = 'storage' | 'memory' | 'nvme' | 'cores' | 'cpu';

export interface Need {
	id: NeedId;
	/** Fragment id, kept from the first site so old links land. */
	anchor: string;
	title: string;
	/** In a sentence: "Yes for storage." */
	name: string;
	/** Who it is for. */
	tagline: string;
	/** The auction servers that meet it. */
	filter: () => ServerFilter;
	/** What the need is measured by, where a row's memory and drives do not say it. */
	measure?: (l: Listing) => string | null;
}

/** Geekbench 5, all cores: a current eight-core desktop CPU and up. */
const FAST = 12_000;

const setup = (id: string) => SETUPS.find((s) => s.id === id)!.filter;

export const NEEDS: readonly Need[] = [
	{
		id: 'storage',
		anchor: 'storage',
		title: '16 TB+ of hard disk',
		name: 'storage',
		tagline: 'For backups, media and archives.',
		filter: setup('storage')
	},
	{
		id: 'memory',
		anchor: 'ram',
		title: '128 GB+ of memory',
		name: 'memory',
		tagline: 'For virtual machines, databases and caches.',
		filter: setup('memory')
	},
	{
		id: 'nvme',
		anchor: 'nvme',
		title: '2+ NVMe drives of 1 TB+',
		name: 'NVMe',
		tagline: 'For databases, CI and anything that waits on the disk.',
		filter: setup('nvme')
	},
	{
		id: 'cores',
		anchor: 'cores',
		title: '16+ cores',
		name: 'many cores',
		tagline: 'For parallel work: CI runners, build farms and batch jobs.',
		filter: setup('cores'),
		measure: (l) => (l.cpu_cores ? `${l.cpu_cores} cores, ${l.cpu_threads} threads` : null)
	},
	{
		id: 'cpu',
		anchor: 'price-performance',
		title: 'A fast CPU',
		name: 'a fast CPU',
		tagline: `At least ${FAST.toLocaleString('en-US')} points in Geekbench 5 with all cores.`,
		filter: () => ({ ...createDefaultFilter(), selectedCpuModels: cpusScoring(FAST).sort() }),
		measure: (l) =>
			l.cpu_multicore_score ? `${l.cpu_multicore_score.toLocaleString('en-US')} points` : null
	}
];

/** Auction servers shown per need. */
const ROWS = 3;

/** Closer than this, the two cost about the same. */
const EVEN = 0.05;

export interface Offer {
	/** The cheapest in the auction, one per configuration. */
	auction: Listing[];
	/** How many in the auction meet the need. */
	count: number;
	/** The cheapest standard server that does. */
	standard: Listing | null;
	/** Null when either side has nothing. */
	cheaper: 'auction' | 'standard' | 'even' | null;
}

/** Net, with the IPv4 address every server needs; the page shows the visitor's price view. */
const cost = (l: Listing) => l.price + l.ipv4_price;

export function offers(listings: Listing[]): Record<NeedId, Offer> {
	const sorted = listings.toSorted((a, b) => cost(a) - cost(b) || a.id - b.id);
	return Object.fromEntries(
		NEEDS.map((need): [NeedId, Offer] => {
			const filter = need.filter();
			const fitting = sorted.filter((l) => matchesFilter(filter, l));
			const seen = new Set<string>();
			const auction = fitting
				.filter((l) => {
					const key = configKey(l);
					return !seen.has(key) && seen.add(key);
				})
				.slice(0, ROWS);
			const catalogue = { ...filter, showAuction: false, showStandard: true };
			const standard = sorted.find((l) => matchesFilter(catalogue, l)) ?? null;
			return [
				need.id,
				{ auction, count: fitting.length, standard, cheaper: compare(auction[0], standard) }
			];
		})
	) as Record<NeedId, Offer>;
}

function compare(auction: Listing | undefined, standard: Listing | null): Offer['cheaper'] {
	if (!auction || !standard) return null;
	const [a, s] = [cost(auction), cost(standard)];
	if (1 - Math.min(a, s) / Math.max(a, s) < EVEN) return 'even';
	return a < s ? 'auction' : 'standard';
}

const list = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** "Is the auction worth it right now?", answered. Null when there is nothing to compare. */
export function answer(result: Record<NeedId, Offer>): string | null {
	const names = (test: (o: Offer) => boolean) =>
		list.format(NEEDS.filter((n) => test(result[n.id])).map((n) => n.name));
	const auction = names((o) => o.cheaper === 'auction');
	const standard = names((o) => o.cheaper === 'standard');
	const even = names((o) => o.cheaper === 'even');
	if (!auction && !standard && !even) return null;
	const none = names((o) => o.auction.length === 0);
	return [
		auction ? `Yes for ${auction}.` : standard && 'Not right now.',
		standard && `For ${standard}, a standard server costs less.`,
		even && `About the same for ${even}.`,
		none && `Nothing in the auction fits for ${none}.`
	]
		.filter(Boolean)
		.join(' ');
}

/**
 * What the cheapest auction server for each need costs on a typical day of the
 * history: the median of the daily lows, net and without IPv4. Needs met on
 * too few days are left out.
 */
export function usualPrices(history: History): Partial<Record<NeedId, number>> {
	return Object.fromEntries(
		NEEDS.flatMap((need) => {
			const filter = need.filter();
			const lows = dailyPrices(history, (l) => matchesFilter(filter, l))
				.map((d) => d.min)
				.sort((a, b) => a - b);
			if (lows.length < MIN_DAYS) return [];
			const mid = lows.length >> 1;
			return [[need.id, lows.length % 2 ? lows[mid] : (lows[mid - 1] + lows[mid]) / 2]];
		})
	);
}
