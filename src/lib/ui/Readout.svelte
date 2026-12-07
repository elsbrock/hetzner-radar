<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	/**
	 * One figure on a console: a plain label, the value as a dot-matrix
	 * readout, an optional note. Signal marks the figure that matters (it
	 * glows on the console), good a gain to the buyer.
	 *
	 * The value is as large as its column allows: full size, or smaller when
	 * its characters would not fit (Doto advances about 0.61em a character).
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

	const tones = { ink: 'text-ink', signal: 'text-signal', good: 'text-good', warn: 'text-warn' };
	const chars = $derived(Math.max(4, value === undefined ? 6 : String(value).length));
</script>

<div class={cn('@container min-w-0', className)}>
	<p class="text-label text-ink-3">{label}</p>
	<p
		class={cn(
			'readout mt-2 leading-none [--readout-max:2.25rem] lg:[--readout-max:2.75rem]',
			tones[tone]
		)}
		style:font-size="min(var(--readout-max), calc(100cqi / {(chars * 0.64).toFixed(2)}))"
	>
		{#if children}{@render children()}{:else}{value}{/if}
	</p>
	{#if note}<p class="mt-1.5 text-label text-ink-3">{note}</p>{/if}
</div>
