import { describe, expect, it } from 'vitest';
import type { Listing } from '../../packages/core/src/listing';
import {
	compare,
	cpuNamesOf,
	cpuStats,
	exactDays,
	fromV1Row,
	mapRows,
	mergeDays,
	reconstructDays,
	singleRowShare,
	type V1Row
} from './v1';

const NO_NAMES: ReadonlySet<string> = new Set();

/** An NDJSON row, as `duckdb ... FORMAT json` writes it. */
function ndjsonRow(over: V1Row = {}): V1Row {
	return {
		id: 2700001,
		information: ['note'],
		datacenter: 'FSN1-DC14',
		location: 'Germany',
		cpu_vendor: 'AMD',
		cpu: 'AMD EPYC 7502P',
		cpu_count: 1,
		is_highio: false,
		ram: '64 GB',
		ram_size: 64,
		is_ecc: true,
		hdd_arr: [],
		nvme_count: 2,
		nvme_drives: [512, 512],
		nvme_size: 1024,
		sata_count: 0,
		sata_drives: [],
		sata_size: 0,
		hdd_count: 0,
		hdd_drives: [],
		hdd_size: 0,
		with_inic: false,
		with_hwr: false,
		with_gpu: false,
		with_rps: false,
		traffic: 'Unlimited',
		bandwidth: 1000,
		price: 39,
		fixed_price: false,
		seen: '2026-11-01 12:34:56',
		server_type: 'auction',
		setup_price: 0,
		cpu_cores: 64,
		cpu_threads: 128,
		cpu_generation: 'Zen 2',
		cpu_score: 1168,
		cpu_multicore_score: 10375,
		...over
	};
}

/** The same row as the D1 dump has it. */
function d1Row(over: V1Row = {}): V1Row {
	return {
		id: 2700001,
		information: '["note"]',
		datacenter: 'FSN1-DC14',
		location: 'Germany',
		cpu_vendor: 'AMD',
		cpu: 'AMD EPYC 7502P',
		cpu_count: 1,
		is_highio: 0,
		ram: '64 GB',
		ram_size: 64,
		is_ecc: 1,
		hdd_arr: '[]',
		nvme_count: 2,
		nvme_drives: '[512,512]',
		nvme_size: 1024,
		sata_count: 0,
		sata_drives: '[]',
		sata_size: 0,
		hdd_count: 0,
		hdd_drives: '[]',
		hdd_size: 0,
		with_inic: 0,
		with_hwr: 0,
		with_gpu: 0,
		with_rps: 0,
		traffic: 'Unlimited',
		bandwidth: 1000,
		price: 39,
		fixed_price: 0,
		seen: '2026-11-01T12:34:56.000Z',
		server_type: 'auction',
		setup_price: null,
		...over
	};
}

/** A minimal Listing for the day-file tests, through the real mapping. */
function listing(id: number, price: number, seen: string): Listing {
	const r = fromV1Row(ndjsonRow({ id, price, seen }), NO_NAMES);
	if (!('listing' in r)) throw new Error('test row skipped');
	return r.listing;
}

function mustMap(row: V1Row, names: ReadonlySet<string> = NO_NAMES) {
	const r = fromV1Row(row, names);
	if (!('listing' in r)) throw new Error(`skipped: ${r.skip}`);
	return r;
}

