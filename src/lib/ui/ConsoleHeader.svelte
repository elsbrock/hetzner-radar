<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * The top of a data page: the dark instrument panel of the landing page, in
	 * either theme. A status strip (live state), the title and lede, actions,
	 * and the page's key figures as a row of Readouts. Full width: put it
	 * outside the page container, as the page's first element: the header bar
	 * then turns dark with it (app.css).
	 */
	let {
		title,
		lede,
		status,
		actions,
		readouts
	}: {
		title: string;
		lede?: string;
		/** The strip along the top: LiveStatus, counts, a clock. */
		status?: Snippet;
		actions?: Snippet;
		/** Readout components, one per figure. */
		readouts?: Snippet;
	} = $props();

	const uid = $props.id();
</script>

<section class="console" aria-labelledby="title-{uid}">
	<div class="mx-auto max-w-7xl px-4 sm:px-6">
		{#if status}
			<div
				class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line py-3 font-mono text-[0.6875rem] tracking-[0.1em] text-ink-3 uppercase"
			>
				{@render status()}
			</div>
		{/if}
		<div class="flex flex-col gap-5 pt-8 pb-7 sm:flex-row sm:items-end sm:justify-between">
			<div class="min-w-0">
				<h1
					id="title-{uid}"
					class="text-[2rem] leading-[1.05] font-semibold tracking-[-0.03em] text-ink sm:text-[2.5rem]"
				>
					{title}
				</h1>
				{#if lede}<p class="mt-2.5 max-w-[62ch] text-ink-2">{lede}</p>{/if}
			</div>
			{#if actions}<div class="flex shrink-0 flex-wrap gap-2">{@render actions()}</div>{/if}
		</div>
		{#if readouts}
			<div
				class="grid grid-cols-2 gap-x-4 gap-y-6 border-t border-line py-6 max-md:[&:has(>:nth-child(3):last-child)]:grid-cols-3 md:auto-cols-[minmax(0,16rem)] md:grid-flow-col md:grid-cols-none md:gap-x-0 md:divide-x md:divide-line md:*:px-6 md:*:first:pl-0 lg:*:px-8"
			>
				{@render readouts()}
			</div>
		{/if}
	</div>
</section>
