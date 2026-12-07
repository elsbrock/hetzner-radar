/**
 * Hetzner Cloud: the catalogue client, the location-keyed availability matrices
 * the app renders, and change detection between two polls.
 *
 * Authoritative endpoints: availability comes from `GET /v1/server_types`
 * (`server_type.locations[].available`), and location metadata from
 * `GET /v1/locations`. See worker/CLAUDE.md for why not `/v1/datacenters`.
 */

export interface HetznerServerTypeLocation {
	id: number;
	name: string;
	available: boolean;
	recommended: boolean;
	deprecation: { unavailable_after: string; announced: string } | null;
}

export interface HetznerServerType {
	id: number;
	name: string;
	description: string;
	cores: number;
	memory: number;
	disk: number;
	storage_type: 'local' | 'network';
	cpu_type: 'shared' | 'dedicated';
	category: string;
	architecture: string;
	deprecation: { unavailable_after: string; announced: string } | null;
	locations: HetznerServerTypeLocation[];
}

export interface HetznerLocation {
	id: number;
	name: string;
	description: string;
	network_zone: string;
	city: string;
	country: string;
	latitude: number;
	longitude: number;
}

/** The raw catalogue, as the two endpoints return it (pages already joined). */
export interface CloudCatalogue {
	server_types: HetznerServerType[];
	locations: HetznerLocation[];
}

/** Where the catalogue comes from: the Hetzner API, or the development fixtures. */
export interface CatalogueSource {
	fetchCatalogue(now: Date): Promise<CloudCatalogue>;
}

export interface LocationInfo {
	id: number;
	name: string;
	city: string;
	country: string;
	latitude: number;
	longitude: number;
}

export interface ServerTypeInfo {
	id: number;
	name: string;
	description: string;
	cores: number;
	memory: number;
	disk: number;
	cpu_type: 'shared' | 'dedicated';
	architecture: string;
	category: string;
	storageType: 'local' | 'network';
	isDeprecated: boolean;
	deprecated: boolean;
}

/** location id to server type ids available there now. */
export type AvailabilityMatrix = Record<number, number[]>;
/** location id to server type ids Hetzner lists for that location. */
export type SupportMatrix = Record<number, number[]>;
export type LastSeenMatrix = Record<string, string>;

export interface CloudStatusData {
	serverTypes: ServerTypeInfo[];
	locations: LocationInfo[];
	availability: AvailabilityMatrix;
	supported: SupportMatrix;
	lastUpdated: string | null;
	lastSeenAvailable?: LastSeenMatrix;
}

export interface AvailabilityChange {
	serverTypeId: number;
	serverTypeName: string;
	locationId: number;
	locationName: string;
	eventType: 'available' | 'unavailable';
	timestamp: number;
}

/**
 * Bumped whenever the availability source or algorithm changes shape. A stored
 * version that differs means `previousAvailability` was computed differently,
 * and diffing against it would report the switch itself as changes.
 */
export const AVAILABILITY_ALGORITHM_VERSION = 2;

const HETZNER_API_BASE = 'https://api.hetzner.cloud/v1';
const PER_PAGE = 50;

/** Live catalogue from the Hetzner Cloud API. */
export function hetznerCatalogueSource(token: string | undefined): CatalogueSource {
	return {
		async fetchCatalogue() {
			if (!token) throw new Error('HETZNER_API_TOKEN is not configured.');
			const headers = {
				Authorization: `Bearer ${token}`,
				'User-Agent': 'server-radar (+https://radar.iodev.org)',
			};
			const [server_types, locations] = await Promise.all([
				fetchAllPages<HetznerServerType>('server_types', 'server_types', headers),
				fetchAllPages<HetznerLocation>('locations', 'locations', headers),
			]);
			return { server_types, locations };
		},
	};
}

async function fetchAllPages<T>(path: string, dataKey: string, headers: Record<string, string>): Promise<T[]> {
	const results: T[] = [];
	let page = 1;
	for (;;) {
		const url = new URL(`${HETZNER_API_BASE}/${path}`);
		url.searchParams.set('page', String(page));
		url.searchParams.set('per_page', String(PER_PAGE));
		const response = await fetch(url.toString(), { headers });
		if (!response.ok) {
			throw new Error(`Failed to fetch ${path}: ${response.status} ${await response.text()}`);
		}
		const data = await response.json<Record<string, unknown> & { meta?: { pagination?: { next_page?: number | null } } }>();
		const items = data[dataKey];
		if (!Array.isArray(items)) {
			throw new Error(`Invalid ${path} response: missing ${dataKey} array`);
		}
		results.push(...(items as T[]));
		const next = data.meta?.pagination?.next_page;
		if (!next || next === page) break;
		page = next;
	}
	return results;
}

