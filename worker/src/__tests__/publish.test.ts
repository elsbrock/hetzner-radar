import { describe, expect, it } from 'vitest';
import {
	daysBefore,
	type DayFile,
	decodeHistory,
	dayFileKey,
	HISTORY_ALL_KEY,
	HISTORY_ALL_META_KEY,
	HISTORY_KEY,
	HISTORY_MONTHS_KEY,
	historyMonthKey,
	parseHistoryMeta,
	parseHistoryMonths,
	parseSnapshot,
	SNAPSHOT_KEY,
	type Listing,
} from '@server-radar/core';
import { extendAllHistory, extendMonthlyHistory, foldDayFile, publishSnapshot, readSnapshot, rebuildHistory } from '../auctions/publish';
import { allHistoryDue, historyRebuildDue } from '../auctions/run-import';
import { buildSeedDays, SETTLE_DAYS } from '../dev/seed';
import { AUCTION_FIXTURES, AUCTION_TICK_MS, auctionFeedAt, driftedPrice, withPrice } from '../dev/fixtures';

/** In-memory KV: values are stored as JSON text, like the real namespace. */
function fakeKv(): KVNamespace {
	const store = new Map<string, string>();
	return {
		async get(key: string, type?: string) {
			const raw = store.get(key);
			if (raw === undefined) return null;
			return type === 'json' ? JSON.parse(raw) : raw;
		},
		async put(key: string, value: string) {
			store.set(key, value);
		},
	} as unknown as KVNamespace;
}

/** In-memory R2: same shape for the calls the engine makes. */
function fakeR2(): R2Bucket & { objects: Map<string, string> } {
	const objects = new Map<string, string>();
	const bucket = {
		objects,
		async get(key: string) {
			const raw = objects.get(key);
			if (raw === undefined) return null;
			return { json: async () => JSON.parse(raw) };
		},
		async put(key: string, value: string) {
			objects.set(key, value);
		},
		async list({ prefix = '', limit = 1000 }: { prefix?: string; limit?: number } = {}) {
			const keys = [...objects.keys()].filter((k) => k.startsWith(prefix)).sort();
			return { objects: keys.slice(0, limit).map((key) => ({ key })) };
		},
	};
	return bucket as unknown as R2Bucket & { objects: Map<string, string> };
}

function listing(id: number, price: number, seen: string, overrides: Partial<Listing> = {}): Listing {
	return {
		id,
		server_type: 'auction',
		information: [],
		datacenter: 'FSN1-DC13',
		location: 'Germany',
		cpu: 'AMD Ryzen 7 7700',
		cpu_vendor: 'AMD',
		cpu_count: 1,
		cpu_cores: 8,
		cpu_threads: 16,
		cpu_generation: null,
		cpu_score: null,
		cpu_multicore_score: null,
		ram_size: 64,
		is_ecc: false,
		nvme_drives: [512],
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
		ipv4_price: 1.19,
		setup_price: 0,
		fixed_price: false,
		next_reduce_at: null,
		seen,
		...overrides,
	};
}

describe('publishSnapshot', () => {
	it('writes a versioned snapshot that the reader accepts', async () => {
		const kv = fakeKv();
		const now = new Date('2026-12-07T10:00:00.000Z');
		await publishSnapshot(kv, [listing(1, 50, now.toISOString())], now);

		const snapshot = await readSnapshot(kv);
		expect(snapshot).toEqual({
			version: 2,
			generated_at: now.toISOString(),
			listings: [expect.objectContaining({ id: 1, price: 50 })],
		});
		expect(parseSnapshot(await kv.get(SNAPSHOT_KEY, 'json'))).not.toBeNull();
	});
});

