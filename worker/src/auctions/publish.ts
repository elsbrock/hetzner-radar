/**
 * Writes an import's results: the snapshot to KV, today's day file to R2, and
 * the 90-day history back to KV.
 */

import {
	buildHistory,
	dayFileKey,
	daysBefore,
	encodeHistory,
	foldIntoDay,
	HISTORY_KEY,
	HISTORY_WINDOW_DAYS,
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
