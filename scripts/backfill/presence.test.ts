import { describe, expect, it } from 'vitest';
import { daysBefore, type DayFile } from '../../packages/core/src/history';
import type { Listing } from '../../packages/core/src/listing';
import { partsOf, rebuildDays, type RebuildInput, withChanges } from './presence';

function listing(id: number, price: number, seen: string): Listing {
	return {
		id,
		server_type: 'auction',
		information: [],
		datacenter: 'FSN1-DC1',
		location: 'Germany',
		cpu: 'AMD Ryzen 5 3600',
		cpu_vendor: 'AMD',
		cpu_count: 1,
		cpu_cores: 6,
		cpu_threads: 12,
		cpu_generation: null,
		cpu_score: null,
		cpu_multicore_score: null,
		ram_size: 64,
		is_ecc: false,
		nvme_drives: [512, 512],
		sata_drives: [],
		hdd_drives: [],
		is_highio: false,
		with_inic: false,
		with_hwr: false,
		with_gpu: false,
		with_rps: false,
		traffic: 'unlimited',
		bandwidth: 1000,
		price,
		ipv4_price: 1.7,
		setup_price: 0,
		fixed_price: false,
		next_reduce_at: null,
		seen
	};
}

const at = (day: string, time = '10:00') => `${day}T${time}:00.000Z`;
const observedDay = (day: string, ids: number[]): DayFile => ({
	version: 1,
	day,
	updated_at: 'then',
	listings: ids.map((id) => listing(id, 40, at(day)))
});
const rebuild = (input: Partial<RebuildInput>) =>
	rebuildDays({
		changes: [],
		observed: [],
		liveIds: new Set(),
		exportDay: '2026-05-31',
		before: '9999-12-31',
		updatedAt: 'now',
		...input
	});
const daysOf = (files: DayFile[], id: number) =>
	files.filter((f) => f.listings.some((l) => l.id === id)).map((f) => f.day);
const priceOn = (files: DayFile[], day: string, id: number) =>
	files.find((f) => f.day === day)?.listings.find((l) => l.id === id)?.price;

describe('rebuildDays', () => {
	it('keeps a listing between price drops a few days apart, at the price in effect', () => {
		const files = rebuild({
			changes: [listing(1, 40, at('2026-05-01')), listing(1, 35, at('2026-05-04'))]
		});
		expect(daysOf(files, 1)).toEqual(['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04']);
		expect(priceOn(files, '2026-05-03', 1)).toBe(40);
		expect(priceOn(files, '2026-05-04', 1)).toBe(35);
		expect(files.every((f) => f.reconstructed && f.updated_at === 'now')).toBe(true);
	});

	it('does not fill the weeks before a listing came back, nor carry its old price over', () => {
		const files = rebuild({
			changes: [listing(1, 40, at('2026-05-01')), listing(1, 38, at('2026-05-20'))]
		});
		expect(daysOf(files, 1)).toEqual(['2026-05-01', '2026-05-20']);
		// At a higher price it has come back too, however soon.
		const dearer = rebuild({
			changes: [listing(1, 40, at('2026-05-01')), listing(1, 60, at('2026-05-03'))]
		});
		expect(daysOf(dearer, 1)).toEqual(['2026-05-01', '2026-05-03']);
		expect(priceOn(dearer, '2026-05-03', 1)).toBe(60);
	});

	it('has one entry at the lowest price for a listing that came back the same day', () => {
		const [file] = rebuild({
			changes: [
				listing(1, 50, at('2026-05-02', '08:00')),
				listing(1, 45, at('2026-05-02', '12:00')),
				listing(1, 47, at('2026-05-02', '20:00'))
			]
		});
		expect(file.listings).toHaveLength(1);
		expect(file.listings[0]).toMatchObject({ price: 45, seen: at('2026-05-02', '20:00') });
	});

	it('keeps a listing that was live at the export through that day, and stops at the cutoff', () => {
		const input = { changes: [listing(1, 40, at('2026-05-01'))], liveIds: new Set([1]) };
		expect(daysOf(rebuild({ ...input, exportDay: '2026-05-03' }), 1)).toHaveLength(3);
		expect(daysOf(rebuild({ ...input, before: '2026-05-03' }), 1)).toEqual([
			'2026-05-01',
			'2026-05-02'
		]);
	});

	it('leaves observed days alone, and takes from them who had stayed and who had left', () => {
		const files = rebuild({
			changes: [listing(1, 40, at('2026-05-01')), listing(2, 40, at('2026-05-01'))],
			observed: [observedDay('2026-05-04', [1]), observedDay('2026-05-05', [1])]
		});
		// Seen on May 4 without a newer row: there all along.
		expect(daysOf(files, 1)).toEqual(['2026-05-01', '2026-05-02', '2026-05-03']);
		expect(files.map((f) => f.day)).not.toContain('2026-05-04');
		expect(daysOf(files, 2).every((d) => d < '2026-05-04')).toBe(true);
	});

	it('takes a partly observed day as proof of who was there, not of who was not', () => {
		const files = rebuild({
			changes: [listing(1, 40, at('2026-05-01')), listing(2, 40, at('2026-05-03'))],
			glimpsed: [observedDay('2026-05-03', [1])]
		});
		expect(daysOf(files, 1)).toEqual(['2026-05-01', '2026-05-02', '2026-05-03']);
		expect(daysOf(files, 2)).toEqual(['2026-05-03']);
	});

	it('lets as many stay after their last row as the observed days show', () => {
		// 2,000 listings appear every day and 40 % of them are still there the day after.
		const first = '2026-05-01';
		const day = (n: number) => daysBefore(first, -n);
		const changes: Listing[] = [];
		const observed: DayFile[] = [];
		for (let d = 0; d < 20; d++) {
			const ids = Array.from({ length: 2000 }, (_, i) => d * 2000 + i);
			changes.push(...ids.map((id) => listing(id, 40 + (id % 50), at(day(d)))));
			if (d < 8) {
				const stayed = d === 0 ? [] : ids.map((id) => id - 2000).filter((id) => id % 10 < 4);
				observed.push(observedDay(day(d), [...ids, ...stayed]));
			}
		}
		const files = rebuild({ changes, observed, exportDay: day(19) });
		const count = files.find((f) => f.day === day(14))!.listings.length;
		expect(count).toBeGreaterThan(2700);
		expect(count).toBeLessThan(2900);
		// The same input gives the same days.
		expect(rebuild({ changes, observed, exportDay: day(19) })).toEqual(files);
	});
});

