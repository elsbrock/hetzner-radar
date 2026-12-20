import { describe, expect, it } from 'vitest';
import type { CloudStatusData, ServerTypeInfo } from '@server-radar/core';
import {
	DEFAULT_VIEW,
	cellStatus,
	historyRows,
	knownScope,
	lowestPrice,
	parseScope,
	priceAt,
	readView,
	serialiseScope,
	statusState,
	summarise,
	visibleGroups,
	writeView
} from './cloud';

const type = (id: number, name: string, over: Partial<ServerTypeInfo> = {}): ServerTypeInfo => ({
	id,
	name,
	description: name.toUpperCase(),
	cores: 2,
	memory: 4,
	disk: 40,
	cpu_type: 'shared',
	architecture: 'x86',
	category: 'regular_purpose',
	storageType: 'local',
	isDeprecated: false,
	deprecated: false,
	...over
});

const status: CloudStatusData = {
	serverTypes: [
		type(1, 'cx22'),
		type(2, 'cax11', { architecture: 'arm' }),
		type(3, 'ccx13', { cpu_type: 'dedicated', cores: 2, memory: 8 }),
		type(4, 'cx11', { deprecated: true, isDeprecated: true }),
		type(5, 'cpx99')
	],
	locations: [
		{ id: 10, name: 'fsn1', city: 'Falkenstein', country: 'DE', latitude: 0, longitude: 0 },
		{ id: 20, name: 'hel1', city: 'Helsinki', country: 'FI', latitude: 0, longitude: 0 }
	],
	supported: { 10: [1, 2, 3, 4], 20: [1, 3] },
	availability: { 10: [1, 3], 20: [] },
	lastUpdated: '2026-12-07T10:00:00.000Z'
};

describe('cloud status', () => {
	it('tells in stock, out of stock and not offered apart', () => {
		expect(cellStatus(status, 10, 1)).toBe('available');
		expect(cellStatus(status, 20, 1)).toBe('supported');
		expect(cellStatus(status, 20, 2)).toBe('unsupported');
	});

	it('takes the lowest price where a type is in stock, or where it is offered', () => {
		const at = (price: number) => ({ price, ipv4_price: 0.5 });
		const priced: CloudStatusData = {
			...status,
			prices: { '10-1': at(6), '20-1': at(5), '10-2': at(7) }
		};
		expect(priceAt(priced, 20, 1)).toEqual(at(5));
		expect(priceAt(priced, 20, 3)).toBeNull();
		// Cheaper in Helsinki, but only Falkenstein has it.
		expect(lowestPrice(priced, 1)).toEqual(at(6));
		expect(lowestPrice({ ...priced, availability: {} }, 1)).toEqual(at(5));
		expect(lowestPrice(priced, 2)).toEqual(at(7));
		expect(lowestPrice(priced, 3)).toBeNull();
		// An engine that has not read prices yet sends none.
		expect(lowestPrice(status, 1)).toBeNull();
	});

	it('groups by family, drops deprecated and unoffered types, and filters', () => {
		const groups = visibleGroups(status, DEFAULT_VIEW);
		expect(groups.map((g) => [g.family, g.types.map((t) => t.name)])).toEqual([
			['Shared · x86', ['cx22']],
			['Shared · Arm', ['cax11']],
			['Dedicated', ['ccx13']]
		]);
		expect(
			visibleGroups(status, { ...DEFAULT_VIEW, inStock: true }).flatMap((g) =>
				g.types.map((t) => t.id)
			)
		).toEqual([1, 3]);
		expect(visibleGroups(status, { ...DEFAULT_VIEW, arch: 'arm' })[0].types[0].name).toBe('cax11');
		expect(visibleGroups(status, { ...DEFAULT_VIEW, search: 'ccx' })[0].family).toBe('Dedicated');
	});

	it('round-trips the view and scope through v1 URL parameters', () => {
		const view = readView(new URLSearchParams('available=true&arch=arm&cpu=bogus&search=cax'));
		expect(view).toEqual({ inStock: true, arch: 'arm', cpu: 'all', search: 'cax' });
		const params = new URLSearchParams('hist=loc:10');
		writeView(params, DEFAULT_VIEW);
		expect(params.toString()).toBe('hist=loc%3A10');

		for (const raw of ['st:1', 'loc:10', 'st:1,loc:10'])
			expect(serialiseScope(parseScope(raw)!)).toBe(raw);
		expect(parseScope('junk')).toBeNull();
		expect(knownScope(status, { kind: 'pair', serverTypeId: 1, locationId: 10 })).toBe(true);
		expect(knownScope(status, { kind: 'serverType', serverTypeId: 45 })).toBe(false);
	});

	it('counts what is offered, in stock and sold out everywhere', () => {
		// The deprecated type and the one no location offers count nowhere.
		expect(summarise(status)).toEqual({
			pairs: 5,
			inStock: 2,
			types: 3,
			typesInStock: 2,
			soldOut: 1
		});
		expect(summarise({ ...status, availability: {} }).soldOut).toBe(3);
	});

	it('is stale when the engine has not polled for five minutes', () => {
		const at = Date.parse(status.lastUpdated!);
		expect(statusState(status.lastUpdated, at + 60_000)).toBe('fresh');
		expect(statusState(status.lastUpdated, at + 10 * 60_000)).toBe('stale');
		expect(statusState(null)).toBe('unavailable');
	});
});

describe('history rows', () => {
	const start = Date.parse('2026-12-06T00:00:00Z');
	const end = start + 4 * 3_600_000;
	const point = (timestamp: string, locationId: number, available: boolean, seed = false) => ({
		timestamp,
		serverTypeId: 1,
		locationId,
		serverTypeName: 'cx22',
		locationName: locationId === 10 ? 'fsn1' : 'hel1',
		available,
		seed
	});

	it('replays transitions from the seed, one row per offering location', () => {
		const { rows, bucketStarts } = historyRows({
			status,
			scope: { kind: 'serverType', serverTypeId: 1 },
			// Zone-less, as Analytics Engine writes them: 02:00 UTC.
			points: [
				point('2026-12-05 20:00:00', 10, false, true),
				point('2026-12-06 02:00:00', 10, true)
			],
			start,
			end,
			buckets: 4,
			now: end + 86_400_000
		});
		expect(bucketStarts).toHaveLength(4);
		expect(rows.map((r) => r.label)).toEqual(['Falkenstein', 'Helsinki']);
		expect(rows[0].values).toEqual([0, 0, 1, 1]);
		// No events and no seed: an old window falls back to the snapshot (out of stock).
		expect(rows[1].values).toEqual([0, 0, 0, 0]);
	});

	it('labels a pair by type and city', () => {
		const { rows } = historyRows({
			status,
			scope: { kind: 'pair', serverTypeId: 1, locationId: 10 },
			points: [],
			start,
			end,
			buckets: 2,
			now: end
		});
		expect(rows).toHaveLength(1);
		expect(rows[0].label).toBe('CX22 in Falkenstein');
		expect(rows[0].values).toEqual([1, 1]);
	});
});
