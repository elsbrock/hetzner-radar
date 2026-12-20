/**
 * What a cloud type's stock in one location did over a stretch of time: how
 * much of it in stock, how often it came back, how long it stayed, and when it
 * tends to come back. Worked out from the history the cloud page's sidebar
 * already reads.
 *
 * Every figure says what happened, never what will. One that rests on too few
 * cases is left out, not guessed.
 */
import type { AvailabilityDataPoint } from '@server-radar/core';
import { toDate } from './format';

/** Complete stays or waits needed before a usual length is given. */
const MIN_CASES = 3;
/** Returns needed before saying when it tends to come back. */
const MIN_RETURNS_FOR_PATTERN = 20;
/** A pattern must hold on this many different days, or weekends, not one busy stretch. */
const MIN_DAYS_FOR_HOURS = 5;
const MIN_WEEKENDS = 3;
/** Hours in the block said to be the busiest. */
const BLOCK_HOURS = 4;
/** How much more than an even share the busiest block, or the weekends, must hold. */
const HOURS_FACTOR = 2;
const WEEKEND_FACTOR = 1.5;
const HOUR_MS = 3_600_000;

export interface StockSummary {
	/** From the start of the record, or of the window when the record reaches further. */
	from: number;
	to: number;
	/** Share of the time in stock, 0 to 1. */
	share: number;
	/** Times it came back in stock. */
	returns: number;
	/** The median stay in stock, when there were enough. */
	stayMs: number | null;
	/** The median wait between stays, when there were enough, and the longest. */
	waitMs: number | null;
	longestWaitMs: number | null;
	/** In stock at the end. */
	inStock: boolean;
	/** When it was last in stock, if it was and is not now. */
	lastInStock: number | null;
	/** The hours of the reader's clock it came back in most, when clearly so. */
	hours: { from: number; to: number } | null;
	/** It came back more at weekends, clearly so. */
	weekends: boolean;
}

export interface Clock {
	/** 0 to 23. */
	hour(t: number): number;
	/** 0 is Sunday. */
	day(t: number): number;
	/** The calendar day, as anything that tells days apart. */
	date(t: number): string;
}

/** The reader's own clock. */
export const localClock: Clock = {
	hour: (t) => new Date(t).getHours(),
	day: (t) => new Date(t).getDay(),
	date: (t) => new Date(t).toDateString()
};

