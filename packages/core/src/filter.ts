/**
 * The stored filter format.
 *
 * This shape is a contract: it is stored as JSON in `price_alert.filter`, and
 * lz-string-compressed in shared `?filter=` URLs. Add fields with defaults;
 * never rename or re-unit one. Units are encoded: RAM as log2 of GB, disk sizes
 * in `DISK_UNIT_GB` steps.
 */

export type SizeMode = 'per-disk' | 'total';
export type DiskMode = 'and' | 'or';

export type ServerFilter = {
	version: number;

	/** Ignored. Kept because stored filters and shared URLs carry it. */
	recentlySeen: boolean;

	locationGermany: boolean;
	locationFinland: boolean;

	showAuction: boolean;
	showStandard: boolean;

	cpuCount: number;
	cpuIntel: boolean;
	cpuAMD: boolean;

	cpuCores: [number, number];
	cpuThreads: [number, number];

	ramInternalSize: [number, number];

	ssdNvmeCount: [number, number];
	ssdNvmeInternalSize: [number, number];

	ssdSataCount: [number, number];
	ssdSataInternalSize: [number, number];

	hddCount: [number, number];
	hddInternalSize: [number, number];

	// Size filter mode: 'per-disk' filters individual disk sizes, 'total' filters sum of all disks
	ssdNvmeSizeMode: SizeMode;
	ssdSataSizeMode: SizeMode;
	hddSizeMode: SizeMode;

	// Disk type combination mode: 'and' requires all disk type constraints, 'or' matches any
	diskMode: DiskMode;

	selectedDatacenters: string[];
	selectedCpuModels: string[];

	extrasECC: boolean | null;
	extrasINIC: boolean | null;
	extrasHWR: boolean | null;
	extrasGPU: boolean | null;
	extrasRPS: boolean | null;
};

export const defaultFilter: ServerFilter = {
	version: 1,

	recentlySeen: true,

	locationGermany: true,
	locationFinland: true,

	showAuction: true,
	showStandard: false, // Default false for backwards compat with existing alerts

	cpuCount: 1,
	cpuIntel: true,
	cpuAMD: true,

	cpuCores: [0, 128],
	cpuThreads: [0, 256],

	ramInternalSize: [4, 10],

	ssdNvmeCount: [0, 8],
	ssdNvmeInternalSize: [0, 18],

	ssdSataCount: [0, 4],
	ssdSataInternalSize: [0, 14],

	hddCount: [0, 15],
	hddInternalSize: [4, 44],

	ssdNvmeSizeMode: 'per-disk',
	ssdSataSizeMode: 'per-disk',
	hddSizeMode: 'per-disk',

	diskMode: 'and',

	selectedDatacenters: [],
	selectedCpuModels: [],

	extrasECC: null,
	extrasINIC: null,
	extrasHWR: null,
	extrasGPU: null,
	extrasRPS: null
};

/** A fresh, mutable copy of the defaults. */
export function createDefaultFilter(): ServerFilter {
	return JSON.parse(JSON.stringify(defaultFilter)) as ServerFilter;
}

/** Far more than there are CPU models or datacenters. */
const MAX_SELECTED = 500;
const MAX_NAME = 200;

/** Whether a value has the type its field has in `defaultFilter`. */
function fits(key: keyof ServerFilter, value: unknown): boolean {
	const standard = defaultFilter[key];
	if (key === 'selectedDatacenters' || key === 'selectedCpuModels') {
		return (
			Array.isArray(value) &&
			value.length <= MAX_SELECTED &&
			value.every((v) => typeof v === 'string' && v.length <= MAX_NAME)
		);
	}
	if (Array.isArray(standard)) {
		return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
	}
	// The extras: null means "don't care".
	if (standard === null) return value === null || typeof value === 'boolean';
	if (key === 'diskMode') return value === 'and' || value === 'or';
	if (typeof standard === 'string') return value === 'per-disk' || value === 'total';
	if (typeof standard === 'number') return Number.isFinite(value);
	return typeof value === typeof standard;
}

/**
 * Reads a filter from untrusted input: a stored JSON string, a parsed object,
 * or anything else. Missing fields take their defaults, so filters stored
 * before a field existed keep their old meaning; unknown fields are dropped.
 * Returns null for input that is not an object, or where a field has the wrong
 * type: `matchesFilter` relies on them.
 */
export function parseFilter(value: unknown): ServerFilter | null {
	let parsed = value;
	if (typeof value === 'string') {
		try {
			parsed = JSON.parse(value);
		} catch {
			return null;
		}
	}
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		return null;
	}
	const filter = createDefaultFilter();
	for (const key of Object.keys(filter) as Array<keyof ServerFilter>) {
		const given = (parsed as Partial<ServerFilter>)[key];
		if (given === undefined) continue;
		if (!fits(key, given)) return null;
		Object.assign(filter, { [key]: given });
	}
	return filter;
}
