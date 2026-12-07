import {
	HISTORY_KEY,
	SNAPSHOT_KEY,
	decodeHistory,
	parseSnapshot,
	snapshotState,
	type History,
	type HistoryState,
	type Snapshot,
	type SnapshotState
} from '@server-radar/core';

/**
 * The app's read side of the engine's output. The engine writes the snapshot
 * every few minutes and the history at most hourly; this module reads them
 * from KV and keeps a copy per isolate so a page view rarely touches KV.
 */

/** The subset of a KV namespace the app uses. */
export interface DataNamespace {
	get(key: string, options: { type: 'json'; cacheTtl?: number }): Promise<unknown>;
}

const SNAPSHOT_TTL_MS = 60_000;
const HISTORY_TTL_MS = 10 * 60_000;
/** KV's own edge cache, in seconds (minimum 30). */
const KV_CACHE_TTL_S = 60;

interface Entry<T> {
	value: T;
	expires: number;
	pending?: Promise<T>;
}

let snapshotEntry: Entry<Snapshot | null> | null = null;
let historyEntry: Entry<History | null> | null = null;

async function cached<T>(
	entry: Entry<T> | null,
	ttl: number,
	now: number,
	load: () => Promise<T>,
	store: (e: Entry<T>) => void
): Promise<T> {
	if (entry && entry.expires > now) return entry.value;
	if (entry?.pending) return entry.pending;
	const pending = load();
	store({ value: entry?.value as T, expires: 0, pending });
	try {
		const value = await pending;
		store({ value, expires: now + ttl });
		return value;
	} catch (error) {
		// Keep serving the last good value; retry on the next request.
		store({ value: entry?.value as T, expires: 0 });
		throw error;
	}
}

export interface SnapshotResult {
	snapshot: Snapshot | null;
	state: SnapshotState;
}

export async function getSnapshot(
	kv: DataNamespace | undefined,
	now: number = Date.now()
): Promise<SnapshotResult> {
	if (!kv) return { snapshot: null, state: 'unavailable' };
	let snapshot: Snapshot | null = null;
	try {
		snapshot = await cached(
			snapshotEntry,
			SNAPSHOT_TTL_MS,
			now,
			async () =>
				parseSnapshot(await kv.get(SNAPSHOT_KEY, { type: 'json', cacheTtl: KV_CACHE_TTL_S })),
			(e) => (snapshotEntry = e)
		);
	} catch (error) {
		console.error('snapshot read failed', error);
		snapshot = snapshotEntry?.value ?? null;
	}
	return { snapshot, state: snapshotState(snapshot, now) };
}

export interface HistoryResult {
	history: History | null;
	state: HistoryState;
}

export async function getHistory(
	kv: DataNamespace | undefined,
	now: number = Date.now()
): Promise<HistoryResult> {
	if (!kv) return { history: null, state: 'unavailable' };
	let history: History | null = null;
	try {
		history = await cached(
			historyEntry,
			HISTORY_TTL_MS,
			now,
			async () =>
				decodeHistory(await kv.get(HISTORY_KEY, { type: 'json', cacheTtl: KV_CACHE_TTL_S })),
			(e) => (historyEntry = e)
		);
	} catch (error) {
		console.error('history read failed', error);
		history = historyEntry?.value ?? null;
	}
	return { history, state: history && history.days.length > 0 ? 'available' : 'unavailable' };
}

/** For tests: forget the per-isolate copies. */
export function resetDataCache() {
	snapshotEntry = null;
	historyEntry = null;
}
