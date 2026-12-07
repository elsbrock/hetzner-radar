/**
 * Raw Hetzner feeds, as served. Only the fields the engine reads are typed.
 */

/** One auction listing in the nested feed (`live_data_sb.json`). */
export interface HetznerAuctionFeedServer {
	Id: number;
	Hardware: {
		CPU: { Name: string; CoreCount: number };
		RAM: { Size: number; ecc: boolean };
		Storage: {
			Details?: { nvme?: number[]; sata?: number[]; hdd?: number[]; general?: number[] };
		};
	};
	Prices: {
		monthly: { EUR: number };
		setup: { EUR: number };
		fixed: boolean;
	};
	IPPrices?: { monthly?: { EUR: number } };
	Details: {
		Information?: string[];
		Specials?: string[];
		Traffic: string;
		Bandwidth: number;
		Datacenter: { Name: string };
	};
	Timer?: { ReduceNextTimestamp?: number };
}

/** One fixed-price product in the catalogue feed (`live_data_en_EUR.json`). */
export interface HetznerCatalogueProduct {
	product: { id: number };
	name: string;
	cpuData: { cpu: string; cores: number; threads: number; cpuGeneration: string | null };
	priceData: { price: number; setupPrice?: number | null };
	filterData: { ramEcc?: boolean };
	details: {
		datacenter: Record<string, { datacenter?: string; countryShortCode?: string }>;
		bandwidth: number;
		traffic: string;
	};
	variations: Array<{
		ram?: Array<{ Size: number; Amount?: number }>;
		drive?: Array<{ RealSize: number; Amount: number; Type?: string | null }>;
	}>;
	specials?: string[];
	gpuData?: unknown;
}

const USER_AGENT = 'server-radar (+https://radar.iodev.org)';
const ATTEMPTS = 3;

/**
 * Fetches a feed and returns its server array. Both feeds are either a bare
 * array or an object with a `server` array. Retries with backoff.
 */
export async function fetchFeed<T>(url: string): Promise<T[]> {
	let lastError = 'unknown error';
	for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
		try {
			const response = await fetch(url, {
				headers: {
					'User-Agent': USER_AGENT,
					Accept: 'application/json',
					'Accept-Encoding': 'gzip, deflate',
				},
				cf: {
					// Hetzner's feed changes slowly; a short edge cache spares their origin.
					cacheTtl: 60,
					cacheEverything: true,
				},
			});
			if (!response.ok) {
				throw new Error(`HTTP ${response.status} ${response.statusText}`);
			}
			const data = await response.json<unknown>();
			const servers = Array.isArray(data) ? data : (data as { server?: unknown })?.server;
			if (!Array.isArray(servers)) {
				throw new Error('missing server array');
			}
			return servers as T[];
		} catch (error) {
			lastError = error instanceof Error ? error.message : String(error);
			console.error(`[feed] ${url} attempt ${attempt}/${ATTEMPTS} failed: ${lastError}`);
			if (attempt < ATTEMPTS) {
				await new Promise((resolve) => setTimeout(resolve, 2 ** (attempt - 1) * 1000));
			}
		}
	}
	throw new Error(`Failed to fetch ${url} after ${ATTEMPTS} attempts: ${lastError}`);
}
