import { cpuLaunchYear, enrichCpu } from './cpu';
import type { History, HistoryRange } from './history';
import { hdd, nvme, sata, type Listing } from './listing';

/**
 * Daily aggregates of the auction over the history window, from net prices
 * (no VAT, no IPv4). Standard servers have fixed prices and are left out.
 * Every series has one entry per day; null where the day had nothing to say.
 */
export interface Statistics {
	days: string[];
	/** The days rebuilt from recorded price changes, not observed: their counts are estimates. */
	estimated: string[];
	/** Mean of price ÷ the configuration's median over the window; 1 is a normal day. */
	index: (number | null)[];
	lowest: (number | null)[];
	perGbRam: (number | null)[];
	perTbNvme: (number | null)[];
	perTbSata: (number | null)[];
	perTbHdd: (number | null)[];
	/** Lowest monthly price per 1,000 Geekbench 6 multicore points, by CPU vendor. */
	perThousandPoints: { amd: (number | null)[]; intel: (number | null)[] };
	/** Average last price of servers seen for the last time that day (sold or withdrawn). */
	leaving: (number | null)[];
	volume: {
		germany: number[];
		finland: number[];
		intel: number[];
		amd: number[];
	};
	/**
	 * Each day, the share of the listed servers whose CPU came out in each year,
	 * among those whose launch year is known; oldest year first, null on a day
	 * without any.
	 */
	launchYears: { year: number; share: (number | null)[] }[];
	/** Most listed CPU models over the window, by distinct servers, with how many were listed each day. */
	cpuModels: { cpu: string; vendor: string; servers: number; daily: number[] }[];
	/** The datacenters with the most distinct servers over the window. */
	datacenters: { datacenter: string; servers: number }[];
}

const TOP_CPUS = 12;
const TOP_DATACENTERS = 12;

