<script lang="ts">
	import { createDefaultFilter, hetznerUrl, monthlyPrice, type Listing } from '@server-radar/core';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Seo from '#lib/components/shell/Seo.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import ListingSheet from '#lib/components/listings/ListingSheet.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Readout from '#lib/ui/Readout.svelte';
	import ReadoutBar from '#lib/ui/ReadoutBar.svelte';
	import { DEAL_CATEGORIES, type DealCategory } from '#lib/deals.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { datacenterName, storageLines } from '#lib/format.ts';
	import { encodeFilter } from '#lib/filter.ts';
	import { scrollFade } from '#lib/ui/scroll-fade.ts';
	import { refreshEvery } from '#lib/live.ts';
	import { onMount } from 'svelte';

	let { data } = $props();

	onMount(() => refreshEvery('app:listings'));

	let selected: Listing[] = $state([]);
	let sheetOpen = $state(false);

	const gpuHref = $derived.by(() => {
		const f = createDefaultFilter();
		f.extrasGPU = true;
		return `/analyze?filter=${encodeFilter(f)}`;
	});

	/** "€0.42" per "core", in the visitor's price view. */
	function perUnit(category: DealCategory, l: Listing) {
		if (!category.unit) return null;
		const value = monthlyPrice(l, prefs.view) / category.unit.of(l);
		const digits = value < 1 ? 3 : 2;
		const amount = value.toLocaleString('en-US', {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits
		});
		return {
			amount: `${prefs.currency === 'USD' ? '$' : '€'}${amount}`,
			label: category.unit.label
		};
	}

	/** The winners the console shows, each at what it costs per unit. */
	const READOUTS = [
		{ id: 'affordable', label: 'Cheapest server' },
		{ id: 'per-core', label: 'Per core' },
		{ id: 'per-ram', label: 'Per GB of RAM' },
		{ id: 'per-nvme', label: 'Per TB of NVMe' }
	] as const;
	const winners = $derived(
		READOUTS.flatMap((r) => {
			const category = DEAL_CATEGORIES.find((c) => c.id === r.id);
			const best = data.deals[r.id]?.[0];
			if (!category || !best) return [];
			const value =
				perUnit(category, best)?.amount ?? prefs.price(monthlyPrice(best, prefs.view), true);
			return [{ ...r, value, cpu: best.cpu }];
		})
	);

	/** The name and figure of a ranking's first row. */
	const WINNER = 'text-base leading-tight font-semibold sm:text-lg sm:leading-tight';

	/** "64 GB ECC · 2 × 512 GB NVMe · Helsinki"; a line never starts with the dot. */
	function specLine(l: Listing) {
		return [
			`${l.ram_size} GB${l.is_ecc ? ' ECC' : ''}`,
			...(storageLines(l).length ? storageLines(l) : ['no drives']),
			datacenterName(l.datacenter).split(' · ')[0]
		].join('\u00a0· ');
	}

	function open(l: Listing) {
		selected = [l];
		sheetOpen = true;
	}
</script>

<Seo
	title="Best Hetzner Dedicated Server Deals"
	description="Live rankings of the best Hetzner dedicated server auctions: best price-per-performance, plus cheapest per core, per GB RAM, NVMe, and bulk storage."
	path="/configurations"
/>