describe('foldDayFile', () => {
	it('creates the day file, then keeps each listing at its lowest price that day', async () => {
		const r2 = fakeR2();
		const morning = new Date('2026-12-07T08:00:00.000Z');
		const evening = new Date('2026-12-07T20:00:00.000Z');
		const key = dayFileKey('2026-12-07');

		await foldDayFile(r2, [listing(1, 60, morning.toISOString())], morning);
		await foldDayFile(r2, [listing(1, 55, evening.toISOString()), listing(2, 70, evening.toISOString())], evening);

		const file = JSON.parse(r2.objects.get(key)!);
		expect(file.day).toBe('2026-12-07');
		const byId = new Map<number, Listing>(file.listings.map((l: Listing) => [l.id, l]));
		expect(byId.get(1)?.price).toBe(55);
		expect(byId.get(2)?.price).toBe(70);
	});
});

describe('rebuildHistory', () => {
	it('builds the history from the day files that exist and skips the rest', async () => {
		const kv = fakeKv();
		const r2 = fakeR2();
		const now = new Date('2026-12-07T12:00:00.000Z');
		await foldDayFile(r2, [listing(1, 60, now.toISOString())], now);
		await foldDayFile(r2, [listing(1, 58, now.toISOString())], new Date('2026-12-05T12:00:00.000Z'));

		await rebuildHistory(kv, r2, now);

		const history = decodeHistory(await kv.get(HISTORY_KEY, 'json'));
		expect(history).not.toBeNull();
		expect(history!.days).toEqual(['2026-12-05', '2026-12-07']);
		expect(history!.listings.map((l) => l.id)).toEqual([1]);
		expect(history!.points.price).toEqual([58, 60]);
	});
});

describe('extendAllHistory', () => {
	const at = (day: string) => new Date(`${day}T12:00:00.000Z`);
	async function archiveDays(r2: R2Bucket, last: string, count: number) {
		for (let i = count - 1; i >= 0; i--) {
			const day = daysBefore(last, i);
			await foldDayFile(r2, [listing(1, 100 - i, at(day).toISOString())], at(day));
		}
	}

	it('does nothing while the archive is empty', async () => {
		expect(await extendAllHistory(fakeKv(), fakeR2(), at('2026-12-07'))).toBeNull();
	});

	it('catches up thirty days per call and publishes its meta', async () => {
		const kv = fakeKv();
		const r2 = fakeR2();
		await archiveDays(r2, '2026-12-07', 70);
		const now = at('2026-12-07');

		expect(await extendAllHistory(kv, r2, now)).toBe(daysBefore('2026-12-07', 40));
		expect(await extendAllHistory(kv, r2, now)).toBe(daysBefore('2026-12-07', 11));
		expect(await extendAllHistory(kv, r2, now)).toBe('2026-12-07');

		const history = decodeHistory(await kv.get(HISTORY_ALL_KEY, 'json'));
		expect(history!.days).toHaveLength(70);
		expect(history!.points.price.at(-1)).toBe(100);
		expect(parseHistoryMeta(await kv.get(HISTORY_ALL_META_KEY, 'json'))).toMatchObject({
			days: 70,
			first_day: daysBefore('2026-12-07', 69),
			last_day: '2026-12-07',
		});
	});

	it('folds today again as it grows, and the finished day once more after midnight', async () => {
		const kv = fakeKv();
		const r2 = fakeR2();
		const morning = new Date('2026-12-07T08:00:00.000Z');
		await foldDayFile(r2, [listing(1, 60, morning.toISOString())], morning);
		await extendAllHistory(kv, r2, morning);

		const evening = new Date('2026-12-07T20:00:00.000Z');
		await foldDayFile(r2, [listing(1, 55, evening.toISOString())], evening);
		const midnight = new Date('2026-12-08T00:01:00.000Z');
		expect(await extendAllHistory(kv, r2, midnight)).toBe('2026-12-08');

		const history = decodeHistory(await kv.get(HISTORY_ALL_KEY, 'json'));
		expect(history!.days).toEqual(['2026-12-07']);
		expect(history!.points.price).toEqual([55]);
	});

	it('starts over when an older day file appears, as after a backfill', async () => {
		const kv = fakeKv();
		const r2 = fakeR2();
		await archiveDays(r2, '2026-12-07', 3);
		await extendAllHistory(kv, r2, at('2026-12-07'));

		await foldDayFile(r2, [listing(2, 80, at('2026-11-01').toISOString())], at('2026-11-01'));
		await extendAllHistory(kv, r2, at('2026-12-07'));
		await extendAllHistory(kv, r2, at('2026-12-07'));

		const history = decodeHistory(await kv.get(HISTORY_ALL_KEY, 'json'));
		expect(history!.days[0]).toBe('2026-11-01');
		expect(history!.days).toHaveLength(4);
	});

	it('stops at a day file it cannot read instead of passing over it', async () => {
		const kv = fakeKv();
		const r2 = fakeR2();
		await archiveDays(r2, '2026-12-07', 3);
		r2.objects.set(dayFileKey('2026-12-06'), JSON.stringify({ version: 99 }));

		await expect(extendAllHistory(kv, r2, at('2026-12-07'))).rejects.toThrow('2026-12-06');
		expect(await kv.get(HISTORY_ALL_KEY)).toBeNull();

		await foldDayFile(r2, [listing(1, 90, at('2026-12-06').toISOString())], at('2026-12-06'));
		expect(await extendAllHistory(kv, r2, at('2026-12-07'))).toBe('2026-12-07');
		const history = decodeHistory(await kv.get(HISTORY_ALL_KEY, 'json'));
		expect(history!.days).toEqual(['2026-12-05', '2026-12-06', '2026-12-07']);
	});
});

