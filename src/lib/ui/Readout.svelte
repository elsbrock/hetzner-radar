<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	/**
	 * One key figure, in a ReadoutBar: a small label, the value as a dot-matrix
	 * readout, an optional note. Signal marks the figure that matters, good a
	 * gain to the buyer.
	 *
	 * From sm up the cell is as wide as its figure. On a phone the cell is half
	 * the row, and the value shrinks when its characters would not fit it (Doto
	 * advances about 0.61em a character); elsewhere 100cqi has no container and
	 * the full size wins.
	 */
	let {
		label,
		value,
		note,
		tone = 'ink',
		class: className = '',
		children
	}: {
		label: string;
		value?: string | number;
		note?: string;
		tone?: 'ink' | 'signal' | 'good' | 'warn';
		class?: string;
		/** Instead of value, for a figure with its own markup. */
		children?: Snippet;
	} = $props();

	const tones = { ink: 'text-ink', signal: 'text-accent', good: 'text-good', warn: 'text-warn' };
	const chars = $derived(Math.max(4, value === undefined ? 6 : String(value).length));
</script>

<div class={cn('min-w-0 max-sm:@container', className)}>
	<p class="eyebrow">{label}</p>
	<p
		class={cn(
			'readout mt-1.5 leading-none [--readout-max:1.5rem] sm:[--readout-max:1.75rem]',
			tones[tone]
		)}
		style:font-size="min(var(--readout-max), calc(100cqi / {(chars * 0.64).toFixed(2)}))"
	>
		{#if children}{@render children()}{:else}{value}{/if}
	</p>
	{#if note}<p class="mt-1 text-label text-ink-3">{note}</p>{/if}
</div>
