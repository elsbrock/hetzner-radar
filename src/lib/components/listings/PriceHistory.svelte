<script lang="ts">
	import type { DailyPrice, HistoryRange } from '@server-radar/core';
	import LineChart from '#lib/charts/LineChart.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { encodeFilter, type ServerFilter } from '#lib/filter.ts';
	import { formatDate } from '#lib/format.ts';
	import { viewQuery } from '#lib/view.ts';

	/**
	 * Lowest and median monthly price per day for the servers a filter matches,
	 * over `range`. A day counts every server listed in it, also those sold since,
	 * so its lowest can be under anything still available; the note says so. `onranges` hears which ranges the history offers.
	 */
	let {
		filter,
		height = 220,
		range = '90d',
		onranges
	}: {
		filter: ServerFilter;
		height?: number;
		range?: HistoryRange;
		onranges?: (ranges: HistoryRange[]) => void;
	} = $props();

	let days = $state<DailyPrice[] | null>(null);
	let reconstructedThrough = $state<string | null>(null);
	let failed = $state(false);
	let loading = $state(false);

	$effect(() => {
		const query = `filter=${encodeFilter(filter)}&${viewQuery(prefs.view)}${range === '90d' ? '' : `&range=${range}`}`;
		const controller = new AbortController();
		loading = true;
		// Wait for slider drags to settle before asking.
		const timer = setTimeout(() => {
			fetch(`/api/history?${query}`, { signal: controller.signal })
				.then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
				.then(
					(body: {
						days: DailyPrice[];
						ranges?: HistoryRange[];
						reconstructed_through?: string | null;
					}) => {
						days = body.days;
						onranges?.(body.ranges ?? ['90d']);
						reconstructedThrough = body.reconstructed_through ?? null;
						failed = false;
						loading = false;
					}
				)
				.catch((e) => {
					if (e.name !== 'AbortError') {
						failed = true;
						loading = false;
					}
				});
		}, 350);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});

	const series = $derived(
		days
			? [
					{
						id: 'min',
						label: 'Lowest reached each day',
						slot: 1 as const,
						points: days.map((d) => ({ x: Date.parse(d.day), y: d.min }))
					},
					{
						id: 'median',
						label: 'Median',
						slot: 2 as const,
						dash: true,
						points: days.map((d) => ({ x: Date.parse(d.day), y: d.median }))
					}
				]
			: []
	);
</script>

{#if failed && !days}
	<p class="text-sm text-ink-2">The price history could not be loaded right now.</p>
{:else if !days}
	<!-- Room for the chart's legend row too, so nothing below moves when it arrives. -->
	<div class="mb-2 h-7" aria-hidden="true"></div>
	<div style:height="{height}px"><Skeleton class="h-full w-full" /></div>
{:else if days.length < 2}
	<p class="py-6 text-center text-sm text-ink-2">
		Not enough history for this filter yet. Prices show here once matching servers have been seen on
		two or more days.
	</p>
{:else}
	<div aria-busy={loading} class={['transition-opacity', loading && 'opacity-60']}>
		<LineChart
			label="Lowest and median monthly price per day for servers matching this filter"
			{height}
			{series}
			formatY={(v) => prefs.price(v, true)}
		/>
	</div>
	<p class="mt-3 text-label text-ink-3">
		Each day counts every matching server listed that day, including ones that have since sold. So
		the lowest price can be below anything available now.
	</p>
	{#if reconstructedThrough}
		<p class="mt-3 text-label text-ink-3">
			Some days up to {formatDate(new Date(reconstructedThrough), {
				day: 'numeric',
				month: 'short',
				year: 'numeric',
				timeZone: 'UTC'
			})} are rebuilt from recorded price changes. How long a server stayed listed is an estimate on those
			days.
		</p>
	{/if}
{/if}
{#if failed && days}
	<p role="status" class="mt-3 text-label text-ink-2">
		The chart could not be updated right now; it still shows the previous view.
	</p>
{/if}
