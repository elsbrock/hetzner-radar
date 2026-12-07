import { describe, expect, it } from 'vitest';
import type { Listing } from '@server-radar/core';
import {
	datacenterName,
	formatDrives,
	formatPrice,
	formatSize,
	storageLines,
	toDate
} from './format';

describe('toDate', () => {
	it('reads zone-less D1 timestamps as UTC', () => {
		expect(toDate('2026-12-07 10:31:00').toISOString()).toBe('2026-12-07T10:31:00.000Z');
		expect(toDate('2026-12-07T10:31:00Z').toISOString()).toBe('2026-12-07T10:31:00.000Z');
		expect(toDate('2026-12-07').toISOString()).toBe('2026-12-07T00:00:00.000Z');
	});
});

describe('format', () => {
	it('formats euro prices', () => {
		expect(formatPrice(38.4)).toBe('€38.40');
		expect(formatPrice(1234.5, 'EUR', true)).toBe('€1,235');
		expect(formatPrice(10, 'USD')).toBe('$11.00');
	});

	it('uses decimal storage sizes like Hetzner', () => {
		expect(formatSize(512)).toBe('512 GB');
		expect(formatSize(3840)).toBe('3.84 TB');
		expect(formatSize(16000)).toBe('16 TB');
	});

	it('summarises drives', () => {
		expect(formatDrives([3840, 3840])).toBe('2 × 3.84 TB');
		expect(formatDrives([512, 1000])).toBe('512 GB + 1 TB');
		expect(
			storageLines({
				nvme_drives: [512, 512],
				sata_drives: [],
				hdd_drives: [16000]
			} as unknown as Listing)
		).toEqual(['2 × 512 GB NVMe', '16 TB HDD']);
	});

	it('names datacenters', () => {
		expect(datacenterName('FSN1-DC14')).toBe('Falkenstein · DC14');
		expect(datacenterName('HEL1')).toBe('Helsinki');
	});
});
