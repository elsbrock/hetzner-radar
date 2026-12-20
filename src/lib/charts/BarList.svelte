<script lang="ts">
	import Sparkline from './Sparkline.svelte';
	import { seriesColor, type SeriesSlot } from './types';

	/**
	 * Ranked horizontal bars with the name on the left and one number at the
	 * tip: listings per location, cheapest CPUs. Plain HTML, so it reflows on
	 * phones and reads as a list to screen readers. A row with a `trend` gets
	 * a small line of it at the end, from small screens up.
	 */
	let {
		rows,
		label,
		slot = 1,
		format = (v: number) => v.toLocaleString('en-US'),
		trendLabel = (row) => `${row.label} over time`
	}: {
		rows: {
			key: string;
			label: string;
			value: number;
			href?: string;
			note?: string;
			/** One value per day, the newest last. */
			trend?: (number | null)[];
		}[];
		/** Accessible name of the list. */
		label: string;
		/** Accessible name of a row's line. */
		trendLabel?: (row: { label: string; trend?: (number | null)[] }) => string;
		slot?: SeriesSlot;
		format?: (v: number) => string;
	} = $props();

	/** Kept free beside the longest bar, for its number and the gap. */
	const NUMBER_ROOM = '4.5rem';
	const max = $derived(Math.max(1, ...rows.map((r) => r.value)));
	const trends = $derived(rows.some((r) => r.trend));
</script>

<ul class="flex flex-col gap-2.5" aria-label={label}>
	{#each rows as row (row.key)}
		<li
			class="grid grid-cols-[minmax(6rem,38%)_1fr] items-center gap-3 text-sm {trends
				? 'sm:grid-cols-[minmax(6rem,38%)_1fr_auto]'
				: ''}"
		>
			<span class="min-w-0 truncate text-ink" title={row.note ?? row.label}>
				{#if row.href}<a href={row.href} class="underline-offset-2 hover:underline">
						{row.label}
					</a>{:else}{row.label}{/if}
			</span>
			<span class="flex min-w-0 items-center gap-2">
				<span
					class="h-2.5 shrink-0 rounded-r-[4px]"
					style:width="calc((100% - {NUMBER_ROOM}) * {Math.max(0.005, row.value / max)})"
					style:background={seriesColor(slot)}
					aria-hidden="true"
				></span>
				<span class="figure text-label text-ink-2">{format(row.value)}</span>
			</span>
			{#if trends}
				<span class="max-sm:hidden">
					{#if row.trend}
						<Sparkline
							values={row.trend}
							now={row.trend.findLast((v) => v !== null) ?? 0}
							label={trendLabel(row)}
							width={80}
							height={20}
						/>
					{/if}
				</span>
			{/if}
		</li>
	{/each}
</ul>
