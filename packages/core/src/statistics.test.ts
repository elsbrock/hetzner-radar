import { describe, expect, it } from 'vitest';
import {
	buildHistory,
	daysBefore,
	monthOf,
	type DayFile,
	type History,
	type Listing
} from './index';
import {
	computeStatistics,
	computeStatisticsOver,
	latest,
	parseStoredStatistics,
	STATISTICS_VERSION
} from './statistics';

function listing(id: number, extra: Partial<Listing> = {}): Listing {
	return {
		id,
		price: 0,
		ipv4_price: 1.7,
		server_type: 'auction',
		cpu: 'AMD Ryzen 5 3600',
		cpu_vendor: 'AMD',
		ram_size: 64,
		is_ecc: false,
		nvme_drives: [1000],
		sata_drives: [],
		hdd_drives: [],
		datacenter: 'FSN1-DC1',
		...extra
	} as Listing;
}

/** listings plus [listingIndex, day, price] points over `days` days. */
function history(listings: Listing[], days: number, points: [number, number, number][]): History {
	return {
		generated_at: '2026-12-07T00:00:00Z',
		days: Array.from({ length: days }, (_, d) => `2026-12-0${d + 1}`),
		listings,
		points: {
			listing: points.map((p) => p[0]),
			day: points.map((p) => p[1]),
			price: points.map((p) => p[2])
		}
	};
}

describe('computeStatistics', () => {
	const h = history(
		[
			listing(1),
			listing(2, {
				cpu: 'Intel Core i7-6700',
				cpu_vendor: 'Intel',
				datacenter: 'HEL1-DC2',
				ram_size: 32,
				nvme_drives: [],
				hdd_drives: [4000, 4000]
			}),
			listing(3, { server_type: 'standard' })
		],
		3,
		[
			[0, 0, 50],
			[0, 1, 40],
			[0, 2, 30],
			[1, 0, 40],
			[1, 1, 40],
			[2, 0, 10],
			[2, 1, 10],
			[2, 2, 10]
		]
	);
	const s = computeStatistics(h);

	it('takes daily minimums per unit, auction only', () => {
		expect(s.lowest).toEqual([40, 40, 30]);
		expect(s.perGbRam).toEqual([50 / 64, 40 / 64, 30 / 64]);
		expect(s.perTbHdd).toEqual([5, 5, null]);
		expect(s.perTbNvme).toEqual([50, 40, 30]);
		expect(s.perTbSata).toEqual([null, null, null]);
	});

	it('indexes each price against its configuration’s median', () => {
		// Listing 1's median is 40: 50/40, 40/40, 30/40. Listing 2's is 40: always 1.
		expect(s.index[0]).toBeCloseTo((1.25 + 1) / 2);
		expect(s.index[1]).toBeCloseTo(1);
		expect(s.index[2]).toBeCloseTo(0.75);
	});

	it('prices 1,000 Geekbench points by vendor, from the spec table', () => {
		// Ryzen 5 3600 scores 6,896; Core i7-6700 4,204.
		expect(s.perThousandPoints.amd).toEqual([50, 40, 30].map((p) => (p / 6896) * 1000));
		expect(s.perThousandPoints.intel).toEqual([(40 / 4204) * 1000, (40 / 4204) * 1000, null]);
	});

	it('shares each day’s servers out by the year their CPU came out', () => {
		expect(s.launchYears).toEqual([
			{ year: 2015, share: [0.5, 0.5, 0] },
			{ year: 2019, share: [0.5, 0.5, 1] }
		]);
	});

	it('averages the last price of servers that left, never on the running day', () => {
		expect(s.leaving).toEqual([null, 40, null]);
	});

	it('counts volume by country and vendor, and servers per CPU and datacenter', () => {
		expect(s.volume.germany).toEqual([1, 1, 1]);
		expect(s.volume.finland).toEqual([1, 1, 0]);
		expect(s.volume.intel).toEqual([1, 1, 0]);
		expect(s.volume.amd).toEqual([1, 1, 1]);
		expect(s.cpuModels).toEqual([
			{ cpu: 'AMD Ryzen 5 3600', vendor: 'AMD', servers: 1, daily: [1, 1, 1] },
			{ cpu: 'Intel Core i7-6700', vendor: 'Intel', servers: 1, daily: [1, 1, 0] }
		]);
		expect(s.datacenters.map((d) => d.datacenter)).toEqual(['FSN1-DC1', 'HEL1-DC2']);
	});
});

