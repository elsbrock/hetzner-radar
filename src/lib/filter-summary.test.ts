import { describe, expect, it } from 'vitest';
import { createDefaultFilter } from '@server-radar/core';
import { describeFilter } from './filter-summary';

describe('describeFilter', () => {
	it('calls the default filter any server', () => {
		expect(describeFilter(createDefaultFilter())).toEqual(['Any server']);
	});

	it('names what was narrowed', () => {
		const f = createDefaultFilter();
		f.cpuIntel = false;
		f.ramInternalSize = [6, 10];
		f.ssdNvmeCount = [2, 8];
		f.ssdNvmeInternalSize = [2, 18];
		f.extrasECC = true;
		f.locationGermany = false;
		expect(describeFilter(f)).toEqual([
			'AMD',
			'≥ 64 GB RAM',
			'ECC',
			'NVMe ≥ 2 drives, ≥ 1 TB each',
			'Finland'
		]);
	});

	it('lists cities and datacenters, shortening long lists', () => {
		const f = createDefaultFilter();
		f.selectedDatacenters = ['FSN', 'HEL1-DC2', 'NBG1-DC1', 'HEL1-DC9'];
		expect(describeFilter(f)).toEqual(['Falkenstein, HEL1-DC2, NBG1-DC1 +1']);
	});

	it('says when a drive type is excluded and joins either-or drive rules', () => {
		const f = createDefaultFilter();
		f.hddCount = [0, 0];
		expect(describeFilter(f)).toEqual(['no HDD']);
		f.hddCount = [0, 15];
		f.ssdNvmeCount = [1, 8];
		f.ssdSataCount = [1, 4];
		f.diskMode = 'or';
		expect(describeFilter(f)).toEqual(['NVMe ≥ 1 drive or SATA SSD ≥ 1 drive']);
	});
});
