/**
 * Hetzner Cloud availability as the cloud status page and the cloud alert
 * dialog show it: grouping, per-cell status, filters and the history heatmap's
 * rows. Pure, so it is tested without a page.
 */
import type {
	AvailabilityDataPoint,
	CloudPrice,
	CloudStatusData,
	LocationInfo,
	ServerTypeInfo,
	SnapshotState
} from '@server-radar/core';
import {
	bucketAvailability,
	resolveSeed,
	type AvailabilityChangePoint
} from './availability-history';
import { toDate } from './format';

/* ------------------------------------------------------------- grouping */

export const FAMILIES = ['Shared · x86', 'Shared · Arm', 'Dedicated'] as const;
export type Family = (typeof FAMILIES)[number];

export function familyOf(type: ServerTypeInfo): Family {
	if (type.cpu_type === 'dedicated') return 'Dedicated';
	return type.architecture === 'arm' ? 'Shared · Arm' : 'Shared · x86';
}

/** Family, then size: the order Hetzner's own price list reads in. */
export function compareTypes(a: ServerTypeInfo, b: ServerTypeInfo): number {
	return (
		FAMILIES.indexOf(familyOf(a)) - FAMILIES.indexOf(familyOf(b)) ||
		a.cores - b.cores ||
		a.memory - b.memory ||
		a.name.localeCompare(b.name)
	);
}

export function typeSpecs(type: ServerTypeInfo): string {
	return `${type.cores} vCPU · ${type.memory} GB`;
}

/* ---------------------------------------------------------------- cells */

/** In stock now, listed for the location but out of stock, or not offered there. */
export type CellStatus = 'available' | 'supported' | 'unsupported';

export function cellStatus(
	status: CloudStatusData,
	locationId: number,
	typeId: number
): CellStatus {
	if (status.availability[locationId]?.includes(typeId)) return 'available';
	if (status.supported[locationId]?.includes(typeId)) return 'supported';
	return 'unsupported';
}

export function lastSeenAt(
	status: CloudStatusData,
	locationId: number,
	typeId: number
): string | null {
	return status.lastSeenAvailable?.[`${locationId}-${typeId}`] ?? null;
}

/** What a type costs in a location; null when the engine has no price for the pair. */
export function priceAt(
	status: CloudStatusData,
	locationId: number,
	typeId: number
): CloudPrice | null {
	return status.prices?.[`${locationId}-${typeId}`] ?? null;
}

/**
 * A type's lowest price: among the locations that have it in stock, or among
 * all that offer it when none does. Null without prices.
 */
export function lowestPrice(status: CloudStatusData, typeId: number): CloudPrice | null {
	const lowest = (among: Record<number, number[]>) =>
		status.locations
			.filter((l) => among[l.id]?.includes(typeId))
			.flatMap((l) => priceAt(status, l.id, typeId) ?? [])
			.toSorted((a, b) => a.price + a.ipv4_price - (b.price + b.ipv4_price))[0];
	return lowest(status.availability) ?? lowest(status.supported) ?? null;
}

export { consoleCreateUrl } from '@server-radar/core';

/** The engine polls every minute; five without an update means it is behind. */
const STATUS_STALE_AFTER_MS = 5 * 60_000;

export function statusState(lastUpdated: string | null, now: number = Date.now()): SnapshotState {
	if (!lastUpdated) return 'unavailable';
	return now - Date.parse(lastUpdated) > STATUS_STALE_AFTER_MS ? 'stale' : 'fresh';
}

/* -------------------------------------------------------------- summary */

/** Current types only, and only where Hetzner offers them. */
export interface CloudSummary {
	/** Type × location pairs on offer, and how many of them are in stock. */
	pairs: number;
	inStock: number;
	types: number;
	/** Types in stock in at least one location. */
	typesInStock: number;
	/** Types in stock nowhere. */
	soldOut: number;
}

export function summarise(status: CloudStatusData): CloudSummary {
	const active = status.serverTypes.filter((t) => !t.deprecated);
	let pairs = 0;
	let inStock = 0;
	for (const l of status.locations) {
		for (const id of status.supported[l.id] ?? []) {
			if (!active.some((t) => t.id === id)) continue;
			pairs += 1;
			if (status.availability[l.id]?.includes(id)) inStock += 1;
		}
	}
	const offered = active.filter((t) =>
		status.locations.some((l) => status.supported[l.id]?.includes(t.id))
	);
	const typesInStock = offered.filter((t) =>
		status.locations.some((l) => status.availability[l.id]?.includes(t.id))
	).length;
	return {
		pairs,
		inStock,
		types: offered.length,
		typesInStock,
		soldOut: offered.length - typesInStock
	};
}

/* -------------------------------------------------------------- filters */

