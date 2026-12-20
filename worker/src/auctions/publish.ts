/**
 * Writes an import's results: the snapshot to KV, today's day file to R2, and
 * the 90-day history, the months of the long history and the statistics of
 * its long ranges back to KV.
 */

import {
	availableRanges,
	buildHistory,
	computeStatisticsOver,
	dayFileKey,
	daysBefore,
	decodeHistory,
	encodeHistory,
	extendHistory,
	foldIntoDay,
	HISTORY_KEY,
	HISTORY_MONTHS_KEY,
	HISTORY_WINDOW_DAYS,
	historyMeta,
	historyMonthKey,
	monthDays,
	monthsMeta,
	nextMonth,
	parseHistoryMonths,
	parseDayFile,
	parseSnapshot,
	rangeStart,
	sliceHistory,
	SNAPSHOT_KEY,
	SNAPSHOT_VERSION,
	STATISTICS_VERSION,
	statisticsKey,
	utcDay,
	type DayFile,
	type History,
	type Listing,
	type Snapshot,
	type StoredStatistics,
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
 * Builds the next due month of the long history (see `nextMonth`) and records
 * it, one month per call, so an import never holds more than a month of it.
 * `refresh` rebuilds the current month. Returns today once nothing is left to
 * build, an earlier day while some is, and null while the archive is empty.
 * A day file it cannot read stops it, so the month is not recorded as built.
 */
export async function extendMonthlyHistory(data: KVNamespace, archive: R2Bucket, now: Date, refresh: boolean): Promise<string | null> {
	const today = utcDay(now);
	const first = await firstArchivedDay(archive);
	if (!first) return null;

	const stored = parseHistoryMonths(await data.get(HISTORY_MONTHS_KEY, 'json'));
	const { month, record } = nextMonth(stored, first, today, refresh);
	if (month) {
		const bounds = monthDays(month);
		const from = bounds.first < record.first_day ? record.first_day : bounds.first;
		const to = bounds.last < today ? bounds.last : today;
		// One day file at a time: holding a month of them at once doubles the peak memory.
		let history = buildHistory([], now.toISOString());
		for (let day = from; day <= to; day = daysBefore(day, -1)) {
			const file = await readDayFileStrict(archive, day);
			if (file) history = extendHistory(history, [file], day, now.toISOString());
		}
		await data.put(historyMonthKey(month), JSON.stringify(encodeHistory(history)));
		record.months[month] = { ...historyMeta(history), built_at: now.toISOString() };
		await data.put(HISTORY_MONTHS_KEY, JSON.stringify(record));
	}
	return nextMonth(record, first, today, false).month === null ? today : daysBefore(today, 1);
}

/**
 * Computes the statistics of each long range (a year, all of it) from the
 * months and stores them, so the statistics page reads one value instead of
 * every month. Reads a month at a time, as the page would. Does nothing until
 * the months are built up to today.
 */
export async function publishStatistics(data: KVNamespace, now: Date): Promise<void> {
	const record = parseHistoryMonths(await data.get(HISTORY_MONTHS_KEY, 'json'));
	const meta = monthsMeta(record, utcDay(now));
	if (!record || !meta?.last_day) return;
	for (const range of availableRanges(meta)) {
		if (range === '90d') continue;
		const start = rangeStart(range, meta.last_day);
		const months = Object.keys(record.months)
			.sort()
			.filter((month) => !start || monthDays(month).last >= start);
		const stored: StoredStatistics = {
			version: STATISTICS_VERSION,
			range,
			generated_at: meta.generated_at,
			stats: await computeStatisticsOver(readMonths(data, months, start)),
		};
		await data.put(statisticsKey(range), JSON.stringify(stored));
	}
}

/** Months of the long history, oldest first, the first cut to start on `start`. A missing one stops it. */
async function* readMonths(data: KVNamespace, months: string[], start: string | null): AsyncGenerator<History> {
	for (const month of months) {
		const history = decodeHistory(await data.get(historyMonthKey(month), 'json'));
		if (!history) throw new Error(`history month ${month} is missing or unreadable`);
		yield start && history.days[0] < start ? sliceHistory(history, start) : history;
	}
}
