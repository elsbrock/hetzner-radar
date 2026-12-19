/**
 * Raw Hetzner records to `Listing`. Pure: no bindings, no clock except `now`.
 */

import { cpuVendor, enrichCpu, IPV4_MONTHLY_FALLBACK_EUR, socketCount, type Listing } from '@server-radar/core';
import type { HetznerAuctionFeedServer, HetznerCatalogueProduct } from './feed';

/** Catalogue ids sit above the 7-digit auction ids and below 2^53. */
const CATALOGUE_ID_BASE = 10_000_000_000;

/** FNV-1a, 32 bit. Stable across runs, unlike a random id. */
export function fnv1a32(input: string): number {
	let hash = 0x811c9dc5;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

function locationOf(datacenter: string): string {
	return datacenter.startsWith('NBG') || datacenter.startsWith('FSN') ? 'Germany' : 'Finland';
}

function roundCents(value: number): number {
	return Math.round(value * 100) / 100;
}

function stripTrademarks(name: string): string {
	return name.replace(/[®™]/g, '').replace(/\s+/g, ' ').trim();
}

export function normalizeAuction(raw: HetznerAuctionFeedServer, now: Date): Listing {
	const specials = raw.Details.Specials ?? [];
	const disks = raw.Hardware.Storage.Details ?? {};
	const cpu = raw.Hardware.CPU.Name;
	const datacenter = raw.Details.Datacenter.Name;
	const reduceAt = raw.Timer?.ReduceNextTimestamp ?? 0;
	const fixed = Boolean(raw.Prices.fixed);

	return {
		id: raw.Id,
		server_type: 'auction',
		information: raw.Details.Information ?? [],
		datacenter,
		location: locationOf(datacenter),
		cpu,
		cpu_vendor: cpuVendor(cpu),
		cpu_count: raw.Hardware.CPU.CoreCount,
		...enrichCpu(cpu),
		ram_size: raw.Hardware.RAM.Size,
		is_ecc: Boolean(raw.Hardware.RAM.ecc),
		nvme_drives: disks.nvme ?? [],
		sata_drives: disks.sata ?? [],
		hdd_drives: disks.hdd ?? [],
		is_highio: specials.includes('HighIO'),
		with_inic: specials.includes('iNIC'),
		with_hwr: specials.includes('HWR'),
		with_gpu: specials.includes('GPU'),
		with_rps: specials.includes('RPS'),
		traffic: raw.Details.Traffic,
		bandwidth: raw.Details.Bandwidth,
		price: raw.Prices.monthly.EUR,
		ipv4_price: raw.IPPrices?.monthly?.EUR ?? IPV4_MONTHLY_FALLBACK_EUR,
		setup_price: raw.Prices.setup.EUR,
		fixed_price: fixed,
		next_reduce_at: fixed || reduceAt <= 0 ? null : new Date(reduceAt * 1000).toISOString(),
		seen: now.toISOString(),
	};
}

/**
 * One fixed-price product becomes one listing per datacenter it is sold in.
 * The catalogue price includes the IPv4 address; listings do not.
 */
export function normalizeStandard(raw: HetznerCatalogueProduct, now: Date): Listing[] {
	const cpu = stripTrademarks(raw.cpuData.cpu);
	const base = raw.variations[0] ?? {};
	const drives = { NVME: [] as number[], SATA: [] as number[], HDD: [] as number[] };
	for (const drive of base.drive ?? []) {
		const type = (drive.Type ?? '').toUpperCase();
		if (type in drives) {
			drives[type as keyof typeof drives].push(...Array<number>(drive.Amount).fill(drive.RealSize));
		}
	}
	const ramSize = (base.ram ?? []).reduce((sum, m) => sum + m.Size * (m.Amount ?? 1), 0);
	const specials = [...(raw.specials ?? [])];
	if (raw.gpuData && !specials.includes('GPU')) specials.push('GPU');
	const price = roundCents(raw.priceData.price - IPV4_MONTHLY_FALLBACK_EUR);

	return Object.entries(raw.details.datacenter).map(([key, dc]) => {
		const datacenter = dc.datacenter ?? key;
		return {
			id: CATALOGUE_ID_BASE + fnv1a32(`${raw.product.id}-${datacenter}`),
			server_type: 'standard',
			information: [raw.name],
			datacenter,
			location: locationOf(datacenter),
			cpu,
			cpu_vendor: cpuVendor(cpu),
			// `cores` are physical cores; the number of CPUs is only in the name.
			cpu_count: socketCount(raw.cpuData.cpu),
			...enrichCpu(cpu),
			ram_size: ramSize,
			is_ecc: Boolean(raw.filterData.ramEcc),
			nvme_drives: drives.NVME,
			sata_drives: drives.SATA,
			hdd_drives: drives.HDD,
			is_highio: false,
			with_inic: specials.includes('iNIC'),
			with_hwr: specials.includes('HWR'),
			with_gpu: specials.includes('GPU'),
			with_rps: specials.includes('RPS'),
			traffic: raw.details.traffic,
			bandwidth: raw.details.bandwidth,
			price,
			ipv4_price: IPV4_MONTHLY_FALLBACK_EUR,
			setup_price: raw.priceData.setupPrice ?? 0,
			fixed_price: true,
			next_reduce_at: null,
			seen: now.toISOString(),
		};
	});
}
