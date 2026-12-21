/**
 * Price history.
 *
 * The engine keeps one **day file** per UTC day in R2: every listing seen that
 * day, with the lowest price it had. Day files are the archive.
 *
 * From the last 90 of them it builds the **history**: one entry per listing
 * (its latest observation) plus one price point per listing per day it was
 * seen. The history is stored in KV and published as a dataset, so it is
 * encoded column by column to stay small and quick to parse.
 *
 * The **long history** covers every day file, one history of the same format
 * per calendar month (see "monthly history" below), so that nothing has to
 * hold all of it; a small record says which months are built.
 */

import { hasPrice, type Listing } from './listing';
import { applyView, NET_PRICE, type PriceView } from './pricing';

export const DAY_FILE_VERSION = 1;
export const HISTORY_VERSION = 1;
export const HISTORY_KEY = 'history:90d';
export const HISTORY_WINDOW_DAYS = 90;
export const HISTORY_META_VERSION = 1;

export function dayFileKey(day: string): string {
	return `history/days/${day}.json`;
}

/** The UTC calendar day of a timestamp, as YYYY-MM-DD. */
export function utcDay(at: Date | string | number): string {
	return new Date(at).toISOString().slice(0, 10);
}

/** The UTC day `n` days before `day`. */
export function daysBefore(day: string, n: number): string {
	const t = Date.parse(`${day}T00:00:00Z`) - n * 86_400_000;
	return utcDay(t);
}

export interface DayFile {
	version: typeof DAY_FILE_VERSION;
	day: string;
	updated_at: string;
	/** Latest observation of each listing that day, `price` lowered to the day's minimum. */
	listings: Listing[];
	/**
	 * Rebuilt by the backfill from v1's price-change rows instead of observed:
	 * how long a listing stayed after its last price change is an estimate.
	 */
	reconstructed?: true;
}

/** Leaves out listings without a price, which files from December 2026 can hold. */
export function parseDayFile(value: unknown): DayFile | null {
	if (!value || typeof value !== 'object') return null;
	const d = value as Partial<DayFile>;
	if (d.version !== DAY_FILE_VERSION || typeof d.day !== 'string' || !Array.isArray(d.listings))
		return null;
	return { ...(d as DayFile), listings: d.listings.filter(hasPrice) };
}

/** Adds one import's listings to a day file, keeping each listing's lowest price. */
export function foldIntoDay(
	existing: DayFile | null,
	day: string,
	listings: Listing[],
	now: string
): DayFile {
	const byId = new Map<number, Listing>();
	for (const l of existing?.listings ?? []) byId.set(l.id, l);
	for (const l of listings) {
		const prev = byId.get(l.id);
		byId.set(l.id, prev && prev.price < l.price ? { ...l, price: prev.price } : l);
	}
	return {
		version: DAY_FILE_VERSION,
		day,
		updated_at: now,
		listings: [...byId.values()]
	};
}

export interface History {
	generated_at: string;
	/** Ascending UTC days covered. */
	days: string[];
	/** One per listing id: its latest observation. */
	listings: Listing[];
	/** Parallel arrays, one entry per (listing, day): lowest net price that day. */
	points: { listing: number[]; day: number[]; price: number[] };
	/** All-time history: the last calendar day folded in, whether or not it had a day file. */
	through?: string;
	/** The last day that came from a reconstructed day file, if any is included. */
	reconstructed_through?: string;
	/** Every such day, ascending. Observed days can lie between them. */
	reconstructed_days?: string[];
}

export type HistoryState = 'available' | 'unavailable';

/** Builds the history from day files (any order); keeps the newest `windowDays`. */
export function buildHistory(
	dayFiles: DayFile[],
	generatedAt: string,
	windowDays: number = HISTORY_WINDOW_DAYS
): History {
	const files = [...dayFiles].sort((a, b) => a.day.localeCompare(b.day)).slice(-windowDays);
	const listings: Listing[] = [];
	const indexById = new Map<number, number>();
	const points = { listing: [] as number[], day: [] as number[], price: [] as number[] };

	const history: History = { generated_at: generatedAt, days: [], listings, points };
	appendDays(history, indexById, files);
	return history;
}

