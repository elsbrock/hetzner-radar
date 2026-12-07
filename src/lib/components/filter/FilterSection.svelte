<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	/** A collapsible block of the filter panel. */
	let {
		title,
		active = false,
		open = true,
		children
	}: { title: string; active?: boolean; open?: boolean; children: Snippet } = $props();
</script>

<details class="group border-b border-line py-3" {open}>
	<summary
		class="flex cursor-pointer list-none items-center justify-between gap-2 py-1 text-sm font-medium text-ink select-none [&::-webkit-details-marker]:hidden"
	>
		<span class="flex items-center gap-2">
			{title}
			{#if active}<span class="size-1.5 rounded-full bg-signal" aria-label="(narrowed)"></span>{/if}
		</span>
		<ChevronDown class="size-4 text-ink-3 transition-transform group-open:rotate-180" />
	</summary>
	<div class="grid grid-cols-[minmax(0,1fr)] gap-4 pt-3">
		{@render children()}
	</div>
</details>
