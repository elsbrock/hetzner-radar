import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	HISTORY_ALL_KEY,
	HISTORY_ALL_META_KEY,
	HISTORY_KEY,
	SNAPSHOT_KEY,
	SNAPSHOT_VERSION,
	buildHistory,
	daysBefore,
	encodeHistory,
	historyMeta,
	type DayFile,
	type Listing
} from '@server-radar/core';
import {
	getHistory,
	getHistoryRange,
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
		const recent = buildHistory(days('2026-12-06', 90), 'r');
		const all = buildHistory(days('2026-12-06', 500), 'a', Infinity);

		it('serves a cut of the all-time history for a longer range', async () => {
			const { kv } = kvWith({
				[HISTORY_KEY]: encodeHistory(recent),
				[HISTORY_ALL_KEY]: encodeHistory(all),
				[HISTORY_ALL_META_KEY]: historyMeta(all)
			});
			const year = await getHistoryRange(kv, '1y');
			expect(year.range).toBe('1y');
			expect(year.ranges).toEqual(['90d', '1y', 'all']);
			expect(year.history?.days).toHaveLength(365);
			expect((await getHistoryRange(kv, 'all')).history?.days).toHaveLength(500);
		});

		it('falls back to 90 days while there is no longer history', async () => {
			const { kv, get } = kvWith({ [HISTORY_KEY]: encodeHistory(recent) });
			const result = await getHistoryRange(kv, 'all');
			expect(result.range).toBe('90d');
			expect(result.ranges).toEqual(['90d']);
			expect(result.history?.days).toHaveLength(90);
			expect(get).not.toHaveBeenCalledWith(HISTORY_ALL_KEY, expect.anything());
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
