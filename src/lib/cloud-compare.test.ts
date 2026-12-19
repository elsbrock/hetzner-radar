import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	NET_PRICE,
	createDefaultFilter,
	type CloudStatusData,
	type Listing,
	type ServerFilter,
	type ServerTypeInfo
} from '@server-radar/core';
import {
	auctionsByMemory,
	closestCloud,
	cloudNeed,
	compareByMemory,
	statesSize
} from './cloud-compare';

const FSN = 1;
const HEL = 3;
const ASH = 4;

const type = (
	id: number,
	name: string,
	cores: number,
	memory: number,
	over: Partial<ServerTypeInfo> = {}
): ServerTypeInfo => ({
	id,
	name,
	description: name,
	cores,
	memory,
	disk: 320,
	cpu_type: name.startsWith('ccx') ? 'dedicated' : 'shared',
	architecture: name.startsWith('cax') ? 'arm' : 'x86',
	category: '',
	storageType: 'local',
	isDeprecated: false,
	deprecated: false,
	...over
});

const location = (id: number, name: string, country: string) => ({
	id,
	name,
	city: name,
	country,
	latitude: 0,
	longitude: 0
});

const at = (price: number) => ({ price, ipv4_price: 0.5 });

const status: CloudStatusData = {
	serverTypes: [
		type(43, 'cx43', 8, 16),
		type(53, 'cx53', 16, 32),
		type(41, 'cax41', 16, 32),
		type(62, 'cpx62', 16, 32),
		type(33, 'ccx33', 8, 32),
		type(44, 'ccx43', 16, 64),
		type(1, 'cx51', 8, 32, { deprecated: true })
	],
	locations: [location(FSN, 'fsn1', 'DE'), location(HEL, 'hel1', 'FI'), location(ASH, 'ash', 'US')],
	supported: {
		[FSN]: [43, 53, 41, 62, 33, 44, 1],
		[HEL]: [43, 53, 41, 62, 33, 44],
		[ASH]: [33]
	},
	availability: { [FSN]: [43, 41, 62, 33, 44, 1], [HEL]: [41, 62, 33, 44], [ASH]: [33] },
	prices: {
		'1-43': at(16),
		'3-43': at(16),
		'1-53': at(29.5),
		'3-53': at(29.5),
		'1-41': at(41),
		'3-41': at(41),
		'1-62': at(130),
		'3-62': at(110),
		'1-33': at(138),
		'3-33': at(117),
		'4-33': at(50),
		'1-44': at(276),
		'3-44': at(234),
		'1-1': at(10)
	},
	lastUpdated: '2026-12-19T12:00:00.000Z'
};

const filter = (change: Partial<ServerFilter> = {}): ServerFilter => ({
	...createDefaultFilter(),
	...change
});

/** [type, location] of each in-stock offer, and the sold-out type. */
function closest(change: Partial<ServerFilter>, affordable?: (p: { price: number }) => boolean) {
	const match = closestCloud(status, cloudNeed(filter(change)), NET_PRICE, affordable);
	return (
		match && {
			inStock: match.inStock.map((o) => [o.type.name, o.location.name]),
			soldOut: match.soldOut?.type.name ?? null
		}
	);
}

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-19T12:01:00.000Z') });
});
afterEach(() => {
	vi.useRealTimers();
});

describe('cloudNeed', () => {
	it('reads memory and vCPUs from the minimums, a core being two', () => {
		expect(cloudNeed(filter({ ramInternalSize: [6, 10], cpuCores: [8, 128] }))).toEqual({
			memory: 64,
			vcpus: 16,
			locations: ['fsn1', 'nbg1', 'hel1']
		});
		expect(cloudNeed(filter({ cpuThreads: [12, 256] }))?.vcpus).toBe(12);
	});

	it('follows the countries and datacenters picked', () => {
		expect(cloudNeed(filter({ locationGermany: false }))?.locations).toEqual(['hel1']);
		expect(cloudNeed(filter({ selectedDatacenters: ['FSN1-DC14', 'HEL'] }))?.locations).toEqual([
			'fsn1',
			'hel1'
		]);
	});

	it('is null for what cloud types do not have, or when nothing can match', () => {
		const impossible: Partial<ServerFilter>[] = [
			{ selectedCpuModels: ['AMD EPYC 7502P'] },
			{ cpuIntel: false },
			{ cpuCount: 2 },
			{ ssdNvmeCount: [2, 8] },
			{ hddInternalSize: [32, 44] },
			{ extrasECC: true },
			{ extrasGPU: true },
			{ extrasHWR: true },
			{ extrasINIC: true },
			{ extrasRPS: true },
			{ showAuction: false, showStandard: false },
			{ locationGermany: false, locationFinland: false }
		];
		for (const change of impossible) {
			expect(cloudNeed(filter(change)), JSON.stringify(change)).toBeNull();
		}
		expect(cloudNeed(filter({ extrasECC: false, extrasGPU: false }))).not.toBeNull();
	});
});