{#snippet status()}
	<LiveStatus at={data.generatedAt} state={data.state} count={data.listed} />
	<span class="max-sm:hidden">Ranked six ways</span>
{/snippet}

{#snippet figures()}
	{#each winners as w, i (w.id)}
		<Readout label={w.label} value={w.value} note={w.cpu} tone={i === 0 ? 'signal' : 'ink'} />
	{/each}
{/snippet}

<ConsoleHeader
	title="The best deals in the auction right now"
	lede="The auction ranked six ways, by what you pay for performance, cores, memory and storage. Only the cheapest of each identical configuration counts."
	{status}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if winners.length}
		<ReadoutBar label="The winners" class="mt-6">{@render figures()}</ReadoutBar>
	{/if}
	<!-- On wide screens the rankings themselves are in view. -->
	<nav
		aria-label="Categories"
		use:scrollFade
		class="scroll-fade -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 xl:hidden"
	>
		{#each DEAL_CATEGORIES as c (c.id)}
			<a
				href="#{c.anchor}"
				class="shrink-0 rounded-md border border-line px-2.5 py-1 text-label text-ink-2 transition-colors hover:border-line-strong hover:bg-surface-2 hover:text-ink"
			>
				{c.title}
			</a>
		{/each}
	</nav>

	{#if data.gpuCount > 0}
		<p class="mt-6 text-sm text-ink-2">
			Need a GPU? <span class="figure">{data.gpuCount}</span>
			{data.gpuCount === 1 ? 'server in the auction has one.' : 'servers in the auction have one.'}
			<a class="link" href={gpuHref}>Show {data.gpuCount === 1 ? 'it' : 'them'}</a>
		</p>
	{/if}

	<div class="mt-10 grid gap-x-12 gap-y-14 xl:grid-cols-2">
		{#each DEAL_CATEGORIES as category (category.id)}
			{@const deals = data.deals[category.id]}
			<section
				id={category.anchor}
				class="min-w-0 scroll-mt-20"
				aria-labelledby="{category.id}-title"
			>
				<h2 id="{category.id}-title" class="text-title">{category.title}</h2>
				<p class="mt-1 text-sm text-ink-2">{category.tagline}</p>
				{#if deals.length === 0}
					<p class="mt-4 border-t border-line-strong py-4 text-sm text-ink-3">
						Nothing in the auction qualifies right now.
					</p>
				{:else}
					<!-- Fixed widths, so the figures line up from one ranking to the next. -->
					<table class="table-ui mt-3 table-fixed">
						<thead class="align-bottom">
							<tr>
								<th scope="col" class="w-10 pr-0 max-sm:hidden">
									<span class="sr-only">Rank</span>
								</th>
								<th scope="col" class="max-sm:px-2">Server</th>
								{#if category.unit}
									<th scope="col" class="w-19 px-2 text-right whitespace-normal sm:w-30">
										Per {category.unit.label}
									</th>
								{/if}
								<th scope="col" class="w-19 px-2 text-right whitespace-normal sm:w-24">
									Per month
								</th>
								<th scope="col" class="w-12 max-sm:hidden"><span class="sr-only">Link</span></th>
							</tr>
						</thead>
						<tbody>
							{#each deals as l, i (l.id)}
								{@const unit = perUnit(category, l)}
								{@const first = i === 0}
								{@const pad = first ? 'py-4' : ''}
								{@const lead = first ? WINNER : 'font-medium'}
								<tr
									class="cursor-pointer {first ? 'bg-accent-soft hover:bg-surface-2' : ''}"
									onclick={() => open(l)}
								>
									<td class="pr-0 max-sm:hidden {pad}">
										<span class="figure text-label text-ink-3">
											{String(i + 1).padStart(2, '0')}
										</span>
									</td>
									<td class="max-sm:px-2 {pad}">
										<button
											type="button"
											class="text-left text-ink underline-offset-2 hover:underline focus-visible:underline {lead}"
											onclick={(e) => {
												e.stopPropagation();
												open(l);
											}}
										>
											{l.cpu}
										</button>
										<p class="text-label text-ink-2">{specLine(l)}</p>
									</td>
									{#if unit}
										<td class="px-2 text-right {pad}">
											<span class="figure text-ink {lead}">{unit.amount}</span>
										</td>
									{/if}
									<td class="px-2 text-right {pad}">
										<span
											class="figure {unit
												? first
													? 'leading-[1.4rem] text-ink'
													: 'text-ink-2'
												: `text-ink ${lead}`}"
										>
											{prefs.price(monthlyPrice(l, prefs.view))}
										</span>
									</td>
									<td class="py-0 pr-2 pl-0 text-right align-middle max-sm:hidden">
										<a
											href={hetznerUrl(l, 'deals')}
											target="_blank"
											rel="noopener"
											class="inline-flex size-8 items-center justify-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink"
											aria-label="Open {l.cpu} at Hetzner"
											title="Open at Hetzner"
											onclick={(e) => e.stopPropagation()}
										>
											<ExternalLink class="size-4" />
										</a>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</section>
		{/each}
	</div>

	<p class="mt-12 max-w-3xl text-label text-ink-3">
		Prices are the current auction asks and fall the longer a server goes unsold, so the rankings
		move through the day. Ranks use the net price including the IPv4 address; prices are shown in
		your price view.
	</p>
</div>

<ListingSheet bind:open={sheetOpen} listings={selected} />