/** Appends day files, already sorted and all later than the history's last day. */
function appendDays(history: History, indexById: Map<number, number>, files: DayFile[]): void {
	const { listings, points } = history;
	for (const file of files) {
		const dayIndex = history.days.length;
		history.days.push(file.day);
		if (file.reconstructed) {
			history.reconstructed_through = file.day;
			history.reconstructed_days = [...(history.reconstructed_days ?? []), file.day];
		}
		for (const l of file.listings) {
			let i = indexById.get(l.id);
			if (i === undefined) {
				i = listings.length;
				indexById.set(l.id, i);
				listings.push(l);
			} else {
				listings[i] = l; // later days carry the newer observation
			}
			points.listing.push(i);
			points.day.push(dayIndex);
			points.price.push(l.price);
		}
	}
}

/**
 * Keeps the days `keep` accepts (a prefix or a suffix of the sorted days) and
 * drops listings left without a point.
 */
function keepDays(history: History, keep: (day: string) => boolean): History {
	const dayMap = new Map<number, number>();
	const days: string[] = [];
	history.days.forEach((day, i) => {
		if (keep(day)) {
			dayMap.set(i, days.length);
			days.push(day);
		}
	});
	const listingMap = new Map<number, number>();
	const listings: Listing[] = [];
	const points = { listing: [] as number[], day: [] as number[], price: [] as number[] };
	const { listing, day, price } = history.points;
	for (let i = 0; i < listing.length; i++) {
		const d = dayMap.get(day[i]);
		if (d === undefined) continue;
		let l = listingMap.get(listing[i]);
		if (l === undefined) {
			l = listings.length;
			listingMap.set(listing[i], l);
			listings.push(history.listings[listing[i]]);
		}
		points.listing.push(l);
		points.day.push(d);
		points.price.push(price[i]);
	}
	const reconstructed = history.reconstructed_days?.filter(keep) ?? [];
	return {
		generated_at: history.generated_at,
		days,
		listings,
		points,
		...(history.through !== undefined && { through: history.through }),
		...(reconstructed.length > 0 && {
			reconstructed_through: reconstructed.at(-1),
			reconstructed_days: reconstructed
		})
	};
}

/**
 * Folds day files into a history without reading older ones again.
 * Days from the earliest file on are replaced (today's file grows all day);
 * `through` records the last calendar day looked at, so days without a file
 * are not looked at again.
 */
export function extendHistory(
	previous: History | null,
	dayFiles: DayFile[],
	through: string,
	generatedAt: string
): History {
	const files = [...dayFiles].sort((a, b) => a.day.localeCompare(b.day));
	const base: History =
		previous && files.length > 0
			? keepDays(previous, (day) => day < files[0].day)
			: (previous ?? {
					generated_at: generatedAt,
					days: [],
					listings: [],
					points: { listing: [], day: [], price: [] }
				});
	const history: History = {
		...base,
		generated_at: generatedAt,
		listings: [...base.listings],
		days: [...base.days],
		points: {
			listing: [...base.points.listing],
			day: [...base.points.day],
			price: [...base.points.price]
		},
		through
	};
	const indexById = new Map(history.listings.map((l, i) => [l.id, i] as const));
	appendDays(history, indexById, files);
	return history;
}

/** The days from `fromDay` on, with only the listings seen on them. */
export function sliceHistory(history: History, fromDay: string): History {
	return keepDays(history, (day) => day >= fromDay);
}

/* ------------------------------------------------------------ ranges */

export const HISTORY_RANGES = ['90d', '1y', 'all'] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];

export function parseHistoryRange(value: string | null | undefined): HistoryRange {
	return HISTORY_RANGES.find((r) => r === value) ?? '90d';
}

