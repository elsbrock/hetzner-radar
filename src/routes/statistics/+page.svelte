<script lang="ts">
	import { slugifyCpu, type HistoryRange } from '@server-radar/core';
	import { goto } from '$app/navigation';
	import Seo from '#lib/components/shell/Seo.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Readout from '#lib/ui/Readout.svelte';
	import ReadoutBar from '#lib/ui/ReadoutBar.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import LineChart from '#lib/charts/LineChart.svelte';
	import BarList from '#lib/charts/BarList.svelte';
	import Heatmap from '#lib/charts/Heatmap.svelte';
	import type { LineSeries, SeriesSlot } from '#lib/charts/types.ts';
	import { latest } from '#lib/statistics.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { datacenterName, formatDate, relativeTime } from '#lib/format.ts';
	import { HISTORY_RANGE_LABELS } from '#lib/constants.ts';
	import { DATASET_TERMS } from '#lib/dataset.ts';

	let { data } = $props();

	const stats = $derived(data.stats);
	/** "over the last ninety days", "over the last year", "since May 2025". */
	const over = $derived(
		data.range === '1y'
			? 'over the last year'
			: data.range === 'all' && stats?.days[0]
				? `since ${new Date(stats.days[0]).toLocaleDateString('en-GB', {
						month: 'long',
						year: 'numeric',
						timeZone: 'UTC'
					})}`
				: 'over the last ninety days'
	);

	function showRange(range: HistoryRange) {
		goto(range === '90d' ? '?' : `?range=${range}`, { reset: false });
	}
	const xs = $derived(stats?.days.map((d) => Date.parse(d)) ?? []);
	const estimated = $derived(new Set(stats?.estimated.map((d) => Date.parse(d))));

	function line(
		id: string,
		label: string,
		slot: SeriesSlot,
		values: (number | null)[]
	): LineSeries {
		return { id, label, slot, points: values.map((y, i) => ({ x: xs[i], y })) };
	}

	const money = (v: number) => prefs.price(v);
	const moneyWhole = (v: number) => prefs.price(v, true);
	const count = (v: number) => Math.round(v).toLocaleString('en-US');

	/**
	 * The launch-year heatmap: a column a day, or a week past 120 days so each
	 * stays wide enough to see. Newest year on top; the darkest shade is the
	 * largest share, rounded up to the next 10%.
	 */
	const launches = $derived.by(() => {
		if (!stats?.launchYears.length) return null;
		const { days } = stats;
		const step = days.length > 120 ? 7 : 1;
		const starts = days.flatMap((_, d) => (d % step === 0 ? [d] : []));
		const fmt = (d: number, options: Intl.DateTimeFormatOptions) =>
			formatDate(Date.parse(days[d]), { ...options, timeZone: 'UTC' });
		const date = (d: number) => fmt(d, { day: 'numeric', month: 'short', year: 'numeric' });
		const mean = (share: (number | null)[], from: number) => {
			const known = share.slice(from, from + step).filter((v): v is number => v !== null);
			return known.length ? known.reduce((a, v) => a + v, 0) / known.length : null;
		};
		// Every year from the oldest to the newest, so a year without CPUs shows as one.
		const byYear = new Map(stats.launchYears.map((y) => [y.year, y.share]));
		const [oldest, newest] = [stats.launchYears[0].year, stats.launchYears.at(-1)!.year];
		const none = days.map((_, d) =>
			stats.launchYears.some((y) => y.share[d] !== null) ? 0 : null
		);
		const rows = Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i).map((year) => ({
			key: String(year),
			label: String(year),
			values: starts.map((from) => mean(byYear.get(year) ?? none, from))
		}));
		// A tick where a month starts (a quarter, for weekly columns); January shows the year.
		const months = step === 1 ? 1 : 3;
		const unit = (d: number) => Math.floor(new Date(days[d]).getUTCMonth() / months);
		const ticks = starts.map((from, c) => {
			if (c > 0 && unit(from) === unit(starts[c - 1])) return null;
			return new Date(days[from]).getUTCMonth() === 0
				? fmt(from, { year: 'numeric' })
				: fmt(from, { month: 'short' });
		});
		// A first label just before the next one would run into it on a phone.
		const next = ticks.findIndex((t, c) => c > 0 && t !== null);
		if (next > 0 && next < starts.length * 0.15) ticks[0] = null;
		const peak = Math.max(...rows.flatMap((r) => r.values.filter((v): v is number => v !== null)));
		return {
			rows,
			columns: starts.map((from) =>
				step === 1 ? date(from) : `${date(from)} – ${date(Math.min(days.length, from + step) - 1)}`
			),
			ticks,
			max: Math.min(1, Math.ceil(peak * 10) / 10)
		};
	});

	const index = $derived(stats ? latest(stats.index) : null);
	const indexMonthAgo = $derived(stats ? latest(stats.index, 30) : null);
	const trend = $derived(
		index !== null && indexMonthAgo ? ((index - indexMonthAgo) / indexMonthAgo) * 100 : null
	);

	const jsonLd = {
		'@context': 'https://schema.org',
		'@type': 'Dataset',
		name: 'Hetzner Dedicated Server Auction Statistics',
		description:
			"Daily aggregates derived from Hetzner's dedicated server auction listings, including a price index against each configuration's 90-day median, minimum price per GB of RAM, minimum price per TB of storage by media type, minimum price per 1,000 Geekbench points by CPU vendor, average price of auctions that left the listing, listing volume by country and CPU vendor, servers by CPU launch year, and servers by CPU model and datacenter.",
		url: 'https://radar.iodev.org/statistics',
		isAccessibleForFree: true,
		license: 'https://github.com/elsbrock/hetzner-radar/blob/main/LICENSE',
		creator: { '@type': 'Person', name: 'Simon Elsbrock', url: 'https://radar.iodev.org/about' },
		temporalCoverage: 'P3M',
		distribution: {
			'@type': 'DataDownload',
			encodingFormat: 'application/json',
			contentUrl: 'https://radar.iodev.org/data/history.json'
		},
		variableMeasured: [
			'Price index (90-day baseline per configuration)',
			'Minimum server price per GB of RAM',
			'Minimum server price per TB of NVMe, SATA SSD and HDD storage',
			'Minimum server price per 1,000 Geekbench 6 multicore points, by CPU vendor',
			'Average price of auctions no longer listed',
			'Listing volume by country (Finland, Germany)',
			'Listing volume by CPU vendor',
			'Share of servers by CPU launch year',
			'Servers by CPU model',
			'Servers by datacenter'
		].map((name) => ({ '@type': 'PropertyValue', name }))
	};
