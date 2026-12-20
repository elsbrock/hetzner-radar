/**
 * CPU names and specs.
 *
 * Hetzner names CPUs inconsistently ("AMD EPYC™ 7502P", "2x Intel® Xeon®
 * Gold 6438Y+"). Specs come from `data/cpu-specs.json`, generated from
 * Geekbench data by `scripts/update-cpu-specs.ts`, keyed by normalised name.
 */

import cpuSpecTable from '../data/cpu-specs.json';
import cpuLaunchTable from '../data/cpu-launches.json';

export interface CpuSpec {
	cores: number;
	threads: number;
	/** Null when Geekbench has no result for it yet. */
	score: number | null;
	multicore_score: number | null;
	family: string;
}

const SPECS = cpuSpecTable as Record<string, CpuSpec>;

export type CpuVendor = 'AMD' | 'Intel' | 'Other';

/** "2x Intel® Xeon® Gold 6438Y+" → "Intel Xeon Gold 6438Y+" (the spec table key). */
export function normalizeCpuName(name: string): string {
	return name
		.replace(/^\d+x\s+/, '')
		.replace(/[®™]/g, '')
		.replace(/Prozessor\s/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Sockets, from a "2x " prefix. */
export function socketCount(name: string): number {
	const match = name.match(/^(\d+)x\s+/);
	return match ? parseInt(match[1], 10) : 1;
}

export interface CpuEnrichment {
	cpu_cores: number | null;
	cpu_threads: number | null;
	cpu_generation: string | null;
	cpu_score: number | null;
	cpu_multicore_score: number | null;
}

/** Spec fields for a raw Hetzner CPU name, scaled by socket count; nulls when unknown. */
export function enrichCpu(rawName: string): CpuEnrichment {
	const spec = SPECS[normalizeCpuName(rawName)];
	if (!spec) {
		return {
			cpu_cores: null,
			cpu_threads: null,
			cpu_generation: null,
			cpu_score: null,
			cpu_multicore_score: null
		};
	}
	const sockets = socketCount(rawName);
	return {
		cpu_cores: spec.cores * sockets,
		cpu_threads: spec.threads * sockets,
		cpu_generation: spec.family || null,
		cpu_score: spec.score,
		cpu_multicore_score: spec.multicore_score === null ? null : spec.multicore_score * sockets
	};
}

/**
 * Launch quarters ("2017-Q1"), kept by hand in `data/cpu-launches.json` from
 * Intel's and AMD's product pages, keyed like the spec table.
 */
const LAUNCHES = cpuLaunchTable as Record<string, string>;

/** The year a raw Hetzner CPU name was launched; null when the table lacks it. */
export function cpuLaunchYear(rawName: string): number | null {
	const launched = LAUNCHES[normalizeCpuName(rawName)];
	return launched ? Number(launched.slice(0, 4)) : null;
}

/** The CPUs known to score at least this much with all their cores. */
export function cpusScoring(min: number): string[] {
	return Object.keys(SPECS).filter((cpu) => (SPECS[cpu].multicore_score ?? 0) >= min);
}

/** URL slug for a CPU page: "Intel Core i7-6700" → "core-i7-6700". */
export function slugifyCpu(cpu: string): string {
	return cpu
		.replace(/®|™|\(R\)|\(TM\)/gi, '')
		.replace(/^\s*2\s*x\s+/i, '')
		.replace(/^\s*Intel(?:\s|$)/i, '')
		.replace(/^\s*AMD(?:\s|$)/i, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

export function cpuVendor(cpu: string): CpuVendor {
	if (/^\s*(?:2x\s+)?Intel/i.test(cpu)) return 'Intel';
	if (/^\s*(?:2x\s+)?AMD/i.test(cpu)) return 'AMD';
	return 'Other';
}

/**
 * The product line a CPU belongs to, for grouping models in a picker:
 * "AMD Ryzen 9 5950X" → "Ryzen 9", "Intel Xeon E3-1275V6" → "Xeon E3".
 * Unknown lines fall back to the first word after the vendor.
 */
export function cpuFamily(cpu: string): string {
	const rest = normalizeCpuName(cpu)
		.replace(/^(AMD|Intel)\s+/i, '')
		.trim();
	let m: RegExpMatchArray | null;
	if (/^Ryzen Threadripper/i.test(rest)) return 'Ryzen Threadripper';
	if ((m = rest.match(/^Ryzen (\d)/i))) return `Ryzen ${m[1]}`;
	if (/^EPYC/i.test(rest)) return 'EPYC';
	if ((m = rest.match(/^Core Ultra (\d)/i))) return `Core Ultra ${m[1]}`;
	if ((m = rest.match(/^Core i(\d)/i))) return `Core i${m[1]}`;
	if ((m = rest.match(/^Xeon (Bronze|Silver|Gold|Platinum)/i)))
		return `Xeon ${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()}`;
	if ((m = rest.match(/^Xeon (E\d?|W|D)-/i))) return `Xeon ${m[1].toUpperCase()}`;
	return rest.split(' ')[0] || 'Other';
}

/** Without trademark symbols and doubled spaces. */
export function displayCpuName(cpu: string): string {
	return cpu
		.replace(/®|™|\(R\)|\(TM\)/gi, '')
		.replace(/\s{2,}/g, ' ')
		.trim();
}
