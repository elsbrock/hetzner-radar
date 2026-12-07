<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	/** Page title, an optional one-paragraph lede, and actions on the right. */
	let {
		title,
		lede,
		class: className = '',
		actions,
		children
	}: {
		title: string;
		lede?: string;
		class?: string;
		actions?: Snippet;
		/** Extra content under the lede (meta line, tabs). */
		children?: Snippet;
	} = $props();
</script>

<header
	class={cn('flex flex-col gap-4 pt-8 pb-6 sm:flex-row sm:items-end sm:justify-between', className)}
>
	<div class="min-w-0">
		<h1 class="text-[2rem] leading-[1.05] font-semibold tracking-[-0.02em] sm:text-display">
			{title}
		</h1>
		{#if lede}<p class="mt-3 max-w-[62ch] text-ink-2">{lede}</p>{/if}
		{#if children}<div class="mt-3">{@render children()}</div>{/if}
	</div>
	{#if actions}<div class="flex shrink-0 flex-wrap gap-2">{@render actions()}</div>{/if}
</header>
