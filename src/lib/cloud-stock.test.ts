import { describe, expect, it } from 'vitest';
import type { AvailabilityDataPoint } from '@server-radar/core';
import { formatReturns, formatSpan, stockSummary, type Clock } from './cloud-stock';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** A Monday, midnight UTC. */
const START = Date.UTC(2026, 10, 23);
const utc: Clock = {
	hour: (t) => new Date(t).getUTCHours(),
	day: (t) => new Date(t).getUTCDay(),
	date: (t) => new Date(t).toISOString().slice(0, 10)
};

function point(at: number, available: boolean, seed = false): AvailabilityDataPoint {
	return {
		// Analytics Engine writes zone-less UTC.
		timestamp: new Date(at).toISOString().slice(0, 19).replace('T', ' '),
		serverTypeId: 1,
		locationId: 1,
		serverTypeName: 'cx23',
		locationName: 'fsn1',
		available,
		availabilityRate: available ? 1 : 0,
		...(seed ? { seed: true } : {})
	};
}

/** Out of stock at the start, then in stock for `stay` from each of `at`. */
function returns(at: number[], stay: number): AvailabilityDataPoint[] {
	return [
		point(START, false, true),
		...at.flatMap((t) => [point(START + t, true), point(START + t + stay, false)])
	];
}