describe('extendMonthlyHistory', () => {
	const at = (day: string, time = '12:00:00') => new Date(`${day}T${time}.000Z`);
	async function archiveRange(r2: R2Bucket, first: string, last: string) {
		for (let day = first; day <= last; day = daysBefore(day, -1)) {
			await foldDayFile(r2, [listing(1, 100, at(day).toISOString())], at(day));
		}
	}
	async function monthOf(kv: KVNamespace, month: string) {
		return decodeHistory(await kv.get(historyMonthKey(month), 'json'));
	}
	async function record(kv: KVNamespace) {
		return parseHistoryMonths(await kv.get(HISTORY_MONTHS_KEY, 'json'));
	}

	it('does nothing while the archive is empty', async () => {
		expect(await extendMonthlyHistory(fakeKv(), fakeR2(), at('2026-12-07'), true)).toBeNull();
	});

	it('builds one month per call, oldest first, until it has caught up', async () => {
		const kv = fakeKv();
		const r2 = fakeR2();
		await archiveRange(r2, '2026-10-15', '2026-12-07');
		const now = at('2026-12-07');

		expect(await extendMonthlyHistory(kv, r2, now, true)).toBe('2026-12-06');
		expect((await monthOf(kv, '2026-10'))!.days).toHaveLength(17);
		expect(await kv.get(historyMonthKey('2026-11'))).toBeNull();

		expect(await extendMonthlyHistory(kv, r2, now, false)).toBe('2026-12-06');
		expect((await monthOf(kv, '2026-11'))!.days).toHaveLength(30);
		expect(await extendMonthlyHistory(kv, r2, now, false)).toBe('2026-12-07');
		expect((await monthOf(kv, '2026-12'))!.days).toHaveLength(7);

		expect(await record(kv)).toMatchObject({
			first_day: '2026-10-15',
			months: {
				'2026-10': { days: 17, first_day: '2026-10-15', last_day: '2026-10-31' },
				'2026-11': { days: 30 },
				'2026-12': { days: 7, last_day: '2026-12-07' },
			},
		});
		// Caught up: nothing more to build without a refresh.
		expect(await extendMonthlyHistory(kv, r2, now, false)).toBe('2026-12-07');
	});

	it('rebuilds the current month on refresh, and a finished month once after it ends', async () => {
		const kv = fakeKv();
		const r2 = fakeR2();
		await archiveRange(r2, '2026-11-29', '2026-11-30');
		const lastDay = at('2026-11-30', '20:00:00');
		expect(await extendMonthlyHistory(kv, r2, lastDay, true)).toBe('2026-11-30');

		// More of Nov 30 after the build, then the first import of December.
		const late = at('2026-11-30', '23:30:00');
		await foldDayFile(r2, [listing(1, 70, late.toISOString())], late);
		const december = at('2026-12-01', '00:01:00');
		await foldDayFile(r2, [listing(1, 75, december.toISOString())], december);

		expect(await extendMonthlyHistory(kv, r2, december, true)).toBe('2026-11-30');
		expect((await monthOf(kv, '2026-11'))!.points.price.at(-1)).toBe(70);
		expect(await extendMonthlyHistory(kv, r2, december, false)).toBe('2026-12-01');
		expect((await monthOf(kv, '2026-12'))!.days).toEqual(['2026-12-01']);

		// November is final now; a refresh rebuilds only December.
		const before = (await record(kv))!.months['2026-11'].built_at;
		expect(await extendMonthlyHistory(kv, r2, at('2026-12-01', '01:05:00'), true)).toBe('2026-12-01');
		expect((await record(kv))!.months['2026-11'].built_at).toBe(before);
		expect((await record(kv))!.months['2026-12'].built_at).toBe(at('2026-12-01', '01:05:00').toISOString());
	});

	it('starts over when an older day file appears, as after a backfill', async () => {
		const kv = fakeKv();
		const r2 = fakeR2();
		await archiveRange(r2, '2026-12-01', '2026-12-07');
		await extendMonthlyHistory(kv, r2, at('2026-12-07'), true);

		await archiveRange(r2, '2026-11-20', '2026-11-21');
		expect(await extendMonthlyHistory(kv, r2, at('2026-12-07'), false)).toBe('2026-12-06');
		expect((await monthOf(kv, '2026-11'))!.days).toEqual(['2026-11-20', '2026-11-21']);
		expect(await extendMonthlyHistory(kv, r2, at('2026-12-07'), false)).toBe('2026-12-07');
		expect((await record(kv))!.first_day).toBe('2026-11-20');
	});

	it('stops at a day file it cannot read and does not record the month', async () => {
		const kv = fakeKv();
		const r2 = fakeR2();
		await archiveRange(r2, '2026-12-01', '2026-12-03');
		r2.objects.set(dayFileKey('2026-12-02'), JSON.stringify({ version: 99 }));

		await expect(extendMonthlyHistory(kv, r2, at('2026-12-03'), true)).rejects.toThrow('2026-12-02');
		expect(await record(kv)).toBeNull();
	});
});