function median(values: number[]): number {
	const s = values.toSorted((a, b) => a - b);
	const mid = s.length >> 1;
	return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * The summary for one type in one location, from its history between `start`
 * and `end` (seed first, then its changes). A pair with nothing recorded did
 * not change in that time: `current`, its state now, then stands for all of
 * it. Null when there is neither.
 */
export function stockSummary(
	points: AvailabilityDataPoint[],
	start: number,
	end: number,
	current: boolean | null = null,
	clock: Clock = localClock
): StockSummary | null {
	const up = (p: AvailabilityDataPoint) => p.available || (p.availabilityRate ?? 0) > 0;
	const seed = points.find((p) => p.seed);
	const changes = points
		.filter((p) => !p.seed)
		.map((p) => ({ t: Math.min(Math.max(toDate(p.timestamp).getTime(), start), end), up: up(p) }))
		.sort((a, b) => a.t - b.t);
	const initial = seed ? up(seed) : changes.length ? changes[0].up : current;
	if (initial === null) return null;

	// With a seed, or nothing recorded, the window's start; otherwise the first change: before
	// it, nothing is known.
	let state = initial;
	let since = seed || changes.length === 0 ? start : changes[0].t;
	const from = since;
	let inStock = 0;
	const stays: number[] = [];
	const waits: number[] = [];
	const returnsAt: number[] = seed || !changes.length || !changes[0].up ? [] : [changes[0].t];
	let lastDown: number | null = null;
	// A stay or wait is complete when both its ends are changes, not the window's edges.
	let sinceChange = !seed && changes.length > 0;

	for (const change of seed ? changes : changes.slice(1)) {
		if (change.up === state) continue;
		if (state) inStock += change.t - since;
		if (sinceChange) (state ? stays : waits).push(change.t - since);
		if (change.up) returnsAt.push(change.t);
		else lastDown = change.t;
		state = change.up;
		since = change.t;
		sinceChange = true;
	}
	if (state) inStock += end - since;

	const span = end - from;
	return {
		from,
		to: end,
		share: span > 0 ? inStock / span : state ? 1 : 0,
		returns: returnsAt.length,
		stayMs: stays.length >= MIN_CASES ? median(stays) : null,
		waitMs: waits.length >= MIN_CASES ? median(waits) : null,
		longestWaitMs: waits.length >= MIN_CASES ? Math.max(...waits) : null,
		inStock: state,
		lastInStock: state ? null : lastDown,
		hours: busiestHours(returnsAt, clock),
		weekends: moreAtWeekends(returnsAt, from, end, clock)
	};
}

function busiestHours(returnsAt: number[], clock: Clock): StockSummary['hours'] {
	if (returnsAt.length < MIN_RETURNS_FOR_PATTERN) return null;
	const byHour = Array.from<number>({ length: 24 }).fill(0);
	for (const t of returnsAt) byHour[clock.hour(t)]++;
	let best = 0;
	let bestCount = -1;
	for (let h = 0; h < 24; h++) {
		let count = 0;
		for (let i = 0; i < BLOCK_HOURS; i++) count += byHour[(h + i) % 24];
		if (count > bestCount) [best, bestCount] = [h, count];
	}
	const inBlock = returnsAt.filter((t) => (clock.hour(t) - best + 24) % 24 < BLOCK_HOURS);
	const days = new Set(inBlock.map((t) => clock.date(t))).size;
	const even = BLOCK_HOURS / 24;
	return bestCount / returnsAt.length >= even * HOURS_FACTOR && days >= MIN_DAYS_FOR_HOURS
		? { from: best, to: (best + BLOCK_HOURS) % 24 }
		: null;
}

function moreAtWeekends(returnsAt: number[], from: number, to: number, clock: Clock): boolean {
	if (returnsAt.length < MIN_RETURNS_FOR_PATTERN) return false;
	const weekend = (t: number) => {
		const day = clock.day(t);
		return day === 0 || day === 6;
	};
	// The weekends' share of the time, hour by hour, is what an even spread would give them.
	let hours = 0;
	let weekendHours = 0;
	for (let t = from; t < to; t += HOUR_MS) {
		hours++;
		if (weekend(t)) weekendHours++;
	}
	if (weekendHours === 0 || weekendHours === hours) return false;
	const atWeekends = returnsAt.filter(weekend);
	// A weekend by its Saturday.
	const weekends = new Set(
		atWeekends.map((t) => clock.date(clock.day(t) === 0 ? t - 24 * HOUR_MS : t))
	).size;
	const share = atWeekends.length / returnsAt.length;
	return share >= (weekendHours / hours) * WEEKEND_FACTOR && weekends >= MIN_WEEKENDS;
}

/** "25 min", "2.5 h", "3 days". */
export function formatSpan(ms: number): string {
	const minutes = Math.round(ms / 60_000);
	if (minutes < 90) return `${Math.max(1, minutes)} min`;
	const hours = ms / HOUR_MS;
	if (hours < 10) return `${Math.round(hours * 2) / 2} h`;
	if (hours < 48) return `${Math.round(hours)} h`;
	return `${Math.round(hours / 24)} days`;
}

/** How often it came back, as a reader pictures it: "about 7 a day", "about 3 a week", "twice". */
export function formatReturns(returns: number, days: number): string {
	const perDay = returns / Math.max(1, days);
	if (perDay >= 1.5) return `about ${Math.round(perDay)} a day`;
	if (perDay >= 0.75) return 'about once a day';
	const perWeek = perDay * 7;
	if (perWeek >= 1.5 && days >= 14) return `about ${Math.round(perWeek)} a week`;
	if (returns === 1) return 'once';
	if (returns === 2) return 'twice';
	return `${returns} times`;
}
