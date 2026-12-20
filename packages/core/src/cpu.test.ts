import { describe, expect, it } from 'vitest';
import { cpuFamily, cpuLaunchYear, cpusScoring, enrichCpu } from './cpu';
import specs from '../data/cpu-specs.json';

describe('cpuFamily', () => {
	it.each([
		['AMD Ryzen 9 5950X', 'Ryzen 9'],
		['AMD Ryzen 7 PRO 8700GE', 'Ryzen 7'],
		['AMD Ryzen Threadripper 2950X', 'Ryzen Threadripper'],
		['AMD EPYC 7502P', 'EPYC'],
		['Intel Core i7-6700', 'Core i7'],
		['Intel Core Ultra 7 265', 'Core Ultra 7'],
		['Intel XEON E-2176G', 'Xeon E'],
		['Intel Xeon E3-1275v5', 'Xeon E3'],
		['Intel Xeon E5-1650V3', 'Xeon E5'],
		['Intel Xeon W-2295', 'Xeon W'],
		['Intel Xeon Gold 5412U', 'Xeon Gold'],
		['2x Intel Xeon Silver 4210', 'Xeon Silver'],
		['Something 9000', 'Something']
	])('%s → %s', (cpu, family) => {
		expect(cpuFamily(cpu)).toBe(family);
	});
});

describe('enrichCpu', () => {
	// The spec table is per socket; a "2x" listing doubles it exactly once.
	it('scales a dual-socket listing once', () => {
		expect(enrichCpu('2x Intel® Xeon® Gold 6438Y+')).toMatchObject({
			cpu_cores: 64,
			cpu_threads: 128
		});
		expect(enrichCpu('Intel® Xeon® Gold 6438Y+')).toMatchObject({ cpu_cores: 32, cpu_threads: 64 });
	});

	it('knows the cores of a CPU without a benchmark, and leaves its score empty', () => {
		expect(enrichCpu('Intel® Xeon® 6741P')).toMatchObject({
			cpu_cores: 48,
			cpu_threads: 96,
			cpu_score: null,
			cpu_multicore_score: null
		});
		expect(cpusScoring(0)).toContain('AMD EPYC 7502P');
		expect(cpusScoring(1)).not.toContain('Intel Xeon 6741P');
	});

	it('leaves unknown CPUs empty', () => {
		expect(enrichCpu('Imaginary 1').cpu_cores).toBeNull();
	});
});

describe('cpuLaunchYear', () => {
	it('reads the year from a raw Hetzner name', () => {
		expect(cpuLaunchYear('2x Intel® Xeon® Gold 6438Y+')).toBe(2023);
		expect(cpuLaunchYear('AMD EPYC™ 7502P')).toBe(2019);
		expect(cpuLaunchYear('Something 9000')).toBeNull();
	});

	// A CPU added to the spec table needs its launch date too, or the statistics lose it.
	it('knows every CPU in the spec table', () => {
		const missing = Object.keys(specs).filter((cpu) => cpuLaunchYear(cpu) === null);
		expect(missing).toEqual([]);
	});
});
