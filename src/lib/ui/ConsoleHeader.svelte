<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * The top of a data page: a compact band of the landing page's dark
	 * instrument panel, in either theme. A status strip, the title and lede,
	 * and actions. The page's figures go under it, in a ReadoutBar. Full
	 * width: put it outside the page container, as the page's first element:
	 * the header bar then turns dark with it (app.css).
	 */
	let {
		title,
		lede,
		status,
		actions
	}: {
		title: string;
		lede?: string;
		/** The strip along the top: LiveStatus, counts, a clock. */
		status?: Snippet;
		actions?: Snippet;
	} = $props();

	const uid = $props.id();
</script>

<section class="console" aria-labelledby="title-{uid}">
	<div class="mx-auto max-w-7xl px-4 sm:px-6">
		{#if status}
			<div
				class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line py-2 font-mono text-[0.6875rem] tracking-[0.1em] text-ink-3 uppercase"
			>
				{@render status()}
			</div>
		{/if}
		<div class="flex flex-col gap-4 py-5 sm:flex-row sm:items-end sm:justify-between sm:py-6">
			<div class="min-w-0">
				<h1
					id="title-{uid}"
					class="text-[1.625rem] leading-[1.1] font-semibold tracking-[-0.025em] text-ink sm:text-[2rem]"
				>
					{title}
				</h1>
				{#if lede}<p class="mt-1.5 max-w-[62ch] text-sm text-ink-2">{lede}</p>{/if}
			</div>
			{#if actions}<div class="flex shrink-0 flex-wrap gap-2">{@render actions()}</div>{/if}
		</div>
	</div>
</section>
