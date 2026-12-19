<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from './cn';

	/**
	 * A section of a page: a rule across, the title and actions on it, then the
	 * content. Not a box: the page's columns and whitespace do the grouping.
	 */
	type Props = {
		/** Heading under the rule. */
		title?: string;
		/** 2 for a section of the page, 3 for one inside a titled group or a sheet. */
		level?: 2 | 3;
		/** Right side of the heading row: controls, a link, a figure. */
		actions?: Snippet;
		/** No space between heading and content (tables that start with their own rule). */
		flush?: boolean;
		/** On wide screens, the heading in a column of its own left of the content. */
		split?: boolean;
		as?: 'section' | 'div' | 'article' | 'aside';
		class?: string;
		children: Snippet;
	} & Omit<HTMLAttributes<HTMLElement>, 'class' | 'children' | 'title'>;

	let {
		title,
		level = 2,
		actions,
		flush = false,
		split = false,
		as = 'section',
		class: className = '',
		children,
		...rest
	}: Props = $props();
</script>

<svelte:element
	this={as}
	class={cn(
		'min-w-0 border-t border-line-strong',
		split && 'lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-x-12',
		className
	)}
	{...rest}
>
	{#if title || actions}
		<header
			class={cn(
				'flex min-h-11 items-center justify-between gap-3 py-2',
				level === 2 && !split && 'pt-4',
				split && 'lg:flex-col lg:items-start lg:justify-start lg:pt-4'
			)}
		>
			{#if title}
				<svelte:element
					this={`h${level}`}
					class={level === 2 && !split ? 'text-title' : 'panel-title'}
				>
					{title}
				</svelte:element>
			{/if}
			{#if actions}<div class="flex items-center gap-2">{@render actions()}</div>{/if}
		</header>
	{/if}
	<div class={cn('min-w-0', flush ? '' : title || actions ? 'pt-1' : 'pt-4', split && 'lg:pt-4')}>
		{@render children()}
	</div>
</svelte:element>
