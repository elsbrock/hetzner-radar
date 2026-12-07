/**
 * Availability history. The dataset `cloud_availability_v2` holds state changes
 * only, not samples. Two implementations share one interface: Analytics Engine
 * in production, and memory in development.
 */

import type { AvailabilityChange, ServerTypeInfo } from './hetzner-cloud';

export interface HistoryQuery {
	startDate: string;
	endDate: string;
	serverTypeId?: number;
	locationId?: number;
}

export interface AvailabilityDataPoint {
	timestamp: string;
	serverTypeId: number;
	locationId: number;
	serverTypeName: string;
	locationName: string;
	available: boolean;
	availabilityRate?: number;
	/** The state in effect at the window start. Seeds the step function. */
	seed?: boolean;
}

export interface AvailabilityHistory {
	record(changes: AvailabilityChange[], serverTypes: ServerTypeInfo[]): void;
	query(options: HistoryQuery): Promise<AvailabilityDataPoint[]>;
}

/**
 * Upper bound on transition rows for one query, so a flapping period cannot
 * return an unbounded result.
 */
const MAX_EVENT_ROWS = 10_000;

/**
 * How far back to look for the transition that set the state entering the
 * window. This is the full Analytics Engine retention (three months), since a
 * scarce pair can hold one state for months. Scanning past retention costs nothing.
 */
const SEED_LOOKBACK_MS = 92 * 24 * 60 * 60 * 1000;

interface AnalyticsEngineResponse<Row> {
	success?: boolean;
	data?: Row[];
}

interface AnalyticsEventRow {
	timestamp: string;
	blob1: string;
	blob2: string;
	blob4?: string;
	blob5?: string;
	double1: number;
}

interface AnalyticsSeedRow {
	blob1: string;
	blob2: string;
	serverTypeName?: string;
	locationName?: string;
	availability: number;
}

/** Strips the millis and trailing Z that Analytics Engine's toDateTime() rejects. */
function formatForAE(isoDate: string): string {
	return isoDate.replace(/\.\d{3}Z$/, '').replace(/Z$/, '');
}

function aeTimestamp(ms: number): string {
	return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
}

export interface AnalyticsEngineCredentials {
	accountId?: string;
	bearerToken?: string;
}

export function analyticsEngineHistory(dataset: AnalyticsEngineDataset, credentials: AnalyticsEngineCredentials): AvailabilityHistory {
	return {
		record(changes, serverTypes) {
			const typeById = new Map(serverTypes.map((st) => [st.id, st]));
			for (const change of changes) {
				const type = typeById.get(change.serverTypeId);
				dataset.writeDataPoint({
					blobs: [String(change.serverTypeId), String(change.locationId), change.eventType, change.serverTypeName, change.locationName],
					doubles: [change.eventType === 'available' ? 1 : 0, type?.cores || 0, type?.memory || 0],
					indexes: [change.serverTypeName],
				});
			}
		},

		async query(options) {
			const { accountId, bearerToken } = credentials;
			if (!accountId || !bearerToken) {
				// The SQL API needs account credentials that the binding does not carry.
				console.warn('[history] CF_ACCOUNT_ID and CF_BEARER_TOKEN are required to query Analytics Engine');
				return [];
			}
			const [seedRows, eventRows] = await Promise.all([
				runQuery<AnalyticsSeedRow>(seedSql(options), accountId, bearerToken),
				runQuery<AnalyticsEventRow>(eventsSql(options), accountId, bearerToken),
			]);
			if (eventRows.length >= MAX_EVENT_ROWS) {
				console.warn(`[history] event query hit the ${MAX_EVENT_ROWS} row cap; history may be truncated`);
			}
			return [...seedRows.map((row) => toSeed(row, options.startDate)), ...eventRows.map(toEvent)];
		},
	};
}

function pairFilters(options: HistoryQuery): string[] {
	const filters: string[] = [];
	if (options.serverTypeId !== undefined) filters.push(`blob1 = '${options.serverTypeId}'`);
	if (options.locationId !== undefined) filters.push(`blob2 = '${options.locationId}'`);
	return filters;
}

