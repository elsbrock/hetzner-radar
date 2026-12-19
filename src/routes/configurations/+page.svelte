<script lang="ts">
	import {
		applyView,
		createDefaultFilter,
		hetznerUrl,
		monthlyPrice,
		type Listing
	} from '@server-radar/core';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Seo from '#lib/components/shell/Seo.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import ListingSheet from '#lib/components/listings/ListingSheet.svelte';
	import Badge from '#lib/ui/Badge.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Readout from '#lib/ui/Readout.svelte';
	import ReadoutBar from '#lib/ui/ReadoutBar.svelte';
	import { answer, DEAL_CATEGORIES, type DealCategory } from '#lib/deals.ts';
	import { configKey } from '#lib/listings.ts';
	import { priceVerdict, type PriceContext } from '#lib/price-context.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { datacenterName, storageLines } from '#lib/format.ts';
	import { encodeFilter } from '#lib/filter.ts';
	import { refreshEvery } from '#lib/live.ts';
	import { onMount } from 'svelte';

	let { data } = $props();

	onMount(() => refreshEvery('app:listings'));

	/** What each machine usually costs, by configKey; without it, rows go without the comparison. */
	let contexts: Record<string, PriceContext> = $state({});
	onMount(() => {
		fetch('/api/price-context')
			.then((r) => (r.ok ? r.json() : null))
			.then((body) => (contexts = body?.configs ?? {}))
			.catch(() => {});
	});

	let selected: Listing[] = $state([]);
	let sheetOpen = $state(false);

	const verdict = $derived(answer(data.rankings));

	const gpuHref = $derived.by(() => {
		const f = createDefaultFilter();
		f.extrasGPU = true;
		return `/analyze?filter=${encodeFilter(f)}`;
	});

	/** "€0.42", per core or whatever the category counts, in the visitor's price view. */
	function perUnit(category: DealCategory, l: Listing) {
		if (!category.unit) return null;
		const value = monthlyPrice(l, prefs.view) / category.unit.of(l);
		const digits = value < 1 ? 3 : 2;
		const amount = value.toLocaleString('en-US', {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits
		});
		return `${prefs.currency === 'USD' ? '$' : '€'}${amount}`;
	}

	/** The name and figure of a ranking's first row. */
	const WINNER = 'text-base leading-tight font-semibold sm:text-lg sm:leading-tight';

	/**
	 * "64 GB ECC · 2 × 512 GB NVMe · Helsinki"; a line never starts with the dot.
	 * Standard servers come in several locations, so theirs goes without.
	 */
	function specLine(l: Listing) {
		return [
			`${l.ram_size} GB${l.is_ecc ? ' ECC' : ''}`,
			...(storageLines(l).length ? storageLines(l) : ['no drives']),
			...(l.server_type === 'auction' ? [datacenterName(l.datacenter).split(' · ')[0]] : [])
		].join('\u00a0· ');
	}

	function open(l: Listing) {
		selected = [l];
		sheetOpen = true;
	}
</script>

<Seo
	title="Best Hetzner Dedicated Server Deals"
	description="Is the Hetzner server auction worth it right now? Its best servers for performance, cores, memory, NVMe and storage, next to the price of Hetzner’s standard servers."
	path="/configurations"
/>

