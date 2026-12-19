import LZString from 'lz-string';
import {
	DISK_UNIT_GB,
	createDefaultFilter,
	parseFilter,
	type Listing,
	type ServerFilter
} from '@server-radar/core';

/**
 * The filter's two outside forms, both contracts: `?filter=` in shared URLs
 * (lz-string of the JSON) and `radar-filter` in localStorage.
 */
export type { ServerFilter } from '@server-radar/core';
export { createDefaultFilter, defaultFilter } from '@server-radar/core';

const STORAGE_KEY = 'radar-filter';

export function encodeFilter(filter: ServerFilter): string {
	return LZString.compressToEncodedURIComponent(JSON.stringify(filter));
}

export function decodeFilterString(value: string): ServerFilter | null {
	try {
		const json = LZString.decompressFromEncodedURIComponent(value);
		return json ? parseFilter(json) : null;
	} catch {
		return null;
	}
}

export function loadStoredFilter(): ServerFilter | null {
	try {
		return parseFilter(localStorage.getItem(STORAGE_KEY));
	} catch {
		return null;
	}
}

export function storeFilter(filter: ServerFilter) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(filter));
	} catch {
		// Private mode or full storage: the URL still carries the filter.
	}
}

/** Field-by-field equality, whatever order the keys were written in. */
export function sameFilter(a: ServerFilter, b: ServerFilter): boolean {
	const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
	return JSON.stringify(a, keys) === JSON.stringify(b, keys);
}

/** Size range in 500 GB units that just contains these drives. */
function sizeRange(drives: number[]): [number, number] {
	if (drives.length === 0) return [0, 0];
	return [
		Math.floor(Math.min(...drives) / DISK_UNIT_GB),
		Math.ceil(Math.max(...drives) / DISK_UNIT_GB)
	];
}

/**
 * A filter for servers configured like this one: same CPU, RAM, drives and
 * extras, anywhere. Used for "Same configuration" and for alerts on a listing.
 */
export function filterForListing(listing: Listing): ServerFilter {
	const f = createDefaultFilter();
	const ram = Math.log2(listing.ram_size);
	const count = (n: number): [number, number] => [n, n];
	return {
		...f,
		showAuction: listing.server_type === 'auction',
		showStandard: listing.server_type === 'standard',
		cpuAMD: listing.cpu_vendor === 'AMD',
		cpuIntel: listing.cpu_vendor === 'Intel',
		selectedCpuModels: [listing.cpu],
		cpuCount: listing.cpu_count,
		ramInternalSize: Number.isInteger(ram) ? [ram, ram] : [Math.floor(ram), Math.ceil(ram)],
		ssdNvmeCount: count(listing.nvme_drives.length),
		ssdNvmeInternalSize: sizeRange(listing.nvme_drives),
		ssdSataCount: count(listing.sata_drives.length),
		ssdSataInternalSize: sizeRange(listing.sata_drives),
		hddCount: count(listing.hdd_drives.length),
		hddInternalSize: sizeRange(listing.hdd_drives),
		ssdNvmeSizeMode: 'per-disk',
		ssdSataSizeMode: 'per-disk',
		hddSizeMode: 'per-disk',
		extrasECC: listing.is_ecc,
		extrasINIC: listing.with_inic,
		extrasGPU: listing.with_gpu,
		extrasHWR: listing.with_hwr,
		extrasRPS: listing.with_rps
	};
}