/** How far a history reaches, small enough to read on every request. */
export interface HistoryMeta {
	version: typeof HISTORY_META_VERSION;
	generated_at: string;
	first_day: string | null;
	last_day: string | null;
	/** Days with data. */
	days: number;
	reconstructed_through?: string;
}

export function historyMeta(history: History): HistoryMeta {
	return {
		version: HISTORY_META_VERSION,
		generated_at: history.generated_at,
		first_day: history.days[0] ?? null,
		last_day: history.days.at(-1) ?? null,
		days: history.days.length,
		...(history.reconstructed_through && { reconstructed_through: history.reconstructed_through })
	};
}

export function parseHistoryMeta(value: unknown): HistoryMeta | null {
	if (!value || typeof value !== 'object') return null;
	const m = value as Partial<HistoryMeta>;
	if (m.version !== HISTORY_META_VERSION || typeof m.days !== 'number') return null;
	return m as HistoryMeta;
}

/**
 * The ranges worth offering: only 90 days until the long history reaches
 * past them, and "1 year" only once there is more than a year.
 */
export function availableRanges(meta: HistoryMeta | null): HistoryRange[] {
	if (!meta?.first_day || !meta.last_day) return ['90d'];
	if (meta.first_day > daysBefore(meta.last_day, HISTORY_WINDOW_DAYS)) return ['90d'];
	if (meta.first_day > daysBefore(meta.last_day, 365)) return ['90d', 'all'];
	return ['90d', '1y', 'all'];
}

/** The first day a range shows, counting back from the history's last day; null for all of it. */
export function rangeStart(range: HistoryRange, lastDay: string): string | null {
	if (range === '90d') return daysBefore(lastDay, HISTORY_WINDOW_DAYS - 1);
	if (range === '1y') return daysBefore(lastDay, 364);
	return null;
}

/* ------------------------------------------------------------ encoding */

type Column = { values: unknown[] } | { dict: unknown[]; index: number[] };

export interface EncodedHistory {
	version: typeof HISTORY_VERSION;
	generated_at: string;
	days: string[];
	listing_count: number;
	/** One column per Listing field; repeated values are dictionary-encoded. */
	listings: Record<string, Column>;
	points: History['points'];
	through?: string;
	reconstructed_through?: string;
	reconstructed_days?: string[];
}

function encodeColumn(values: unknown[]): Column {
	if (values.every((v) => typeof v === 'number')) return { values };
	const dict: unknown[] = [];
	const seen = new Map<string, number>();
	const index: number[] = [];
	for (const v of values) {
		const key = JSON.stringify(v);
		let i = seen.get(key);
		if (i === undefined) {
			i = dict.length;
			dict.push(v);
			seen.set(key, i);
		}
		index.push(i);
	}
	return { dict, index };
}

function decodeColumn(column: Column): unknown[] {
	if ('values' in column) return column.values;
	return column.index.map((i) => column.dict[i]);
}

export function encodeHistory(history: History): EncodedHistory {
	const fields = new Set<string>();
	for (const l of history.listings) for (const k of Object.keys(l)) fields.add(k);
	const listings: Record<string, Column> = {};
	for (const field of fields) {
		listings[field] = encodeColumn(
			history.listings.map((l) => (l as unknown as Record<string, unknown>)[field] ?? null)
		);
	}
	return {
		version: HISTORY_VERSION,
		generated_at: history.generated_at,
		days: history.days,
		listing_count: history.listings.length,
		listings,
		points: history.points,
		...(history.through !== undefined && { through: history.through }),
		...(history.reconstructed_through !== undefined && {
			reconstructed_through: history.reconstructed_through
		}),
		...(history.reconstructed_days && { reconstructed_days: history.reconstructed_days })
	};
}

