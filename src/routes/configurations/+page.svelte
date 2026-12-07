<script lang="ts">
	import { createDefaultFilter, hetznerUrl, monthlyPrice, type Listing } from '@server-radar/core';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Seo from '$lib/components/shell/Seo.svelte';
	import LiveStatus from '$lib/components/shell/LiveStatus.svelte';
	import ListingSheet from '$lib/components/listings/ListingSheet.svelte';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import Callout from '$lib/ui/Callout.svelte';
	import { DEAL_CATEGORIES, type DealCategory } from '$lib/deals';
	import { prefs } from '$lib/prefs.svelte';
	import { datacenterName, storageLines } from '$lib/format';
	import { encodeFilter } from '$lib/filter';
	import { scrollFade } from '$lib/ui/scroll-fade';

	let { data } = $props();

	let selected: Listing[] = $state([]);
	let sheetOpen = $state(false);

	const gpuHref = $derived.by(() => {
		const f = createDefaultFilter();
		f.extrasGPU = true;
		return `/analyze?filter=${encodeFilter(f)}`;
	});

	/** "€0.42 per core" in the visitor's price view. */
	function perUnit(category: DealCategory, l: Listing) {
		if (!category.unit) return null;
		const value = monthlyPrice(l, prefs.view) / category.unit.of(l);
		const digits = value < 1 ? 3 : 2;
		const amount = value.toLocaleString('en-US', {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits
		});
		return `${prefs.currency === 'USD' ? '$' : '€'}${amount} per ${category.unit.label}`;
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

<div class="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
	<PageHeader
		eyebrow="Best deals"
		title="The best deals in the auction right now"
		lede="The auction ranked six ways, by what you pay for performance, cores, memory and storage. Only the cheapest of each identical configuration counts."
	>
		<LiveStatus at={data.generatedAt} state={data.state} count={data.listed} />
	</PageHeader>

	<nav
		aria-label="Categories"
		use:scrollFade
		class="scroll-fade -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
	>
		{#each DEAL_CATEGORIES as c (c.id)}
			<a
				href="#{c.anchor}"
				class="shrink-0 rounded-full border border-line px-3 py-1 text-label text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
			>
				{c.title}
			</a>
		{/each}
	</nav>

	{#if data.gpuCount > 0}
		<Callout class="mt-6" title="GPU servers">
			{data.gpuCount}
			{data.gpuCount === 1 ? 'server with a GPU is' : 'servers with a GPU are'} in the auction right now.
			<a class="link" href={gpuHref}>Show them</a>
		</Callout>
	{/if}

	{#each DEAL_CATEGORIES as category (category.id)}
		{@const deals = data.deals[category.id]}
		<section id={category.anchor} class="mt-12 scroll-mt-20" aria-labelledby="{category.id}-title">
			<h2 id="{category.id}-title" class="text-title">{category.title}</h2>
			<p class="mt-1 max-w-3xl text-ink-2">{category.tagline}</p>

			{#if deals.length === 0}
				<p
					class="mt-5 rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-ink-3"
				>
					Nothing in the auction qualifies right now.
				</p>
			{:else}
				<ol class="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{#each deals as l, i (l.id)}
						{@const unit = perUnit(category, l)}
						<li
							data-lead={i === 0 ? '' : undefined}
							class="signal-edge relative flex flex-col rounded-lg border border-line bg-bg p-4 transition-colors hover:bg-surface"
						>
							<span
								class="font-mono text-[0.6875rem] tracking-[0.12em] {i === 0
									? 'text-accent'
									: 'text-ink-3'}"
							>
								{String(i + 1).padStart(2, '0')}
							</span>
							<button
								type="button"
								class="mt-1 text-left font-semibold text-ink after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus)"
								onclick={() => open(l)}
							>
								{l.cpu}
							</button>
							<p class="mt-1 text-label text-ink-2">
								{l.ram_size} GB{l.is_ecc ? ' ECC' : ''} · {storageLines(l).join(' · ') ||
									'no drives'}
							</p>
							<p class="text-label text-ink-3">{datacenterName(l.datacenter)}</p>
							<div class="mt-auto pt-4">
								<p class="figure text-xl font-medium text-ink">
									{prefs.price(monthlyPrice(l, prefs.view))}
									<span class="text-label font-normal text-ink-3">/ month</span>
								</p>
								{#if unit}
									<p class="figure text-label text-accent">{unit}</p>
								{/if}
								<a
									href={hetznerUrl(l, 'deals')}
									target="_blank"
									rel="noopener"
									class="relative z-10 mt-2 inline-flex items-center gap-1 text-label text-ink-2 hover:text-ink"
								>
									Open at Hetzner <ExternalLink class="size-3" />
								</a>
							</div>
						</li>
					{/each}
				</ol>
			{/if}
		</section>
	{/each}

	<p class="mt-12 max-w-3xl text-label text-ink-3">
		Prices are the current auction asks and fall the longer a server goes unsold, so the rankings
		move through the day. Ranks use the net price including the IPv4 address; prices are shown in
		your price view.
	</p>
</div>

<ListingSheet bind:open={sheetOpen} listings={selected} />
