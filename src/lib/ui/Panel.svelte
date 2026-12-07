<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from './cn';

	type Props = {
		/** Heading shown in the panel's top bar. */
		title?: string;
		/** Right side of the top bar: controls, a link, a figure. */
		actions?: Snippet;
		/** Drop the inner padding (tables, charts that bleed to the edge). */
		flush?: boolean;
		as?: 'section' | 'div' | 'article' | 'aside';
		class?: string;
		children: Snippet;
	} & Omit<HTMLAttributes<HTMLElement>, 'class' | 'children' | 'title'>;

	let {
		title,
		actions,
		flush = false,
		as = 'section',
		class: className = '',
		children,
		...rest
	}: Props = $props();
</script>

<svelte:element
	this={as}
	class={cn('min-w-0 rounded-lg border border-line bg-bg', className)}
	{...rest}
>
	{#if title || actions}
		<header class="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
			{#if title}<h2 class="text-sm font-semibold text-ink">{title}</h2>{/if}
			{#if actions}<div class="flex items-center gap-2">{@render actions()}</div>{/if}
		</header>
	{/if}
	<div class={flush ? '' : 'p-4'}>
		{@render children()}
	</div>
</svelte:element>
