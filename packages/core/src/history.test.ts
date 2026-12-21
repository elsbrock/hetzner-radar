import { describe, expect, it } from 'vitest';
import {
	availableRanges,
	buildHistory,
	dailyPrices,
	daysBefore,
	decodeHistory,
	encodeHistory,
	extendHistory,
	foldIntoDay,
	HISTORY_MONTHS_VERSION,
	historyMeta,
	listingPrices,
	monthDays,
	monthsBetween,
	monthsMeta,
	nextMonth,
	parseDayFile,
	parseHistoryMeta,
	parseHistoryRange,
	rangeStart,
	sliceHistory,
	utcDay,
	type DayFile,
	type HistoryMonths,
	type MonthEntry
} from './history';
import type { Listing } from './listing';
import { meetsTarget, monthlyPrice } from './pricing';

function listing(id: number, price: number, over: Partial<Listing> = {}): Listing {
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
		cpu_generation: 'Zen 2',
		cpu_score: 1613,
		cpu_multicore_score: 6896,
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
		traffic: 'Unlimited',
		bandwidth: 1000,
		price,
		ipv4_price: 1.7,
		setup_price: 0,
		fixed_price: false,
		next_reduce_at: null,
		seen: '2026-12-01T10:00:00Z',
		...over
	};
}

describe('day files', () => {
	it("keep each listing's lowest price of the day", () => {
		let day = foldIntoDay(null, '2026-12-01', [listing(1, 40), listing(2, 50)], 't1');
		day = foldIntoDay(day, '2026-12-01', [listing(1, 38), listing(2, 55)], 't2');
		const byId = new Map(day.listings.map((l) => [l.id, l.price]));
		expect(byId.get(1)).toBe(38);
		expect(byId.get(2)).toBe(50);
		expect(day.updated_at).toBe('t2');
	});

	it('are read without the listings that had no price', () => {
		const day = foldIntoDay(
			null,
			'2026-12-17',
			[listing(1, 40), listing(2, -1.7), listing(3, 0)],
			't'
		);
		expect(parseDayFile(day)?.listings.map((l) => l.id)).toEqual([1]);
	});

	it('use UTC calendar days', () => {
		expect(utcDay('2026-12-01T23:59:59+00:00')).toBe('2026-12-01');
		expect(utcDay('2026-12-02T00:30:00+02:00')).toBe('2026-12-01');
		expect(daysBefore('2026-03-01', 1)).toBe('2026-02-28');
	});
});

describe('history', () => {
	const days = [
		foldIntoDay(null, '2026-12-02', [listing(1, 38), listing(3, 70, { cpu_vendor: 'Intel' })], 't'),
		foldIntoDay(null, '2026-12-01', [listing(1, 40), listing(2, 50)], 't')
	];
	const history = buildHistory(days, 'now');

	it('orders days and keeps one entry per listing', () => {
		expect(history.days).toEqual(['2026-12-01', '2026-12-02']);
		expect(history.listings.map((l) => l.id).sort()).toEqual([1, 2, 3]);
		expect(history.points.price).toHaveLength(4);
	});

	it('keeps only the newest window of days', () => {
		expect(buildHistory(days, 'now', 1).days).toEqual(['2026-12-02']);
	});

	it('survives encoding', () => {
		const encoded = JSON.parse(JSON.stringify(encodeHistory(history)));
		expect(decodeHistory(encoded)).toEqual(history);
		expect(decodeHistory({ ...encoded, version: 99 })).toBeNull();
		expect(decodeHistory(null)).toBeNull();
	});

	it('gives daily lowest and median prices for matching listings, skipping empty days', () => {
		const amd = dailyPrices(history, (l) => l.cpu_vendor === 'AMD');
		expect(amd).toEqual([
			{ day: '2026-12-01', count: 2, min: 40, median: 45 },
			{ day: '2026-12-02', count: 1, min: 38, median: 38 }
		]);
		const intel = dailyPrices(history, (l) => l.cpu_vendor === 'Intel');
		expect(intel.map((d) => d.day)).toEqual(['2026-12-02']);
	});

	it('applies a price view to history points', () => {
		const series = dailyPrices(history, (l) => l.id === 2, { vatRate: 19, includeIpv4: true });
		expect(series[0].min).toBe(61.52); // (50 + 1.70) × 1.19
	});

	it("gives one listing's price per day", () => {
		expect(listingPrices(history, 1)).toEqual([
			{ day: '2026-12-01', price: 40 },
			{ day: '2026-12-02', price: 38 }
		]);
		expect(listingPrices(history, 404)).toEqual([]);
	});
});

