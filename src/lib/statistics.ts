import { hdd, nvme, sata, type History } from '@server-radar/core';

/**
 * Daily aggregates of the auction over the history window, from net prices
 * (no VAT, no IPv4). Standard servers have fixed prices and are left out.
 * Every series has one entry per day; null where the day had nothing to say.
 * Reconstructed days miss servers that kept one price, so their counts and
 * departures are null too.
 */
export interface Statistics {
	days: string[];
	/** Mean of price ÷ the configuration's median over the window; 1 is a normal day. */
	index: (number | null)[];
	lowest: (number | null)[];
	perGbRam: (number | null)[];
	perTbNvme: (number | null)[];
	perTbSata: (number | null)[];
	perTbHdd: (number | null)[];
	/** Average last price of servers seen for the last time that day (sold or withdrawn). */
	leaving: (number | null)[];
	volume: {
		germany: (number | null)[];
		finland: (number | null)[];
		intel: (number | null)[];
		amd: (number | null)[];
	};
	/** Most listed CPU models over the window, by distinct servers. */
	cpuModels: { cpu: string; vendor: string; servers: number }[];
	/** The datacenters with the most distinct servers over the window. */
	datacenters: { datacenter: string; servers: number }[];
}

const TOP_CPUS = 12;
const TOP_DATACENTERS = 12;

function median(values: number[]): number {
	const s = values.toSorted((a, b) => a - b);
	const mid = s.length >> 1;
	return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function minInto(target: (number | null)[], day: number, value: number) {
	const current = target[day];
	if (current === null || value < current) target[day] = value;
}

export function computeStatistics(history: History): Statistics {
	const n = history.days.length;
	const empty = () => Array.from<number | null>({ length: n }).fill(null);
	const zeros = () => Array.from<number>({ length: n }).fill(0);

	const listings = history.listings;
	const auction = listings.map((l) => l.server_type === 'auction');
	const config = listings.map((l) =>
		[l.cpu, l.ram_size, l.is_ecc, nvme(l).size, sata(l).size, hdd(l).size].join('|')
	);

	const { listing: li, day: di, price: pr } = history.points;

	// Each configuration's median price over the window, and each listing's last day.
	const pricesByConfig = new Map<string, number[]>();
	const lastDay = new Map<number, number>();
	for (let p = 0; p < li.length; p++) {
		const i = li[p];
		if (!auction[i]) continue;
		const prices = pricesByConfig.get(config[i]);
		if (prices) prices.push(pr[p]);
		else pricesByConfig.set(config[i], [pr[p]]);
		lastDay.set(i, Math.max(lastDay.get(i) ?? -1, di[p]));
	}
	const medianByConfig = new Map([...pricesByConfig].map(([k, v]) => [k, median(v)]));

	const stats: Statistics = {
		days: history.days,
		index: empty(),
		lowest: empty(),
		perGbRam: empty(),
		perTbNvme: empty(),
		perTbSata: empty(),
		perTbHdd: empty(),
		leaving: empty(),
		volume: { germany: [], finland: [], intel: [], amd: [] },
		cpuModels: [],
		datacenters: []
	};

	const volume = { germany: zeros(), finland: zeros(), intel: zeros(), amd: zeros() };
	const ratioSum = zeros();
	const ratioCount = zeros();
	const leavingSum = zeros();
	const leavingCount = zeros();
	const serversByCpu = new Map<string, Set<number>>();
	const serversByDc = new Map<string, Set<number>>();

	for (let p = 0; p < li.length; p++) {
		const i = li[p];
		if (!auction[i]) continue;
		const l = listings[i];
		const d = di[p];
		const price = pr[p];

		ratioSum[d] += price / medianByConfig.get(config[i])!;
		ratioCount[d] += 1;

		minInto(stats.lowest, d, price);
		if (l.ram_size > 0) minInto(stats.perGbRam, d, price / l.ram_size);
		const tb = { nvme: nvme(l).size / 1000, sata: sata(l).size / 1000, hdd: hdd(l).size / 1000 };
		if (tb.nvme > 0) minInto(stats.perTbNvme, d, price / tb.nvme);
		if (tb.sata > 0) minInto(stats.perTbSata, d, price / tb.sata);
		if (tb.hdd > 0) minInto(stats.perTbHdd, d, price / tb.hdd);

		// The newest day is still running, so nothing has left on it yet.
		if (lastDay.get(i) === d && d < n - 1) {
			leavingSum[d] += price;
			leavingCount[d] += 1;
		}

		const dc = l.datacenter.toUpperCase();
		if (dc.startsWith('HEL')) volume.finland[d] += 1;
		else volume.germany[d] += 1;
		const vendor = l.cpu_vendor.toLowerCase();
		if (vendor === 'intel') volume.intel[d] += 1;
		else if (vendor === 'amd') volume.amd[d] += 1;

		(serversByCpu.get(l.cpu) ?? serversByCpu.set(l.cpu, new Set()).get(l.cpu)!).add(l.id);
		(serversByDc.get(dc) ?? serversByDc.set(dc, new Set()).get(dc)!).add(l.id);
	}

	for (let d = 0; d < n; d++) {
		if (ratioCount[d]) stats.index[d] = ratioSum[d] / ratioCount[d];
		if (leavingCount[d]) stats.leaving[d] = leavingSum[d] / leavingCount[d];
	}

	const marked = history.reconstructed_through;
	const observed = (d: number) => !marked || history.days[d] > marked;
	for (let d = 0; d < n; d++) if (!observed(d)) stats.leaving[d] = null;
	const keep = (counts: number[]) => counts.map((c, d) => (observed(d) ? c : null));
	stats.volume = {
		germany: keep(volume.germany),
		finland: keep(volume.finland),
		intel: keep(volume.intel),
		amd: keep(volume.amd)
	};

	const vendorOf = new Map(listings.map((l) => [l.cpu, l.cpu_vendor]));
	stats.cpuModels = [...serversByCpu]
		.map(([cpu, ids]) => ({ cpu, vendor: vendorOf.get(cpu) ?? '', servers: ids.size }))
		.sort((a, b) => b.servers - a.servers || a.cpu.localeCompare(b.cpu))
		.slice(0, TOP_CPUS);
	stats.datacenters = [...serversByDc]
		.map(([datacenter, ids]) => ({ datacenter, servers: ids.size }))
		.sort((a, b) => b.servers - a.servers || a.datacenter.localeCompare(b.datacenter))
		.slice(0, TOP_DATACENTERS);

	return stats;
}

/** The last non-null value of a series, and the one `back` days before it. */
export function latest(series: (number | null)[], back = 0): number | null {
	for (let d = series.length - 1; d >= 0; d--) {
		if (series[d] !== null) {
			const earlier = d - back;
			return back === 0 ? series[d] : earlier >= 0 ? series[earlier] : null;
		}
	}
	return null;
}
