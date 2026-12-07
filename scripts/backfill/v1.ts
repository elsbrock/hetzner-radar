/**
 * Pure logic of the v1 history backfill: maps the v1 site's exports to
 * Listings, then to day files. No file or process access; the CLI is
 * scripts/backfill-history.ts.
 */

import { IPV4_MONTHLY_FALLBACK_EUR } from '../../packages/core/src/constants';
import { cpuVendor, enrichCpu, normalizeCpuName, socketCount } from '../../packages/core/src/cpu';
import {
	DAY_FILE_VERSION,
	type DayFile,
	foldIntoDay,
	utcDay
} from '../../packages/core/src/history';
import type { Listing } from '../../packages/core/src/listing';

const DAY_MS = 86_400_000;
/** v1 stored ram_size in GB, but some rows carry MB. No auction server has 4 TB, so this much is MB. */
const RAM_MB_THRESHOLD = 4096;

/** One row of a v1 export, as node:sqlite or the NDJSON gives it. */
export type V1Row = Record<string, unknown>;

export interface V1Mapped {
	listing: Listing;
	/** ram_size was in MB and was divided by 1024. */
	ram_converted: boolean;
	/** The v1 cpu column as exported. */
	v1_cpu: string;
}

export type V1Mapping = V1Mapped | { skip: string };

export interface MappedRows {
	mapped: V1Mapped[];
	skipped: Record<string, number>;
}

/* ------------------------------------------------------------ parsing */