describe('computeStatistics on reconstructed days', () => {
	it('counts them like the others, and says which they are', () => {
		const h = {
			...history([listing(1), listing(2)], 3, [
				[0, 0, 50],
				[1, 0, 45],
				[0, 1, 40],
				[0, 2, 30],
				[1, 2, 35]
			]),
			reconstructed_through: '2026-12-02',
			reconstructed_days: ['2026-12-01', '2026-12-02']
		};
		const s = computeStatistics(h);
		expect(s.lowest).toEqual([45, 40, 30]);
		expect(s.volume.germany).toEqual([2, 1, 2]);
		expect(s.leaving).toEqual([null, null, null]);
		expect(s.estimated).toEqual(['2026-12-01', '2026-12-02']);
	});
});

describe('computeStatisticsOver', () => {
	// 75 days across three months; servers come and go across month ends,
	// and the first ten days are reconstructed.
	const servers = [
		listing(1),
		listing(2, { cpu: 'Intel Core i7-6700', cpu_vendor: 'Intel', datacenter: 'HEL1-DC2' }),
		listing(3, { ram_size: 128, hdd_drives: [4000, 4000], nvme_drives: [] }),
		listing(4, { server_type: 'standard' }),
		listing(5, { cpu: 'Intel Xeon E3-1275V6', cpu_vendor: 'Intel', is_ecc: true })
	];
	const files: DayFile[] = Array.from({ length: 75 }, (_, d) => {
		const day = daysBefore('2027-01-14', 74 - d);
		const listings = servers
			.filter((s) => (s.id * 7 + d) % 5 !== 0 && !(s.id === 3 && d > 40))
			.map((s) => ({ ...s, price: 30 + ((s.id * 13 + d * 7) % 40) }));
		return { version: 1, day, updated_at: day, listings, ...(d < 10 && { reconstructed: true }) };
	});

	it('gives the same statistics a month at a time as all at once', async () => {
		const whole = buildHistory(files, 'g', Infinity);
		const months = [...new Set(files.map((f) => monthOf(f.day)))].map((m) =>
			buildHistory(
				files.filter((f) => monthOf(f.day) === m),
				'g',
				Infinity
			)
		);
		expect(months).toHaveLength(3);
		async function* parts() {
			yield* months;
		}
		const stats = await computeStatisticsOver(parts());
		expect(stats).toEqual(computeStatistics(whole));
		expect(stats.days).toHaveLength(75);
		expect(stats.estimated).toEqual(files.slice(0, 10).map((f) => f.day));
		expect(stats.leaving.some((v) => v !== null)).toBe(true);
	});
});

describe('parseStoredStatistics', () => {
	const stats = computeStatistics(buildHistory([], 'g'));
	const stored = { version: STATISTICS_VERSION, range: 'all', generated_at: 'g', stats };

	it('takes statistics of the range and version asked for, and nothing else', () => {
		expect(parseStoredStatistics(stored, 'all')).toEqual(stored);
		expect(parseStoredStatistics(stored, '1y')).toBeNull();
		expect(parseStoredStatistics({ ...stored, version: STATISTICS_VERSION + 1 }, 'all')).toBeNull();
		expect(parseStoredStatistics({ ...stored, stats: {} }, 'all')).toBeNull();
		expect(parseStoredStatistics(null, 'all')).toBeNull();
	});
});

describe('latest', () => {
	it('finds the last value and one some days before it', () => {
		expect(latest([1, 2, null])).toBe(2);
		expect(latest([1, 2, 3, null], 2)).toBe(1);
		expect(latest([null, null])).toBeNull();
	});
});