describe('allHistoryDue', () => {
	const now = new Date('2026-12-07T12:00:00.000Z');

	it('runs with each rebuild and on every import until it has caught up', () => {
		expect(allHistoryDue(true, '2026-12-07', now)).toBe(true);
		expect(allHistoryDue(false, null, now)).toBe(true);
		expect(allHistoryDue(false, '2026-11-20', now)).toBe(true);
		expect(allHistoryDue(false, '2026-12-07', now)).toBe(false);
	});
});

describe('historyRebuildDue', () => {
	const now = new Date('2026-12-07T12:00:00.000Z');

	it('is due with no previous build', () => {
		expect(historyRebuildDue(null, now)).toBe(true);
	});

	it('is due after an hour, and on the first import of a new UTC day', () => {
		expect(historyRebuildDue('2026-12-07T11:30:00.000Z', now)).toBe(false);
		expect(historyRebuildDue('2026-12-07T10:59:00.000Z', now)).toBe(true);
		expect(historyRebuildDue('2026-12-06T23:59:00.000Z', new Date('2026-12-07T00:01:00.000Z'))).toBe(true);
	});
});

describe('buildSeedDays', () => {
	it('is deterministic and ends yesterday', () => {
		const first = buildSeedDays(5, '2026-12-07');
		const second = buildSeedDays(5, '2026-12-07');

		expect(first).toEqual(second);
		expect(first.map((f) => f.day)).toEqual(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
		expect(first.every((f) => f.listings.length > 0)).toBe(true);
	});

	it('drifts prices down within an auction over the days', () => {
		const files = buildSeedDays(30, '2026-12-07');
		const priceOf = (id: number) => files.flatMap((f) => f.listings.filter((l) => l.id === id).map((l) => l.price));
		const id = files[0].listings.find((l) => l.server_type === 'auction' && !l.fixed_price)!.id;
		const series = priceOf(id);
		expect(series.length).toBeGreaterThan(1);
		expect(Math.min(...series)).toBeLessThanOrEqual(series[0]);
	});

	describe('auction history over a year', () => {
		const files = buildSeedDays(400, '2026-12-07');
		const auctionsOn = (file: DayFile) => file.listings.filter((l) => l.server_type === 'auction');

		it('lists every fixture on the last day at the price the live feed gives it then', () => {
			const last = new Map(auctionsOn(files[files.length - 1]).map((l) => [l.id, l.price]));
			const tick = Math.floor((Date.parse('2026-12-07T00:00:00Z') - 5 * 60_000) / AUCTION_TICK_MS);
			const live = (raw: (typeof AUCTION_FIXTURES)[number]) =>
				withPrice(raw, driftedPrice(raw.Prices.monthly.EUR, raw.Id, tick)).Prices.monthly.EUR;
			for (const raw of AUCTION_FIXTURES) {
				expect(last.get(raw.Id)).toBeCloseTo(live(raw), 2);
			}
		});

		it('has departures on most days', () => {
			let withDeparture = 0;
			for (let i = 1; i < files.length; i++) {
				const today = new Set(auctionsOn(files[i]).map((l) => l.id));
				if (auctionsOn(files[i - 1]).some((l) => !today.has(l.id))) withDeparture++;
			}
			expect(withDeparture / (files.length - 1)).toBeGreaterThan(0.8);
		});

		it('keeps the daily auction count steady, then settles to the fixtures', () => {
			const counts = files.map((f) => auctionsOn(f).length);
			const steady = counts.slice(0, -SETTLE_DAYS);
			const average = steady.reduce((a, b) => a + b, 0) / steady.length;
			for (const count of steady) {
				expect(count).toBeGreaterThanOrEqual(0.85 * average);
				expect(count).toBeLessThanOrEqual(1.15 * average);
			}
			expect(counts.at(-1)).toBe(AUCTION_FIXTURES.length);
		});

		it('never raises the price of a listing during its life', () => {
			const series = new Map<number, number[]>();
			for (const file of files) {
				for (const l of auctionsOn(file)) series.set(l.id, [...(series.get(l.id) ?? []), l.price]);
			}
			for (const prices of series.values()) {
				for (let i = 1; i < prices.length; i++) expect(prices[i]).toBeLessThanOrEqual(prices[i - 1]);
			}
		});

		it('builds the maximum range in a few seconds', () => {
			const started = Date.now();
			buildSeedDays(730, '2026-12-07');
			const elapsed = Date.now() - started;
			console.info(`buildSeedDays(730) took ${elapsed} ms`);
			expect(elapsed).toBeLessThan(10_000);
		});
	});
});

describe('auctionFeedAt', () => {
	it('schedules every next price drop within the hour after the tick', () => {
		const tick = Math.floor(Date.parse('2026-12-07T12:00:00Z') / AUCTION_TICK_MS);
		const start = (tick * AUCTION_TICK_MS) / 1000;
		const timers = auctionFeedAt(tick)
			.filter((s) => !s.Prices.fixed && s.Timer)
			.map((s) => s.Timer!.ReduceNextTimestamp! - start);
		expect(timers.length).toBeGreaterThan(0);
		expect(Math.min(...timers)).toBeGreaterThanOrEqual(60);
		expect(Math.max(...timers)).toBeLessThanOrEqual(3600);
	});
});
