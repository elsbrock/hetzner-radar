import {
	CPU_CORES_CEILING,
	HDD_MAX_DEVICES,
	HDD_PER_DISK_MAX,
	NVME_MAX_DEVICES,
	NVME_PER_DISK_MAX,
	createDefaultFilter,
	diskSizeCeiling,
	type ServerFilter
} from '@server-radar/core';

/**
 * Starting points for a search, by what the server is for. The definitions
 * are fixed; the search page counts what fits right now and hides a setup
 * nothing fits.
 */
export interface Setup {
	id: string;
	label: string;
	/** What the setup asks for, in a few words; no-break spaces and hyphen keep a figure on one line in narrow cards. */
	detail: string;
	/** The whole filter: the default, narrowed to this need. */
	filter: () => ServerFilter;
}

function narrowed(change: (f: ServerFilter) => void): () => ServerFilter {
	return () => {
		const f = createDefaultFilter();
		change(f);
		return f;
	};
}

const TB = 2; // 500 GB units

export const SETUPS: Setup[] = [
	{
		id: 'storage',
		label: 'Storage box',
		detail: '≥\u00a016\u00a0TB of HDD',
		filter: narrowed((f) => {
			f.hddSizeMode = 'total';
			f.hddInternalSize = [16 * TB, diskSizeCeiling('total', HDD_PER_DISK_MAX, HDD_MAX_DEVICES)];
		})
	},
	{
		id: 'memory',
		label: 'Lots of memory',
		detail: '≥\u00a0128\u00a0GB RAM',
		filter: narrowed((f) => {
			f.ramInternalSize = [7, 10]; // 2^7 GB to 1 TB
		})
	},
	{
		id: 'cores',
		label: 'Many cores',
		detail: '≥\u00a016 cores',
		filter: narrowed((f) => {
			f.cpuCores = [16, CPU_CORES_CEILING];
		})
	},
	{
		id: 'nvme',
		label: 'Fast NVMe',
		detail: '2+ drives, ≥\u00a01\u00a0TB each',
		filter: narrowed((f) => {
			f.ssdNvmeCount = [2, NVME_MAX_DEVICES];
			f.ssdNvmeInternalSize = [1 * TB, NVME_PER_DISK_MAX];
		})
	},
	{
		id: 'ecc',
		label: 'ECC memory',
		detail: 'error\u2011correcting',
		filter: narrowed((f) => {
			f.extrasECC = true;
		})
	}
];
