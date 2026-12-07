/**
 * Writes an import's results: the snapshot to KV, today's day file to R2, and
 * the 90-day and all-time histories back to KV.
 */

import {
	buildHistory,
	dayFileKey,
	daysBefore,
	encodeHistory,
	extendHistory,
	foldIntoDay,
	HISTORY_ALL_KEY,
	HISTORY_ALL_META_KEY,
	HISTORY_EXTEND_MAX_DAYS,
	HISTORY_KEY,
	HISTORY_WINDOW_DAYS,
	historyMeta,
	decodeHistory,
	parseDayFile,
	parseSnapshot,
	SNAPSHOT_KEY,
	SNAPSHOT_VERSION,
	utcDay,
	type DayFile,
	type Listing,
	type Snapshot,
} from '@server-radar/core';

export async function readSnapshot(data: KVNamespace): Promise<Snapshot | null> {
	return parseSnapshot(await data.get(SNAPSHOT_KEY, 'json'));
}

export async function publishSnapshot(data: KVNamespace, listings: Listing[], generatedAt: Date): Promise<void> {
	const snapshot: Snapshot = {
		version: SNAPSHOT_VERSION,
		generated_at: generatedAt.toISOString(),
		listings,
	};
	await data.put(SNAPSHOT_KEY, JSON.stringify(snapshot));
}

async function readDayFile(archive: R2Bucket, day: string): Promise<DayFile | null> {
	const object = await archive.get(dayFileKey(day));
	return object ? parseDayFile(await object.json<unknown>()) : null;
}

/** A day file, or null when there is none; throws when there is one it cannot read. */
async function readDayFileStrict(archive: R2Bucket, day: string): Promise<DayFile | null> {
	const object = await archive.get(dayFileKey(day));
	if (!object) return null;
	const file = parseDayFile(await object.json<unknown>());
	if (!file) throw new Error(`day file ${day} cannot be read`);
	return file;
}

/** Folds one import into today's day file, keeping each listing's lowest price. */
export async function foldDayFile(archive: R2Bucket, listings: Listing[], now: Date): Promise<void> {
	const day = utcDay(now);
	const existing = await readDayFile(archive, day);
	const file = foldIntoDay(existing, day, listings, now.toISOString());
	await archive.put(dayFileKey(day), JSON.stringify(file), {
		httpMetadata: { contentType: 'application/json' },
	});
}

/** Rebuilds the history from the last `HISTORY_WINDOW_DAYS` day files. Missing days are skipped. */
export async function rebuildHistory(data: KVNamespace, archive: R2Bucket, now: Date): Promise<void> {
	const today = utcDay(now);
	const days = Array.from({ length: HISTORY_WINDOW_DAYS }, (_, i) => daysBefore(today, i));
	const loaded = await Promise.all(days.map((day) => readDayFile(archive, day)));
	const files = loaded.filter((file): file is DayFile => file !== null);
	const history = buildHistory(files, now.toISOString());
	await data.put(HISTORY_KEY, JSON.stringify(encodeHistory(history)));
}

const DAY_FILE_PREFIX = 'history/days/';

/** The earliest day in the archive, or null when it is empty. Keys sort by date. */
async function firstArchivedDay(archive: R2Bucket): Promise<string | null> {
	const { objects } = await archive.list({ prefix: DAY_FILE_PREFIX, limit: 1 });
	const key = objects[0]?.key;
	return key ? key.slice(DAY_FILE_PREFIX.length, DAY_FILE_PREFIX.length + 10) : null;
}

/**
 * Folds the next day files into the all-time history and publishes it with
 * its meta: from the last day it folded (which may have grown since) onwards,
 * at most `HISTORY_EXTEND_MAX_DAYS` per call. Starts over from the earliest
 * day file when there is no history yet, or when an older day file has
 * appeared since (a backfill). A day file it cannot read stops it, so the
 * day is not passed over for good. Returns the last day folded.
 */
export async function extendAllHistory(data: KVNamespace, archive: R2Bucket, now: Date): Promise<string | null> {
	const today = utcDay(now);
	const first = await firstArchivedDay(archive);
	if (!first) return null;

	let previous = decodeHistory(await data.get(HISTORY_ALL_KEY, 'json'));
	if (previous && (!previous.through || (previous.days[0] !== undefined && first < previous.days[0]))) {
		previous = null;
	}

	const days: string[] = [];
	for (let day = previous?.through ?? first; day <= today && days.length < HISTORY_EXTEND_MAX_DAYS; day = daysBefore(day, -1)) {
		days.push(day);
	}
	const loaded = await Promise.all(days.map((day) => readDayFileStrict(archive, day)));
	const files = loaded.filter((file): file is DayFile => file !== null);
	const through = days.at(-1) ?? today;

	const history = extendHistory(previous, files, through, now.toISOString());
	await data.put(HISTORY_ALL_KEY, JSON.stringify(encodeHistory(history)));
	await data.put(HISTORY_ALL_META_KEY, JSON.stringify(historyMeta(history)));
	return through;
}