export interface CloudView {
	inStock: boolean;
	arch: 'all' | 'x86' | 'arm';
	cpu: 'all' | 'shared' | 'dedicated';
	search: string;
}

export const DEFAULT_VIEW: CloudView = { inStock: false, arch: 'all', cpu: 'all', search: '' };

/** The URL parameters are v1's, so shared links keep working. */
export function readView(params: URLSearchParams): CloudView {
	const arch = params.get('arch');
	const cpu = params.get('cpu');
	return {
		inStock: params.get('available') === 'true',
		arch: arch === 'x86' || arch === 'arm' ? arch : 'all',
		cpu: cpu === 'shared' || cpu === 'dedicated' ? cpu : 'all',
		search: params.get('search') ?? ''
	};
}

export function writeView(params: URLSearchParams, view: CloudView): void {
	const set = (key: string, value: string | null) =>
		value ? params.set(key, value) : params.delete(key);
	set('available', view.inStock ? 'true' : null);
	set('arch', view.arch === 'all' ? null : view.arch);
	set('cpu', view.cpu === 'all' ? null : view.cpu);
	set('search', view.search.trim() || null);
}

export interface TypeGroup {
	family: Family;
	types: ServerTypeInfo[];
}

/**
 * The server types to show, grouped by family. Deprecated types are dropped
 * unless something is still in stock, and every shown type is offered somewhere.
 */
export function visibleGroups(status: CloudStatusData, view: CloudView): TypeGroup[] {
	const query = view.search.trim().toLowerCase();
	const offered = (t: ServerTypeInfo) =>
		status.locations.some((l) => status.supported[l.id]?.includes(t.id));
	const inStock = (t: ServerTypeInfo) =>
		status.locations.some((l) => status.availability[l.id]?.includes(t.id));

	const types = status.serverTypes
		.filter((t) => offered(t))
		.filter((t) => !t.deprecated || inStock(t))
		.filter((t) => !view.inStock || inStock(t))
		.filter((t) => view.arch === 'all' || (view.arch === 'arm') === (t.architecture === 'arm'))
		.filter((t) => view.cpu === 'all' || t.cpu_type === view.cpu)
		.filter(
			(t) =>
				!query ||
				t.name.toLowerCase().includes(query) ||
				t.description?.toLowerCase().includes(query)
		)
		.toSorted(compareTypes);

	return FAMILIES.map((family) => ({
		family,
		types: types.filter((t) => familyOf(t) === family)
	})).filter((g) => g.types.length > 0);
}

/* -------------------------------------------------------------- history */

/** What the history heatmap shows: one location, one type, or one pair. */
export type HistScope =
	| { kind: 'location'; locationId: number }
	| { kind: 'serverType'; serverTypeId: number }
	| { kind: 'pair'; serverTypeId: number; locationId: number };

/** `hist` is `st:<id>`, `loc:<id>` or `st:<id>,loc:<id>`, as v1 wrote it. */
export function parseScope(raw: string | null): HistScope | null {
	if (!raw) return null;
	const st = /(?:^|,)st:(\d+)/.exec(raw)?.[1];
	const loc = /(?:^|,)loc:(\d+)/.exec(raw)?.[1];
	if (st && loc) return { kind: 'pair', serverTypeId: Number(st), locationId: Number(loc) };
	if (st) return { kind: 'serverType', serverTypeId: Number(st) };
	if (loc) return { kind: 'location', locationId: Number(loc) };
	return null;
}

export function serialiseScope(scope: HistScope): string {
	if (scope.kind === 'pair') return `st:${scope.serverTypeId},loc:${scope.locationId}`;
	return scope.kind === 'serverType' ? `st:${scope.serverTypeId}` : `loc:${scope.locationId}`;
}

/** Whether the snapshot knows the scope's type and location: shared links can outlive them. */
export function knownScope(status: CloudStatusData, scope: HistScope): boolean {
	const type =
		scope.kind === 'location' || status.serverTypes.some((t) => t.id === scope.serverTypeId);
	const location =
		scope.kind === 'serverType' || status.locations.some((l) => l.id === scope.locationId);
	return type && location;
}

export function scopeLabel(status: CloudStatusData, scope: HistScope): string {
	const type = (id: number) =>
		status.serverTypes.find((t) => t.id === id)?.name.toUpperCase() ?? `Type ${id}`;
	const city = (id: number) => status.locations.find((l) => l.id === id)?.city ?? `Location ${id}`;
	if (scope.kind === 'pair') return `${type(scope.serverTypeId)} in ${city(scope.locationId)}`;
	return scope.kind === 'serverType' ? type(scope.serverTypeId) : city(scope.locationId);
}

