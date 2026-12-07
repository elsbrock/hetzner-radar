<script lang="ts">
	import { matchesFilter, monthlyPrice, type Listing, type ServerFilter } from '@server-radar/core';
	import { prefs } from '$lib/prefs.svelte';
	import { SETUPS } from '$lib/setups';
	import { scrollFade } from '$lib/ui/scroll-fade';

	/**
	 * One-click starting points for an unfiltered search, by what the server is
	 * for, each with how many servers fit right now and from what price. A setup
	 * nothing fits is left out. One row that scrolls sideways, edge to edge on a
	 * phone, snapping card by card.
	 */
	let { listings, onpick }: { listings: Listing[]; onpick: (filter: ServerFilter) => void } =
		$props();
	const uid = $props.id();

	const setups = $derived(
		SETUPS.flatMap((setup) => {
			const filter = setup.filter();
			const prices = listings
				.filter((l) => matchesFilter(filter, l))
				.map((l) => monthlyPrice(l, prefs.view));
			return prices.length ? [{ ...setup, count: prices.length, from: Math.min(...prices) }] : [];
		})
	);
</script>

{#if setups.length}
	<section aria-labelledby="setups-{uid}">
		<h2 id="setups-{uid}" class="eyebrow mb-2">Start from</h2>
		<ul
			use:scrollFade
			class="scroll-fade -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0"
		>
			{#each setups as setup (setup.id)}
				<li class="shrink-0 snap-start">
					<button
						type="button"
						class="rounded-md border border-line-strong px-3 py-2 text-left whitespace-nowrap hover:border-ink-3 hover:bg-surface"
						onclick={() => onpick(setup.filter())}
					>
						<span class="block text-sm font-medium text-ink">{setup.label}</span>
						<span class="block text-label text-ink-3">
							{setup.detail}&nbsp;·
							<span class="figure text-ink-2">{setup.count}</span> from
							<span class="figure text-ink-2">{prefs.price(setup.from, true)}</span>
						</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