describe('rebuildDays between two observed periods', () => {
	it('takes how long listings stay from the observed weeks nearest in time', () => {
		// 500 listings a day; 80 % stay a second day in the first weeks, 20 % in the last.
		const first = '2026-03-01';
		const day = (n: number) => daysBefore(first, -n);
		const changes: Listing[] = [];
		const observed: DayFile[] = [];
		for (let d = 0; d < 60; d++) {
			const ids = Array.from({ length: 500 }, (_, i) => d * 500 + i);
			changes.push(...ids.map((id) => listing(id, 40 + (id % 50), at(day(d)))));
			const of10 = d < 30 ? 8 : 2;
			if (d < 10 || d >= 50) {
				const stayed = d % 50 === 0 ? [] : ids.map((id) => id - 500).filter((id) => id % 10 < of10);
				observed.push(observedDay(day(d), [...ids, ...stayed]));
			}
		}
		const files = rebuild({ changes, observed, exportDay: day(59) });
		const count = (d: number) => files.find((f) => f.day === day(d))!.listings.length;
		expect(count(14)).toBeGreaterThan(count(45) + 150);
		expect(count(30)).toBeLessThan(count(14));
		expect(count(30)).toBeGreaterThan(count(45));
	});
});

describe('partsOf', () => {
	it('splits days into parts of about four weeks, without losing one', () => {
		const days = Array.from({ length: 88 }, (_, i) => i);
		expect(partsOf(days).map((p) => p.length)).toEqual([29, 29, 30]);
		expect(partsOf(days).flat()).toEqual(days);
		expect(partsOf([1, 2, 3])).toEqual([[1, 2, 3]]);
	});
});

describe('withChanges', () => {
	it('adds what the price changes saw that day, at its lowest price, and no guess', () => {
		const observed = [observedDay('2026-05-01', [1, 2]), observedDay('2026-05-02', [1])];
		const files = withChanges(
			observed,
			[
				listing(2, 35, at('2026-05-01', '12:00')),
				listing(3, 30, at('2026-05-01', '12:05')),
				listing(4, 60, at('2026-05-03'))
			],
			'now'
		);
		expect(Object.fromEntries(files[0].listings.map((l) => [l.id, l.price]))).toEqual({
			1: 40,
			2: 35,
			3: 30
		});
		expect(files[0].reconstructed).toBeUndefined();
		expect(files[1]).toBe(observed[1]);
		expect(files).toHaveLength(2);
	});
});