describe('long history', () => {
	const day = (d: string, listings: Listing[], reconstructed = false): DayFile => ({
		...foldIntoDay(null, d, listings, 't'),
		...(reconstructed && { reconstructed: true as const })
	});
	const files = [
		day('2026-12-01', [listing(1, 40), listing(2, 50)], true),
		day('2026-12-02', [listing(1, 39)], true),
		day('2026-12-03', [listing(1, 38), listing(3, 70)])
	];

	it('builds the same history in steps as in one go', () => {
		let history = extendHistory(null, files.slice(0, 1), '2026-12-01', 'a');
		history = extendHistory(history, files.slice(1), '2026-12-03', 'b');
		const whole = buildHistory(files, 'b');
		expect(history.days).toEqual(whole.days);
		expect(history.listings).toEqual(whole.listings);
		expect(history.points).toEqual(whole.points);
		expect(history.through).toBe('2026-12-03');
		expect(history.reconstructed_through).toBe('2026-12-02');
	});

	it("replaces a day folded again, as today's file grows", () => {
		const morning = extendHistory(null, [day('2026-12-03', [listing(1, 40)])], '2026-12-03', 'a');
		const evening = extendHistory(
			morning,
			[day('2026-12-03', [listing(1, 38), listing(4, 90)])],
			'2026-12-03',
			'b'
		);
		expect(evening.days).toEqual(['2026-12-03']);
		expect(dailyPrices(evening, () => true)).toEqual([
			{ day: '2026-12-03', count: 2, min: 38, median: 64 }
		]);
	});

	it('moves past days without a file', () => {
		const history = extendHistory(buildHistory(files, 'a'), [], '2026-12-09', 'b');
		expect(history.days).toHaveLength(3);
		expect(history.through).toBe('2026-12-09');
	});

	it('slices a range and drops listings it no longer shows', () => {
		const sliced = sliceHistory(buildHistory(files, 'a'), '2026-12-02');
		expect(sliced.days).toEqual(['2026-12-02', '2026-12-03']);
		expect(sliced.listings.map((l) => l.id).sort()).toEqual([1, 3]);
		expect(sliced.reconstructed_through).toBe('2026-12-02');
		expect(sliceHistory(buildHistory(files, 'a'), '2026-12-03').reconstructed_through).toBe(
			undefined
		);
	});

	it('keeps its cursor and reconstructed mark through encoding', () => {
		const history = extendHistory(null, files, '2026-12-04', 'a');
		const decoded = decodeHistory(JSON.parse(JSON.stringify(encodeHistory(history))));
		expect(decoded?.through).toBe('2026-12-04');
		expect(decoded?.reconstructed_through).toBe('2026-12-02');
		expect(decoded?.reconstructed_days).toEqual(['2026-12-01', '2026-12-02']);
	});

	it('knows its reconstructed days when observed ones lie between them', () => {
		const mixed = [
			files[0],
			{ ...files[1], reconstructed: undefined },
			day('2026-12-03', [], true)
		];
		const history = buildHistory(mixed, 'a');
		expect(history.reconstructed_days).toEqual(['2026-12-01', '2026-12-03']);
		expect(sliceHistory(history, '2026-12-02').reconstructed_days).toEqual(['2026-12-03']);
		// Folded again as an observed day, it is no longer one of them.
		const again = extendHistory(history, [day('2026-12-03', [listing(1, 30)])], '2026-12-03', 'b');
		expect(again.reconstructed_days).toEqual(['2026-12-01']);
		expect(again.reconstructed_through).toBe('2026-12-01');
	});

	it('offers longer ranges only when there is more to show', () => {
		const meta = (first: string, last: string) =>
			parseHistoryMeta(
				JSON.parse(
					JSON.stringify({
						...historyMeta(buildHistory([], 'a')),
						first_day: first,
						last_day: last
					})
				)
			);
		expect(availableRanges(null)).toEqual(['90d']);
		expect(availableRanges(meta('2026-09-08', '2026-12-06'))).toEqual(['90d']);
		expect(availableRanges(meta('2026-06-01', '2026-12-06'))).toEqual(['90d', 'all']);
		expect(availableRanges(meta('2025-05-02', '2026-12-06'))).toEqual(['90d', '1y', 'all']);
		expect(parseHistoryMeta({ version: 2, days: 1 })).toBeNull();
	});

	it('reads ranges from the URL and finds where they start', () => {
		expect(parseHistoryRange('1y')).toBe('1y');
		expect(parseHistoryRange('forever')).toBe('90d');
		expect(parseHistoryRange(null)).toBe('90d');
		expect(rangeStart('90d', '2026-12-06')).toBe('2026-09-08');
		expect(rangeStart('1y', '2026-12-06')).toBe('2025-12-07');
		expect(rangeStart('all', '2026-12-06')).toBeNull();
	});
});

