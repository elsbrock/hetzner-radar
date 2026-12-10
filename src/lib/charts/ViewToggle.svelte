<script lang="ts">
	import ChartLine from '@lucide/svelte/icons/chart-line';
	import Table2 from '@lucide/svelte/icons/table-2';

	/** Switches a chart between its plot and the table of the same numbers. */
	let { table = $bindable(false) }: { table?: boolean } = $props();
</script>

<button
	type="button"
	class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-label text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
	aria-pressed={table}
	onclick={() => (table = !table)}
>
	{#if table}
		<ChartLine class="size-3.5" aria-hidden="true" /> Chart
	{:else}
		<Table2 class="size-3.5" aria-hidden="true" /> Table
	{/if}
</button>
