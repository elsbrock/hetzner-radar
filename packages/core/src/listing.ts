/**
 * One server offered by Hetzner: an auction listing or a fixed-price catalogue
 * product, normalised by the engine from the two Hetzner feeds.
 *
 * Field names are snake_case because they are also the public data format
 * (snapshot, history dataset, MCP results). Prices are monthly, in EUR, net of
 * VAT and excluding the IPv4 address.
 */

export type ServerType = 'auction' | 'standard';

export interface Listing {
	/** Hetzner's auction id, or a stable synthetic id for catalogue products. */
	id: number;
	server_type: ServerType;
	/** Catalogue product name ("AX42") or auction remarks. */
	information: string[];

	/** "FSN1-DC14" for auctions, "FSN1" for catalogue products. */
	datacenter: string;
	/** "Germany" or "Finland". */
	location: string;

	cpu: string;
	/** "Intel" or "AMD". */
	cpu_vendor: string;
	cpu_count: number;
	/** From the CPU spec table; null when the model is not in it. */
	cpu_cores: number | null;
	cpu_threads: number | null;
	cpu_generation: string | null;
	cpu_score: number | null;
	cpu_multicore_score: number | null;

	/** GB. */
	ram_size: number;
	is_ecc: boolean;

	/** Drive sizes in GB, one entry per drive. */
	nvme_drives: number[];
	sata_drives: number[];
	hdd_drives: number[];

	is_highio: boolean;
	with_inic: boolean;
	with_hwr: boolean;
	with_gpu: boolean;
	with_rps: boolean;

	/** "Unlimited" or a quota such as "20 TB". */
	traffic: string;
	/** Mbit/s. */
	bandwidth: number;

	/** Monthly server price, EUR, net of VAT, excluding IPv4. */
	price: number;
	/** Monthly IPv4 price, EUR, net of VAT. */
	ipv4_price: number;
	/** One-off setup fee, EUR, net of VAT. */
	setup_price: number;
	/** True when the price no longer drops (and for catalogue products). */
	fixed_price: boolean;
	/** When the auction price next drops (ISO 8601); null when fixed. */
	next_reduce_at: string | null;
	/** Last time the engine saw this listing (ISO 8601). */
	seen: string;
}

/**
 * Hetzner's feeds now and then give a price of 0 for a few minutes. Such an
 * entry is no offer: it would meet every alert and be every server's lowest price.
 */
export function hasPrice(listing: Listing): boolean {
	return listing.price > 0;
}

export interface DriveTotals {
	count: number;
	/** GB. */
	size: number;
}

function totals(drives: number[]): DriveTotals {
	let size = 0;
	for (const d of drives) size += d;
	return { count: drives.length, size };
}

export function nvme(listing: Listing): DriveTotals {
	return totals(listing.nvme_drives);
}

export function sata(listing: Listing): DriveTotals {
	return totals(listing.sata_drives);
}

export function hdd(listing: Listing): DriveTotals {
	return totals(listing.hdd_drives);
}

/** Total storage across every drive, GB. */
export function totalStorage(listing: Listing): number {
	return nvme(listing).size + sata(listing).size + hdd(listing).size;
}

/**
 * Where to buy it. Auctions link to the auction filtered to the listing (its
 * `freetext` search; the older `#search=` fragment is ignored once the URL
 * has a query), catalogue products to the product's own page. `campaign`
 * names the page the link sits on, for Hetzner's referral stats.
 */
export function hetznerUrl(listing: Listing, campaign: string): string {
	const utm = `utm_source=server-radar&utm_medium=referral&utm_campaign=${encodeURIComponent(campaign)}`;
	if (listing.server_type === 'standard') {
		const product = listing.information[0]?.trim().toLowerCase();
		const page = product ? `${encodeURIComponent(product)}/` : '';
		return `https://www.hetzner.com/dedicated-rootserver/${page}?${utm}`;
	}
	return `https://www.hetzner.com/sb/?freetext=${listing.id}&${utm}`;
}
