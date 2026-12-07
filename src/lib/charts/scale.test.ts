import { describe, expect, it } from 'vitest';
import { compactNumber, linear, nearestIndex, niceTicks, timeTicks } from './scale';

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
