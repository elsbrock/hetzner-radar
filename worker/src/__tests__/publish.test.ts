import { describe, expect, it } from 'vitest';
import { decodeHistory, dayFileKey, HISTORY_KEY, parseSnapshot, SNAPSHOT_KEY, type Listing } from '@server-radar/core';
import { foldDayFile, publishSnapshot, readSnapshot, rebuildHistory } from '../auctions/publish';
import { historyRebuildDue } from '../auctions/run-import';
import { buildSeedDays } from '../dev/seed';
import { AUCTION_TICK_MS, auctionFeedAt } from '../dev/fixtures';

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
