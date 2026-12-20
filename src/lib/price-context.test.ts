import { describe, expect, it } from 'vitest';
import { matchesFilter, type History, type Listing } from '@server-radar/core';
import { configKey } from './listings';
import { MIN_DAYS, priceContexts, priceVerdict } from './price-context';
import { SETUPS } from './setups';

function listing(id: number, price: number, extra: Partial<Listing> = {}): Listing {
	return {
		id,
		price,
		ipv4_price: 1.7,
		server_type: 'auction',
		cpu: 'AMD Ryzen 5 3600',
		cpu_count: 1,
		ram_size: 64,
		is_ecc: false,
		nvme_drives: [512, 512],
		sata_drives: [],
		hdd_drives: [],
		with_inic: false,
		with_gpu: false,
		with_hwr: false,
		with_rps: false,
		cpu_multicore_score: null,
		next_reduce_at: null,
		fixed_price: false,
		location: 'Germany',
		cpu_vendor: 'AMD',
		datacenter: 'FSN1-DC1',
		...extra
	} as Listing;
}

/** A history from rows of [listing index, day index, net price]. */
function history(listings: Listing[], rows: [number, number, number][]): History {
	const days = Math.max(...rows.map((r) => r[1])) + 1;
	return {
		generated_at: '2026-12-07T00:00:00Z',
		days: Array.from({ length: days }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`),
		listings,
		points: {
			listing: rows.map((r) => r[0]),
			day: rows.map((r) => r[1]),
			price: rows.map((r) => r[2])
		}
	};
}

const net = { vatRate: 0, includeIpv4: false };

describe('priceContexts', () => {
	it('takes the median of the cheapest price per day, and the low', () => {
		const a = listing(1, 40);
		const b = listing(2, 45);
		const rows: [number, number, number][] = [];
		// Seven days; on each, the cheaper of the two counts.
		const prices = [50, 48, 46, 46, 44, 42, 40];
		prices.forEach((p, day) => {
			rows.push([0, day, p], [1, day, p + 5]);
		});
		const ctx = priceContexts(history([a, b], rows));
		expect(ctx[configKey(a)]).toEqual({
			usual: 46,
			low: 40,
			days: 7,
			daily: prices
		});
	});

	it('leaves a gap for each day the machine was not listed', () => {
		const rows: [number, number, number][] = [];
		for (let day = 0; day < 10; day++) if (day !== 3) rows.push([0, day, 40 + day]);
		const a = listing(1, 40);
		const { daily, days } = priceContexts(history([a], rows))[configKey(a)];
		expect(daily).toEqual([40, 41, 42, null, 44, 45, 46, 47, 48, 49]);
		expect(days).toBe(9);
	});

	it(`needs ${MIN_DAYS} days, leaves out standard servers, and keeps only the keys asked for`, () => {
		const short = listing(1, 40, { ram_size: 32 });
		const standard = listing(2, 60, { server_type: 'standard', ram_size: 128 });
		const other = listing(3, 70, { ram_size: 256 });
		const rows: [number, number, number][] = [];
		for (let day = 0; day < MIN_DAYS; day++) rows.push([1, day, 60], [2, day, 70]);
		for (let day = 0; day < MIN_DAYS - 1; day++) rows.push([0, day, 40]);
		const h = history([short, standard, other], rows);
		expect(Object.keys(priceContexts(h))).toEqual([configKey(other)]);
		expect(priceContexts(h, new Set([configKey(short)]))).toEqual({});
	});

	it('groups by another key when given one: the cheapest of any configuration', () => {
		const small = listing(1, 40, { ram_size: 32 });
		const large = listing(2, 60, { ram_size: 128 });
		const rows: [number, number, number][] = [];
		for (let day = 0; day < MIN_DAYS; day++) rows.push([0, day, day < 3 ? 40 : 90], [1, day, 60]);
		const ctx = priceContexts(history([small, large], rows), undefined, (l) => l.cpu);
		expect(Object.keys(ctx)).toEqual(['AMD Ryzen 5 3600']);
		expect(ctx['AMD Ryzen 5 3600'].daily).toEqual([40, 40, 40, 60, 60, 60, 60]);
	});
});

describe('priceVerdict', () => {
	const context = { usual: 50, low: 40, days: 30, daily: [] };

	it('calls a price at the low a 90-day low', () => {
		expect(priceVerdict(listing(1, 40), context, net)).toMatchObject({
			tone: 'good',
			atLow: true,
			text: '90-day low'
		});
	});

	it('does not call a price that never moves a low', () => {
		const flat = { usual: 50, low: 50, days: 30, daily: [] };
		expect(priceVerdict(listing(1, 50), flat, net)).toMatchObject({
			tone: 'plain',
			atLow: false,
			text: 'usual price'
		});
		expect(priceVerdict(listing(1, 45), flat, net)?.text).toBe('90-day low');
	});

	it('says how far below or above usual a price is', () => {
		expect(priceVerdict(listing(1, 45), context, net)).toMatchObject({
			tone: 'good',
			text: '10% below usual'
		});
		expect(priceVerdict(listing(1, 55), context, net)).toMatchObject({
			tone: 'plain',
			text: '10% above usual'
		});
		expect(priceVerdict(listing(1, 50.1), context, net)?.text).toBe('usual price');
	});

	it('says how far above the low a price is', () => {
		const lowText = (price: number, c = context) =>
			priceVerdict(listing(1, price), c, net)?.lowText;
		expect(lowText(40)).toBe('90-day low');
		expect(lowText(50)).toBe('25% above 90-day low');
		expect(lowText(40.1)).toBe('just above 90-day low');
		expect(lowText(50, { usual: 50, low: 50, days: 30, daily: [] })).toBe('usual price');
	});

	it('compares in the visitor’s price view', () => {
		const gross = { vatRate: 19, includeIpv4: true };
		const verdict = priceVerdict(listing(1, 45), context, gross)!;
		expect(verdict.usual).toBeCloseTo((50 + 1.7) * 1.19, 2);
		expect(verdict.text).toBe('10% below usual');
	});

	it('says nothing without context or for a standard server', () => {
		expect(priceVerdict(listing(1, 45), undefined, net)).toBeNull();
		expect(priceVerdict(listing(1, 45, { server_type: 'standard' }), context, net)).toBeNull();
	});
});

describe('starter setups', () => {
	it('each narrows the default filter to its need', () => {
		const storage = listing(1, 44, { hdd_drives: [8000, 8000], nvme_drives: [] });
		const small = listing(2, 40, { hdd_drives: [2000, 2000], nvme_drives: [] });
		const setup = (id: string) => SETUPS.find((s) => s.id === id)!.filter();
		expect(matchesFilter(setup('storage'), storage)).toBe(true);
		expect(matchesFilter(setup('storage'), small)).toBe(false);
		expect(matchesFilter(setup('memory'), listing(3, 60, { ram_size: 128 }))).toBe(true);
		expect(matchesFilter(setup('memory'), listing(4, 60, { ram_size: 64 }))).toBe(false);
		expect(matchesFilter(setup('nvme'), listing(5, 50, { nvme_drives: [1024, 1024] }))).toBe(true);
		expect(matchesFilter(setup('nvme'), listing(6, 50))).toBe(false);
		expect(matchesFilter(setup('ecc'), listing(7, 50, { is_ecc: true }))).toBe(true);
	});
});