describe('fromV1Row', () => {
	it('maps both row flavours to the same listing', () => {
		const a = mustMap(ndjsonRow());
		const b = mustMap(d1Row());
		expect(b.listing).toEqual(a.listing);
		expect(a.listing).toMatchObject({
			id: 2700001,
			server_type: 'auction',
			information: ['note'],
			location: 'Germany',
			cpu_vendor: 'AMD',
			nvme_drives: [512, 512],
			is_ecc: true,
			fixed_price: false,
			price: 39,
			ipv4_price: 1.7,
			setup_price: 0,
			next_reduce_at: null,
			seen: '2026-11-01T12:34:56.000Z'
		});
	});

	it('takes the spec from the table, not from v1, and places Finland outside FSN/NBG', () => {
		const m = mustMap(ndjsonRow({ cpu: '2x AMD EPYC 7502P', cpu_cores: 1 }));
		// 2x scales the per-socket spec table entry (32 cores) to 64.
		expect(m.listing.cpu_cores).toBe(64);
		expect(mustMap(ndjsonRow({ datacenter: 'HEL1-DC2' })).listing.location).toBe('Finland');
	});

	it('takes a list that is null as empty', () => {
		const m = mustMap(ndjsonRow({ information: null, nvme_drives: null }));
		expect(m.listing.information).toEqual([]);
		expect(m.listing.nvme_drives).toEqual([]);
	});

	it('reads flags stored as text "0" as false', () => {
		const m = mustMap(ndjsonRow({ is_ecc: '0', is_highio: '0', fixed_price: '1' }));
		expect(m.listing).toMatchObject({ is_ecc: false, is_highio: false, fixed_price: true });
	});

	it('converts ram given in MB and only then', () => {
		const mb = mustMap(ndjsonRow({ ram_size: 98304 }));
		expect(mb.listing.ram_size).toBe(96);
		expect(mb.ram_converted).toBe(true);
		const gb = mustMap(ndjsonRow({ ram_size: 64 }));
		expect(gb.listing.ram_size).toBe(64);
		expect(gb.ram_converted).toBe(false);
		expect(mustMap(ndjsonRow({ ram_size: 16384 })).listing.ram_size).toBe(16);
		expect(mustMap(ndjsonRow({ ram_size: 8192 })).listing.ram_size).toBe(8);
		expect(mustMap(ndjsonRow({ ram_size: 2048 })).listing.ram_size).toBe(2048);
	});

	it('skips rows without id, datacenter, cpu, a positive price, a readable time or ram', () => {
		expect(fromV1Row(ndjsonRow({ id: null }), NO_NAMES)).toEqual({ skip: 'no id' });
		expect(fromV1Row(ndjsonRow({ datacenter: null }), NO_NAMES)).toEqual({ skip: 'no datacenter' });
		expect(fromV1Row(ndjsonRow({ cpu: '  ' }), NO_NAMES)).toEqual({ skip: 'no cpu' });
		expect(fromV1Row(ndjsonRow({ price: 0 }), NO_NAMES)).toEqual({ skip: 'no price' });
		expect(fromV1Row(ndjsonRow({ price: null }), NO_NAMES)).toEqual({ skip: 'no price' });
		expect(fromV1Row(ndjsonRow({ seen: 'yesterday' }), NO_NAMES)).toEqual({ skip: 'bad seen' });
		expect(fromV1Row(ndjsonRow({ ram_size: null }), NO_NAMES)).toEqual({ skip: 'no ram' });
		expect(fromV1Row(ndjsonRow({ nvme_drives: '[' }), NO_NAMES)).toEqual({ skip: 'bad list' });
	});

	it('reads a time without a zone as UTC', () => {
		expect(mustMap(ndjsonRow({ seen: '2026-11-01 12:34:56' })).listing.seen).toBe(
			'2026-11-01T12:34:56.000Z'
		);
		expect(mustMap(ndjsonRow({ seen: '2026-11-01T12:34:56' })).listing.seen).toBe(
			'2026-11-01T12:34:56.000Z'
		);
	});
});

describe('canonical CPU names', () => {
	const names = new Set(['2x Intel Xeon Gold 6438Y+', 'AMD EPYC 7502P']);

	it('takes the spelling from the current names when the normalised name matches', () => {
		const m = mustMap(ndjsonRow({ cpu: 'AMD EPYC™ 7502P ' }), names);
		expect(m.listing.cpu).toBe('AMD EPYC 7502P');
		expect(m.v1_cpu).toBe('AMD EPYC™ 7502P');
	});

	it('keeps the socket count when matching', () => {
		const m = mustMap(ndjsonRow({ cpu: '2x Intel® Xeon® Gold 6438Y+' }), names);
		expect(m.listing.cpu).toBe('2x Intel Xeon Gold 6438Y+');
		expect(m.listing.cpu_vendor).toBe('Intel');
		// One socket does not match the two-socket name.
		expect(mustMap(ndjsonRow({ cpu: 'Intel® Xeon® Gold 6438Y+' }), names).listing.cpu).toBe(
			'Intel Xeon Gold 6438Y+'
		);
	});

	it('strips trademarks and doubled spaces when no name matches', () => {
		expect(mustMap(ndjsonRow({ cpu: 'AMD  Ryzen™ 5 3600' }), NO_NAMES).listing.cpu).toBe(
			'AMD Ryzen 5 3600'
		);
	});

	it('reports the CPUs without a spec and the names it changed', () => {
		const mapped = [
			mustMap(ndjsonRow({ cpu: 'AMD EPYC™ 7502P' }), names),
			mustMap(ndjsonRow({ cpu: 'AMD EPYC™ 7502P' }), names),
			mustMap(ndjsonRow({ cpu: 'Unknown CPU X1' }), names)
		];
		expect(cpuStats(mapped)).toEqual({
			withoutSpec: [{ cpu: 'Unknown CPU X1', listings: 1 }],
			canonicalised: [{ from: 'AMD EPYC™ 7502P', to: 'AMD EPYC 7502P', listings: 2 }]
		});
	});
});

