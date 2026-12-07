import { DISK_UNIT_GB, defaultFilter, type ServerFilter } from '@server-radar/core';
import { LOCATION_NAMES, formatSize } from './format';

/**
 * A filter as a few short phrases, for alert lists and the like:
 * ["AMD", "≥ 64 GB RAM", "NVMe 2–4 drives", "Helsinki"]. Only what differs
 * from the default filter is mentioned.
 */
export function describeFilter(f: ServerFilter): string[] {
	const out: string[] = [];
	const d = defaultFilter;

	if (f.showStandard && !f.showAuction) out.push('Standard servers');
	else if (f.showStandard && f.showAuction) out.push('Auction + standard');

	// CPU
	if (f.selectedCpuModels.length > 0) out.push(list(f.selectedCpuModels.map(shortCpu), 2));
	else if (f.cpuAMD !== f.cpuIntel) out.push(f.cpuAMD ? 'AMD' : 'Intel');
	if (f.cpuCount > 1) out.push(`${f.cpuCount}+ CPUs`);
	push(
		out,
		range(f.cpuCores, d.cpuCores, (v) => String(v)),
		'cores'
	);
	push(
		out,
		range(f.cpuThreads, d.cpuThreads, (v) => String(v)),
		'threads'
	);

	// Memory
	push(out, range(f.ramInternalSize, d.ramInternalSize, ram), 'RAM');
	if (f.extrasECC !== null) out.push(f.extrasECC ? 'ECC' : 'no ECC');

	// Storage
	const drives: [string, keyof ServerFilter, keyof ServerFilter, keyof ServerFilter][] = [
		['NVMe', 'ssdNvmeCount', 'ssdNvmeInternalSize', 'ssdNvmeSizeMode'],
		['SATA SSD', 'ssdSataCount', 'ssdSataInternalSize', 'ssdSataSizeMode'],
		['HDD', 'hddCount', 'hddInternalSize', 'hddSizeMode']
	];
	const diskParts: string[] = [];
	for (const [label, countKey, sizeKey, modeKey] of drives) {
		const count = range(f[countKey] as [number, number], d[countKey] as [number, number], (v) =>
			String(v)
		);
		const size = range(f[sizeKey] as [number, number], d[sizeKey] as [number, number], (v) =>
			formatSize(v * DISK_UNIT_GB)
		);
		const sizeChanged = size || f[modeKey] !== d[modeKey];
		if (count === '0' && !sizeChanged) {
			diskParts.push(`no ${label}`);
			continue;
		}
		const parts = [count && `${count} ${/^[≥≤ ]*1$/.test(count) ? 'drive' : 'drives'}`];
		if (size) parts.push(`${size}${f[modeKey] === 'total' ? ' total' : ' each'}`);
		const text = parts.filter(Boolean).join(', ');
		if (text) diskParts.push(`${label} ${text}`);
	}
	if (diskParts.length > 1 && f.diskMode === 'or') out.push(diskParts.join(' or '));
	else out.push(...diskParts);

	// Extras
	const extras: [keyof ServerFilter, string][] = [
		['extrasGPU', 'GPU'],
		['extrasINIC', 'Intel NIC'],
		['extrasHWR', 'hardware RAID'],
		['extrasRPS', 'redundant PSU']
	];
	for (const [key, label] of extras) {
		const value = f[key];
		if (value === true) out.push(label);
		else if (value === false) out.push(`no ${label}`);
	}

	// Location
	if (f.selectedDatacenters.length > 0) {
		out.push(
			list(
				f.selectedDatacenters.map((dc) => LOCATION_NAMES[dc.toUpperCase()] ?? dc),
				3
			)
		);
	} else if (f.locationGermany !== f.locationFinland) {
		out.push(f.locationGermany ? 'Germany' : 'Finland');
	}

	return out.length > 0 ? out : ['Any server'];
}

function push(out: string[], text: string | null, unit: string) {
	if (text) out.push(`${text} ${unit}`);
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

function shortCpu(cpu: string): string {
	return cpu.replace(/^(AMD|Intel)\s+/i, '');
}

function list(items: string[], max: number): string {
	if (items.length <= max) return items.join(', ');
	return `${items.slice(0, max).join(', ')} +${items.length - max}`;
}
