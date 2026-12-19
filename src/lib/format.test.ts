import { describe, expect, it } from 'vitest';
import type { Listing } from '@server-radar/core';
import {
	datacenterName,
	formatCountdown,
	formatDate,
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
		expect(formatDrives([240, 480, 480, 480])).toBe('240 GB + 3 × 480 GB');
		expect(formatDrives([])).toBe('');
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

describe('formatDate', () => {
	it('writes every short month in three letters', () => {
		const sep = Date.UTC(2026, 8, 24, 14);
		expect(formatDate(sep, { day: 'numeric', month: 'short', timeZone: 'UTC' })).toBe('24 Sep');
		expect(formatDate(sep, { month: 'short', year: 'numeric', timeZone: 'UTC' })).toBe('Sep 2026');
		expect(
			formatDate(sep, {
				weekday: 'short',
				day: 'numeric',
				month: 'short',
				hour: '2-digit',
				minute: '2-digit',
				timeZone: 'UTC'
			})
		).toBe('Thu 24 Sep, 14:00');
	});
});

describe('formatCountdown', () => {
	it('counts minutes and seconds under an hour, hours above', () => {
		expect(formatCountdown(221_000)).toBe('03:41');
		expect(formatCountdown(4_325_000)).toBe('1:12:05');
		expect(formatCountdown(999)).toBe('00:00');
		expect(formatCountdown(-5000)).toBe('00:00');
	});
});