</script>

<Seo
	title="Hetzner Server Price History & Stats"
	description="Daily Hetzner server auction statistics: price index, RAM and storage cost per unit, CPU vendor mix and datacenter volume over three months."
	path="/statistics"
	{jsonLd}
/>

{#snippet status()}
	<span>Daily auction statistics</span>
	{#if data.generatedAt}
		<span>{stats?.days.length ?? 0} days · updated {relativeTime(data.generatedAt)}</span>
	{/if}
{/snippet}

{#snippet actions()}
	{#if data.ranges.length > 1}
		<Segmented
			label="Period"
			size="sm"
			value={data.range}
			options={data.ranges.map((r) => ({ value: r, label: HISTORY_RANGE_LABELS[r] }))}
			onchange={showRange}
		/>
	{/if}
{/snippet}

{#snippet figures()}
	{#if stats}
		<Readout
			label="Price index"
			value={index === null ? '—' : index.toFixed(2)}
			note="1.00 is a normal day"
			tone="signal"
		/>
		<Readout
			label="30-day change"
			value={trend === null ? '—' : `${trend > 0 ? '+' : ''}${trend.toFixed(1)}%`}
			tone={trend !== null && trend < 0 ? 'good' : 'ink'}
			note={trend === null ? 'not enough history' : trend < 0 ? 'cheaper' : 'pricier'}
		/>
		<Readout
			label="Lowest price"
			value={latest(stats.lowest) === null ? '—' : money(latest(stats.lowest)!)}
			note="per month"
		/>
		<Readout
			label="Cheapest GB of RAM"
			value={latest(stats.perGbRam) === null ? '—' : money(latest(stats.perGbRam)!)}
			note="per month"
		/>
		<Readout
			label="Cheapest TB"
			value={latest(stats.perTbHdd) === null ? '—' : money(latest(stats.perTbHdd)!)}
			note={latest(stats.perTbNvme) === null
				? 'HDD, per month'
				: `HDD · NVMe ${money(latest(stats.perTbNvme)!)}`}
		/>
	{/if}
{/snippet}

<ConsoleHeader
	title={`The auction ${over}`}
	lede="Daily figures from every auction server we’ve seen: how prices move, what a GB of memory or a TB of storage costs, and what’s on offer where. Net prices, before VAT and the IPv4 address."
	{status}
	{actions}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if stats?.days.length}
		<ReadoutBar label="Today" class="mt-6">{@render figures()}</ReadoutBar>
	{/if}
	{#if estimated.size}
		<p class="mt-6 max-w-3xl text-label text-ink-3">
			For {estimated.size} of these {xs.length} days we recorded each price change but no daily listing,
			so their figures are rebuilt from the changes. Server counts and departures are estimates there,
			shaded in their line charts; the counts are mostly within 10% of the real number.
		</p>
	{/if}

	{#if !stats || stats.days.length === 0}
		<div class="mt-8">
			<EmptyState title="No history yet">
				Statistics appear once the engine has collected a day of auction data.
			</EmptyState>
		</div>
	{:else}
		<h2 class="mt-10 text-title">Prices</h2>
		<div class="mt-4 grid gap-x-12 gap-y-10 lg:grid-cols-2">
			<Panel level={3} title="Price index">
				<p class="mb-3 text-label text-ink-2">
					Each day’s prices against each configuration’s own median {over}. Below 1 means cheaper
					than usual.
				</p>
				<LineChart
					label="Price index by day"
					series={[line('index', 'Price index', 1, stats.index)]}
					formatY={(v) => v.toFixed(3)}
					legend={false}
				/>
			</Panel>
			<Panel level={3} title="Servers leaving the auction">
				<p class="mb-3 text-label text-ink-2">
					Average last price of servers that disappeared that day, sold or withdrawn.
				</p>
				<LineChart
					label="Average last price of servers leaving the auction, by day"
					series={[line('leaving', 'Average last price', 1, stats.leaving)]}
					empty="No servers left the auction in this period."
					formatY={moneyWhole}
					area
					{estimated}
				/>
			</Panel>
			<Panel level={3} title="Cheapest GB of RAM">
				<p class="mb-3 text-label text-ink-2">
					The lowest monthly price per GB of memory among that day’s servers.
				</p>
				<LineChart
					label="Lowest monthly price per GB of RAM, by day"
					series={[line('ram', 'Per GB RAM', 1, stats.perGbRam)]}
					formatY={money}
					legend={false}
				/>
			</Panel>
			<Panel level={3} title="Cheapest TB of storage">
				<p class="mb-3 text-label text-ink-2">The lowest monthly price per TB, by drive type.</p>
				<LineChart
					label="Lowest monthly price per TB of storage by drive type, by day"
					series={[
						line('nvme', 'NVMe', 1, stats.perTbNvme),
						line('sata', 'SATA SSD', 2, stats.perTbSata),
						line('hdd', 'HDD', 3, stats.perTbHdd)
					]}
					formatY={moneyWhole}
					includeZero
				/>
			</Panel>
		</div>

		<h2 class="mt-16 text-title">Volume</h2>
		<div class="mt-4 grid gap-x-12 gap-y-10 lg:grid-cols-2">
			<Panel level={3} title="Servers by country">
				<LineChart
					label="Auction servers listed per day by country"
					series={[
						line('de', 'Germany', 1, stats.volume.germany),
						line('fi', 'Finland', 2, stats.volume.finland)
					]}
					{estimated}
					formatY={count}
					includeZero
				/>
			</Panel>
			<Panel level={3} title="Servers by CPU vendor">
				<LineChart
					label="Auction servers listed per day by CPU vendor"
					series={[
						line('amd', 'AMD', 1, stats.volume.amd),
						line('intel', 'Intel', 2, stats.volume.intel)
					]}
					{estimated}
					formatY={count}
					includeZero
				/>
			</Panel>
			<Panel level={3} title="Most listed CPU models">
				<p class="mb-3 text-label text-ink-2">
					Distinct servers {over}<span class="max-sm:hidden">
						, and how many were listed each day
					</span>.
				</p>
				<BarList
					label="Most listed CPU models {over}"
					rows={stats.cpuModels.map((c) => ({
						key: c.cpu,
						label: c.cpu,
						value: c.servers,
						href: `/servers/cpu/${slugifyCpu(c.cpu)}`,
						note: c.vendor,
						trend: c.daily
					}))}
					trendLabel={(row) =>
						`${row.label}: servers listed each day, ${row.trend?.at(-1) ?? 0} on the last`}
				/>
				<a class="link mt-3 inline-block text-sm" href="/servers/cpu">All CPUs</a>
			</Panel>
			<Panel level={3} title="Busiest datacenters">
				<p class="mb-3 text-label text-ink-2">Distinct servers {over}.</p>
				<BarList
					label="Auction servers by datacenter {over}"
					rows={stats.datacenters.map((d) => ({
						key: d.datacenter,
						label: datacenterName(d.datacenter),
						value: d.servers
					}))}
				/>
			</Panel>
		</div>
		<h2 class="mt-16 text-title">CPUs</h2>
		<div class="mt-4 grid gap-x-12 gap-y-10 lg:grid-cols-2">
			<Panel level={3} title="Cheapest 1,000 Geekbench points">
				<p class="mb-3 text-label text-ink-2">
					The lowest monthly price per 1,000 Geekbench 6 multicore points among that day’s servers,
					by CPU vendor; net, before VAT and the IPv4 address.
					<a class="link" href="/servers/cpu">Compare CPUs</a>
				</p>
				<LineChart
					label="Lowest monthly price per 1,000 Geekbench 6 multicore points by CPU vendor, by day"
					series={[
						line('amd-points', 'AMD', 1, stats.perThousandPoints.amd),
						line('intel-points', 'Intel', 2, stats.perThousandPoints.intel)
					]}
					formatY={money}
				/>
			</Panel>
			<Panel level={3} title="CPU age">
				<p class="mb-3 text-label text-ink-2">
					Each day’s servers by the year their CPU came out: the stronger the colour, the larger its
					share.
				</p>
				{#if launches}
					<Heatmap
						rows={launches.rows}
						columns={launches.columns}
						ticks={launches.ticks}
						max={launches.max}
						label="Share of auction servers by CPU launch year"
						formatValue={(v) => `${Math.round(v * 100)}% of servers`}
					/>
				{/if}
			</Panel>
		</div>

		<p class="mt-8 text-label text-ink-3">
			Built from the daily lowest price of every auction server. Standard servers have fixed prices
			and are left out. Want a figure for your own search? <a class="link" href="/analyze">
				Search
			</a>
			shows the price history for any filter. The daily prices of the last 90 days are an open dataset:
			<a class="link" href="/data/history.json" download>history.json</a>.
		</p>
		<ul class="mt-2 max-w-prose list-disc pl-4 text-label text-ink-3" aria-label="Dataset terms">
			{#each DATASET_TERMS as term (term)}
				<li>{term}</li>
			{/each}
		</ul>
	{/if}
</div>
