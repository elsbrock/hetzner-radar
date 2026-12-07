<script lang="ts">
	import X from '@lucide/svelte/icons/x';

	export interface Chip {
		label: string;
		/** How many more servers match without this part. */
		gain: number;
		clear: () => void;
	}

	/**
	 * What the search is narrowed to, above the results: one chip per part of
	 * the filter, each removable, with the servers its removal would add.
	 */
	let { chips, onclearall }: { chips: Chip[]; onclearall: () => void } = $props();
</script>

<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Active filters">
	{#each chips as chip (chip.label)}
		<button
			type="button"
			class="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-line-strong pr-2 pl-3 text-label text-ink hover:border-ink-3 hover:bg-surface"
			onclick={chip.clear}
			aria-label="Remove {chip.label}{chip.gain > 0
				? `, which shows ${chip.gain} more ${chip.gain === 1 ? 'server' : 'servers'}`
				: ''}"
		>
			<span class="truncate">{chip.label}</span>
			{#if chip.gain > 0}<span class="figure text-ink-3">+{chip.gain}</span>{/if}
			<X class="size-3.5 shrink-0 text-ink-3" aria-hidden="true" />
		</button>
	{/each}
	{#if chips.length > 1}
		<button
			type="button"
			class="h-7 px-2 text-label text-ink-2 underline-offset-2 hover:text-ink hover:underline"
			onclick={onclearall}
		>
			Clear all
		</button>
	{/if}
</div>
