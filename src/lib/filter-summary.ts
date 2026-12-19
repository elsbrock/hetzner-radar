import { DISK_UNIT_GB, defaultFilter, type ServerFilter } from '@server-radar/core';
import { LOCATION_NAMES, formatSize } from './format';

/** One way a filter differs from the default, and how to undo just that. */
export interface FilterPart {
	label: string;
	/** Puts the fields behind this part back to the default, in place. */
	clear: (f: ServerFilter) => void;
}

type Field = keyof ServerFilter;

/** Puts the named fields back to the default filter's values. */
const reset =
	(...keys: Field[]) =>
	(f: ServerFilter) => {
		for (const key of keys) Object.assign(f, { [key]: structuredClone(defaultFilter[key]) });
	};

const DRIVES: { label: string; count: Field; size: Field; mode: Field }[] = [
	{ label: 'NVMe', count: 'ssdNvmeCount', size: 'ssdNvmeInternalSize', mode: 'ssdNvmeSizeMode' },
	{
		label: 'SATA SSD',
		count: 'ssdSataCount',
		size: 'ssdSataInternalSize',
		mode: 'ssdSataSizeMode'
	},
	{ label: 'HDD', count: 'hddCount', size: 'hddInternalSize', mode: 'hddSizeMode' }
];

/**
 * What one drive type is narrowed to, without its name: "2 drives, ≥ 1 TB
 * each", "none"; null when it is not narrowed.
 */
export function describeDrives(f: ServerFilter, type: 'nvme' | 'sata' | 'hdd'): string | null {
	const drive = DRIVES[['nvme', 'sata', 'hdd'].indexOf(type)];
	return driveText(f, drive);
}

function driveText(f: ServerFilter, drive: (typeof DRIVES)[number]): string | null {
	const d = defaultFilter;
	const count = range(f[drive.count] as [number, number], d[drive.count] as [number, number], (v) =>
		String(v)
	);
	const size = range(f[drive.size] as [number, number], d[drive.size] as [number, number], (v) =>
		formatSize(v * DISK_UNIT_GB)
	);
	const sizeChanged = size || f[drive.mode] !== d[drive.mode];
	if (count === '0' && !sizeChanged) return 'none';
	const parts = [count && `${count} ${/^[≥≤ ]*1$/.test(count) ? 'drive' : 'drives'}`];
	if (size) parts.push(`${size}${f[drive.mode] === 'total' ? ' total' : ' each'}`);
	return parts.filter(Boolean).join(', ') || null;
}

/**
 * A filter as short, separately removable parts: ["AMD", "≥ 64 GB RAM",
 * "NVMe 2–4 drives", "Helsinki"]. Only what differs from the default filter
 * is a part.
 */
export function filterParts(f: ServerFilter): FilterPart[] {
	const out: FilterPart[] = [];
	const d = defaultFilter;
	const add = (label: string | null | false, clear: FilterPart['clear']) => {
		if (label) out.push({ label, clear });
	};

	const type = reset('showAuction', 'showStandard');
	if (f.showStandard && !f.showAuction) add('Standard servers', type);
	else if (f.showStandard && f.showAuction) add('Auction + standard', type);
	else if (!f.showStandard && !f.showAuction) add('No server type', type);

	// CPU
	const cpu = reset('selectedCpuModels', 'cpuAMD', 'cpuIntel');
	if (f.selectedCpuModels.length > 0) add(list(f.selectedCpuModels.map(shortCpu), 2), cpu);
	else if (f.cpuAMD !== f.cpuIntel) add(f.cpuAMD ? 'AMD' : 'Intel', cpu);
	if (f.cpuCount > 1) add(`${f.cpuCount}+ CPUs`, reset('cpuCount'));
	add(unit(range(f.cpuCores, d.cpuCores, String), 'cores'), reset('cpuCores'));
	add(unit(range(f.cpuThreads, d.cpuThreads, String), 'threads'), reset('cpuThreads'));

	// Memory
	add(unit(range(f.ramInternalSize, d.ramInternalSize, ram), 'RAM'), reset('ramInternalSize'));
	if (f.extrasECC !== null) add(f.extrasECC ? 'ECC' : 'no ECC', reset('extrasECC'));

	// Storage
	const drives = DRIVES.flatMap((drive) => {
		const text = driveText(f, drive);
		if (!text) return [];
		return [
			{
				label: text === 'none' ? `no ${drive.label}` : `${drive.label} ${text}`,
				clear: reset(drive.count, drive.size, drive.mode)
			}
		];
	});
	if (drives.length > 1 && f.diskMode === 'or') {
		add(drives.map((p) => p.label).join(' or '), (target) => {
			for (const p of drives) p.clear(target);
			reset('diskMode')(target);
		});
	} else out.push(...drives);

	// Extras
	const extras: [Field, string][] = [
		['extrasGPU', 'GPU'],
		['extrasINIC', 'Intel NIC'],
		['extrasHWR', 'hardware RAID'],
		['extrasRPS', 'redundant PSU']
	];
	for (const [key, label] of extras) {
		const value = f[key];
		if (value === true) add(label, reset(key));
		else if (value === false) add(`no ${label}`, reset(key));
	}

	// Location
	const location = reset('selectedDatacenters', 'locationGermany', 'locationFinland');
	if (f.selectedDatacenters.length > 0) {
		add(
			list(
				f.selectedDatacenters.map((dc) => LOCATION_NAMES[dc.toUpperCase()] ?? dc),
				3
			),
			location
		);
	} else if (f.locationGermany !== f.locationFinland) {
		add(f.locationGermany ? 'Germany' : 'Finland', location);
	} else if (!f.locationGermany && !f.locationFinland) {
		add('No location', location);
	}

	return out;
}

/**
 * A filter as a few short phrases, for alert lists and the like:
 * ["AMD", "≥ 64 GB RAM", "NVMe 2–4 drives", "Helsinki"]. Only what differs
 * from the default filter is mentioned.
 */
export function describeFilter(f: ServerFilter): string[] {
	const parts = filterParts(f).map((p) => p.label);
	return parts.length > 0 ? parts : ['Any server'];
}

function unit(text: string | null, name: string): string | null {
	return text && `${text} ${name}`;
}

function ram(exp: number): string {
	const gb = 2 ** exp;
	return gb >= 1024 ? `${gb / 1024} TB` : `${gb} GB`;
}

/** "8–16", "≥ 8", "≤ 16", an exact "8", or null when the range is the default. */
function range(
	value: [number, number],
	whole: [number, number],
	fmt: (v: number) => string
): string | null {
	const [lo, hi] = value;
	const loOpen = lo <= whole[0];
	const hiOpen = hi >= whole[1];
	if (loOpen && hiOpen) return null;
	if (lo === hi) return fmt(lo);
	if (loOpen) return `≤ ${fmt(hi)}`;
	if (hiOpen) return `≥ ${fmt(lo)}`;
	return `${fmt(lo)}–${fmt(hi)}`;
}

export function shortCpu(cpu: string): string {
	return cpu.replace(/^(AMD|Intel)\s+/i, '');
}

function list(items: string[], max: number): string {
	if (items.length <= max) return items.join(', ');
	return `${items.slice(0, max).join(', ')} +${items.length - max}`;
}