describe('statesSize', () => {
	it('needs a memory, core or thread range', () => {
		expect(statesSize(filter())).toBe(false);
		expect(statesSize(filter({ locationFinland: false }))).toBe(false);
		expect(statesSize(filter({ ramInternalSize: [4, 4] }))).toBe(true);
		expect(statesSize(filter({ cpuCores: [8, 128] }))).toBe(true);
	});
});

describe('closestCloud', () => {
	it('gives the cheapest shared and dedicated type, and a cheaper one that is sold out', () => {
		// Not the Arm type, the deprecated one, or the cheaper one in the US.
		expect(closest({ ramInternalSize: [5, 10] })).toEqual({
			inStock: [
				['cpx62', 'hel1'],
				['ccx33', 'hel1']
			],
			soldOut: 'cx53'
		});
	});

	it('gives one row when only dedicated types are large enough', () => {
		expect(closest({ ramInternalSize: [6, 10] })).toEqual({
			inStock: [['ccx43', 'hel1']],
			soldOut: null
		});
		expect(closest({ cpuCores: [8, 128], ramInternalSize: [6, 10] })?.inStock).toHaveLength(1);
	});

	it('prices the locations asked for, and calls a type sold out only when no other has it', () => {
		expect(closest({ ramInternalSize: [5, 10], locationFinland: false })?.inStock).toEqual([
			['cpx62', 'fsn1'],
			['ccx33', 'fsn1']
		]);
		// CX43 is sold out in Helsinki but not in Falkenstein; CX53 is in both.
		expect(closest({ locationGermany: false })?.soldOut).toBe('cx53');
		expect(closest({})?.soldOut).toBeNull();
	});

	it('leaves out what is over the price limit without calling it sold out', () => {
		expect(closest({ ramInternalSize: [5, 10] }, (p) => p.price <= 112)).toEqual({
			inStock: [['cpx62', 'hel1']],
			soldOut: 'cx53'
		});
		expect(closest({ ramInternalSize: [6, 10] }, (p) => p.price <= 100)).toBeNull();
	});

	it('says nothing when no type is large enough, or the status is old, missing or unpriced', () => {
		const need = cloudNeed(filter({ ramInternalSize: [5, 10] }));
		expect(closest({ ramInternalSize: [9, 10] })).toBeNull();
		expect(closestCloud(null, need, NET_PRICE)).toBeNull();
		expect(closestCloud({ ...status, prices: undefined }, need, NET_PRICE)).toBeNull();
		vi.setSystemTime(Date.parse('2026-12-19T12:10:00.000Z'));
		expect(closestCloud(status, need, NET_PRICE)).toBeNull();
	});
});

describe('cloud against auction', () => {
	const listing = (cpu: string, ram_size: number, price: number, server_type = 'auction') =>
		({ cpu, ram_size, price, ipv4_price: 1.7, server_type }) as Listing;
	const auctions = auctionsByMemory([
		listing('standard', 64, 40, 'standard'),
		listing('small', 32, 85),
		listing('medium', 64, 85),
		listing('large', 128, 126)
	]);

	it('takes the cheapest auction server of at least each size, the larger at a tie', () => {
		expect(Object.entries(auctions).map(([memory, a]) => [memory, a.cpu])).toEqual([
			['16', 'medium'],
			['32', 'medium'],
			['64', 'medium'],
			['128', 'large']
		]);
		expect(auctionsByMemory([])).toEqual({});
	});

	it('compares the sizes both have, in Germany and Finland', () => {
		const rows = compareByMemory(status, auctions, NET_PRICE);
		expect(rows.map((r) => [r.memory, r.cloud.type.name, r.cloud.location.name])).toEqual([
			[16, 'cx43', 'fsn1'],
			[32, 'cpx62', 'hel1'],
			[64, 'ccx43', 'hel1']
		]);
		vi.setSystemTime(Date.parse('2026-12-19T12:10:00.000Z'));
		expect(compareByMemory(status, auctions, NET_PRICE)).toEqual([]);
	});
});
