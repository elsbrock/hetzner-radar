import { describe, expect, it } from 'vitest';
import {
	areMonthTicks,
	compactNumber,
	labelledTicks,
	linear,
	logScale,
	logTicks,
	nearestIndex,
	niceTicks,
	timeTicks
} from './scale';

describe('chart scales', () => {
	it('maps a domain linearly onto a range, including inverted ranges', () => {
		const y = linear([0, 100], [200, 0]);
		expect(y(0)).toBe(200);
		expect(y(50)).toBe(100);
		expect(y(100)).toBe(0);
	});

	it('produces round ticks that enclose the data', () => {
		expect(niceTicks(37, 92, 5)).toEqual([20, 40, 60, 80, 100]);
		expect(niceTicks(0, 1, 4)).toEqual([0, 0.25, 0.5, 0.75, 1]);
		const t = niceTicks(41.5, 41.5);
		expect(t[0]).toBeLessThan(41.5);
		expect(t.at(-1)).toBeGreaterThan(41.5);
	});

	it('aligns time ticks to whole UTC days', () => {
		const day = 86_400_000;
		const start = Date.UTC(2026, 0, 1, 7);
		const ticks = timeTicks(start, start + 30 * day, 6);
		expect(ticks.length).toBeLessThanOrEqual(6);
		for (const t of ticks) expect(t % day).toBe(0);
	});

	it('puts ticks on the first of the month over long spans', () => {
		const start = Date.UTC(2025, 4, 2);
		const ticks = timeTicks(start, Date.UTC(2026, 11, 6), 6);
		expect(ticks.length).toBeLessThanOrEqual(6);
		expect(ticks.map((t) => new Date(t).toISOString().slice(0, 10))).toEqual([
			'2025-07-01',
			'2025-10-01',
			'2026-01-01',
			'2026-04-01',
			'2026-07-01',
			'2026-10-01'
		]);
		expect(areMonthTicks(ticks)).toBe(true);
		expect(areMonthTicks(timeTicks(start, start + 30 * 86_400_000, 6))).toBe(false);
	});

	it('does not call 28-day steps that start on the 1st month ticks', () => {
		// 2027-07-01, 07-29, 08-26: labelled by month they would read Jul, Jul, Aug.
		const day = 86_400_000;
		const first = Date.UTC(2027, 6, 1);
		expect(areMonthTicks([first, first + 28 * day, first + 56 * day])).toBe(false);
		for (let s = Date.UTC(2026, 0, 1); s < Date.UTC(2028, 0, 1); s += day) {
			const ticks = timeTicks(s, s + 89 * day, 6);
			if (areMonthTicks(ticks)) {
				expect(ticks.every((t) => new Date(t).getUTCDate() === 1)).toBe(true);
			}
		}
	});

	it('finds the nearest value in a sorted array', () => {
		expect(nearestIndex([0, 10, 20, 30], 14)).toBe(1);
		expect(nearestIndex([0, 10, 20, 30], 16)).toBe(2);
		expect(nearestIndex([0, 10, 20, 30], 99)).toBe(3);
		expect(nearestIndex([], 1)).toBe(-1);
	});

	it('formats numbers in full below 10,000 and compact above', () => {
		expect(compactNumber(1284)).toBe('1,284');
		expect(compactNumber(12_900)).toBe('12.9K');
	});
});

describe('labelledTicks', () => {
	it('coarsens ticks until their labels differ', () => {
		const cents = (v: number) => `€${v.toFixed(2)}`;
		const ticks = labelledTicks(0.267, 0.282, cents);
		const labels = ticks.map(cents);
		expect(new Set(labels).size).toBe(labels.length);
		expect(ticks[0]).toBeLessThanOrEqual(0.267);
		expect(ticks.at(-1)).toBeGreaterThanOrEqual(0.282);
	});

	it('keeps the requested ticks when they already read apart', () => {
		expect(labelledTicks(37, 92, String, 5)).toEqual(niceTicks(37, 92, 5));
	});
});

describe('log axis', () => {
	it('maps by logarithm, so equal ratios get equal distances', () => {
		const x = logScale([10, 1000], [0, 200]);
		expect(x(10)).toBe(0);
		expect(x(100)).toBeCloseTo(100);
		expect(x(1000)).toBeCloseTo(200);
	});

	it('picks round values inside the range', () => {
		expect(logTicks(39, 420, 20)).toEqual([40, 50, 60, 80, 100, 150, 200, 300, 400]);
	});

	it('thins the ticks to fit', () => {
		expect(logTicks(39, 420, 5)).toEqual([40, 60, 100, 200, 400]);
		expect(logTicks(39, 420, 3)).toEqual([40, 80, 200]);
	});

	it('gives nothing for a range it cannot place', () => {
		expect(logTicks(0, 100)).toEqual([]);
		expect(logTicks(50, 40)).toEqual([]);
	});
});
