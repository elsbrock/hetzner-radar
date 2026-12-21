import {
	HISTORY_KEY,
	HISTORY_MONTHS_KEY,
	SNAPSHOT_KEY,
	availableRanges,
	decodeHistory,
	historyMonthKey,
	monthDays,
	monthsMeta,
	parseHistoryMonths,
	parseSnapshot,
	parseStoredStatistics,
	rangeStart,
	sliceHistory,
	snapshotState,
	statisticsKey,
	utcDay,
	type CloudStatusData,
	type EngineRpc,
	type History,
	type HistoryMeta,
	type HistoryMonths,
	type HistoryRange,
	type HistoryState,
	type Snapshot,
	type SnapshotState,
	type StoredStatistics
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
const CLOUD_TTL_MS = 30_000;
/** Cloud status is an extra on the pages that use this; they do not wait longer for it. */
const CLOUD_TIMEOUT_MS = 1_000;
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
let monthsEntry: Entry<HistoryMonths | null> | null = null;
let cloudEntry: Entry<CloudStatusData | null> | null = null;

async function cached<T>(
	entry: Entry<T> | null,
	ttl: number,
	now: number,
	load: () => Promise<T>,
	store: (e: Entry<T>) => void
): Promise<T> {
	if (entry && entry.expires > now) return entry.value;
	if (entry?.pending) {
		try {
			return await entry.pending;
		} catch {
			// Another request's load: if that request ended first, its promise can never settle
			// here (Workers keep promises to their request). Load it in this one.
		}
	}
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

/**
 * The engine's cloud status for pages that only add it to something else: the
 * last good one when the engine is slow or does not answer, null without any.
 */
export async function getCloudStatus(
	engine: Pick<EngineRpc, 'getStatus'> | undefined,
	now: number = Date.now()
): Promise<CloudStatusData | null> {
	if (!engine) return null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await cached(
			cloudEntry,
			CLOUD_TTL_MS,
			now,
			() =>
				Promise.race([
					engine.getStatus(),
					new Promise<never>((_, reject) => {
						timer = setTimeout(() => reject(new Error('timed out')), CLOUD_TIMEOUT_MS);
					})
				]),
			(e) => (cloudEntry = e)
		);
	} catch (error) {
		console.error('cloud status read failed', error);
		return cloudEntry?.value ?? null;
	} finally {
		clearTimeout(timer);
	}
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

/** Which months of the long history are built. Small; read with every history request. */
async function getHistoryMonths(kv: DataNamespace, now: number): Promise<HistoryMonths | null> {
	try {
		return await cached(
			monthsEntry,
			HISTORY_TTL_MS,
			now,
			async () =>
				parseHistoryMonths(
					await kv.get(HISTORY_MONTHS_KEY, { type: 'json', cacheTtl: KV_CACHE_TTL_S })
				),
			(e) => (monthsEntry = e)
		);
	} catch (error) {
		console.error('history months read failed', error);
		return monthsEntry?.value ?? null;
	}
}

/** How far the long history reaches, or null while it is not built up to today. */
export async function getHistoryMeta(
	kv: DataNamespace | undefined,
	now: number = Date.now()
): Promise<HistoryMeta | null> {
	if (!kv) return null;
	return monthsMeta(await getHistoryMonths(kv, now), utcDay(now));
}

export interface HistoryRangeResult {
	state: HistoryState;
	/** The range served: the one asked for, or 90 days when that is not available. */
	range: HistoryRange;
	/** The ranges worth offering right now. */
	ranges: HistoryRange[];
	/** When the data served was built; changes whenever it does. Null without data. */
	generated_at: string | null;
	reconstructed_through: string | null;
	/**
	 * The history in the range, oldest first: the 90-day history whole, a
	 * longer range one month at a time, each read when asked for and not kept,
	 * so a long range is never held in memory whole.
	 */
	parts(): AsyncGenerator<History>;
}

/**
 * The history for a range: the 90-day history, or the months of the long one
 * that the range covers. A longer range that is not available falls back to
 * 90 days, so a shared link shows a chart rather than nothing.
 */
export async function getHistoryRange(
	kv: DataNamespace | undefined,
	requested: HistoryRange,
	now: number = Date.now()
): Promise<HistoryRangeResult> {
	const record = kv ? await getHistoryMonths(kv, now) : null;
	const meta = monthsMeta(record, utcDay(now));
	const ranges = availableRanges(meta);

	if (kv && record && meta?.last_day && requested !== '90d' && ranges.includes(requested)) {
		const start = rangeStart(requested, meta.last_day);
		const months = Object.keys(record.months)
			.sort()
			.filter((month) => !start || monthDays(month).last >= start);
		const marked = meta.reconstructed_through;
		return {
			state: 'available',
			range: requested,
			ranges,
			generated_at: meta.generated_at,
			reconstructed_through: marked && (!start || marked >= start) ? marked : null,
			parts: () => readMonths(kv, months, start)
		};
	}

	const { history, state } = await getHistory(kv, now);
	return {
		state,
		range: '90d',
		ranges,
		generated_at: history?.generated_at ?? null,
		reconstructed_through: history?.reconstructed_through ?? null,
		async *parts() {
			if (history) yield history;
		}
	};
}

/** Months of the long history, oldest first, the first cut to start on `start`. */
async function* readMonths(
	kv: DataNamespace,
	months: string[],
	start: string | null
): AsyncGenerator<History> {
	for (const month of months) {
		const history = await readMonth(kv, month);
		if (!history) continue;
		yield start && history.days[0] < start ? sliceHistory(history, start) : history;
	}
}

async function readMonth(kv: DataNamespace, month: string): Promise<History | null> {
	const value = await kv.get(historyMonthKey(month), { type: 'json', cacheTtl: KV_CACHE_TTL_S });
	const history = decodeHistory(value);
	if (!history) console.error(`history month ${month} is missing or unreadable`);
	return history;
}

/**
 * The months of the long history a server was last listed in, oldest first;
 * empty when none has it, null while they are not built up to today. For one
 * gone before the 90-day history begins (`before`, its first day): the months
 * are searched back from there, one at a time, to the first without it.
 */
export async function getMonthsOf(
	kv: DataNamespace | undefined,
	id: number,
	before: string | undefined,
	now: number = Date.now()
): Promise<History[] | null> {
	const record = kv ? await getHistoryMonths(kv, now) : null;
	if (!kv || !record || !monthsMeta(record, utcDay(now))) return null;
	const months = Object.keys(record.months)
		.sort()
		.filter((month) => !before || monthDays(month).first < before);
	const found: History[] = [];
	for (const month of months.reverse()) {
		const history = await readMonth(kv, month);
		if (history?.listings.some((l) => l.id === id)) found.unshift(history);
		else if (found.length) break;
	}
	return found;
}

/**
 * The statistics of a long range as the engine stored them with its hourly
 * rebuild, or null when there are none of this version. Not kept per isolate:
 * one read of a small value, cached at the edge.
 */
export async function getStoredStatistics(
	kv: DataNamespace | undefined,
	range: HistoryRange
): Promise<StoredStatistics | null> {
	if (!kv || range === '90d') return null;
	try {
		const value = await kv.get(statisticsKey(range), { type: 'json', cacheTtl: KV_CACHE_TTL_S });
		return parseStoredStatistics(value, range);
	} catch (error) {
		console.error(`stored statistics for ${range} are unreadable`, error);
		return null;
	}
}

/** For tests: forget the per-isolate copies. */
export function resetDataCache() {
	snapshotEntry = null;
	historyEntry = null;
	monthsEntry = null;
	cloudEntry = null;
}
