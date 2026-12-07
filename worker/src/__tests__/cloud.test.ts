import { describe, expect, it } from 'vitest';
import { buildStatus, detectChanges, updateLastSeen, type CloudCatalogue, type HetznerServerType } from '../cloud/hetzner-cloud';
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
		};
		const status = buildStatus(withUnknown, (m) => warnings.push(m));

		expect(status.supported).toEqual({ 1: [] });
		expect(warnings).toHaveLength(1);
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
