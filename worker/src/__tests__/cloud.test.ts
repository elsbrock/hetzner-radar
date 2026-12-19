import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	buildPrices,
	buildStatus,
	detectChanges,
	hetznerCatalogueSource,
	updateLastSeen,
	type CloudCatalogue,
	type HetznerPrice,
	type HetznerServerType,
} from '../cloud/hetzner-cloud';
import { analyticsEngineHistory, memoryHistory } from '../cloud/history';
import { cloudCatalogueAt, CLOUD_FIXTURE } from '../dev/fixtures';

function serverType(id: number, name: string, locations: Array<[number, boolean]>): HetznerServerType {
	return {
		id,
		name,
		description: name,
		cores: 2,
		memory: 4,
		disk: 40,
		storage_type: 'local',
		cpu_type: 'shared',
		category: 'Cost-Optimized',
		architecture: 'x86',
		deprecation: null,
		locations: locations.map(([id, available]) => ({
			id,
			name: `loc${id}`,
			available,
			recommended: false,
			deprecation: null,
		})),
	};
}

const location = (id: number) => ({
	id,
	name: `loc${id}`,
	description: '',
	network_zone: 'eu-central',
	city: 'City',
	country: 'DE',
	latitude: 0,
	longitude: 0,
});

describe('buildStatus', () => {
	const catalogue: CloudCatalogue = {
		server_types: [
			serverType(2, 'cx32', [
				[1, true],
				[2, false],
			]),
			serverType(1, 'cx22', [[1, false]]),
		],
		locations: [location(1), location(2), location(3), location(1)],
		pricing: null,
	};

	it('separates available from supported, sorts, and seeds every location', () => {
		const status = buildStatus(catalogue, () => undefined);

		expect(status.serverTypes.map((s) => s.name)).toEqual(['cx22', 'cx32']);
		expect(status.locations.map((l) => l.id)).toEqual([1, 2, 3]);
		expect(status.supported).toEqual({ 1: [1, 2], 2: [2], 3: [] });
		expect(status.availability).toEqual({ 1: [2], 2: [], 3: [] });
	});

	it('skips pairings whose location was not returned, and says so', () => {
		const warnings: string[] = [];
		const withUnknown: CloudCatalogue = {
			server_types: [serverType(5, 'cpx11', [[99, true]])],
			locations: [location(1)],
			pricing: null,
		};
		const status = buildStatus(withUnknown, (m) => warnings.push(m));

		expect(status.supported).toEqual({ 1: [] });
		expect(warnings).toHaveLength(1);
	});
});

const monthly = (location: string, net: string): HetznerPrice => ({ location, price_monthly: { net, gross: '999' } });

describe('buildPrices', () => {
	const pricing = {
		currency: 'EUR',
		primary_ips: [
			{ type: 'ipv6' as const, prices: [monthly('loc1', '0.0000')] },
			{ type: 'ipv4' as const, prices: [monthly('loc1', '0.5000000000'), monthly('loc2', '0.6000')] },
		],
	};
	const catalogue: CloudCatalogue = {
		server_types: [
			{ ...serverType(7, 'cx23', [[1, true]]), prices: [monthly('loc1', '5.4900000000'), monthly('loc2', '6.4900')] },
			{ ...serverType(8, 'ccx13', [[1, true]]), prices: [monthly('loc3', '36.49'), monthly('loc1', 'n/a')] },
			serverType(9, 'cpx11', [[1, true]]),
		],
		locations: [location(1), location(2), location(3)],
		pricing,
	};

	it('keys net monthly prices by location and type, each with its IPv4 price', () => {
		expect(buildPrices(catalogue)).toEqual({
			'1-7': { price: 5.49, ipv4_price: 0.5 },
			'2-7': { price: 6.49, ipv4_price: 0.6 },
		});
	});

	it('gives no prices without pricing, in another currency, or when none is readable', () => {
		expect(buildPrices({ ...catalogue, pricing: null })).toBeNull();
		expect(buildPrices({ ...catalogue, pricing: { ...pricing, currency: 'USD' } })).toBeNull();
		expect(buildPrices({ ...catalogue, pricing: { ...pricing, primary_ips: [] } })).toBeNull();
	});

	it('gives no prices instead of throwing on a malformed answer', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		for (const primary_ips of [[null], [{ type: 'ipv4', prices: null }], [{ type: 'ipv4', prices: [null] }]]) {
			expect(buildPrices({ ...catalogue, pricing: { ...pricing, primary_ips: primary_ips as never } })).toBeNull();
		}
		expect(error).toHaveBeenCalledTimes(3);
		error.mockRestore();
	});
});

