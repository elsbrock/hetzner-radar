<script lang="ts">
	import { seriesColor, type SeriesSlot } from './types';

	/** Series keys: a short line for line charts, a square for bars and areas. */
	let {
		items,
		kind = 'line',
		band
	}: {
		items: { label: string; slot: SeriesSlot; dash?: boolean }[];
		kind?: 'line' | 'rect';
		/** What the shaded stretches of the chart are. */
		band?: string;
	} = $props();
</script>

<ul class="flex flex-wrap gap-x-4 gap-y-1 text-label text-ink-2">
	{#each items as item (item.label)}
		<li class="flex items-center gap-1.5">
			<span
				aria-hidden="true"
				class={kind === 'line' ? 'h-0.5 w-3 rounded-full' : 'size-2.5 rounded-[2px]'}
				style:background={item.dash
					? `repeating-linear-gradient(to right, ${seriesColor(item.slot)} 0 4px, transparent 4px 6px)`
					: seriesColor(item.slot)}
			></span>
			{item.label}
		</li>
	{/each}
	{#if band}
		<li class="flex items-center gap-1.5">
			<span aria-hidden="true" class="size-2.5 rounded-[2px] border border-line-strong bg-surface-2"
			></span>
			{band}
		</li>
	{/if}
</ul>
