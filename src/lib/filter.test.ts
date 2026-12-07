import { describe, expect, it } from 'vitest';
import { createDefaultFilter, matchesFilter, type Listing } from '@server-radar/core';
import { decodeFilterString, encodeFilter, filterForListing } from './filter';

const listing = {
	id: 1,
	server_type: 'auction',
	datacenter: 'HEL1-DC2',
	location: 'Finland',
	cpu: 'AMD Ryzen 9 5950X',
	cpu_vendor: 'AMD',
	cpu_count: 1,
	cpu_cores: 16,
	cpu_threads: 32,
	ram_size: 128,
	is_ecc: false,
	nvme_drives: [3840, 3840],
	sata_drives: [],
	hdd_drives: [],
	with_inic: false,
	with_gpu: false,
	with_hwr: false,
	with_rps: false
} as unknown as Listing;

describe('filter encoding', () => {
	it('round-trips through the URL form', () => {
		const filter = createDefaultFilter();
		filter.selectedCpuModels = ['AMD Ryzen 9 5950X'];
		expect(decodeFilterString(encodeFilter(filter))).toEqual(filter);
	});

	it('rejects garbage', () => {
		expect(decodeFilterString('not-a-filter')).toBeNull();
	});

	it('fills fields missing from old URLs with defaults', () => {
		const old = { ...createDefaultFilter() } as Record<string, unknown>;
		delete old.diskMode;
		const decoded = decodeFilterString(encodeFilter(old as never));
		expect(decoded?.diskMode).toBe('and');
	});
});

describe('filterForListing', () => {
	it('matches the listing it was built from', () => {
		expect(matchesFilter(filterForListing(listing), listing)).toBe(true);
	});

	it('does not match a different drive setup', () => {
		const other = { ...listing, nvme_drives: [512, 512] };
		expect(matchesFilter(filterForListing(listing), other)).toBe(false);
	});
});