function median(values: number[]): number {
	// A copy: the engine's TypeScript library predates toSorted.
	const s = [...values].sort((a, b) => a - b);
	const mid = s.length >> 1;
	return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function minInto(target: (number | null)[], day: number, value: number) {
	const current = target[day];
	if (current === null || value < current) target[day] = value;
}

/** What the statistics need of an auction server: one per distinct combination. */
interface Kind {
	/** Index of its configuration (CPU, RAM, ECC, disk sizes), whose median sets the index. */
	config: number;
	ram: number;
	tb: { nvme: number; sata: number; hdd: number };
	/** Upper case. */
	dc: string;
	/** Lower case. */
	vendor: string;
	cpu: string;
	/** Geekbench 6 multicore, all sockets; null when unknown. */
	score: number | null;
	/** The year the CPU came out; null when unknown. */
	launch: number | null;
}

/**
 * The auction points of a history, gathered one part (a month) at a time,
 * oldest first, keeping only what the statistics need: a long range is never
 * held whole. Day indexes run across all parts.
 */
class Gathered {
	readonly days: string[] = [];
	readonly estimated: string[] = [];
	readonly pricesByConfig: number[][] = [];
	readonly kinds: Kind[] = [];
	readonly vendorOf = new Map<string, string>();
	/** One entry per auction point, in typed arrays: a long range has close to a million. */
	count = 0;
	day = new Uint32Array(1024);
	kind = new Uint32Array(1024);
	price = new Float64Array(1024);
	id = new Uint32Array(1024);
	/** Each listing's last day, by id. */
	readonly lastDay = new Map<number, number>();
	/** Each listing's kind, by id, as first seen. */
	readonly kindOfId = new Map<number, number>();
	private readonly configIndex = new Map<string, number>();
	private readonly kindIndex = new Map<string, number>();

	add(part: History) {
		const offset = this.days.length;
		for (const day of part.days) this.days.push(day);
		this.estimated.push(...(part.reconstructed_days ?? []));

		const kindOf = part.listings.map((l) => {
			this.vendorOf.set(l.cpu, l.cpu_vendor);
			return l.server_type === 'auction' ? this.kindOf(l) : -1;
		});
		const { listing: li, day: di, price: pr } = part.points;
		this.reserve(this.count + li.length);
		for (let p = 0; p < li.length; p++) {
			const kind = kindOf[li[p]];
			if (kind < 0) continue;
			const day = offset + di[p];
			const id = part.listings[li[p]].id;
			this.pricesByConfig[this.kinds[kind].config].push(pr[p]);
			this.lastDay.set(id, Math.max(this.lastDay.get(id) ?? -1, day));
			if (!this.kindOfId.has(id)) this.kindOfId.set(id, kind);
			const n = this.count++;
			this.day[n] = day;
			this.kind[n] = kind;
			this.price[n] = pr[p];
			this.id[n] = id;
		}
	}

	private reserve(size: number) {
		if (size <= this.day.length) return;
		const capacity = Math.max(size, this.day.length * 2);
		const grow = <A extends Uint32Array | Float64Array>(a: A, next: A): A => {
			next.set(a);
			return next;
		};
		this.day = grow(this.day, new Uint32Array(capacity));
		this.kind = grow(this.kind, new Uint32Array(capacity));
		this.price = grow(this.price, new Float64Array(capacity));
		this.id = grow(this.id, new Uint32Array(capacity));
	}

	private kindOf(l: Listing): number {
		const n = nvme(l).size;
		const s = sata(l).size;
		const h = hdd(l).size;
		const configKey = [l.cpu, l.ram_size, l.is_ecc, n, s, h].join('|');
		const dc = l.datacenter.toUpperCase();
		const vendor = l.cpu_vendor.toLowerCase();
		const key = `${configKey}|${dc}|${vendor}`;
		let index = this.kindIndex.get(key);
		if (index === undefined) {
			let config = this.configIndex.get(configKey);
			if (config === undefined) {
				config = this.pricesByConfig.push([]) - 1;
				this.configIndex.set(configKey, config);
			}
			index =
				this.kinds.push({
					config,
					ram: l.ram_size,
					tb: { nvme: n / 1000, sata: s / 1000, hdd: h / 1000 },
					dc,
					vendor,
					cpu: l.cpu,
					// Today's spec table, not the score stored with the listing, so every day is
					// measured against the same benchmark.
					score: enrichCpu(l.cpu).cpu_multicore_score,
					launch: cpuLaunchYear(l.cpu)
				}) - 1;
			this.kindIndex.set(key, index);
		}
		return index;
	}
}

export function computeStatistics(history: History): Statistics {
	const gathered = new Gathered();
	gathered.add(history);
	return summarize(gathered);
}

/** The same, for a history read in parts (months), oldest first, one at a time. */
export async function computeStatisticsOver(parts: AsyncIterable<History>): Promise<Statistics> {
	const gathered = new Gathered();
	for await (const part of parts) gathered.add(part);
	return summarize(gathered);
}

function summarize(g: Gathered): Statistics {
	const n = g.days.length;
	const empty = () => Array.from<number | null>({ length: n }).fill(null);
	const zeros = () => Array.from<number>({ length: n }).fill(0);

	// Each configuration's median price over the window.
	const medianByConfig = g.pricesByConfig.map(median);

	const stats: Statistics = {
		days: g.days,
		estimated: g.estimated,
		index: empty(),
		lowest: empty(),
		perGbRam: empty(),
		perTbNvme: empty(),
		perTbSata: empty(),
		perTbHdd: empty(),
		perThousandPoints: { amd: empty(), intel: empty() },
		leaving: empty(),
		volume: { germany: zeros(), finland: zeros(), intel: zeros(), amd: zeros() },
		launchYears: [],
		cpuModels: [],
		datacenters: []
	};

	const { volume } = stats;
	const ratioSum = zeros();
	const ratioCount = zeros();
	const leavingSum = zeros();
	const leavingCount = zeros();
	const listedByYear = new Map<number, number[]>();
	const knownYear = zeros();
	const listedByCpu = new Map<string, number[]>();
	const counter = <K>(counts: Map<K, number[]>, key: K): number[] => {
		let c = counts.get(key);
		if (!c) counts.set(key, (c = zeros()));
		return c;
	};

	for (let p = 0; p < g.count; p++) {
		const k = g.kinds[g.kind[p]];
		const d = g.day[p];
		const price = g.price[p];
		const id = g.id[p];

		ratioSum[d] += price / medianByConfig[k.config];
		ratioCount[d] += 1;

		minInto(stats.lowest, d, price);
		if (k.ram > 0) minInto(stats.perGbRam, d, price / k.ram);
		if (k.tb.nvme > 0) minInto(stats.perTbNvme, d, price / k.tb.nvme);
		if (k.tb.sata > 0) minInto(stats.perTbSata, d, price / k.tb.sata);
		if (k.tb.hdd > 0) minInto(stats.perTbHdd, d, price / k.tb.hdd);
		if (k.score) {
			const perThousand = (price / k.score) * 1000;
			if (k.vendor === 'amd') minInto(stats.perThousandPoints.amd, d, perThousand);
			else if (k.vendor === 'intel') minInto(stats.perThousandPoints.intel, d, perThousand);
		}

		// The newest day is still running, so nothing has left on it yet.
		if (g.lastDay.get(id) === d && d < n - 1) {
			leavingSum[d] += price;
			leavingCount[d] += 1;
		}

		if (k.dc.startsWith('HEL')) volume.finland[d] += 1;
		else volume.germany[d] += 1;
		if (k.vendor === 'intel') volume.intel[d] += 1;
		else if (k.vendor === 'amd') volume.amd[d] += 1;
		if (k.launch !== null) {
			counter(listedByYear, k.launch)[d] += 1;
			knownYear[d] += 1;
		}
		counter(listedByCpu, k.cpu)[d] += 1;
	}

	// Distinct servers per CPU model and per datacenter.
	const serversByCpu = new Map<string, number>();
	const serversByDc = new Map<string, number>();
	for (const index of g.kindOfId.values()) {
		const { cpu, dc } = g.kinds[index];
		serversByCpu.set(cpu, (serversByCpu.get(cpu) ?? 0) + 1);
		serversByDc.set(dc, (serversByDc.get(dc) ?? 0) + 1);
	}

	for (let d = 0; d < n; d++) {
		if (ratioCount[d]) stats.index[d] = ratioSum[d] / ratioCount[d];
		if (leavingCount[d]) stats.leaving[d] = leavingSum[d] / leavingCount[d];
	}

	stats.launchYears = [...listedByYear]
		.sort(([a], [b]) => a - b)
		.map(([year, listed]) => ({
			year,
			share: listed.map((c, d) => (knownYear[d] ? c / knownYear[d] : null))
		}));
	stats.cpuModels = [...serversByCpu]
		.map(([cpu, servers]) => ({
			cpu,
			vendor: g.vendorOf.get(cpu) ?? '',
			servers,
			daily: listedByCpu.get(cpu) ?? zeros()
		}))
		.sort((a, b) => b.servers - a.servers || a.cpu.localeCompare(b.cpu))
		.slice(0, TOP_CPUS);
	stats.datacenters = [...serversByDc]
		.map(([datacenter, servers]) => ({ datacenter, servers }))
		.sort((a, b) => b.servers - a.servers || a.datacenter.localeCompare(b.datacenter))
		.slice(0, TOP_DATACENTERS);

	return stats;
}

/** The last non-null value of a series, and the one `back` days before it. */
export function latest(series: (number | null)[], back = 0): number | null {
	for (let d = series.length - 1; d >= 0; d--) {
		if (series[d] !== null) {
			const earlier = d - back;
			return back === 0 ? series[d] : earlier >= 0 ? series[earlier] : null;
		}
	}
	return null;
}

/* ------------------------------------------------------------ stored */

/**
 * The engine computes the statistics of each long range after its hourly
 * rebuild and keeps them here, so the statistics page reads one value instead
 * of every month. Bump the version whenever `Statistics` changes shape: the
 * page then computes them itself until the engine has stored the new ones.
 */
export const STATISTICS_VERSION = 1;

export function statisticsKey(range: HistoryRange): string {
	return `statistics:${range}`;
}

export interface StoredStatistics {
	version: typeof STATISTICS_VERSION;
	range: HistoryRange;
	/** The long history's `generated_at` they were computed from. */
	generated_at: string;
	stats: Statistics;
}

/** Null for anything that is not stored statistics of this range and version. */
export function parseStoredStatistics(
	value: unknown,
	range: HistoryRange
): StoredStatistics | null {
	const stored = value as Partial<StoredStatistics> | null;
	if (!stored || typeof stored !== 'object') return null;
	if (stored.version !== STATISTICS_VERSION || stored.range !== range) return null;
	if (typeof stored.generated_at !== 'string' || !Array.isArray(stored.stats?.days)) return null;
	return stored as StoredStatistics;
}
