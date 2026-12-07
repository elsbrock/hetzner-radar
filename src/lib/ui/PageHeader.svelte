<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	/**
	 * A page's title, a one-paragraph lede, a meta line (children) and actions,
	 * ruled off from the page below.
	 */
	let {
		title,
		lede,
		rule = true,
		class: className = '',
		actions,
		children
	}: {
		title: string;
		lede?: string;
		/** The rule under the header; leave it off when the first section brings its own. */
		rule?: boolean;
		class?: string;
		actions?: Snippet;
		/** Extra content under the lede (meta line, tabs). */
		children?: Snippet;
	} = $props();
</script>

<header
	class={cn(
		'flex flex-col gap-4 pt-8 pb-6 sm:flex-row sm:items-end sm:justify-between',
		rule && 'border-b border-line',
		className
	)}
>
	<div class="min-w-0">
		<h1 class="text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.02em] sm:text-[2rem]">
			{title}
		</h1>
		{#if lede}<p class="mt-2 max-w-[62ch] text-ink-2">{lede}</p>{/if}
		{#if children}<div class="mt-3">{@render children()}</div>{/if}
	</div>
	{#if actions}<div class="flex shrink-0 flex-wrap gap-2">{@render actions()}</div>{/if}
</header>