export const HISTORY_RANGES = {
	'24h': 86_400_000,
	'7d': 7 * 86_400_000,
	'30d': 30 * 86_400_000
} as const;
export type HistoryRange = keyof typeof HISTORY_RANGES;
/** Columns per window: the same density whatever the range. */
export const HISTORY_BUCKETS = 84;

export interface HistoryRow {
	key: string;
	label: string;
	values: number[];
}

interface ExpectedRow {
	id: number;
	label: string;
	currentlyAvailable: boolean;
	/** Whether the snapshot speaks for this row at all. */
	snapshotKnown: boolean;
}

const PAIR_ROW = -1;

function rowId(scope: HistScope, point: AvailabilityDataPoint): number {
	if (scope.kind === 'pair') return PAIR_ROW;
	return scope.kind === 'location' ? point.serverTypeId : point.locationId;
}

/** Rows the scope should show from the snapshot, so a row with no transitions still renders. */
function expectedRows(status: CloudStatusData, scope: HistScope): ExpectedRow[] {
	const typeName = (t: ServerTypeInfo) => t.name.toUpperCase();
	if (scope.kind === 'pair') {
		return [
			{
				id: PAIR_ROW,
				label: scopeLabel(status, scope),
				currentlyAvailable: !!status.availability[scope.locationId]?.includes(scope.serverTypeId),
				snapshotKnown: !!status.supported[scope.locationId]?.includes(scope.serverTypeId)
			}
		];
	}
	if (scope.kind === 'location') {
		const available = new Set(status.availability[scope.locationId] ?? []);
		return status.serverTypes
			.filter((t) => status.supported[scope.locationId]?.includes(t.id))
			.toSorted(compareTypes)
			.map((t) => ({
				id: t.id,
				label: typeName(t),
				currentlyAvailable: available.has(t.id),
				snapshotKnown: true
			}));
	}
	return status.locations
		.filter((l: LocationInfo) => status.supported[l.id]?.includes(scope.serverTypeId))
		.map((l) => ({
			id: l.id,
			label: l.city,
			currentlyAvailable: !!status.availability[l.id]?.includes(scope.serverTypeId),
			snapshotKnown: true
		}));
}

/**
 * Share of each bucket a row was in stock, replaying the transition stream as
 * a step function. The state entering the window is the engine's `seed` point
 * when it has one; see `resolveSeed` for the fallbacks. Only the live window is
 * reconciled against the snapshot: older windows describe the past.
 */
export function historyRows(options: {
	status: CloudStatusData;
	scope: HistScope;
	points: AvailabilityDataPoint[];
	start: number;
	end: number;
	buckets?: number;
	now?: number;
}): { rows: HistoryRow[]; bucketStarts: number[] } {
	const {
		status,
		scope,
		points,
		start,
		end,
		buckets = HISTORY_BUCKETS,
		now = Date.now()
	} = options;
	const stepMs = (end - start) / buckets;
	const bucketStarts = Array.from({ length: buckets }, (_, i) => start + i * stepMs);
	const live = end >= now - 60_000;

	const events = new Map<number, AvailabilityChangePoint[]>();
	const seeds = new Map<number, boolean>();
	const extraLabels = new Map<number, string>();
	for (const point of points) {
		const id = rowId(scope, point);
		const up = point.available || (point.availabilityRate ?? 0) > 0;
		if (!extraLabels.has(id)) {
			extraLabels.set(
				id,
				scope.kind === 'serverType' ? point.locationName : point.serverTypeName.toUpperCase()
			);
		}
		if (point.seed) {
			seeds.set(id, up);
			continue;
		}
		// Analytics Engine writes zone-less UTC timestamps.
		const at = toDate(point.timestamp).getTime();
		const list = events.get(id) ?? [];
		list.push({ t: Math.max(at, start), up });
		events.set(id, list);
	}

	const rows = expectedRows(status, scope);
	const known = new Set(rows.map((r) => r.id));
	for (const [id, label] of extraLabels) {
		if (!known.has(id)) rows.push({ id, label, currentlyAvailable: false, snapshotKnown: false });
	}

	return {
		bucketStarts,
		rows: rows.map((row) => {
			const rowEvents = events.get(row.id) ?? [];
			let firstEvent: AvailabilityChangePoint | undefined;
			for (const e of rowEvents) if (!firstEvent || e.t < firstEvent.t) firstEvent = e;
			const values = bucketAvailability({
				buckets: bucketStarts,
				stepMs,
				seedStart: start,
				windowEnd: end,
				seed: resolveSeed({
					fromHistory: seeds.get(row.id) ?? null,
					firstEvent,
					fromSnapshot: row.snapshotKnown ? row.currentlyAvailable : null
				}),
				events: rowEvents,
				reconcileTo: live && row.snapshotKnown ? row.currentlyAvailable : null
			});
			return { key: String(row.id), label: row.label, values };
		})
	};
}
