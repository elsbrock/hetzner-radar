import { describe, expect, it } from 'vitest';
import { createDefaultFilter, defaultFilter } from '@server-radar/core';
import { sameFilter } from './filter';
import { describeDrives, describeFilter, filterParts } from './filter-summary';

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

describe('filterParts', () => {
	it('has no parts for the default filter', () => {
		expect(filterParts(createDefaultFilter())).toEqual([]);
	});

	it('clears each part on its own, back to the default', () => {
		const f = createDefaultFilter();
		f.cpuIntel = false;
		f.ramInternalSize = [6, 10];
		f.hddCount = [2, 15];
		const parts = filterParts(f);
		expect(parts.map((p) => p.label)).toEqual(['AMD', '≥ 64 GB RAM', 'HDD ≥ 2 drives']);

		parts.find((p) => p.label === '≥ 64 GB RAM')!.clear(f);
		expect(f.ramInternalSize).toEqual(defaultFilter.ramInternalSize);
		expect(f.cpuIntel).toBe(false);
		expect(filterParts(f).map((p) => p.label)).toEqual(['AMD', 'HDD ≥ 2 drives']);

		for (const part of filterParts(f)) part.clear(f);
		expect(sameFilter(f, defaultFilter)).toBe(true);
	});

	it('keeps an any-drive-type search as one part', () => {
		const f = createDefaultFilter();
		f.ssdNvmeCount = [2, 8];
		f.hddCount = [2, 15];
		f.diskMode = 'or';
		const parts = filterParts(f);
		expect(parts.map((p) => p.label)).toEqual(['NVMe ≥ 2 drives or HDD ≥ 2 drives']);
		parts[0].clear(f);
		expect(sameFilter(f, defaultFilter)).toBe(true);
	});

	it('names a filter that rules everything out', () => {
		const f = createDefaultFilter();
		f.showAuction = false;
		f.locationGermany = false;
		f.locationFinland = false;
		expect(filterParts(f).map((p) => p.label)).toEqual(['No server type', 'No location']);
	});
});

describe('describeDrives', () => {
	it('says what one drive type is narrowed to', () => {
		const f = createDefaultFilter();
		expect(describeDrives(f, 'nvme')).toBeNull();
		f.ssdNvmeCount = [0, 0];
		expect(describeDrives(f, 'nvme')).toBe('none');
		f.hddCount = [1, 15];
		expect(describeDrives(f, 'hdd')).toBe('≥ 1 drive');
	});
});
