import { CITY_PREFIXES, cpuFamily, type Listing, type ServerFilter } from '@server-radar/core';
import { LOCATION_NAMES } from './format';

/**
 * The location and CPU pickers are trees (country ▸ city ▸ datacenter,
 * vendor ▸ family ▸ model) over the flat ServerFilter fields, which stay the
 * stored and shared format. Selection lives on the leaves; encoding writes the
 * shortest filter that means the same thing, preferring forms that keep
 * matching new listings: a fully selected city becomes its prefix ("FSN"), a
 * fully selected country or vendor needs no list at all.
 */

export interface TreeNode {
	id: string;
	label: string;
	/** Listings this node matches under the rest of the filter. */
	count?: number;
	children?: TreeNode[];
}

/* ---------------------------------------------------------------- location */

const COUNTRY_CITIES: Record<'Germany' | 'Finland', string[]> = {
	Germany: ['FSN', 'NBG'],
	Finland: ['HEL']
};

function cityOf(datacenter: string): string {
	return datacenter.slice(0, 3).toUpperCase();
}

function countryOf(datacenter: string): 'Germany' | 'Finland' | null {
	const city = cityOf(datacenter);
	if (COUNTRY_CITIES.Germany.includes(city)) return 'Germany';
	if (COUNTRY_CITIES.Finland.includes(city)) return 'Finland';
	return null;
}

/** "FSN1-DC2" before "FSN1-DC10"; the bare "FSN1" (standard servers) first. */
function compareDatacenters(a: string, b: string): number {
	return a.localeCompare(b, 'en', { numeric: true });
}

function matchesWanted(datacenter: string, wanted: string): boolean {
	const want = wanted.toUpperCase();
	return CITY_PREFIXES.includes(want)
		? datacenter.toUpperCase().startsWith(want)
		: datacenter.toUpperCase() === want;
}

export function locationTree(datacenters: string[], counts: Map<string, number>): TreeNode[] {
	const known = [...new Set(datacenters)].filter((d) => countryOf(d)).sort(compareDatacenters);
	return (Object.keys(COUNTRY_CITIES) as ('Germany' | 'Finland')[]).map((country) => ({
		id: `country:${country}`,
		label: country,
		children: COUNTRY_CITIES[country]
			.map((city) => ({
				id: `city:${city}`,
				label: LOCATION_NAMES[city] ?? city,
				children: known
					.filter((d) => cityOf(d) === city)
					.map((d) => ({
						id: d,
						label: d.includes('-') ? d.split('-')[1] : 'Standard servers',
						count: counts.get(d) ?? 0
					}))
			}))
			.filter((city) => city.children.length > 0)
	}));
}

/** Datacenters the filter currently includes. */
export function selectedDatacenters(filter: ServerFilter, datacenters: string[]): Set<string> {
	return new Set(
		datacenters.filter((d) => {
			const country = countryOf(d);
			const countryOn =
				(country === 'Germany' && filter.locationGermany) ||
				(country === 'Finland' && filter.locationFinland);
			if (!countryOn) return false;
			return (
				filter.selectedDatacenters.length === 0 ||
				filter.selectedDatacenters.some((w) => matchesWanted(d, w))
			);
		})
	);
}

export function encodeDatacenters(
	selected: Set<string>,
	datacenters: string[]
): Pick<ServerFilter, 'locationGermany' | 'locationFinland' | 'selectedDatacenters'> {
	const all = [...new Set(datacenters)].filter((d) => countryOf(d));
	const inCountry = (c: 'Germany' | 'Finland') => all.filter((d) => countryOf(d) === c);
	const germany = inCountry('Germany').some((d) => selected.has(d));
	const finland = inCountry('Finland').some((d) => selected.has(d));

	const enabled = all.filter((d) => {
		const c = countryOf(d);
		return (c === 'Germany' && germany) || (c === 'Finland' && finland);
	});
	if (enabled.every((d) => selected.has(d))) {
		return { locationGermany: germany, locationFinland: finland, selectedDatacenters: [] };
	}

	const wanted: string[] = [];
	for (const city of [...COUNTRY_CITIES.Germany, ...COUNTRY_CITIES.Finland]) {
		const inCity = all.filter((d) => cityOf(d) === city);
		const picked = inCity.filter((d) => selected.has(d));
		if (picked.length === 0) continue;
		if (picked.length === inCity.length) wanted.push(city);
		else wanted.push(...picked.sort(compareDatacenters));
	}
	return { locationGermany: germany, locationFinland: finland, selectedDatacenters: wanted };
}

/* --------------------------------------------------------------------- CPU */

type Vendor = 'AMD' | 'Intel';
const VENDORS: Vendor[] = ['AMD', 'Intel'];

/** CPU names per vendor, from the listings (other vendors never match a filter). */
export function cpuModels(listings: Listing[]): { cpu: string; vendor: Vendor }[] {
	const seen = new Map<string, Vendor>();
	for (const l of listings) {
		if (l.cpu_vendor === 'AMD' || l.cpu_vendor === 'Intel') seen.set(l.cpu, l.cpu_vendor);
	}
	return [...seen].map(([cpu, vendor]) => ({ cpu, vendor }));
}

export function cpuTree(
	models: { cpu: string; vendor: Vendor }[],
	counts: Map<string, number>
): TreeNode[] {
	return VENDORS.map((vendor) => {
		const families = new Map<string, string[]>();
		for (const m of models.filter((m) => m.vendor === vendor)) {
			const family = cpuFamily(m.cpu);
			families.set(family, [...(families.get(family) ?? []), m.cpu]);
		}
		return {
			id: `vendor:${vendor}`,
			label: vendor,
			children: [...families]
				.sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
				.map(([family, cpus]) => ({
					id: `family:${vendor}:${family}`,
					label: family,
					children: cpus
						.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
						.map((cpu) => ({
							id: cpu,
							label: cpu.replace(/^(AMD|Intel)\s+/i, ''),
							count: counts.get(cpu) ?? 0
						}))
				}))
		};
	}).filter((v) => v.children.length > 0);
}

export function selectedCpus(
	filter: ServerFilter,
	models: { cpu: string; vendor: Vendor }[]
): Set<string> {
	return new Set(
		models
			.filter((m) => (m.vendor === 'AMD' ? filter.cpuAMD : filter.cpuIntel))
			.filter(
				(m) => filter.selectedCpuModels.length === 0 || filter.selectedCpuModels.includes(m.cpu)
			)
			.map((m) => m.cpu)
	);
}

export function encodeCpus(
	selected: Set<string>,
	models: { cpu: string; vendor: Vendor }[]
): Pick<ServerFilter, 'cpuAMD' | 'cpuIntel' | 'selectedCpuModels'> {
	const amd = models.some((m) => m.vendor === 'AMD' && selected.has(m.cpu));
	const intel = models.some((m) => m.vendor === 'Intel' && selected.has(m.cpu));
	const enabled = models.filter((m) => (m.vendor === 'AMD' ? amd : intel));
	const complete = enabled.every((m) => selected.has(m.cpu));
	return {
		cpuAMD: amd,
		cpuIntel: intel,
		selectedCpuModels: complete
			? []
			: enabled
					.filter((m) => selected.has(m.cpu))
					.map((m) => m.cpu)
					.sort()
	};
}
