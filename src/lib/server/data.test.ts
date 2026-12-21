import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	HISTORY_KEY,
	HISTORY_MONTHS_KEY,
	HISTORY_MONTHS_VERSION,
	SNAPSHOT_KEY,
	SNAPSHOT_VERSION,
	buildHistory,
	daysBefore,
	encodeHistory,
	historyMeta,
	historyMonthKey,
	listingPrices,
	monthOf,
	type CloudStatusData,
	type DayFile,
	type Listing
} from '@server-radar/core';
import {
	getCloudStatus,
	getHistory,
	getHistoryRange,
	getMonthsOf,
	getSnapshot,
	resetDataCache,
	type DataNamespace
} from './data';

const listing = { id: 1, price: 40, ipv4_price: 1.7 } as Listing;

function kvWith(values: Record<string, unknown>) {
	const get = vi.fn(async (key: string) => values[key] ?? null);
	return { kv: { get } as DataNamespace, get };
}

describe('data layer', () => {
	beforeEach(() => resetDataCache());

	it('reports a missing binding or key as unavailable', async () => {
		expect((await getSnapshot(undefined)).state).toBe('unavailable');
		expect((await getSnapshot(kvWith({}).kv)).state).toBe('unavailable');
		expect((await getHistory(kvWith({}).kv)).state).toBe('unavailable');
	});

	it('keeps the last cloud status when the engine fails or is slow', async () => {
		vi.useFakeTimers();
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		try {
			const now = Date.parse('2026-12-07T12:00:00Z');
			const status = { lastUpdated: '2026-12-07T11:59:30Z' } as CloudStatusData;
			const getStatus = vi.fn(async () => status);

			expect(await getCloudStatus(undefined, now)).toBeNull();
			expect(
				await getCloudStatus({ getStatus: () => Promise.reject(new Error('down')) })
			).toBeNull();

			expect(await getCloudStatus({ getStatus }, now)).toBe(status);
			expect(await getCloudStatus({ getStatus }, now + 1000)).toBe(status);
			expect(getStatus).toHaveBeenCalledTimes(1);

			const slow = getCloudStatus({ getStatus: () => new Promise(() => {}) }, now + 60_000);
			await vi.advanceTimersByTimeAsync(1_000);
			expect(await slow).toBe(status);
		} finally {
			error.mockRestore();
			vi.useRealTimers();
		}
	});

	it('classifies snapshot age and caches it per isolate', async () => {
		const now = Date.parse('2026-12-07T12:00:00Z');
		const { kv, get } = kvWith({
			[SNAPSHOT_KEY]: {
				version: SNAPSHOT_VERSION,
				generated_at: '2026-12-07T11:20:00Z',
				listings: [listing]
			}
		});
		const first = await getSnapshot(kv, now);
		expect(first.state).toBe('stale');
		expect(first.snapshot?.listings).toHaveLength(1);
		await getSnapshot(kv, now + 1000);
		expect(get).toHaveBeenCalledTimes(1);
		await getSnapshot(kv, now + 61_000);
		expect(get).toHaveBeenCalledTimes(2);
	});

	it("loads the snapshot itself when the read it waited on, another request's, fails", async () => {
		const now = Date.parse('2026-12-07T12:00:00Z');
		const snapshot = {
			version: SNAPSHOT_VERSION,
			generated_at: '2026-12-07T11:59:00Z',
			listings: [listing]
		};
		// The first read never succeeds: on Workers, a promise whose request has ended rejects
		// for every other request that awaits it.
		let fail: (error: Error) => void = () => {};
		const get = vi
			.fn()
			.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)))
			.mockImplementation(async () => snapshot);
		const kv = { get } as DataNamespace;
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const first = getSnapshot(kv, now);
		const second = getSnapshot(kv, now);
		fail(new Error('This promise was created by a request that has since ended'));
		expect((await first).snapshot).toBeNull();
		expect((await second).snapshot?.listings).toHaveLength(1);
		expect(get).toHaveBeenCalledTimes(2);
	});

	it('decodes the history blob', async () => {
		const history = buildHistory(
			[{ version: 1, day: '2026-12-06', updated_at: '2026-12-06T23:55:00Z', listings: [listing] }],
			'2026-12-07T00:00:00Z'
		);
		const { kv } = kvWith({ [HISTORY_KEY]: encodeHistory(history) });
		const result = await getHistory(kv);
		expect(result.state).toBe('available');
		expect(result.history?.days).toEqual(['2026-12-06']);
	});

	describe('ranges', () => {
		const dayFile = (day: string): DayFile => ({
			version: 1,
			day,
			updated_at: day,
			listings: [listing]
		});
		const days = (last: string, count: number) =>
			Array.from({ length: count }, (_, i) => dayFile(daysBefore(last, count - 1 - i)));
		const now = Date.parse('2026-12-07T12:00:00Z');
		const recent = buildHistory(days('2026-12-06', 90), 'r');
		const files = days('2026-12-06', 500);
		const monthNames = [...new Set(files.map((f) => monthOf(f.day)))];
		const monthValues = Object.fromEntries(
			monthNames.map((m) => [
				m,
				buildHistory(
					files.filter((f) => monthOf(f.day) === m),
					`built ${m}`,
					Infinity
				)
			])
		);
		const record = (months: string[]) => ({
			version: HISTORY_MONTHS_VERSION,
			first_day: files[0].day,
			months: Object.fromEntries(
				months.map((m) => [m, { ...historyMeta(monthValues[m]), built_at: '2026-12-07T10:00:00Z' }])
			)
		});
		const values = (months: string[]) => ({
			[HISTORY_KEY]: encodeHistory(recent),
			[HISTORY_MONTHS_KEY]: record(months),
			...Object.fromEntries(months.map((m) => [historyMonthKey(m), encodeHistory(monthValues[m])]))
		});
		async function daysOf(result: Awaited<ReturnType<typeof getHistoryRange>>) {
			const out: string[] = [];
			for await (const part of result.parts()) out.push(...part.days);
			return out;
		}

		it('serves a longer range a month at a time, reading only the months it covers', async () => {
			const { kv, get } = kvWith(values(monthNames));
			const year = await getHistoryRange(kv, '1y', now);
			expect(year.range).toBe('1y');
			expect(year.ranges).toEqual(['90d', '1y', 'all']);
			const yearDays = await daysOf(year);
			expect(yearDays).toHaveLength(365);
			expect(yearDays[0]).toBe(daysBefore('2026-12-06', 364));
			expect(get).not.toHaveBeenCalledWith(historyMonthKey(monthNames[0]), expect.anything());

			const all = await getHistoryRange(kv, 'all', now);
			expect(await daysOf(all)).toEqual(files.map((f) => f.day));
		});

		it('finds the months a server gone before the 90 days was listed in', async () => {
			const old = { ...listing, id: 2 };
			// From the last day of one month to the first of the next.
			const [first, second] = [monthNames[3], monthNames[4]];
			const seen = files.filter(
				(f, i) =>
					(monthOf(f.day) === first && monthOf(files[i + 1].day) === second) ||
					(monthOf(f.day) === second && monthOf(files[i - 1].day) === first)
			);
			const data: Record<string, unknown> = values(monthNames);
			for (const { day } of seen) {
				const month = files.filter((f) => monthOf(f.day) === monthOf(day));
				data[historyMonthKey(monthOf(day))] = encodeHistory(
					buildHistory(
						month.map((f) => (f.day === day ? { ...f, listings: [listing, old] } : f)),
						'b',
						Infinity
					)
				);
			}
			const { kv, get } = kvWith(data);
			const found = await getMonthsOf(kv, 2, recent.days[0], now);
			expect(found!.flatMap((h) => listingPrices(h, 2)).map((p) => p.day)).toEqual(
				seen.map((f) => f.day)
			);
			// Not the months the 90 days cover, and none further back than needed.
			const read = get.mock.calls.map(([key]) => key);
			expect(read).not.toContain(historyMonthKey('2026-12'));
			expect(read).toContain(historyMonthKey(monthNames[2]));
			expect(read).not.toContain(historyMonthKey(monthNames[1]));

			expect(await getMonthsOf(kv, 3, recent.days[0], now)).toEqual([]);
			// Not "none has it" while the months are missing or still being built.
			for (const kv of [kvWith({}).kv, kvWith(values(monthNames.slice(0, -1))).kv]) {
				resetDataCache();
				expect(await getMonthsOf(kv, 2, undefined, now)).toBeNull();
			}
		});

		it('falls back to 90 days while the months are missing or not built up to today', async () => {
			for (const kv of [
				kvWith({ [HISTORY_KEY]: encodeHistory(recent) }).kv,
				kvWith(values(monthNames.slice(0, -1))).kv
			]) {
				resetDataCache();
				const result = await getHistoryRange(kv, 'all', now);
				expect(result.range).toBe('90d');
				expect(result.ranges).toEqual(['90d']);
				expect(await daysOf(result)).toHaveLength(90);
			}
		});
	});

	it('keeps serving the last good value when KV fails', async () => {
		const now = Date.parse('2026-12-07T12:00:00Z');
		const good = { version: SNAPSHOT_VERSION, generated_at: '2026-12-07T11:58:00Z', listings: [] };
		const get = vi.fn().mockResolvedValueOnce(good).mockRejectedValueOnce(new Error('kv down'));
		const kv = { get } as DataNamespace;
		expect((await getSnapshot(kv, now)).state).toBe('fresh');
		const later = await getSnapshot(kv, now + 61_000);
		expect(later.snapshot).not.toBeNull();
	});
});