/** A list column: a JSON array, or its JSON text as the D1 dump has it; null when it is neither. */
function list(value: unknown): unknown[] | null {
	if (value == null) return [];
	if (Array.isArray(value)) return value;
	if (typeof value !== 'string') return null;
	try {
		const parsed: unknown = JSON.parse(value);
		return Array.isArray(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

/** A boolean column: true/false, or 1/0 (also as text, whatever the column type). */
function flag(value: unknown): boolean {
	return value === true || value === 1 || value === '1' || value === 'true';
}

function num(value: unknown, fallback: number): number {
	return value == null ? fallback : Number(value);
}

/** "2026-11-01 12:34:56" (UTC, no zone) or ISO 8601, as ISO 8601 UTC; null when unreadable. */
function isoTime(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const spaced = value.trim().replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
	const zoned = /(Z|[+-]\d{2}:?\d{2})$/i.test(spaced) ? spaced : `${spaced}Z`;
	const ms = Date.parse(zoned);
	return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** The engine's rule (worker/src/auctions/normalize.ts). */
function locationOf(datacenter: string): string {
	return datacenter.startsWith('NBG') || datacenter.startsWith('FSN') ? 'Germany' : 'Finland';
}

function stripTrademarks(name: string): string {
	return name.replace(/[®™]/g, '').replace(/\s+/g, ' ').trim();
}

/** Spec key of a CPU name: the socket count matters, since specs scale with it. */
function cpuKey(name: string): string {
	return `${socketCount(name)}|${normalizeCpuName(name).toLowerCase()}`;
}

const canonicalNamesByCpuSet = new WeakMap<ReadonlySet<string>, Map<string, string>>();

/**
 * The current Hetzner spelling of a v1 CPU name when `names` has one that
 * matches; otherwise the v1 name without trademarks.
 */
function canonicalCpu(v1Cpu: string, names: ReadonlySet<string>): string {
	let byKey = canonicalNamesByCpuSet.get(names);
	if (!byKey) {
		byKey = new Map();
		for (const name of names) if (!byKey.has(cpuKey(name))) byKey.set(cpuKey(name), name);
		canonicalNamesByCpuSet.set(names, byKey);
	}
	return byKey.get(cpuKey(v1Cpu)) ?? stripTrademarks(v1Cpu);
}

/**
 * One v1 row as a Listing, or the reason it was skipped. Accepts both row
 * flavours: the NDJSON (arrays, booleans, "YYYY-MM-DD HH:MM:SS") and the D1
 * dump (JSON text, 0/1, ISO 8601).
 */
export function fromV1Row(row: V1Row, names: ReadonlySet<string>): V1Mapping {
	if (row.id == null || !Number.isFinite(Number(row.id))) return { skip: 'no id' };
	const datacenter = text(row.datacenter);
	if (!datacenter) return { skip: 'no datacenter' };
	const v1Cpu = text(row.cpu);
	if (!v1Cpu) return { skip: 'no cpu' };
	const price = Number(row.price);
	if (!(price > 0)) return { skip: 'no price' };
	const seen = isoTime(row.seen);
	if (!seen) return { skip: 'bad seen' };
	const information = list(row.information);
	const nvme = list(row.nvme_drives);
	const sata = list(row.sata_drives);
	const hdd = list(row.hdd_drives);
	if (!information || !nvme || !sata || !hdd) return { skip: 'bad list' };
	if (row.ram_size == null || !Number.isFinite(Number(row.ram_size))) return { skip: 'no ram' };

	const ram = Number(row.ram_size);
	const ramConverted = ram >= RAM_MB_THRESHOLD;
	const cpu = canonicalCpu(v1Cpu, names);
	return {
		listing: {
			id: Number(row.id),
			server_type: 'auction',
			information: information.map(String),
			datacenter,
			location: locationOf(datacenter),
			cpu,
			cpu_vendor: cpuVendor(cpu),
			cpu_count: num(row.cpu_count, 0),
			...enrichCpu(cpu),
			ram_size: ramConverted ? Math.round(ram / 1024) : ram,
			is_ecc: flag(row.is_ecc),
			nvme_drives: nvme.map(Number),
			sata_drives: sata.map(Number),
			hdd_drives: hdd.map(Number),
			is_highio: flag(row.is_highio),
			with_inic: flag(row.with_inic),
			with_hwr: flag(row.with_hwr),
			with_gpu: flag(row.with_gpu),
			with_rps: flag(row.with_rps),
			traffic: text(row.traffic),
			bandwidth: num(row.bandwidth, 0),
			price,
			ipv4_price: IPV4_MONTHLY_FALLBACK_EUR,
			setup_price: num(row.setup_price, 0),
			fixed_price: flag(row.fixed_price),
			next_reduce_at: null,
			seen
		},
		ram_converted: ramConverted,
		v1_cpu: v1Cpu
	};
}

/** Maps every row; counts the skipped ones by reason. */
export function mapRows(rows: V1Row[], names: ReadonlySet<string>): MappedRows {
	const mapped: V1Mapped[] = [];
	const skipped: Record<string, number> = {};
	for (const row of rows) {
		const result = fromV1Row(row, names);
		if ('skip' in result) skipped[result.skip] = (skipped[result.skip] ?? 0) + 1;
		else mapped.push(result);
	}
	return { mapped, skipped };
}

/** CPU names in a snapshot or an encoded history (`listings.cpu`). */
export function cpuNamesOf(file: unknown): string[] {
	const listings = (file as { listings?: unknown } | null)?.listings;
	let names: unknown[] = [];
	if (Array.isArray(listings)) {
		names = listings.map((l) => (l as { cpu?: unknown } | null)?.cpu);
	} else if (listings && typeof listings === 'object') {
		const column = (listings as Record<string, { dict?: unknown[]; values?: unknown[] }>).cpu;
		names = column?.dict ?? column?.values ?? [];
	}
	return names.filter((n): n is string => typeof n === 'string' && n.trim() !== '');
}

/* ------------------------------------------------------------ statistics */

export function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const mid = sorted.length >> 1;
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Nearest-rank percentile, `p` in 0..1. */
export function percentile(values: number[], p: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

/** Listings in the D1 rows, and how many of their ids have exactly one row. */
export function singleRowShare(rows: Listing[]): { ids: number; single: number; share: number } {
	const perId = new Map<number, number>();
	for (const row of rows) perId.set(row.id, (perId.get(row.id) ?? 0) + 1);
	const single = [...perId.values()].filter((n) => n === 1).length;
	const ids = perId.size;
	return { ids, single, share: ids === 0 ? 0 : single / ids };
}

export interface CpuStats {
	/** Listings whose CPU is not in the spec table, by name. */
	withoutSpec: { cpu: string; listings: number }[];
	/** v1 CPU names replaced by another spelling. */
	canonicalised: { from: string; to: string; listings: number }[];
}

export function cpuStats(mapped: V1Mapped[]): CpuStats {
	const withoutSpec = new Map<string, number>();
	const canonicalised = new Map<string, { to: string; listings: number }>();
	for (const { listing, v1_cpu } of mapped) {
		if (listing.cpu_cores === null)
			withoutSpec.set(listing.cpu, (withoutSpec.get(listing.cpu) ?? 0) + 1);
		if (listing.cpu !== v1_cpu) {
			const entry = canonicalised.get(v1_cpu) ?? { to: listing.cpu, listings: 0 };
			entry.listings++;
			canonicalised.set(v1_cpu, entry);
		}
	}
	return {
		withoutSpec: [...withoutSpec]
			.map(([cpu, listings]) => ({ cpu, listings }))
			.sort((a, b) => b.listings - a.listings),
		canonicalised: [...canonicalised]
			.map(([from, { to, listings }]) => ({ from, to, listings }))
			.sort((a, b) => b.listings - a.listings)
	};
}

/* ------------------------------------------------------------ day files */

/**
 * Exact day files from observations: per UTC day, every listing seen that
 * day with its lowest price and its latest observation.
 */
export function exactDays(listings: Listing[], updatedAt: string): DayFile[] {
	const byDay = new Map<string, Listing[]>();
	for (const l of listings) {
		const day = utcDay(l.seen);
		const rows = byDay.get(day);
		if (rows) rows.push(l);
		else byDay.set(day, [l]);
	}
	return [...byDay]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([day, rows]) => {
			rows.sort((a, b) => a.seen.localeCompare(b.seen));
			return foldIntoDay(null, day, rows, updatedAt);
		});
}

function nextDay(day: string): string {
	return utcDay(Date.parse(`${day}T00:00:00Z`) + DAY_MS);
}

/**
 * Day files rebuilt from v1's price-change rows. A listing is present from the
 * day of its first row through the day of its last row, or through `exportDay`
 * when it was live then. Its price on a day is the lowest in effect at any time
 * that day; its other fields come from its latest row by the end of the day.
 * Only days strictly before `before` are returned.
 */
export function reconstructDays(
	changes: Listing[],
	liveIds: ReadonlySet<number>,
	exportDay: string,
	before: string,
	updatedAt: string
): DayFile[] {
	const rowsById = new Map<number, Listing[]>();
	for (const l of changes) {
		const rows = rowsById.get(l.id);
		if (rows) rows.push(l);
		else rowsById.set(l.id, [l]);
	}

	const perDay = new Map<string, Listing[]>();
	for (const [id, rows] of rowsById) {
		rows.sort((a, b) => a.seen.localeCompare(b.seen));
		const first = utcDay(rows[0].seen);
		const last = liveIds.has(id) ? exportDay : utcDay(rows[rows.length - 1].seen);
		// Days ascend and rows are sorted, so one pointer walks the rows once.
		const times = rows.map((r) => Date.parse(r.seen));
		let next = 0; // the first row not yet in effect
		for (let day = first; day <= last && day < before; day = nextDay(day)) {
			const start = Date.parse(`${day}T00:00:00Z`);
			const end = start + DAY_MS;
			while (next < rows.length && times[next] <= start) next++;
			// The latest row at or before the day's start sets the price in effect.
			let dayPrice = next > 0 ? rows[next - 1].price : Infinity;
			while (next < rows.length && times[next] < end) {
				dayPrice = Math.min(dayPrice, rows[next].price);
				next++;
			}
			if (next === 0) continue;
			const listings = perDay.get(day) ?? [];
			listings.push({ ...rows[next - 1], price: dayPrice });
			perDay.set(day, listings);
		}
	}

	return [...perDay]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([day, listings]) => ({
			version: DAY_FILE_VERSION,
			day,
			updated_at: updatedAt,
			listings,
			reconstructed: true
		}));
}

/**
 * Exact days with the reconstructed listings of the same day folded in: every
 * listing either source saw, at its lowest price, with the exact row's fields.
 * The daily export sampled every 15 minutes and missed servers that sold in
 * between; the price changes, written every 5 minutes, caught them. A merged
 * day is not marked reconstructed: nothing in it is guessed.
 */
export function mergeDays(exact: DayFile[], rebuilt: DayFile[], updatedAt: string): DayFile[] {
	const rebuiltOn = new Map(rebuilt.map((f) => [f.day, f]));
	return exact.map((f) => {
		const other = rebuiltOn.get(f.day);
		return other ? foldIntoDay(other, f.day, f.listings, updatedAt) : f;
	});
}

/* ------------------------------------------------------------ comparison */

interface DayStats {
	count: number;
	min: number;
	median: number;
}

export interface DayComparison {
	day: string;
	exact: DayStats;
	reconstructed: DayStats;
	/** reconstructed count / exact count. */
	count_ratio: number;
	/** |reconstructed min - exact min| / exact min. */
	min_error: number;
	/** |reconstructed median - exact median| / exact median. */
	median_error: number;
}

export interface ComparisonSummary {
	days: number;
	count_ratio_median: number;
	min_error_median: number;
	min_error_p90: number;
	median_error_median: number;
	median_error_p90: number;
}

export interface Comparison {
	rows: DayComparison[];
	/** Null when no day is in both sets. */
	summary: ComparisonSummary | null;
}

function dayStats(file: DayFile): DayStats {
	const prices = file.listings.map((l) => l.price);
	return { count: prices.length, min: Math.min(...prices), median: median(prices) };
}

/**
 * Reconstructed days against exact ones, on the days both have, leaving out
 * the first and last exact day (they may be partial).
 */
export function compare(exact: DayFile[], reconstructed: DayFile[]): Comparison {
	const byDay = new Map(reconstructed.map((f) => [f.day, f] as const));
	const sorted = [...exact].sort((a, b) => a.day.localeCompare(b.day));
	const first = sorted[0]?.day;
	const last = sorted.at(-1)?.day;

	const rows: DayComparison[] = [];
	for (const e of sorted) {
		if (e.day === first || e.day === last) continue;
		const r = byDay.get(e.day);
		if (!r || e.listings.length === 0 || r.listings.length === 0) continue;
		const ex = dayStats(e);
		const re = dayStats(r);
		rows.push({
			day: e.day,
			exact: ex,
			reconstructed: re,
			count_ratio: re.count / ex.count,
			min_error: Math.abs(re.min - ex.min) / ex.min,
			median_error: Math.abs(re.median - ex.median) / ex.median
		});
	}

	if (rows.length === 0) return { rows, summary: null };
	const minErrors = rows.map((r) => r.min_error);
	const medianErrors = rows.map((r) => r.median_error);
	return {
		rows,
		summary: {
			days: rows.length,
			count_ratio_median: median(rows.map((r) => r.count_ratio)),
			min_error_median: median(minErrors),
			min_error_p90: percentile(minErrors, 0.9),
			median_error_median: median(medianErrors),
			median_error_p90: percentile(medianErrors, 0.9)
		}
	};
}
