import {
	DISK_UNIT_GB,
	HDD_MAX_DEVICES,
	HDD_PER_DISK_MAX,
	NVME_MAX_DEVICES,
	NVME_PER_DISK_MAX,
	SATA_MAX_DEVICES,
	SATA_PER_DISK_MAX,
	createDefaultFilter,
	diskSizeCeiling,
	matchesFilter,
	type Listing,
	type ServerFilter
} from '@server-radar/core';
import { cpuModels, encodeCpus } from './filter-tree';
import { encodeFilter, filterForListing } from './filter';
import { configKey, groupListings } from './listings';

/**
 * What else is listed that could do a server's job: other configurations, and
 * other CPUs. Both are defined as search filters, so every row and every count
 * is what the search shows when it is opened.
 */

/** CPUs compare when their multi-core scores are within this share of each other. */
export const SCORE_RANGE = 0.15;
const ROWS = 4;

/** The RAM slider's top: 2^10 GB. */
const RAM_MAX = 10;

export interface ComparableConfiguration {
	/** The cheapest server of the configuration. */
	listing: Listing;
	count: number;
	/** Servers like it, encoded for `?filter=`. */
	filter: string;
}

export interface ComparableCpu {
	cpu: string;
	/** The server's own CPU, first in the list as the yardstick. */
	own: boolean;
	/** Multi-core score against the server's own CPU: 0.08 is 8% faster. Null without scores. */
	faster: number | null;
	count: number;
	cheapest: Listing;
	filter: string;
}

export interface Comparable {
	/** GB: the least and most memory a comparable configuration has. */
	ram: [number, number];
	configurations: { rows: ComparableConfiguration[]; total: number; filter: string };
	cpus: { rows: ComparableCpu[]; total: number; filter: string };
}

/** At least one drive of the kind, with half to twice the capacity in total. */
function likeDrives(drives: number[], perDiskMax: number, maxDevices: number) {
	const units = drives.reduce((sum, d) => sum + d, 0) / DISK_UNIT_GB;
	const ceiling = diskSizeCeiling('total', perDiskMax, maxDevices);
	return {
		count: [1, maxDevices] as [number, number],
		size: [Math.floor(units / 2), Math.min(Math.ceil(units * 2), ceiling)] as [number, number]
	};
}

/** Half to twice the storage of the same kinds, the same memory up to double, and ECC or a GPU if it has one. */
function configurationFilter(server: Listing, ram: [number, number]): ServerFilter {
	const f = createDefaultFilter();
	f.showStandard = true;
	f.cpuCount = server.cpu_count;
	f.ramInternalSize = ram;
	if (server.is_ecc) f.extrasECC = true;
	if (server.with_gpu) f.extrasGPU = true;
	if (server.nvme_drives.length) {
		const like = likeDrives(server.nvme_drives, NVME_PER_DISK_MAX, NVME_MAX_DEVICES);
		f.ssdNvmeSizeMode = 'total';
		f.ssdNvmeCount = like.count;
		f.ssdNvmeInternalSize = like.size;
	}
	if (server.sata_drives.length) {
		const like = likeDrives(server.sata_drives, SATA_PER_DISK_MAX, SATA_MAX_DEVICES);
		f.ssdSataSizeMode = 'total';
		f.ssdSataCount = like.count;
		f.ssdSataInternalSize = like.size;
	}
	if (server.hdd_drives.length) {
		const like = likeDrives(server.hdd_drives, HDD_PER_DISK_MAX, HDD_MAX_DEVICES);
		f.hddSizeMode = 'total';
		f.hddCount = like.count;
		f.hddInternalSize = like.size;
	}
	return f;
}

/** `cost` is a listing's monthly price in the visitor's view; the cheapest lead. */
export function comparableTo(
	server: Listing,
	listings: Listing[],
	cost: (l: Listing) => number
): Comparable {
	const models = cpuModels([...listings, server]);
	const withCpus = (f: ServerFilter, cpus: string[]): ServerFilter => ({
		...f,
		...encodeCpus(new Set(cpus), models)
	});
	const search = (f: ServerFilter) =>
		listings.filter((l) => matchesFilter(f, l)).sort((a, b) => cost(a) - cost(b) || a.id - b.id);

	const own = server.cpu_multicore_score;
	const scores = new Map(listings.map((l) => [l.cpu, l.cpu_multicore_score]));
	const faster = (cpu: string) => {
		const score = scores.get(cpu);
		return own && score ? score / own - 1 : null;
	};
	const others = [...scores.keys()]
		.flatMap((cpu) => {
			const f = faster(cpu);
			return cpu !== server.cpu && f !== null && Math.abs(f) <= SCORE_RANGE
				? [{ cpu, gap: Math.abs(f) }]
				: [];
		})
		.sort((a, b) => a.gap - b.gap || a.cpu.localeCompare(b.cpu))
		.map((o) => o.cpu);

	const exact = Math.log2(server.ram_size);
	const least = Math.floor(exact);
	const ram: [number, number] = [least, Math.min(Math.ceil(exact) + 1, RAM_MAX)];

	const like = withCpus(configurationFilter(server, ram), [server.cpu, ...others]);
	const alike = search(like);
	const key = configKey(server);
	const configurations = groupListings(alike)
		.filter((g) => g.key !== key)
		.slice(0, ROWS)
		.map((g) => {
			const filter = filterForListing(g.listings[0]);
			return {
				listing: g.listings[0],
				// Not the group's size: the filter rounds drive sizes, so it can show a few more.
				count: search(filter).length,
				filter: encodeFilter(filter)
			};
		});

	const roomy = createDefaultFilter();
	roomy.showStandard = true;
	roomy.ramInternalSize = [least, RAM_MAX];
	const cpus = [server.cpu, ...others]
		.flatMap((cpu): ComparableCpu[] => {
			const filter = withCpus(roomy, [cpu]);
			const found = search(filter);
			return found.length
				? [
						{
							cpu,
							own: cpu === server.cpu,
							faster: faster(cpu),
							count: found.length,
							cheapest: found[0],
							filter: encodeFilter(filter)
						}
					]
				: [];
		})
		.slice(0, ROWS + 1);
	const shown = withCpus(
		roomy,
		cpus.map((c) => c.cpu)
	);

	return {
		ram: [2 ** ram[0], 2 ** ram[1]],
		configurations: { rows: configurations, total: alike.length, filter: encodeFilter(like) },
		cpus: {
			rows: cpus,
			total: cpus.reduce((sum, c) => sum + c.count, 0),
			filter: encodeFilter(shown)
		}
	};
}
