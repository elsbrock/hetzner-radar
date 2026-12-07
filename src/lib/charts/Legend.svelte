<script lang="ts">
	import { seriesColor, type SeriesSlot } from './types';

	/** Series keys: a short line for line charts, a square for bars and areas. */
	let {
		items,
		kind = 'line'
	}: { items: { label: string; slot: SeriesSlot }[]; kind?: 'line' | 'rect' } = $props();
</script>

<ul class="flex flex-wrap gap-x-4 gap-y-1 text-label text-ink-2">
	{#each items as item (item.label)}
		<li class="flex items-center gap-1.5">
			<span
				aria-hidden="true"
				class={kind === 'line' ? 'h-0.5 w-3 rounded-full' : 'size-2.5 rounded-[2px]'}
				style:background={seriesColor(item.slot)}
			></span>
			{item.label}
		</li>
	{/each}
</ul>
