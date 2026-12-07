/** Maps a value from a domain onto a pixel range. */
export function linear(domain: [number, number], range: [number, number]) {
	const [d0, d1] = domain;
	const [r0, r1] = range;
	const span = d1 - d0 || 1;
	return (v: number) => r0 + ((v - d0) / span) * (r1 - r0);
}

/** A step of 1, 2, 2.5 or 5 × 10^n that splits `span` into about `count` parts. */
function niceStep(span: number, count: number): number {
	const raw = span / Math.max(1, count);
	const power = 10 ** Math.floor(Math.log10(raw));
	const fraction = raw / power;
	const nice =
		fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
	return nice * power;
}

/**
 * Round tick values covering [min, max], about `count` of them. The first and
 * last tick enclose the data, so they double as the axis domain.
 */
export function niceTicks(min: number, max: number, count = 5): number[] {
	if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
	if (min === max) {
		const pad = Math.abs(min) * 0.1 || 1;
		min -= pad;
		max += pad;
	}
	const step = niceStep(max - min, count);
	const start = Math.floor(min / step) * step;
	const end = Math.ceil(max / step) * step;
	const ticks: number[] = [];
	for (let v = start; v <= end + step / 2; v += step) {
		ticks.push(Number(v.toFixed(10)));
	}
	return ticks;
}

/**
 * Nice ticks whose labels all differ once formatted: up to `count` of them,
 * fewer and coarser when the format would print two alike (€0.27, €0.27).
 */
export function labelledTicks(
	min: number,
	max: number,
	format: (v: number) => string,
	count = 4
): number[] {
	let ticks = niceTicks(min, max, count);
	for (let c = count - 1; c >= 1; c--) {
		if (new Set(ticks.map(format)).size === ticks.length) break;
		ticks = niceTicks(min, max, c);
	}
	return ticks;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TIME_STEPS = [HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 28 * DAY];
const MONTH_STEPS = [1, 2, 3, 6, 12];
const AVERAGE_MONTH = 30.44 * DAY;

/**
 * Tick timestamps (epoch ms) inside [min, max], at most `maxCount`, aligned to
 * whole UTC hours or days so labels read as round times. Spans too long for
 * four-week steps get ticks on the first of every 1, 2, 3, 6 or 12 months.
 */
export function timeTicks(min: number, max: number, maxCount = 6): number[] {
	if (!(max > min)) return [min];
	if ((max - min) / (28 * DAY) > maxCount) return monthTicks(min, max, maxCount);
	const step =
		TIME_STEPS.find((s) => (max - min) / s <= maxCount) ??
		Math.ceil((max - min) / maxCount / DAY) * DAY;
	const first = Math.ceil(min / step) * step;
	const ticks: number[] = [];
	for (let t = first; t <= max; t += step) ticks.push(t);
	return ticks;
}

function monthTicks(min: number, max: number, maxCount: number): number[] {
	const from = new Date(min);
	const year = from.getUTCFullYear();
	const first = from.getUTCMonth() + (Date.UTC(year, from.getUTCMonth(), 1) < min ? 1 : 0);
	const ticksEvery = (months: number) => {
		const ticks: number[] = [];
		// Aligned to the calendar: January, April, July and October for quarters.
		for (let m = Math.ceil(first / months) * months; Date.UTC(year, m, 1) <= max; m += months) {
			ticks.push(Date.UTC(year, m, 1));
		}
		return ticks;
	};
	for (const months of MONTH_STEPS) {
		const ticks = ticksEvery(months);
		if (ticks.length <= maxCount) return ticks;
	}
	return ticksEvery(12 * Math.ceil((max - min) / (12 * AVERAGE_MONTH) / maxCount));
}

/**
 * True when every tick falls on the first of a month, so a month label names
 * each one: day steps of 28 can start on the 1st but drift off it.
 */
export function areMonthTicks(ticks: number[]): boolean {
	return (
		ticks.length > 1 &&
		ticks.every((t) => t % DAY === 0 && new Date(t).getUTCDate() === 1) &&
		ticks[1] - ticks[0] >= 28 * DAY
	);
}

/** Index of the value in a sorted array closest to `target`. */
export function nearestIndex(sorted: number[], target: number): number {
	if (sorted.length === 0) return -1;
	let lo = 0;
	let hi = sorted.length - 1;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (sorted[mid] < target) lo = mid;
		else hi = mid;
	}
	return Math.abs(sorted[lo] - target) <= Math.abs(sorted[hi] - target) ? lo : hi;
}

/** "1,284" under 10,000, "12.9K" / "4.2M" above; one style per axis is the caller's job. */
export function compactNumber(v: number): string {
	const abs = Math.abs(v);
	if (abs < 10_000) return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
	return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(
		v
	);
}

/** Maps a positive value onto a pixel range by its logarithm. */
export function logScale(domain: [number, number], range: [number, number]) {
	const l0 = Math.log(domain[0]);
	const span = Math.log(domain[1]) - l0 || 1;
	const [r0, r1] = range;
	return (v: number) => r0 + ((Math.log(v) - l0) / span) * (r1 - r0);
}

const LOG_STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8];

/**
 * Round values inside [min, max] for a log axis (…, 40, 60, 80, 100, 150, 200,
 * …), at most `maxCount`: every nth is kept when they would not fit.
 */
export function logTicks(min: number, max: number, maxCount = 6): number[] {
	if (!(min > 0) || !(max >= min)) return [];
	const ticks: number[] = [];
	for (let power = 10 ** Math.floor(Math.log10(min)); power <= max; power *= 10) {
		for (const step of LOG_STEPS) {
			const v = Number((step * power).toPrecision(6));
			if (v >= min && v <= max) ticks.push(v);
		}
	}
	const stride = Math.ceil(ticks.length / Math.max(1, maxCount));
	return ticks.filter((_, i) => i % stride === 0);
}