describe('hetznerCatalogueSource', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	const answer = (pricing: () => Response) =>
		vi.stubGlobal('fetch', async (input: string) => {
			const path = new URL(input).pathname;
			if (path === '/v1/pricing') return pricing();
			return path === '/v1/locations'
				? Response.json({ locations: [location(1)] })
				: Response.json({ server_types: [serverType(1, 'cx22', [[1, true]])] });
		});

	it('keeps the availability when the pricing request fails or is malformed', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		for (const pricing of [() => new Response('busy', { status: 503 }), () => Response.json({})]) {
			answer(pricing);
			const catalogue = await hetznerCatalogueSource('token').fetchCatalogue(new Date());
			expect(catalogue.pricing).toBeNull();
			expect(buildStatus(catalogue).availability).toEqual({ 1: [1] });
		}
	});

	it('reads the pricing', async () => {
		answer(() => Response.json({ pricing: { currency: 'EUR', primary_ips: [] } }));
		const catalogue = await hetznerCatalogueSource('token').fetchCatalogue(new Date());
		expect(catalogue.pricing?.currency).toBe('EUR');
	});
});

describe('detectChanges', () => {
	const types = [
		{ id: 1, name: 'cx22' },
		{ id: 2, name: 'cx32' },
	].map((t) => ({
		...t,
		description: '',
		cores: 1,
		memory: 1,
		disk: 1,
		cpu_type: 'shared' as const,
		architecture: 'x86',
		category: '',
		storageType: 'local' as const,
		isDeprecated: false,
		deprecated: false,
	}));
	const locations = [
		{ id: 1, name: 'fsn1', city: '', country: '', latitude: 0, longitude: 0 },
		{ id: 2, name: 'nbg1', city: '', country: '', latitude: 0, longitude: 0 },
	];

	it('reports newly available and newly unavailable pairs', () => {
		const changes = detectChanges({ 1: [1], 2: [] }, { 1: [2], 2: [1] }, types, locations, 123);

		expect(changes).toEqual(
			expect.arrayContaining([
				{ serverTypeId: 2, serverTypeName: 'cx32', locationId: 1, locationName: 'fsn1', eventType: 'available', timestamp: 123 },
				{ serverTypeId: 1, serverTypeName: 'cx22', locationId: 1, locationName: 'fsn1', eventType: 'unavailable', timestamp: 123 },
				{ serverTypeId: 1, serverTypeName: 'cx22', locationId: 2, locationName: 'nbg1', eventType: 'available', timestamp: 123 },
			]),
		);
		expect(changes).toHaveLength(3);
	});

	it('reports nothing when nothing moved', () => {
		expect(detectChanges({ 1: [1] }, { 1: [1] }, types, locations, 0)).toEqual([]);
	});

	it('ignores pairs with an unknown type or location', () => {
		expect(detectChanges({}, { 1: [99] }, types, locations, 0)).toEqual([]);
		expect(detectChanges({}, { 9: [1] }, types, locations, 0)).toEqual([]);
	});
});

describe('updateLastSeen', () => {
	it('stamps available pairs and keeps older stamps for the rest', () => {
		const next = updateLastSeen({ '1-1': 'old', '2-2': 'kept' }, { 1: [1] }, 'now');
		expect(next).toEqual({ '1-1': 'now', '2-2': 'kept' });
	});
});

describe('development catalogue', () => {
	it('uses the fixture server types and locations', () => {
		const catalogue = cloudCatalogueAt(new Date('2026-12-07T10:00:00.000Z'));
		expect(catalogue.server_types).toHaveLength(CLOUD_FIXTURE.server_types.length);
		expect(catalogue.locations).toHaveLength(6);
	});

	it('prices every type in every location that offers it', () => {
		const catalogue = cloudCatalogueAt(new Date('2026-12-07T10:00:00.000Z'));
		const pairs = catalogue.server_types.flatMap((t) => t.locations.map((l) => `${l.id}-${t.id}`));
		expect(Object.keys(buildPrices(catalogue) ?? {}).sort()).toEqual(pairs.sort());
	});

	it('flips availability over time, deterministically', () => {
		const a = cloudCatalogueAt(new Date('2026-12-07T10:00:00.000Z'));
		const b = cloudCatalogueAt(new Date('2026-12-07T10:00:00.000Z'));
		const later = cloudCatalogueAt(new Date('2026-12-07T12:00:00.000Z'));
		expect(a).toEqual(b);
		expect(a).not.toEqual(later);
	});
});

describe('history', () => {
	it('memory history returns the state in effect at the window start as a seed', async () => {
		const history = memoryHistory();
		const types = [{ id: 1, name: 'cx22', cores: 1, memory: 1 }] as never[];
		history.record(
			[{ serverTypeId: 1, serverTypeName: 'cx22', locationId: 1, locationName: 'fsn1', eventType: 'available', timestamp: 0 }],
			types,
		);
		const points = await history.query({
			startDate: new Date(Date.now() - 60_000).toISOString(),
			endDate: new Date(Date.now() + 60_000).toISOString(),
		});
		expect(points.filter((p) => p.seed)).toHaveLength(0);
		expect(points.filter((p) => !p.seed)).toHaveLength(1);
		expect(points[0].available).toBe(true);
	});

	it('analytics engine history returns nothing without account credentials', async () => {
		const history = analyticsEngineHistory({} as AnalyticsEngineDataset, {});
		await expect(history.query({ startDate: '2026-12-01T00:00:00Z', endDate: '2026-12-02T00:00:00Z' })).resolves.toEqual([]);
	});
});
