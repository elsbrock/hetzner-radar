/**
 * The one answer to "does this server match this filter?".
 *
 * The browser, the alert engine and MCP all call `matchesFilter`. Its
 * semantics are those of the v1 DuckDB matcher, which was the reference
 * implementation; `match.test.ts` pins them against the golden match matrix
 * recorded from that matcher.
 */

import type { ServerFilter, SizeMode } from './filter';
import type { Listing } from './listing';
import {
	CITY_PREFIXES,
	CPU_CORES_CEILING,
	CPU_THREADS_CEILING,
	DISK_UNIT_GB,
	HDD_MAX_DEVICES,
	NVME_MAX_DEVICES,
	SATA_MAX_DEVICES
} from './constants';

export interface MatchOptions {
	/**
	 * Skip the CPU model / datacenter selections. Used to count how many
	 * listings each option would match, without the option filtering itself out.
	 */
	ignoreCpuModels?: boolean;
	ignoreDatacenters?: boolean;
}

function inRange(value: number, [lo, hi]: readonly [number, number]): boolean {
	return value >= lo && value <= hi;
}

/**
 * A decoded bound in GB. Decoding is float arithmetic, and `2 ** Math.log2(100)`
 * is 99.99999999999997, so a minimum of 100 GB would miss a 100 GB server.
 */
function gb(decoded: number): number {
	return Math.round(decoded * 1e6) / 1e6;
}

function matchesDatacenter(datacenter: string, selected: string[]): boolean {
	return selected.some((s) =>
		CITY_PREFIXES.includes(s) ? datacenter.startsWith(s) : datacenter === s
	);
}

function matchesDiskType(
	drives: number[],
	count: readonly [number, number],
	size: readonly [number, number],
	mode: SizeMode
): boolean {
	if (!inRange(drives.length, count)) return false;
	const lo = gb(size[0] * DISK_UNIT_GB);
	const hi = gb(size[1] * DISK_UNIT_GB);
	if (mode === 'total') {
		let total = 0;
		for (const d of drives) total += d;
		return total >= lo && total <= hi;
	}
	// per-disk: every drive in range; no drives passes.
	return drives.every((d) => d >= lo && d <= hi);
}

function isDefaultCount(count: readonly [number, number], max: number): boolean {
	return count[0] === 0 && count[1] === max;
}

function matchesDisks(filter: ServerFilter, listing: Listing): boolean {
	const types = [
		{
			drives: listing.nvme_drives,
			count: filter.ssdNvmeCount,
			size: filter.ssdNvmeInternalSize,
			mode: filter.ssdNvmeSizeMode,
			max: NVME_MAX_DEVICES
		},
		{
			drives: listing.sata_drives,
			count: filter.ssdSataCount,
			size: filter.ssdSataInternalSize,
			mode: filter.ssdSataSizeMode,
			max: SATA_MAX_DEVICES
		},
		{
			drives: listing.hdd_drives,
			count: filter.hddCount,
			size: filter.hddInternalSize,
			mode: filter.hddSizeMode,
			max: HDD_MAX_DEVICES
		}
	];

	if (filter.diskMode === 'or') {
		// Only disk types whose count range was moved off its default take part;
		// with none moved there is no disk constraint at all.
		const active = types.filter((t) => !isDefaultCount(t.count, t.max));
		if (active.length === 0) return true;
		return active.some((t) => matchesDiskType(t.drives, t.count, t.size, t.mode));
	}
	return types.every((t) => matchesDiskType(t.drives, t.count, t.size, t.mode));
}

/** A tri-state extra: null means "don't care". */
function matchesExtra(wanted: boolean | null, actual: boolean): boolean {
	return wanted === null || wanted === actual;
}

/** A CPU core/thread range; the full range means "no constraint". */
function matchesCpuRange(
	value: number | null,
	range: readonly [number, number] | undefined,
	ceiling: number
): boolean {
	if (!range || (range[0] <= 0 && range[1] >= ceiling)) return true;
	// An unknown CPU does not meet a stated range.
	return value !== null && inRange(value, range);
}

export function matchesFilter(
	filter: ServerFilter,
	listing: Listing,
	options: MatchOptions = {}
): boolean {
	if (listing.cpu_count < filter.cpuCount) return false;

	if (listing.server_type === 'auction' && !filter.showAuction) return false;
	if (listing.server_type === 'standard' && !filter.showStandard) return false;

	const locationOk =
		(filter.locationGermany && listing.location === 'Germany') ||
		(filter.locationFinland && listing.location === 'Finland');
	if (!locationOk) return false;

	if (
		!options.ignoreDatacenters &&
		filter.selectedDatacenters.length > 0 &&
		!matchesDatacenter(listing.datacenter, filter.selectedDatacenters)
	)
		return false;

	const vendorOk =
		(filter.cpuIntel && listing.cpu_vendor === 'Intel') ||
		(filter.cpuAMD && listing.cpu_vendor === 'AMD');
	if (!vendorOk) return false;

	if (
		!options.ignoreCpuModels &&
		filter.selectedCpuModels.length > 0 &&
		!filter.selectedCpuModels.includes(listing.cpu)
	)
		return false;

	if (!matchesCpuRange(listing.cpu_cores, filter.cpuCores, CPU_CORES_CEILING)) return false;
	if (!matchesCpuRange(listing.cpu_threads, filter.cpuThreads, CPU_THREADS_CEILING)) return false;

	if (!matchesExtra(filter.extrasECC, listing.is_ecc)) return false;

	const [ramLo, ramHi] = filter.ramInternalSize;
	if (listing.ram_size < gb(2 ** ramLo) || listing.ram_size > gb(2 ** ramHi)) return false;

	if (!matchesDisks(filter, listing)) return false;

	return (
		matchesExtra(filter.extrasINIC, listing.with_inic) &&
		matchesExtra(filter.extrasGPU, listing.with_gpu) &&
		matchesExtra(filter.extrasHWR, listing.with_hwr) &&
		matchesExtra(filter.extrasRPS, listing.with_rps)
	);
}
