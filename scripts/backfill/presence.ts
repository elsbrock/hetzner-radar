/**
 * Which days a listing was in the auction, from v1's price-change rows.
 *
 * v1 wrote a row when a listing appeared, came back or changed its price, and
 * none when it left. A price only falls while a listing is there. So a run of
 * falling prices close together says it was listed from the first to the last;
 * after a long gap, or at a price no lower, it had left and come back. How long
 * it stayed after a run's last row is not recorded. It is estimated from the
 * days that were observed in full: the share of listings still there one day
 * after their last row, two days after, and so on. Those shares changed over
 * time, so each day takes them from the observed weeks before and after it.
 *
 * Pure: no file or process access.
 */

import {
	DAY_FILE_VERSION,
	type DayFile,
	foldIntoDay,
	utcDay
} from '../../packages/core/src/history';
import type { Listing } from '../../packages/core/src/listing';

const DAY_MS = 86_400_000;
/** Listed on over 80 % of the days between rows up to this many days apart, on few beyond. */
const MAX_GAP_DAYS = 4;
/** Nothing is assumed to stay longer than this after its last row. */
const MAX_STAY_DAYS = 45;
/** Observed days further apart than this belong to different periods. */
const PERIOD_GAP_DAYS = 7;
/** Shares are learned from observed days in parts of about this many. */
const PART_DAYS = 28;
/** Rows in a run beyond which more of them say nothing new about how long a listing stays. */
const MAX_ROWS = 4;
/** Where a price stands among those of the same two weeks: the cheapest tenth, up to half, up to 80 %, above. */
const PRICE_RANKS = [0.1, 0.5, 0.8];

/** Days as whole numbers since the epoch. */
const dayNumber = (at: string) => Math.floor(Date.parse(at) / DAY_MS);
const dayName = (n: number) => utcDay(n * DAY_MS);

/** Rows of one listing from when it appeared or came back, its price falling with each. */
interface Run {
	id: number;
	/** Ascending by time. */
	rows: Listing[];
	first: number;
	last: number;
	/** When the listing came back, if it did. */
	next: number | null;
}

/**
 * What tells how long a listing stays: its price among those of its time (the cheapest sell at
 * once), its vendor, its country and how often its price has moved.
 */
function kindsOf(runs: Run[]): (run: Run) => string {
	const pricesOn = new Map<number, number[]>();
	for (const run of runs) {
		const prices = pricesOn.get(run.last);
		const price = run.rows.at(-1)!.price;
		if (prices) prices.push(price);
		else pricesOn.set(run.last, [price]);
	}
	const limitsOn = new Map<number, number[]>();
	const limits = (day: number) => {
		let found = limitsOn.get(day);
		if (!found) {
			const near = Array.from({ length: 15 }, (_, i) => pricesOn.get(day - 7 + i) ?? []).flat();
			near.sort((a, b) => a - b);
			found = PRICE_RANKS.map((rank) => near[Math.floor(rank * near.length)]);
			limitsOn.set(day, found);
		}
		return found;
	};
	return (run) => {
		const l = run.rows.at(-1)!;
		const rank = limits(run.last).filter((limit) => l.price >= limit).length;
		return `${rank}|${l.cpu_vendor}|${l.location}|${Math.min(run.rows.length, MAX_ROWS)}`;
	};
}

function runsOf(changes: Listing[]): Run[] {
	const rowsById = new Map<number, Listing[]>();
	for (const l of changes) {
		const rows = rowsById.get(l.id);
		if (rows) rows.push(l);
		else rowsById.set(l.id, [l]);
	}
	const runs: Run[] = [];
	for (const [id, rows] of rowsById) {
		rows.sort((a, b) => a.seen.localeCompare(b.seen));
		let run: Run | null = null;
		for (const row of rows) {
			const day = dayNumber(row.seen);
			const falls = run !== null && row.price < run.rows.at(-1)!.price;
			if (run && falls && day - run.last <= MAX_GAP_DAYS) {
				run.rows.push(row);
				run.last = day;
			} else {
				if (run) run.next = day;
				run = { id, rows: [row], first: day, last: day, next: null };
				runs.push(run);
			}
		}
	}
	return runs;
}

