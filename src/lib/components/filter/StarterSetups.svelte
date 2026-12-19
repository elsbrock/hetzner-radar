<script lang="ts">
	import { matchesFilter, monthlyPrice, type Listing, type ServerFilter } from '@server-radar/core';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { SETUPS } from '#lib/setups.ts';
	import { scrollFade } from '#lib/ui/scroll-fade.ts';

	/**
	 * One-click starting points for an unfiltered search, by what the server is
	 * for, each with how many servers fit right now. A setup nothing fits is left
	 * out. One row of chips, so the servers below stay in view; on phones it
	 * scrolls sideways, edge to edge.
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
	<section aria-labelledby="setups-{uid}" class="sm:flex sm:items-center sm:gap-3">
		<h2 id="setups-{uid}" class="eyebrow shrink-0 max-sm:sr-only">Start from</h2>
		<ul
			use:scrollFade
			class="scroll-fade flex min-w-0 [scrollbar-width:none] gap-1.5 overflow-x-auto max-sm:-mx-4 max-sm:px-4 [&::-webkit-scrollbar]:hidden"
		>
			{#each setups as setup (setup.id)}
				{@const about = `${setup.detail}. ${servers(setup.count)} from ${prefs.price(setup.from, true)}`}
				<li class="shrink-0">
					<button
						type="button"
						class="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong px-3 text-label whitespace-nowrap text-ink hover:border-ink-3 hover:bg-surface-2"
						onclick={() => onpick(setup.filter())}
						title={about}
						aria-label="{setup.label}: {about}"
					>
						{setup.label}
						<span class="figure text-ink-3">{setup.count}</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
