<script lang="ts" module>
	export interface Chip {
		label: string;
		/** How it reads after "Without", when the label alone would not ("the max price"). */
		name?: string;
		/** How many more servers match without this part. */
		gain: number;
		clear: () => void;
	}
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import X from '@lucide/svelte/icons/x';

	/**
	 * What the search is narrowed to, above the results: one chip per part of
	 * the filter, each removable, with the servers its removal would add.
	 * Removing one moves focus to the chip now in its place; with none left,
	 * `onempty` says where focus goes.
	 */
	let {
		chips,
		onclearall,
		onempty
	}: { chips: Chip[]; onclearall: () => void; onempty: () => void } = $props();

	let group: HTMLElement | undefined = $state();

	async function remove(index: number) {
		chips[index].clear();
		await tick();
		const buttons = group?.isConnected ? [...group.querySelectorAll('button')] : [];
		const next = buttons[Math.min(index, buttons.length - 1)];
		if (next) next.focus();
		else onempty();
	}
</script>

<div
	bind:this={group}
	class="flex flex-wrap items-center gap-1.5"
	role="group"
	aria-label="Active filters"
>
	{#each chips as chip, i (chip.label)}
		{@const more = chip.gain === 1 ? '1 more server' : `${chip.gain} more servers`}
		<button
			type="button"
			class="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-line-strong pr-2 pl-3 text-label text-ink hover:border-ink-3 hover:bg-surface-2"
			onclick={() => remove(i)}
			title={chip.gain > 0 ? `Without this: ${more}` : undefined}
			aria-label="Remove {chip.label}{chip.gain > 0 ? `, which shows ${more}` : ''}"
		>
			<span class="truncate">{chip.label}</span>
			{#if chip.gain > 0}
				<span class="whitespace-nowrap text-ink-3">
					<span class="figure">+{chip.gain}</span> more
				</span>
			{/if}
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