describe('stockSummary', () => {
	it('says how much of the time it was in stock, how often it came back and for how long', () => {
		const at = [1, 5, 9, 13].map((h) => h * HOUR);
		const s = stockSummary(returns(at, 30 * MIN), START, START + DAY, null, utc)!;
		expect(s.share).toBeCloseTo((4 * 30) / (24 * 60), 5);
		expect(s.returns).toBe(4);
		expect(s.stayMs).toBe(30 * MIN);
		expect(s.waitMs).toBe(4 * HOUR - 30 * MIN);
		expect(s.longestWaitMs).toBe(4 * HOUR - 30 * MIN);
		expect(s.from).toBe(START);
		expect(s.inStock).toBe(false);
		expect(s.lastInStock).toBe(START + 13 * HOUR + 30 * MIN);
	});

	it('keeps the longest wait beside the usual one', () => {
		const at = [1, 3, 5, 7, 60].map((h) => h * HOUR);
		const s = stockSummary(returns(at, 30 * MIN), START, START + 3 * DAY, null, utc)!;
		expect(s.waitMs).toBe(2 * HOUR - 30 * MIN);
		expect(s.longestWaitMs).toBe(53 * HOUR - 30 * MIN);
	});

	it('says nothing of when it was last in stock while it is', () => {
		const points = [point(START, false, true), point(START + HOUR, true)];
		const s = stockSummary(points, START, START + DAY, null, utc)!;
		expect(s.inStock).toBe(true);
		expect(s.lastInStock).toBeNull();
	});

	it('takes a pair with nothing recorded to have been as it is now all along', () => {
		const end = START + 30 * DAY;
		expect(stockSummary([], START, end, true, utc)).toMatchObject({
			share: 1,
			returns: 0,
			from: START
		});
		expect(stockSummary([], START, end, false, utc)).toMatchObject({ share: 0, lastInStock: null });
		expect(stockSummary([], START, end, null, utc)).toBeNull();
	});

	it('gives no usual stay or wait on fewer than three', () => {
		const s = stockSummary(returns([HOUR, 5 * HOUR], 30 * MIN), START, START + DAY, null, utc)!;
		expect(s.returns).toBe(2);
		expect(s.stayMs).toBeNull();
		expect(s.waitMs).toBeNull();
	});

	it('does not count a stay cut by the window as a whole one', () => {
		const points = [
			point(START, true, true),
			point(START + 2 * HOUR, false),
			point(START + 3 * HOUR, true)
		];
		const s = stockSummary(points, START, START + 4 * HOUR, null, utc)!;
		expect(s.share).toBeCloseTo(3 / 4, 5);
		expect(s.returns).toBe(1);
		expect(s.stayMs).toBeNull();
	});

	it('knows a type that was in stock, or out of it, all along', () => {
		const end = START + 30 * DAY;
		expect(stockSummary([point(START, true, true)], START, end, null, utc)).toMatchObject({
			share: 1,
			returns: 0
		});
		expect(stockSummary([point(START, false, true)], START, end, null, utc)).toMatchObject({
			share: 0,
			returns: 0
		});
		expect(stockSummary([], START, end, null, utc)).toBeNull();
	});

	it('starts with the first change when there is no record of before', () => {
		const points = [point(START + 10 * DAY, true), point(START + 10 * DAY + HOUR, false)];
		const s = stockSummary(points, START, START + 11 * DAY, null, utc)!;
		expect(s.from).toBe(START + 10 * DAY);
		expect(s.share).toBeCloseTo(1 / 24, 5);
		expect(s.returns).toBe(1);
	});

	it('ignores a repeated state', () => {
		const points = [
			point(START, false, true),
			point(START + HOUR, false),
			point(START + 2 * HOUR, true)
		];
		const s = stockSummary(points, START, START + 4 * HOUR, null, utc)!;
		expect(s.returns).toBe(1);
		expect(s.share).toBeCloseTo(1 / 2, 5);
	});

	it('names the hours it comes back in, only when clearly so', () => {
		// Thirty days, back at 23:00 on most and at noon on some.
		const nights = Array.from({ length: 30 }, (_, d) => d * DAY + (d % 4 ? 23 : 12) * HOUR);
		const s = stockSummary(returns(nights, 20 * MIN), START, START + 30 * DAY, null, utc)!;
		expect(s.hours).toEqual({ from: 20, to: 0 });
		// Every hour of the day alike.
		const even = Array.from({ length: 48 }, (_, i) => i * 15 * HOUR);
		expect(
			stockSummary(returns(even, 20 * MIN), START, START + 30 * DAY, null, utc)!.hours
		).toBeNull();
		// One busy night is not a pattern.
		const oneNight = Array.from({ length: 24 }, (_, i) => 23 * HOUR + i * 2 * MIN);
		expect(
			stockSummary(returns(oneNight, MIN), START, START + 30 * DAY, null, utc)!.hours
		).toBeNull();
		// Too few to tell.
		const few = nights.slice(0, 19);
		expect(
			stockSummary(returns(few, 20 * MIN), START, START + 30 * DAY, null, utc)!.hours
		).toBeNull();
	});

	it('says it comes back more at weekends, only when clearly so', () => {
		const days = (list: number[]) => list.map((d) => d * DAY + 10 * HOUR);
		// Four weeks from a Monday: Saturdays and Sundays are days 5, 6, 12, 13, ...
		const weekendHeavy = days([
			0, 2, 5, 5.2, 6, 6.2, 9, 12, 12.2, 13, 13.2, 16, 19, 19.2, 20, 20.2, 23, 26, 26.2, 27
		]);
		expect(
			stockSummary(returns(weekendHeavy, 20 * MIN), START, START + 28 * DAY, null, utc)!.weekends
		).toBe(true);
		// One busy weekend is not a pattern.
		const oneWeekend = days([
			0, 2, 5, 5.1, 5.2, 5.3, 5.4, 5.5, 6, 6.1, 6.2, 6.3, 6.4, 9, 16, 15, 23, 24, 1, 3
		]);
		expect(
			stockSummary(returns(oneWeekend, MIN), START, START + 28 * DAY, null, utc)!.weekends
		).toBe(false);
		const daily = days(Array.from({ length: 28 }, (_, d) => d));
		expect(
			stockSummary(returns(daily, 20 * MIN), START, START + 28 * DAY, null, utc)!.weekends
		).toBe(false);
	});
});

describe('formatSpan', () => {
	it('writes minutes, hours or days', () => {
		expect(formatSpan(25 * MIN)).toBe('25 min');
		expect(formatSpan(20 * 1000)).toBe('1 min');
		expect(formatSpan(2.4 * HOUR)).toBe('2.5 h');
		expect(formatSpan(15 * HOUR)).toBe('15 h');
		expect(formatSpan(3 * DAY)).toBe('3 days');
	});
});

describe('formatReturns', () => {
	it('says how often as a reader pictures it', () => {
		expect(formatReturns(211, 30)).toBe('about 7 a day');
		expect(formatReturns(25, 30)).toBe('about once a day');
		expect(formatReturns(9, 30)).toBe('about 2 a week');
		expect(formatReturns(1, 30)).toBe('once');
		expect(formatReturns(2, 30)).toBe('twice');
		expect(formatReturns(3, 30)).toBe('3 times');
	});
});