describe('mapRows', () => {
	it('counts skips by reason', () => {
		const { mapped, skipped } = mapRows(
			[ndjsonRow(), ndjsonRow({ price: 0 }), ndjsonRow({ price: 0 }), ndjsonRow({ cpu: null })],
			NO_NAMES
		);
		expect(mapped).toHaveLength(1);
		expect(skipped).toEqual({ 'no price': 2, 'no cpu': 1 });
	});
});

describe('cpuNamesOf', () => {
	it('reads a snapshot and an encoded history', () => {
		expect(cpuNamesOf({ listings: [{ cpu: 'A' }, { cpu: 'B' }, {}] })).toEqual(['A', 'B']);
		expect(cpuNamesOf({ listings: { cpu: { dict: ['X', 'Y'], index: [0, 1, 1] } } })).toEqual([
			'X',
			'Y'
		]);
		expect(cpuNamesOf({})).toEqual([]);
	});
});

describe('singleRowShare', () => {
	it('counts the ids with exactly one row', () => {
		const rows = [
			listing(1, 40, '2026-05-01T10:00:00.000Z'),
			listing(1, 35, '2026-05-02T10:00:00.000Z'),
			listing(2, 50, '2026-05-01T10:00:00.000Z')
		];
		expect(singleRowShare(rows)).toEqual({ ids: 2, single: 1, share: 0.5 });
	});
});

describe('exactDays', () => {
	it('keeps the lowest price and the latest observation per listing and day', () => {
		const days = exactDays(
			[
				listing(1, 40, '2026-05-01T10:00:00.000Z'),
				listing(1, 35, '2026-05-01T12:00:00.000Z'),
				listing(1, 38, '2026-05-01T14:00:00.000Z'),
				listing(2, 50, '2026-05-02T09:00:00.000Z')
			],
			'2026-12-01T00:00:00.000Z'
		);
		expect(days.map((d) => d.day)).toEqual(['2026-05-01', '2026-05-02']);
		expect(days[0]).toMatchObject({ version: 1, updated_at: '2026-12-01T00:00:00.000Z' });
		expect(days[0].reconstructed).toBeUndefined();
		expect(days[0].listings).toHaveLength(1);
		expect(days[0].listings[0]).toMatchObject({
			id: 1,
			price: 35,
			seen: '2026-05-01T14:00:00.000Z'
		});
	});
});