/** Listings seen on the days that were observed in full, by day. */
type Observed = Map<number, Set<number>>;

function observedOn(days: DayFile[]): Observed {
	return new Map(
		days.map((f) => [dayNumber(f.day), new Set(f.listings.map((l) => l.id))] as const)
	);
}

/** The shares of some weeks of observed days, by kind and days since the last row, and their middle day. */
interface Part {
	day: number;
	shares: Map<string, number[]>;
}

/** Days that follow each other, in parts of about four weeks. */
export function partsOf<T>(days: T[]): T[][] {
	const n = Math.max(1, Math.round(days.length / PART_DAYS));
	const from = (i: number) => Math.floor((i * days.length) / n);
	return Array.from({ length: n }, (_, i) => days.slice(from(i), from(i + 1)));
}

/** One entry per part, in order; `observed` days further apart than a week are never in one. */
function learnParts(runs: Run[], observed: Observed, kindOf: (run: Run) => string): Part[] {
	const days = [...observed.keys()].sort((a, b) => a - b);
	const spans: number[][] = [];
	for (const day of days) {
		const span = spans.at(-1);
		if (span && day - span.at(-1)! <= PERIOD_GAP_DAYS) span.push(day);
		else spans.push([day]);
	}
	// v1 wrote nothing on some days: a listing without a row then may have changed all the same.
	const written = new Set(runs.flatMap((r) => r.rows.map((row) => dayNumber(row.seen))));

	const parts = spans.flatMap((span) => partsOf(span).map((part) => ({ part, end: span.at(-1)! })));
	return parts.map(({ part, end }) => {
		const tally = new Map<string, { there: number[]; of: number[] }>();
		for (const run of runs) {
			if (run.last < part[0] || run.last > part.at(-1)! || run.last >= end) continue;
			const kind = kindOf(run);
			let t = tally.get(kind);
			if (!t) tally.set(kind, (t = { there: [], of: [] }));
			for (let k = 1; k <= MAX_STAY_DAYS; k++) {
				const day = run.last + k;
				if (day > end || !written.has(day) || (run.next !== null && day >= run.next)) break;
				const seen = observed.get(day);
				if (!seen) continue;
				t.of[k] = (t.of[k] ?? 0) + 1;
				t.there[k] = (t.there[k] ?? 0) + (seen.has(run.id) ? 1 : 0);
			}
		}
		const shares = new Map<string, number[]>();
		for (const [kind, t] of tally) {
			// A listing that is gone stays gone, so a share never rises.
			const share = [1];
			for (let k = 1; k <= MAX_STAY_DAYS; k++)
				share[k] = Math.min(share[k - 1], t.of[k] ? t.there[k] / t.of[k] : 0);
			shares.set(kind, share);
		}
		return { day: part[part.length >> 1], shares };
	});
}

/** The share still listed `k` days after a run's last row, blended from the parts before and after that day. */
function shareAt(parts: Part[], day: number, kind: string, k: number): number {
	if (k > MAX_STAY_DAYS || parts.length === 0) return 0;
	const at = (p: Part) => p.shares.get(kind)?.[k] ?? 0;
	const after = parts.findIndex((p) => p.day >= day);
	if (after === -1) return at(parts.at(-1)!);
	if (after === 0) return at(parts[0]);
	const [a, b] = [parts[after - 1], parts[after]];
	const t = (day - a.day) / (b.day - a.day);
	return at(a) * (1 - t) + at(b) * t;
}

/** A fixed number in 0..1 per listing and day, so every run of the backfill decides alike. FNV-1a. */
function chance(id: number, day: number): number {
	let hash = 0x811c9dc5;
	for (const c of `${id}:${day}`) hash = Math.imul(hash ^ c.charCodeAt(0), 0x01000193);
	hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
	hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
	return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 32;
}

