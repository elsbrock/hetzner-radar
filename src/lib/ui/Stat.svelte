<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	/** A key figure: label above, value large, optional note below. */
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
		tone?: 'ink' | 'accent' | 'warn';
		class?: string;
		children?: Snippet;
	} = $props();

	const tones = { ink: 'text-ink', accent: 'text-accent', warn: 'text-warn' };
</script>

<div class={cn('min-w-0', className)}>
	<p class="font-mono text-[0.6875rem] tracking-[0.12em] text-ink-3 uppercase">{label}</p>
	<p class={cn('figure mt-0.5 text-2xl leading-tight font-medium', tones[tone])}>
		{#if children}{@render children()}{:else}{value}{/if}
	</p>
	{#if note}<p class="mt-0.5 text-label text-ink-2">{note}</p>{/if}
</div>
