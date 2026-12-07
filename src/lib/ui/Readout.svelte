<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	/**
	 * One figure on a console: a plain label, the value as a dot-matrix
	 * readout, an optional note. Signal marks the figure that matters (it
	 * glows on the console), good a gain to the buyer.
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
</script>

<div class={cn('min-w-0', className)}>
	<p class="text-label text-ink-3">{label}</p>
	<p class={cn('readout mt-2 text-[2.25rem] leading-none lg:text-[2.75rem]', tones[tone])}>
		{#if children}{@render children()}{:else}{value}{/if}
	</p>
	{#if note}<p class="mt-1.5 text-label text-ink-3">{note}</p>{/if}
</div>