export interface RebuildInput {
	/** v1's price-change rows. */
	changes: Listing[];
	/** Days observed in full. They are not rebuilt; they say who stayed, and who had left. */
	observed: DayFile[];
	/** Listings known from days observed in part: seen then, but nobody missing is known to be gone. */
	glimpsed?: DayFile[];
	/** Listings still there when the rows were exported, and that day. */
	liveIds: ReadonlySet<number>;
	exportDay: string;
	/** Only days before this one are rebuilt. */
	before: string;
	updatedAt: string;
}

/**
 * Day files for the days that were not observed. A listing's price on a day is
 * the lowest in effect at any time that day; its other fields come from its
 * latest row by the end of the day.
 */
export function rebuildDays(input: RebuildInput): DayFile[] {
	const runs = runsOf(input.changes);
	const observed = observedOn(input.observed);
	const kindOf = kindsOf(runs);
	const parts = learnParts(runs, observed, kindOf);
	const exportDay = dayNumber(input.exportDay);
	const before = dayNumber(input.before);

	// Every day a listing was seen, in full or in part.
	const seenDays = new Map<number, number[]>();
	for (const file of [...input.observed, ...(input.glimpsed ?? [])]) {
		const day = dayNumber(file.day);
		for (const l of file.listings) {
			const days = seenDays.get(l.id);
			if (days) days.push(day);
			else seenDays.set(l.id, [day]);
		}
	}

	const perDay = new Map<number, Map<number, Listing>>();
	for (const run of runs) {
		// Seen without a newer row: it has been there since its last one.
		const end = run.next ?? Infinity;
		let until = run.last;
		for (const day of seenDays.get(run.id) ?? []) if (day < end && day > until) until = day;
		if (run.next === null && input.liveIds.has(run.id)) until = Math.max(until, exportDay);

		const kind = kindOf(run);
		const known = shareAt(parts, run.last, kind, until - run.last);
		const roll = chance(run.id, run.last);
		let next = 0; // the first row not yet in effect
		const times = run.rows.map((r) => Date.parse(r.seen));
		for (let day = run.first; day < before && day <= exportDay; day++) {
			if (day > run.last && day >= end) break;
			const isObserved = observed.has(day);
			if (day > until) {
				// Not seen on a day observed in full: it had left.
				if (isObserved || known === 0) break;
				if (roll >= shareAt(parts, run.last, kind, day - run.last) / known) break;
			}
			const start = day * DAY_MS;
			while (next < run.rows.length && times[next] <= start) next++;
			// The latest row at or before the day's start sets the price in effect.
			let price = next > 0 ? run.rows[next - 1].price : Infinity;
			while (next < run.rows.length && times[next] < start + DAY_MS)
				price = Math.min(price, run.rows[next++].price);
			if (isObserved) continue;
			let listings = perDay.get(day);
			if (!listings) perDay.set(day, (listings = new Map()));
			// It may have left and come back the same day.
			price = Math.min(price, listings.get(run.id)?.price ?? Infinity);
			listings.set(run.id, { ...run.rows[next - 1], price });
		}
	}

	return [...perDay]
		.sort(([a], [b]) => a - b)
		.map(([day, listings]) => ({
			version: DAY_FILE_VERSION,
			day: dayName(day),
			updated_at: input.updatedAt,
			listings: [...listings.values()],
			reconstructed: true
		}));
}

/**
 * Observed days with that day's own price changes folded in: every listing
 * either source saw, at its lowest price, with the observed row's fields. The
 * exports sampled the auction and missed servers that sold in between; the
 * price changes, written every 5 minutes, caught them. Nothing here is
 * guessed, so the day is not marked reconstructed.
 */
export function withChanges(observed: DayFile[], changes: Listing[], updatedAt: string): DayFile[] {
	const byDay = new Map<string, Listing[]>(observed.map((f) => [f.day, []]));
	for (const l of changes) byDay.get(utcDay(l.seen))?.push(l);
	return observed.map((f) => {
		const rows = byDay.get(f.day)!;
		if (rows.length === 0) return f;
		rows.sort((a, b) => a.seen.localeCompare(b.seen));
		const changed = foldIntoDay(null, f.day, rows, updatedAt);
		return foldIntoDay(changed, f.day, f.listings, updatedAt);
	});
}
