<script lang="ts">
	import type { DailyPrice } from '@server-radar/core';
	import LineChart from '$lib/charts/LineChart.svelte';
	import Skeleton from '$lib/ui/Skeleton.svelte';
	import { prefs } from '$lib/prefs.svelte';
	import { encodeFilter, type ServerFilter } from '$lib/filter';
	import { viewQuery } from '$lib/view';

	/** Lowest and median monthly price per day for the servers a filter matches. */
	let { filter, height = 220 }: { filter: ServerFilter; height?: number } = $props();

	let days = $state<DailyPrice[] | null>(null);
	let failed = $state(false);

	$effect(() => {
		const query = `filter=${encodeFilter(filter)}&${viewQuery(prefs.view)}`;
		const controller = new AbortController();
		// Wait for slider drags to settle before asking.
		const timer = setTimeout(() => {
			fetch(`/api/history?${query}`, { signal: controller.signal })
				.then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
				.then((body: { days: DailyPrice[] }) => {
					days = body.days;
					failed = false;
				})
				.catch((e) => {
					if (e.name !== 'AbortError') failed = true;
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
						label: 'Lowest',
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
	<div style:height="{height}px"><Skeleton class="h-full w-full" /></div>
{:else if days.length < 2}
	<p class="py-6 text-center text-sm text-ink-2">
		Not enough history for this filter yet. Prices show here once matching servers have been seen on
		two or more days.
	</p>
{:else}
	<LineChart
		label="Lowest and median monthly price per day for servers matching this filter"
		{height}
		{series}
		formatY={(v) => prefs.price(v, true)}
	/>
{/if}