/**
 * Folds the catalogue into the matrices. Locations are deduplicated by id,
 * because a location shifting across a page boundary would otherwise repeat
 * and break keyed rendering in the app.
 */
export function buildStatus(
	catalogue: CloudCatalogue,
	warn: (message: string) => void = console.warn,
): Omit<CloudStatusData, 'lastUpdated' | 'lastSeenAvailable'> {
	const serverTypes: ServerTypeInfo[] = catalogue.server_types
		.map((st) => ({
			id: st.id,
			name: st.name,
			description: st.description,
			cores: st.cores,
			memory: st.memory,
			disk: st.disk,
			cpu_type: st.cpu_type,
			architecture: st.architecture,
			category: st.category,
			storageType: st.storage_type,
			isDeprecated: st.deprecation !== null,
			deprecated: st.deprecation !== null,
		}))
		.sort((a, b) => a.name.localeCompare(b.name));

	const locationById = new Map<number, LocationInfo>();
	for (const loc of catalogue.locations) {
		locationById.set(loc.id, {
			id: loc.id,
			name: loc.name,
			city: loc.city,
			country: loc.country,
			latitude: loc.latitude,
			longitude: loc.longitude,
		});
	}
	const locations = [...locationById.values()].sort((a, b) => a.name.localeCompare(b.name));

	// Seed every known location so one offering nothing still renders as a column.
	const available = new Map<number, Set<number>>();
	const supported = new Map<number, Set<number>>();
	for (const loc of locations) {
		available.set(loc.id, new Set());
		supported.set(loc.id, new Set());
	}

	for (const st of catalogue.server_types) {
		for (const loc of st.locations ?? []) {
			if (!supported.has(loc.id)) {
				warn(
					`Server type ${st.name} (${st.id}) references location ${loc.name} (${loc.id}), which /v1/locations did not return. Skipping.`,
				);
				continue;
			}
			supported.get(loc.id)!.add(st.id);
			if (loc.available) available.get(loc.id)!.add(st.id);
		}
	}

	return {
		serverTypes,
		locations,
		availability: toMatrix(available),
		supported: toMatrix(supported),
	};
}

function toMatrix(sets: Map<number, Set<number>>): Record<number, number[]> {
	const out: Record<number, number[]> = {};
	for (const [locId, ids] of sets) {
		out[locId] = [...ids].sort((a, b) => a - b);
	}
	return out;
}

/** Stamps every pair available now with `now`, keeping older stamps. */
export function updateLastSeen(previous: LastSeenMatrix, availability: AvailabilityMatrix, now: string): LastSeenMatrix {
	const next = { ...previous };
	for (const [locationId, typeIds] of Object.entries(availability)) {
		for (const typeId of typeIds) {
			next[`${locationId}-${typeId}`] = now;
		}
	}
	return next;
}

/** Changes between two availability matrices. Pairs missing on either side are ignored. */
export function detectChanges(
	oldAvailability: AvailabilityMatrix,
	newAvailability: AvailabilityMatrix,
	serverTypes: ServerTypeInfo[],
	locations: LocationInfo[],
	timestamp: number,
): AvailabilityChange[] {
	const changes: AvailabilityChange[] = [];
	const typeById = new Map(serverTypes.map((st) => [st.id, st]));
	const locationById = new Map(locations.map((loc) => [loc.id, loc]));

	for (const locationId of Object.keys(newAvailability)) {
		const locId = Number(locationId);
		const before = new Set(oldAvailability[locId] ?? []);
		const after = new Set(newAvailability[locId] ?? []);
		const type = (typeId: number) => typeById.get(typeId);
		const location = locationById.get(locId);
		if (!location) continue;

		for (const typeId of after) {
			const st = type(typeId);
			if (!before.has(typeId) && st) {
				changes.push({
					serverTypeId: typeId,
					serverTypeName: st.name,
					locationId: locId,
					locationName: location.name,
					eventType: 'available',
					timestamp,
				});
			}
		}
		for (const typeId of before) {
			const st = type(typeId);
			if (!after.has(typeId) && st) {
				changes.push({
					serverTypeId: typeId,
					serverTypeName: st.name,
					locationId: locId,
					locationName: location.name,
					eventType: 'unavailable',
					timestamp,
				});
			}
		}
	}
	return changes;
}