{#snippet status()}
	<LiveStatus at={data.generatedAt} state={data.state} count={data.listed} />
	<span class="max-sm:hidden">Auction against standard</span>
{/snippet}

{#snippet results()}
	{#each DEAL_CATEGORIES as c (c.id)}
		{@const comparison = data.rankings[c.id].comparison}
		{#if comparison}
			{@const { cheaper, pct } = comparison}
			<a href="#{c.anchor}" class="group block min-w-0 rounded-sm">
				<Readout
					label={c.need}
					value={cheaper === 'even' ? 'Even' : `${pct}%`}
					note={cheaper === 'even'
						? 'less than 5% apart'
						: `cheaper ${cheaper === 'auction' ? 'in the auction' : 'as standard'}`}
					tone={cheaper === 'auction' ? 'good' : 'ink'}
					class="group-hover:[&_.eyebrow]:text-ink group-hover:[&_.eyebrow]:underline"
				/>
			</a>
		{/if}
	{/each}
{/snippet}

<ConsoleHeader
	title={verdict ? 'Is the auction worth it right now?' : 'The best deals in the auction right now'}
	lede={verdict ??
		'The best servers in the auction for six needs, by what you pay for what you get.'}
	{status}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if verdict}
		<ReadoutBar label="The auction against standard servers, per unit" class="mt-6">
			{@render results()}
		</ReadoutBar>
	{/if}

	{#if data.gpuCount > 0}
		<p class="mt-6 text-sm text-ink-2">
			Need a GPU? <span class="figure">{data.gpuCount}</span>
			{data.gpuCount === 1 ? 'server in the auction has one.' : 'servers in the auction have one.'}
			<a class="link" href={gpuHref}>Show {data.gpuCount === 1 ? 'it' : 'them'}</a>
		</p>
	{/if}

	<div class="mt-10 grid gap-x-12 gap-y-14 xl:grid-cols-2">
		{#each DEAL_CATEGORIES as category (category.id)}
			{@const { rows, comparison } = data.rankings[category.id]}
			<section
				id={category.anchor}
				class="min-w-0 scroll-mt-20"
				aria-labelledby="{category.id}-title"
			>
				<div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
					<h2 id="{category.id}-title" class="text-title">{category.title}</h2>
					{#if comparison}
						<Badge tone={comparison.cheaper === 'auction' ? 'good' : 'neutral'}>
							{#if comparison.cheaper === 'even'}
								About even
							{:else}
								{comparison.cheaper === 'auction' ? 'Auction' : 'Standard'}
								{comparison.pct}% cheaper{category.unit ? ` per ${category.unit.label}` : ''}
							{/if}
						</Badge>
					{/if}
				</div>
				<p class="mt-1 text-sm text-ink-2">{category.tagline}</p>
				{#if rows.length === 0}
					<p class="mt-4 border-t border-line-strong py-4 text-sm text-ink-3">
						Nothing in the auction qualifies right now.
					</p>
				{:else}
					<!-- Fixed widths, so the figures line up from one ranking to the next. -->
					<table class="table-ui mt-3 table-fixed">
						<thead class="align-bottom">
							<tr>
								<th scope="col" class="max-sm:px-2">Server</th>
								<th scope="col" class="w-22 px-2 text-right whitespace-normal sm:w-30">
									Per month
								</th>
								{#if category.unit}
									<th scope="col" class="w-19 px-2 text-right whitespace-normal sm:w-32">
										Per {category.unit.label}
									</th>
								{/if}
								<th scope="col" class="w-12 max-sm:hidden"><span class="sr-only">Link</span></th>
							</tr>
						</thead>
						<tbody>
							{#each rows as l, i (l.id)}
								{@const unit = perUnit(category, l)}
								{@const standard = l.server_type === 'standard'}
								{@const usual = priceVerdict(l, contexts[configKey(l)], prefs.view)}
								{@const first = i === 0}
								{@const pad = first ? 'py-4' : ''}
								{@const lead = first ? WINNER : 'font-medium'}
								<tr
									class="cursor-pointer {first ? 'bg-accent-soft hover:bg-surface-2' : ''}"
									onclick={() => open(l)}
								>
									<td class="max-sm:px-2 {pad}">
										<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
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
											{#if standard}
												<Badge tone="outline">
													Standard {l.information[0] ?? ''}
												</Badge>
											{/if}
										</div>
										<p class="text-label text-ink-2">{specLine(l)}</p>
									</td>
									<td class="px-2 text-right {pad}">
										<span class="figure text-ink {lead}">
											{prefs.price(monthlyPrice(l, prefs.view))}
										</span>
										{#if standard && l.setup_price > 0}
											<p class="text-label text-ink-3">
												+ {prefs.price(applyView(l.setup_price, 0, prefs.view), true)} setup
											</p>
										{:else if usual}
											<p class="text-label {usual.tone === 'good' ? 'text-good' : 'text-ink-3'}">
												{usual.text}
											</p>
										{/if}
									</td>
									{#if unit}
										<td class="px-2 text-right {pad}">
											<span class="figure {first ? 'leading-[1.4rem] text-ink' : 'text-ink-2'}">
												{unit}
											</span>
										</td>
									{/if}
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

	<div class="mt-12 grid max-w-3xl gap-2 text-label text-ink-3">
		<p>
			Standard servers are Hetzner’s fixed-price range. Each ranking shows the one that costs least
			for that need, even when it is bigger than you need. Its setup fee is paid once and left out
			of the comparison; our data does not say whether it is in stock.
		</p>
		<p>
			“Usual” is what that machine’s cheapest listing costs on a typical day of the last 90. Auction
			prices fall the longer a server goes unsold, so the rankings move through the day. They use
			the net price including the IPv4 address; prices are shown in your price view.
		</p>
	</div>
</div>

<ListingSheet bind:open={sheetOpen} listings={selected} />
