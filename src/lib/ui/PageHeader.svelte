<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	/**
	 * Page title on the instrument band: a full-width grid with a faint signal
	 * glow, an optional telemetry eyebrow, a one-paragraph lede and actions.
	 */
	let {
		title,
		eyebrow,
		lede,
		class: className = '',
		actions,
		children
	}: {
		title: string;
		/** Short monospace label above the title, e.g. "Live auction data". */
		eyebrow?: string;
		lede?: string;
		class?: string;
		actions?: Snippet;
		/** Extra content under the lede (meta line, tabs). */
		children?: Snippet;
	} = $props();
</script>

<header
	class={cn(
		'relative isolate flex flex-col gap-4 pt-10 pb-8 sm:flex-row sm:items-end sm:justify-between',
		className
	)}
>
	<div
		aria-hidden="true"
		class="page-band absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 border-b border-line"
	></div>
	<div class="min-w-0">
		{#if eyebrow}<p class="eyebrow mb-3">{eyebrow}</p>{/if}
		<h1 class="text-[2rem] leading-[1.05] font-semibold tracking-[-0.025em] sm:text-display">
			{title}
		</h1>
		{#if lede}<p class="mt-3 max-w-[62ch] text-ink-2">{lede}</p>{/if}
		{#if children}<div class="mt-3">{@render children()}</div>{/if}
	</div>
	{#if actions}<div class="flex shrink-0 flex-wrap gap-2">{@render actions()}</div>{/if}
</header>
