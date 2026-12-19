/**
 * Hetzner Cloud availability as the engine reports it over RPC
 * (`getStatus`, `getHistoricalAvailability`) and the app shows it.
 */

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
/** "<locationId>-<serverTypeId>" to when it was last seen available (ISO 8601). */
export type LastSeenMatrix = Record<string, string>;

/**
 * Monthly prices in EUR, net of VAT, under the names a Listing uses, so
 * `monthlyPrice` shows them in the visitor's price view.
 */
export interface CloudPrice {
	/** The server alone, excluding the IPv4 address. */
	price: number;
	ipv4_price: number;
}
/** "<locationId>-<serverTypeId>" to what the type costs there. */
export type CloudPriceMatrix = Record<string, CloudPrice>;

export interface CloudStatusData {
	serverTypes: ServerTypeInfo[];
	locations: LocationInfo[];
	availability: AvailabilityMatrix;
	supported: SupportMatrix;
	lastUpdated: string | null;
	lastSeenAvailable?: LastSeenMatrix;
	/** Missing until the engine has read the prices once; pairs without one are left out. */
	prices?: CloudPriceMatrix;
}

export interface CloudHistoryQuery {
	startDate: string;
	endDate: string;
	serverTypeId?: number;
	locationId?: number;
}

export interface AvailabilityDataPoint {
	timestamp: string;
	serverTypeId: number;
	locationId: number;
	serverTypeName: string;
	locationName: string;
	available: boolean;
	availabilityRate?: number;
	/** The state in effect at the window start. Seeds the step function. */
	seed?: boolean;
}

/** Same URL shape as the Create buttons on hetzner.com's own pricing pages. */
export function consoleCreateUrl(type: string, location: string): string {
	return `https://console.hetzner.com/create/server?type=${type}&useIPv4=true&useIPv6=false&usePrivateNet=false&location=${location}`;
}