/** Decodes a stored history; returns null for anything this version cannot read. */
export function decodeHistory(value: unknown): History | null {
	if (!value || typeof value !== 'object') return null;
	const e = value as Partial<EncodedHistory>;
	if (
		e.version !== HISTORY_VERSION ||
		!Array.isArray(e.days) ||
		!e.listings ||
		!e.points ||
		typeof e.listing_count !== 'number'
	)
		return null;

	const columns = Object.entries(e.listings).map(
		([field, column]) => [field, decodeColumn(column)] as const
	);
	// Each listing is a copy of one template with every field. Built from {} by
	// assigning thirty-odd computed keys, V8 turns an object into a dictionary:
	// about 1.6 KB a listing against 300 bytes, which a month of them notices.
	const template: Record<string, unknown> = JSON.parse(
		JSON.stringify(Object.fromEntries(columns.map(([field]) => [field, null])))
	);
	const listings: Listing[] = [];
	for (let i = 0; i < e.listing_count; i++) {
		const l = { ...template };
		for (const [field, values] of columns) l[field] = values[i];
		listings.push(l as unknown as Listing);
	}
	return {
		generated_at: e.generated_at ?? '',
		days: e.days,
		listings,
		points: e.points,
		...(typeof e.through === 'string' && { through: e.through }),
		...(typeof e.reconstructed_through === 'string' && {
			reconstructed_through: e.reconstructed_through
		}),
		...(Array.isArray(e.reconstructed_days) && { reconstructed_days: e.reconstructed_days })
	};
}

/* ------------------------------------------------------------ queries */

export interface DailyPrice {
	day: string;
	/** Listings matching that day. */
	count: number;
	min: number;
	median: number;
}