/** Every transition in the window, oldest first, so the row cap drops the oldest. */
function eventsSql(options: HistoryQuery): string {
	const where = [
		`timestamp >= toDateTime('${formatForAE(options.startDate)}')`,
		`timestamp <= toDateTime('${formatForAE(options.endDate)}')`,
		...pairFilters(options),
	];
	return `SELECT timestamp, blob1, blob2, blob4, blob5, double1 FROM cloud_availability_v2 WHERE ${where.join(' AND ')} ORDER BY timestamp ASC LIMIT ${MAX_EVENT_ROWS}`;
}

/** The last transition before the window per pair: the state the window opens in. */
function seedSql(options: HistoryQuery): string {
	const seedStart = new Date(new Date(options.startDate).getTime() - SEED_LOOKBACK_MS).toISOString();
	const where = [
		`timestamp >= toDateTime('${formatForAE(seedStart)}')`,
		`timestamp < toDateTime('${formatForAE(options.startDate)}')`,
		...pairFilters(options),
	];
	return `SELECT blob1, blob2, argMax(blob4, timestamp) as serverTypeName, argMax(blob5, timestamp) as locationName, argMax(double1, timestamp) as availability FROM cloud_availability_v2 WHERE ${where.join(' AND ')} GROUP BY blob1, blob2`;
}

async function runQuery<Row>(sql: string, accountId: string, bearerToken: string): Promise<Row[]> {
	const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/analytics_engine/sql`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${bearerToken}` },
		body: sql,
	});
	if (!response.ok) {
		throw new Error(`Analytics Engine query failed: ${response.status} ${response.statusText} - ${await response.text()}`);
	}
	const result = await response.json<AnalyticsEngineResponse<Row> | Row[]>();
	// The envelope's `rows` is a count; only `data` is a row set.
	const data = Array.isArray(result) ? result : result.data;
	return Array.isArray(data) ? data : [];
}

function toEvent(row: AnalyticsEventRow): AvailabilityDataPoint {
	return {
		timestamp: row.timestamp,
		serverTypeId: parseInt(row.blob1, 10),
		locationId: parseInt(row.blob2, 10),
		serverTypeName: row.blob4 || `Server ${row.blob1}`,
		locationName: row.blob5 || `Location ${row.blob2}`,
		available: Number(row.double1) === 1,
		availabilityRate: Number(row.double1),
	};
}

/** Restamped to the window start: its real timestamp lies outside the window. */
function toSeed(row: AnalyticsSeedRow, startDate: string): AvailabilityDataPoint {
	return {
		timestamp: startDate,
		serverTypeId: parseInt(row.blob1, 10),
		locationId: parseInt(row.blob2, 10),
		serverTypeName: row.serverTypeName || `Server ${row.blob1}`,
		locationName: row.locationName || `Location ${row.blob2}`,
		available: Number(row.availability) === 1,
		availabilityRate: Number(row.availability),
		seed: true,
	};
}

interface MemoryEvent {
	at: number;
	point: AvailabilityDataPoint;
}

/** Development only: keeps transitions in the worker's memory, same results shape. */
export function memoryHistory(): AvailabilityHistory {
	const events: MemoryEvent[] = [];
	return {
		record(changes) {
			const at = Date.now();
			for (const change of changes) {
				events.push({
					at,
					point: {
						timestamp: aeTimestamp(at),
						serverTypeId: change.serverTypeId,
						locationId: change.locationId,
						serverTypeName: change.serverTypeName,
						locationName: change.locationName,
						available: change.eventType === 'available',
						availabilityRate: change.eventType === 'available' ? 1 : 0,
					},
				});
			}
		},

		async query(options) {
			const start = new Date(options.startDate).getTime();
			const end = new Date(options.endDate).getTime();
			const matches = (e: MemoryEvent) =>
				(options.serverTypeId === undefined || e.point.serverTypeId === options.serverTypeId) &&
				(options.locationId === undefined || e.point.locationId === options.locationId);

			// The latest transition per pair before the window is the state it opens in.
			const seeds = new Map<string, MemoryEvent>();
			for (const e of events) {
				if (!matches(e) || e.at >= start) continue;
				const key = `${e.point.serverTypeId}-${e.point.locationId}`;
				const previous = seeds.get(key);
				if (!previous || previous.at <= e.at) seeds.set(key, e);
			}
			const inWindow = events.filter((e) => matches(e) && e.at >= start && e.at <= end).slice(0, MAX_EVENT_ROWS);

			return [
				...[...seeds.values()].map((e) => ({ ...e.point, timestamp: options.startDate, seed: true })),
				...inWindow.map((e) => e.point),
			];
		},
	};
}
