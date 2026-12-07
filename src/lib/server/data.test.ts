import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	HISTORY_KEY,
	SNAPSHOT_KEY,
	SNAPSHOT_VERSION,
	buildHistory,
	encodeHistory,
	type Listing
} from '@server-radar/core';
import { getHistory, getSnapshot, resetDataCache, type DataNamespace } from './data';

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