describe('reconstructDays', () => {
	// Listing 1 is live at export: 40 -> 35 on May 3, still live on May 5.
	// Listing 2 is gone: 50 on May 1, 45 then 47 on May 2 (two changes in one day).
	const changes = [
		listing(1, 40, '2026-05-01T10:00:00.000Z'),
		listing(1, 35, '2026-05-03T09:00:00.000Z'),
		listing(2, 50, '2026-05-01T10:00:00.000Z'),
		listing(2, 45, '2026-05-02T08:00:00.000Z'),
		listing(2, 47, '2026-05-02T20:00:00.000Z')
	];
	const live = new Set([1]);

	function priceOf(days: ReturnType<typeof reconstructDays>, day: string, id: number) {
		return days.find((d) => d.day === day)?.listings.find((l) => l.id === id)?.price;
	}

	it('keeps a live listing through the export day and a gone one through its last row', () => {
		const days = reconstructDays(changes, live, '2026-05-05', '9999-12-31', 'now');
		expect(days.map((d) => d.day)).toEqual([
			'2026-05-01',
			'2026-05-02',
			'2026-05-03',
			'2026-05-04',
			'2026-05-05'
		]);
		expect(days.every((d) => d.reconstructed === true)).toBe(true);
		expect(days[0].updated_at).toBe('now');
		expect(days.find((d) => d.day === '2026-05-03')?.listings.map((l) => l.id)).toEqual([1]);
		expect(days.find((d) => d.day === '2026-05-05')?.listings.map((l) => l.id)).toEqual([1]);
		expect(priceOf(days, '2026-05-01', 1)).toBe(40);
		// Price changed during May 3: the day's lowest is the new price.
		expect(priceOf(days, '2026-05-03', 1)).toBe(35);
		expect(priceOf(days, '2026-05-04', 1)).toBe(35);
	});

	it('takes the lowest price in effect during a day with two changes', () => {
		const days = reconstructDays(changes, live, '2026-05-05', '9999-12-31', 'now');
		// Starts at 50, drops to 45, rises to 47: the day shows 45.
		expect(priceOf(days, '2026-05-02', 2)).toBe(45);
		const gone = days.find((d) => d.day === '2026-05-02')?.listings.find((l) => l.id === 2);
		// Other fields come from the latest row by the end of the day.
		expect(gone?.seen).toBe('2026-05-02T20:00:00.000Z');
		expect(days.find((d) => d.day === '2026-05-03')?.listings.some((l) => l.id === 2)).toBe(false);
	});

	it('emits nothing on or after the cutoff', () => {
		const days = reconstructDays(changes, live, '2026-05-05', '2026-05-03', 'now');
		expect(days.map((d) => d.day)).toEqual(['2026-05-01', '2026-05-02']);
	});
});

describe('compare', () => {
	function day(day: string, prices: number[]) {
		return {
			version: 1 as const,
			day,
			updated_at: 'now',
			listings: prices.map((price, i) => listing(i + 1, price, `${day}T10:00:00.000Z`))
		};
	}

	it('compares only the days both sets have, leaving out the first and last exact day', () => {
		const exact = [
			day('2026-05-01', [10, 20]),
			day('2026-05-02', [30, 40, 50]),
			day('2026-05-03', [60])
		];
		const rec = [day('2026-05-01', [1]), day('2026-05-02', [30, 45]), day('2026-05-04', [9])];
		const result = compare(exact, rec);
		expect(result.rows).toHaveLength(1);
		expect(result.rows[0]).toMatchObject({
			day: '2026-05-02',
			exact: { count: 3, min: 30, median: 40 },
			reconstructed: { count: 2, min: 30, median: 37.5 },
			min_error: 0
		});
		expect(result.rows[0].count_ratio).toBeCloseTo(2 / 3);
		expect(result.rows[0].median_error).toBeCloseTo(0.0625);
		expect(result.summary).toMatchObject({
			days: 1,
			min_error_p90: 0,
			median_error_p90: 0.0625
		});
	});

	it('has no summary without a shared day', () => {
		expect(compare([day('2026-05-01', [1])], [day('2026-05-09', [1])])).toEqual({
			rows: [],
			summary: null
		});
	});
});

describe('mergeDays', () => {
	const exact = exactDays(
		[
			listing(1, 40, '2026-05-01T10:00:00.000Z'),
			listing(2, 50, '2026-05-01T10:00:00.000Z'),
			listing(1, 40, '2026-05-02T10:00:00.000Z')
		],
		'then'
	);
	// Listing 3 sold between two samples of the daily export; listing 2 dipped between them too.
	const rebuilt = reconstructDays(
		[
			listing(2, 45, '2026-05-01T12:00:00.000Z'),
			listing(3, 30, '2026-05-01T12:05:00.000Z'),
			listing(4, 60, '2026-05-03T09:00:00.000Z')
		],
		new Set(),
		'2026-05-03',
		'9999-12-31',
		'then'
	);

	it('keeps every listing either source saw on a day both have, at its lowest price', () => {
		const days = mergeDays(exact, rebuilt, 'now');
		const may1 = days.find((d) => d.day === '2026-05-01')!;
		const prices = Object.fromEntries(may1.listings.map((l) => [l.id, l.price]));
		expect(prices).toEqual({ 1: 40, 2: 45, 3: 30 });
		expect(may1.reconstructed).toBeUndefined();
		expect(may1.updated_at).toBe('now');
	});

	it('leaves an exact day without a rebuilt one as it is, and adds no days', () => {
		const days = mergeDays(exact, rebuilt, 'now');
		expect(days.map((d) => d.day)).toEqual(['2026-05-01', '2026-05-02']);
		expect(days[1]).toBe(exact[1]);
	});
});
