<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	/**
	 * A page's key figures, the same on every page of live data: Readouts in a
	 * row, the first thing in the content under the ConsoleHeader (in the
	 * main column, where a page has a sidebar). Phones get two a row (three when
	 * there are three); wider
	 * screens set them from the left, each as wide as its figure.
	 */
	let {
		label = 'Key figures',
		class: className = '',
		children
	}: {
		/** Accessible name of the strip. */
		label?: string;
		class?: string;
		/** Readout components, one per figure. */
		children: Snippet;
	} = $props();
</script>

<section
	aria-label={label}
	class={cn(
		'grid grid-cols-2 gap-x-4 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-14 max-sm:[&:has(>:nth-child(3):last-child)]:grid-cols-3 max-sm:[&>:last-child:nth-child(odd):not(:nth-child(3))]:col-span-2',
		className
	)}
>
	{@render children()}
</section>
