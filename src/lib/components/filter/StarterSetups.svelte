<script lang="ts">
	import { matchesFilter, monthlyPrice, type Listing, type ServerFilter } from '@server-radar/core';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { SETUPS } from '#lib/setups.ts';
	import { scrollFade } from '#lib/ui/scroll-fade.ts';

	/**
	 * One-click starting points for an unfiltered search, by what the server is
	 * for, each with how many servers fit right now and from what price. A setup
	 * nothing fits is left out. Below lg one row that scrolls sideways (edge to
	 * edge, card by card, no scrollbar); from lg equal columns that all fit.
	 */
	let { listings, onpick }: { listings: Listing[]; onpick: (filter: ServerFilter) => void } =
		$props();
	const uid = $props.id();

	const servers = (n: number) => (n === 1 ? '1 server' : `${n} servers`);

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
			class="scroll-fade -mx-4 flex snap-x snap-mandatory scroll-px-4 [scrollbar-width:none] gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:grid lg:auto-cols-fr lg:grid-flow-col lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden"
		>
			{#each setups as setup (setup.id)}
				<li class="shrink-0 snap-start lg:min-w-0">
					<button
						type="button"
						class="rounded-md border border-line-strong px-3 py-2 text-left whitespace-nowrap hover:border-ink-3 hover:bg-surface-2 lg:flex lg:size-full lg:flex-col lg:whitespace-normal"
						onclick={() => onpick(setup.filter())}
						aria-label="{setup.label}: {setup.detail}. {servers(setup.count)} from {prefs.price(
							setup.from,
							true
						)}"
					>
						<span class="block text-sm font-medium text-ink">{setup.label}</span>
						<span class="block text-label text-balance text-ink-3">
							{setup.detail}<span class="lg:hidden">&nbsp;·</span>
							<span class="lg:block">
								<span class="figure text-ink-2">{setup.count}</span>
								{setup.count === 1 ? 'server' : 'servers'} from
								<span class="figure text-ink-2">{prefs.price(setup.from, true)}</span>
							</span>
						</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
