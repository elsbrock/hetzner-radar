import { describe, expect, it } from 'vitest';
import { createDefaultFilter, matchesFilter, type Listing } from '@server-radar/core';
import {
	cpuTree,
	encodeCpus,
	encodeDatacenters,
	locationTree,
	selectedCpus,
	selectedDatacenters
} from './filter-tree';

const DCS = ['FSN1', 'FSN1-DC1', 'FSN1-DC14', 'NBG1-DC1', 'HEL1-DC2', 'HEL1-DC9'];
const MODELS = [
	{ cpu: 'AMD Ryzen 9 5950X', vendor: 'AMD' as const },
	{ cpu: 'AMD Ryzen 9 3900', vendor: 'AMD' as const },
	{ cpu: 'AMD EPYC 7502P', vendor: 'AMD' as const },
	{ cpu: 'Intel Core i7-6700', vendor: 'Intel' as const }
];

describe('location tree', () => {
	it('groups datacenters by country and city in natural order', () => {
		const tree = locationTree(DCS, new Map([['FSN1-DC14', 3]]));
		expect(tree.map((n) => n.label)).toEqual(['Germany', 'Finland']);
		const fsn = tree[0].children![0];
		expect(fsn.label).toBe('Falkenstein');
		expect(fsn.children!.map((n) => n.label)).toEqual(['Standard servers', 'DC1', 'DC14']);
		expect(fsn.children![2].count).toBe(3);
	});

	it('decodes the default filter as everything selected', () => {
		expect(selectedDatacenters(createDefaultFilter(), DCS)).toEqual(new Set(DCS));
	});

	it('encodes everything as no datacenter list', () => {
		expect(encodeDatacenters(new Set(DCS), DCS)).toEqual({
			locationGermany: true,
			locationFinland: true,
			selectedDatacenters: []
		});
	});

	it('encodes a whole country as the country flag alone', () => {
		const germany = DCS.filter((d) => !d.startsWith('HEL'));
		expect(encodeDatacenters(new Set(germany), DCS)).toEqual({
			locationGermany: true,
			locationFinland: false,
			selectedDatacenters: []
		});
	});

	it('encodes a whole city as its prefix and a partial city exactly', () => {
		const picked = new Set(['FSN1', 'FSN1-DC1', 'FSN1-DC14', 'HEL1-DC9']);
		expect(encodeDatacenters(picked, DCS)).toEqual({
			locationGermany: true,
			locationFinland: true,
			selectedDatacenters: ['FSN', 'HEL1-DC9']
		});
	});

	it('round-trips through the matcher', () => {
		const filter = Object.assign(
			createDefaultFilter(),
			encodeDatacenters(new Set(['NBG1-DC1', 'HEL1-DC2']), DCS)
		);
		expect(selectedDatacenters(filter, DCS)).toEqual(new Set(['NBG1-DC1', 'HEL1-DC2']));
		// A plain listing the default filter accepts, moved through each datacenter.
		const base = {
			server_type: 'auction',
			cpu: 'AMD Ryzen 9 5950X',
			cpu_vendor: 'AMD',
			cpu_count: 1,
			cpu_cores: 16,
			cpu_threads: 32,
			ram_size: 128,
			is_ecc: false,
			nvme_drives: [3840],
			sata_drives: [],
			hdd_drives: [],
			with_inic: false,
			with_gpu: false,
			with_hwr: false,
			with_rps: false
		} as unknown as Listing;
		const matched = DCS.filter((datacenter) =>
			matchesFilter(filter, {
				...base,
				datacenter,
				location: datacenter.startsWith('HEL') ? 'Finland' : 'Germany'
			})
		);
		expect(matched).toEqual(['NBG1-DC1', 'HEL1-DC2']);
	});
});

describe('cpu tree', () => {
	it('groups models by vendor and family', () => {
		const tree = cpuTree(MODELS, new Map());
		expect(tree.map((v) => v.label)).toEqual(['AMD', 'Intel']);
		expect(tree[0].children!.map((f) => f.label)).toEqual(['EPYC', 'Ryzen 9']);
		expect(tree[0].children![1].children!.map((m) => m.label)).toEqual([
			'Ryzen 9 3900',
			'Ryzen 9 5950X'
		]);
	});

	it('encodes a whole vendor as the vendor flag alone', () => {
		const amd = new Set(MODELS.filter((m) => m.vendor === 'AMD').map((m) => m.cpu));
		expect(encodeCpus(amd, MODELS)).toEqual({
			cpuAMD: true,
			cpuIntel: false,
			selectedCpuModels: []
		});
	});

	it('encodes a family as its exact models and decodes it back', () => {
		const picked = new Set(['AMD Ryzen 9 5950X', 'AMD Ryzen 9 3900']);
		const encoded = encodeCpus(picked, MODELS);
		expect(encoded).toEqual({
			cpuAMD: true,
			cpuIntel: false,
			selectedCpuModels: ['AMD Ryzen 9 3900', 'AMD Ryzen 9 5950X']
		});
		expect(selectedCpus(Object.assign(createDefaultFilter(), encoded), MODELS)).toEqual(picked);
	});
});
