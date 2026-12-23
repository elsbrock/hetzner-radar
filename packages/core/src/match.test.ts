import { describe, expect, it } from 'vitest';
import golden from './match.golden.json';
import { matchesFilter } from './match';
import { defaultFilter, parseFilter, type ServerFilter } from './filter';
import type { Listing } from './listing';

type GoldenCase = { name: string; filter: ServerFilter; matches: string[] };
const listings = golden.listings as unknown as { name: string; listing: Listing }[];
const cases = golden.cases as unknown as GoldenCase[];

describe('matchesFilter', () => {
	it('reproduces the v1 reference matcher on every recorded case', () => {
		const mismatches: string[] = [];
		for (const c of cases) {
			const got = listings
				.filter(({ listing }) => matchesFilter(c.filter, listing))
				.map(({ name }) => name)
				.sort();
			if (JSON.stringify(got) !== JSON.stringify(c.matches)) {
				mismatches.push(`${c.name}: got ${got.join(',')} want ${c.matches.join(',')}`);
			}
		}
		expect(mismatches).toEqual([]);
	});

	it('covers a meaningful search space', () => {
		expect(listings.length * cases.length).toBeGreaterThan(1000);
	});

	const base = listings[0].listing;
	const open: ServerFilter = parseFilter({
		ramInternalSize: [0, 20],
		hddInternalSize: [0, 4096],
		ssdNvmeInternalSize: [0, 4096],
		ssdSataInternalSize: [0, 4096]
	})!;

	it('hides catalogue products unless asked, like v1 alerts', () => {
		const product: Listing = { ...base, server_type: 'standard' };
		expect(matchesFilter(open, product)).toBe(false);
		expect(matchesFilter({ ...open, showStandard: true }, product)).toBe(true);
		expect(matchesFilter({ ...open, showAuction: false }, base)).toBe(false);
	});

	it('can ignore its own CPU and datacenter selections for facet counts', () => {
		const f = { ...open, selectedCpuModels: ['nope'], selectedDatacenters: ['X'] };
		expect(matchesFilter(f, base)).toBe(false);
		expect(matchesFilter(f, base, { ignoreCpuModels: true, ignoreDatacenters: true })).toBe(true);
	});
});

describe('parseFilter', () => {
	it('fills missing fields with defaults, so old stored filters keep their meaning', () => {
		const f = parseFilter('{"cpuCount":2}')!;
		expect(f.cpuCount).toBe(2);
		expect(f.diskMode).toBe('and');
		expect(f.ssdNvmeSizeMode).toBe('per-disk');
		expect(f.showStandard).toBe(false);
	});

	it('rejects input that is not an object', () => {
		expect(parseFilter('not json')).toBeNull();
		expect(parseFilter('[1]')).toBeNull();
		expect(parseFilter(null)).toBeNull();
		expect(parseFilter(42)).toBeNull();
	});

	it('rejects fields of the wrong type, which the matcher could not read', () => {
		for (const bad of [
			{ selectedCpuModels: null },
			{ selectedCpuModels: { length: 1 } },
			{ selectedDatacenters: [1] },
			{ ramInternalSize: null },
			{ ramInternalSize: [null, 10] },
			{ ssdNvmeCount: 5 },
			{ hddCount: [1] },
			{ cpuCount: '2' },
			{ diskMode: 'xor' },
			{ hddSizeMode: 1 },
			{ extrasECC: 'yes' },
			{ showAuction: null },
			{ selectedCpuModels: Array(501).fill('x') }
		]) {
			expect(parseFilter(bad), JSON.stringify(bad)).toBeNull();
		}
	});

	it('reads every recorded filter unchanged and drops unknown fields', () => {
		for (const c of cases) expect(parseFilter(c.filter)).toEqual(c.filter);
		expect(parseFilter({ junk: 'x' })).toEqual(defaultFilter);
	});

	it('does not share state with the defaults', () => {
		const f = parseFilter({})!;
		f.selectedCpuModels.push('x');
		expect(defaultFilter.selectedCpuModels).toEqual([]);
	});
});
