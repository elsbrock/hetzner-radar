import {
	HISTORY_ALL_KEY,
	HISTORY_ALL_META_KEY,
	HISTORY_KEY,
	SNAPSHOT_KEY,
	availableRanges,
	decodeHistory,
	parseHistoryMeta,
	parseSnapshot,
	rangeStart,
	sliceHistory,
	snapshotState,
	type History,
	type HistoryMeta,
	type HistoryRange,
	type HistoryState,
	type Snapshot,
	type SnapshotState
} from '@server-radar/core';

/**
 * The app's read side of the engine's output. The engine writes the snapshot
 * every minute and the history at most hourly; this module reads them
 * from KV and keeps a copy per isolate so a page view rarely touches KV.
 */

/** The subset of a KV namespace the app uses. */
export interface DataNamespace {
	get(key: string, options: { type: 'json'; cacheTtl?: number }): Promise<unknown>;
}

const SNAPSHOT_TTL_MS = 30_000;
const HISTORY_TTL_MS = 10 * 60_000;
/** KV's own edge cache, in seconds (minimum 30). */
const KV_CACHE_TTL_S = 30;

interface Entry<T> {
	value: T;
	expires: number;
	pending?: Promise<T>;
}

let snapshotEntry: Entry<Snapshot | null> | null = null;
let historyEntry: Entry<History | null> | null = null;
let metaEntry: Entry<HistoryMeta | null> | null = null;
let allHistoryEntry: Entry<History | null> | null = null;
/** Range cuts of the all-time history, for the version they were cut from. */
let slices: { at: string; byRange: Map<HistoryRange, History> } | null = null;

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
	let snapshot: Snapshot | null;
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
	let history: History | null;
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

/** How far the all-time history reaches. Small; read with every history request. */
export async function getHistoryMeta(
	kv: DataNamespace | undefined,
	now: number = Date.now()
): Promise<HistoryMeta | null> {
	if (!kv) return null;
	try {
		return await cached(
			metaEntry,
			HISTORY_TTL_MS,
			now,
			async () =>
				parseHistoryMeta(
					await kv.get(HISTORY_ALL_META_KEY, { type: 'json', cacheTtl: KV_CACHE_TTL_S })
				),
			(e) => (metaEntry = e)
		);
	} catch (error) {
		console.error('history meta read failed', error);
		return metaEntry?.value ?? null;
	}
}

/** The all-time history: several MB, so read only for a range longer than 90 days. */
async function getAllHistory(kv: DataNamespace, now: number): Promise<History | null> {
	try {
		return await cached(
			allHistoryEntry,
			HISTORY_TTL_MS,
			now,
			async () =>
				decodeHistory(await kv.get(HISTORY_ALL_KEY, { type: 'json', cacheTtl: KV_CACHE_TTL_S })),
			(e) => (allHistoryEntry = e)
		);
	} catch (error) {
		console.error('all-time history read failed', error);
		return allHistoryEntry?.value ?? null;
	}
}

export interface HistoryRangeResult extends HistoryResult {
	/** The range served: the one asked for, or 90 days when that is not available. */
	range: HistoryRange;
	/** The ranges worth offering right now. */
	ranges: HistoryRange[];
}

/**
 * The history for a range: the 90-day history, or a cut of the all-time one.
 * A longer range that is not available falls back to 90 days, so a shared
 * link shows a chart rather than nothing.
 */
export async function getHistoryRange(
	kv: DataNamespace | undefined,
	requested: HistoryRange,
	now: number = Date.now()
): Promise<HistoryRangeResult> {
	const ranges = availableRanges(await getHistoryMeta(kv, now));
	const all =
		kv && requested !== '90d' && ranges.includes(requested) ? await getAllHistory(kv, now) : null;
	const lastDay = all?.days.at(-1);
	if (!all || !lastDay) return { ...(await getHistory(kv, now)), range: '90d', ranges };

	if (slices?.at !== all.generated_at) slices = { at: all.generated_at, byRange: new Map() };
	let history = slices.byRange.get(requested);
	if (!history) {
		const start = rangeStart(requested, lastDay);
		history = start ? sliceHistory(all, start) : all;
		slices.byRange.set(requested, history);
	}
	return { history, state: 'available', range: requested, ranges };
}

/** For tests: forget the per-isolate copies. */
export function resetDataCache() {
	snapshotEntry = null;
	historyEntry = null;
	metaEntry = null;
	allHistoryEntry = null;
	slices = null;
}