describe('pricing', () => {
	const l = listing(1, 40);

	it('adds IPv4 and VAT on request', () => {
		expect(monthlyPrice(l, { vatRate: 0, includeIpv4: false })).toBe(40);
		expect(monthlyPrice(l, { vatRate: 0, includeIpv4: true })).toBe(41.7);
		expect(monthlyPrice(l, { vatRate: 19, includeIpv4: true })).toBe(49.62);
	});

	it("meets an alert target in the alert's own price view", () => {
		expect(meetsTarget({ price: 49.62, vat_rate: 19, includes_ipv4_cost: 1 }, l)).toBe(true);
		expect(meetsTarget({ price: 49.61, vat_rate: 19, includes_ipv4_cost: 1 }, l)).toBe(false);
		expect(meetsTarget({ price: 40, vat_rate: 0, includes_ipv4_cost: 0 }, l)).toBe(true);
	});
});

describe('monthly history', () => {
	const entry = (first: string, last: string, builtAt: string, over: Partial<MonthEntry> = {}) =>
		({
			version: 1,
			generated_at: builtAt,
			built_at: builtAt,
			first_day: first,
			last_day: last,
			days: Number(last.slice(8)) - Number(first.slice(8)) + 1,
			...over
		}) as MonthEntry;
	const record = (firstDay: string, months: Record<string, MonthEntry>): HistoryMonths => ({
		version: HISTORY_MONTHS_VERSION,
		first_day: firstDay,
		months
	});

	it('knows month bounds, also across a year and in February', () => {
		expect(monthDays('2026-02')).toEqual({ first: '2026-02-01', last: '2026-02-28' });
		expect(monthDays('2028-02').last).toBe('2028-02-29');
		expect(monthsBetween('2025-11-20', '2026-02-03')).toEqual([
			'2025-11',
			'2025-12',
			'2026-01',
			'2026-02'
		]);
	});

	it('builds the oldest unfinished month first, then the current one on refresh', () => {
		expect(nextMonth(null, '2026-10-15', '2026-12-07', false).month).toBe('2026-10');
		const r = record('2026-10-15', {
			'2026-10': entry('2026-10-15', '2026-10-31', '2026-11-01T00:05:00Z'),
			// Built on its own last day: not final yet.
			'2026-11': entry('2026-11-01', '2026-11-30', '2026-11-30T23:00:00Z'),
			'2026-12': entry('2026-12-01', '2026-12-07', '2026-12-07T10:00:00Z')
		});
		expect(nextMonth(r, '2026-10-15', '2026-12-07', false).month).toBe('2026-11');
		r.months['2026-11'].built_at = '2026-12-01T00:01:00Z';
		expect(nextMonth(r, '2026-10-15', '2026-12-07', false).month).toBeNull();
		expect(nextMonth(r, '2026-10-15', '2026-12-07', true).month).toBe('2026-12');
		// An earlier day file starts over.
		const over = nextMonth(r, '2026-09-30', '2026-12-07', false);
		expect(over.month).toBe('2026-09');
		expect(over.record.months).toEqual({});
	});

	it('offers the months only when they reach the present without a gap', () => {
		const today = '2026-12-07';
		const months = {
			'2026-10': entry('2026-10-15', '2026-10-31', '2026-11-01T00:05:00Z', {
				reconstructed_through: '2026-10-20'
			}),
			'2026-11': entry('2026-11-01', '2026-11-30', '2026-12-01T00:01:00Z'),
			'2026-12': entry('2026-12-01', '2026-12-07', '2026-12-07T10:00:00Z')
		};
		expect(monthsMeta(record('2026-10-15', months), today)).toEqual({
			version: 1,
			generated_at: '2026-12-07T10:00:00Z',
			first_day: '2026-10-15',
			last_day: '2026-12-07',
			days: 17 + 30 + 7,
			reconstructed_through: '2026-10-20'
		});
		const gap = { '2026-10': months['2026-10'], '2026-12': months['2026-12'] };
		expect(monthsMeta(record('2026-10-15', gap), today)).toBeNull();
		const behind = { '2026-10': months['2026-10'], '2026-11': months['2026-11'] };
		expect(monthsMeta(record('2026-10-15', behind), today)).toBeNull();
		expect(monthsMeta(record('2026-10-15', {}), today)).toBeNull();
		expect(monthsMeta(null, today)).toBeNull();
	});
});