function median(sorted: number[]): number {
	const mid = sorted.length >> 1;
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Per day, the lowest and median price among listings that `include` accepts.
 * Days with no matching listing are omitted — a gap, not a zero.
 */
export function dailyPrices(
	history: History,
	include: (listing: Listing) => boolean,
	view: PriceView = NET_PRICE
): DailyPrice[] {
	const accepted = history.listings.map(include);
	const perDay: number[][] = history.days.map(() => []);
	const { listing, day, price } = history.points;
	for (let i = 0; i < listing.length; i++) {
		const l = listing[i];
		if (!accepted[l]) continue;
		perDay[day[i]].push(applyView(price[i], history.listings[l].ipv4_price, view));
	}
	const out: DailyPrice[] = [];
	perDay.forEach((prices, i) => {
		if (prices.length === 0) return;
		prices.sort((a, b) => a - b);
		out.push({
			day: history.days[i],
			count: prices.length,
			min: prices[0],
			median: median(prices)
		});
	});
	return out;
}

/** One listing's lowest price per day it was seen. */
export function listingPrices(
	history: History,
	id: number,
	view: PriceView = NET_PRICE
): { day: string; price: number }[] {
	const index = history.listings.findIndex((l) => l.id === id);
	if (index < 0) return [];
	const ipv4 = history.listings[index].ipv4_price;
	const out: { day: string; price: number }[] = [];
	const { listing, day, price } = history.points;
	for (let i = 0; i < listing.length; i++) {
		if (listing[i] === index)
			out.push({ day: history.days[day[i]], price: applyView(price[i], ipv4, view) });
	}
	return out;
}

/* ------------------------------------------------------------ monthly history */

/*
 * The long history, one KV value per calendar month, so that nothing ever has
 * to hold all of it: the engine builds one month per import, and a reader
 * aggregates a long range a month at a time. A month is a plain History built
 * from that month's day files.
 */

export const HISTORY_MONTHS_KEY = 'history:months';
/** 2: months say which of their days are reconstructed. A record of another version starts them over. */
export const HISTORY_MONTHS_VERSION = 2;

/** KV key of one month's history; `month` is YYYY-MM. */
export function historyMonthKey(month: string): string {
	return `history:month:${month}`;
}

export interface MonthEntry extends HistoryMeta {
	/** When the month was built: a month built after its last day is final. */
	built_at: string;
}

/** Which months are built, small enough to read on every request. */
export interface HistoryMonths {
	version: typeof HISTORY_MONTHS_VERSION;
	/** The archive's first day when the months were begun; an earlier one starts them over. */
	first_day: string;
	/** Keyed by YYYY-MM. */
	months: Record<string, MonthEntry>;
}

export function parseHistoryMonths(value: unknown): HistoryMonths | null {
	if (!value || typeof value !== 'object') return null;
	const m = value as Partial<HistoryMonths>;
	if (
		m.version !== HISTORY_MONTHS_VERSION ||
		typeof m.first_day !== 'string' ||
		!m.months ||
		typeof m.months !== 'object'
	)
		return null;
	return m as HistoryMonths;
}

/** YYYY-MM of a day. */
export function monthOf(day: string): string {
	return day.slice(0, 7);
}

/** The first and last day of a month. */
export function monthDays(month: string): { first: string; last: string } {
	const [y, m] = month.split('-').map(Number);
	return { first: `${month}-01`, last: utcDay(Date.UTC(y, m, 0)) };
}

/** Months from `firstDay`'s through `lastDay`'s, ascending. */
export function monthsBetween(firstDay: string, lastDay: string): string[] {
	const months: string[] = [];
	const end = monthOf(lastDay);
	for (
		let month = monthOf(firstDay);
		month <= end;
		month = monthOf(daysBefore(monthDays(month).last, -1))
	) {
		months.push(month);
	}
	return months;
}

/**
 * The month to build next, or null when none is due: the oldest month that
 * is missing or was built before it ended, then the current month when it is
 * missing or `refresh` (an hourly rebuild) asks for it. Starts over when there
 * is no record yet or the archive now begins earlier (a backfill).
 */
export function nextMonth(
	record: HistoryMonths | null,
	firstArchived: string,
	today: string,
	refresh: boolean
): { month: string | null; record: HistoryMonths } {
	const current: HistoryMonths =
		!record || firstArchived < record.first_day
			? { version: HISTORY_MONTHS_VERSION, first_day: firstArchived, months: {} }
			: record;
	const thisMonth = monthOf(today);
	for (const month of monthsBetween(current.first_day, today)) {
		const entry = current.months[month];
		if (month === thisMonth) return { month: !entry || refresh ? month : null, record: current };
		if (!entry || utcDay(entry.built_at) <= monthDays(month).last)
			return { month, record: current };
	}
	return { month: null, record: current };
}

/**
 * How far the long history reaches, as one meta, or null while it is not
 * ready: its months must run without a gap from the first to one that reaches
 * within two days of today, so months still being built (or rebuilt after a
 * backfill) are not offered. `generated_at` is the newest build.
 */
export function monthsMeta(record: HistoryMonths | null, today: string): HistoryMeta | null {
	const built = Object.keys(record?.months ?? {}).sort();
	if (!record || built.length === 0) return null;
	const expected = monthsBetween(record.first_day, `${built.at(-1)}-01`);
	if (expected.length !== built.length || expected.some((m, i) => m !== built[i])) return null;
	const entries = built.map((m) => record.months[m]);
	const lastDay = entries.at(-1)!.last_day;
	if (!lastDay || lastDay < daysBefore(today, 2)) return null;

	let generatedAt = '';
	let reconstructed: string | undefined;
	let days = 0;
	for (const e of entries) {
		if (e.built_at > generatedAt) generatedAt = e.built_at;
		if (e.reconstructed_through && (!reconstructed || e.reconstructed_through > reconstructed)) {
			reconstructed = e.reconstructed_through;
		}
		days += e.days;
	}
	return {
		version: HISTORY_META_VERSION,
		generated_at: generatedAt,
		first_day: entries.find((e) => e.first_day)?.first_day ?? null,
		last_day: lastDay,
		days,
		...(reconstructed && { reconstructed_through: reconstructed })
	};
}
