<script lang="ts">
	import { hetznerUrl, monthlyPrice, type Listing, type PriceView } from '@server-radar/core';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Seo from '#lib/components/shell/Seo.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import ListingSheet from '#lib/components/listings/ListingSheet.svelte';
	import PriceHistory from '#lib/components/listings/PriceHistory.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Readout from '#lib/ui/Readout.svelte';
	import ReadoutBar from '#lib/ui/ReadoutBar.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Sparkline from '#lib/charts/Sparkline.svelte';
	import { configKey } from '#lib/listings.ts';
	import { LINE_MIN_DAYS, priceVerdict, type PriceContext } from '#lib/price-context.ts';
	import { onMount } from 'svelte';
	import { cheapestListing, priceRange, variantsOf, type CpuVariant } from '#lib/cpu-pages.ts';
	import { createDefaultFilter, encodeFilter, type ServerFilter } from '#lib/filter.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { datacenterName, relativeTime, storageLines } from '#lib/format.ts';

	let { data } = $props();

	const cpu = $derived(data.cpu);
	const cost = (l: Listing) => monthlyPrice(l, prefs.view);
	const cheapest = $derived(cheapestListing(cpu.listings, cost));
	const range = $derived(priceRange(cpu.listings, cost));
	const variants = $derived(variantsOf(cpu.listings, cost));
	const related = $derived(data.related);
	const sheetListings = $derived(cheapest ? [cheapest] : []);
	let sheetOpen = $state(false);

	/** What each configuration usually costs, for its line; the page does not wait for it. */
	let contexts: Record<string, PriceContext> = $state({});
	onMount(() => {
		fetch('/api/price-context')
			.then((r) => (r.ok ? r.json() : null))
			.then((body) => (contexts = body?.configs ?? {}))
			.catch(() => {});
	});

	const listedLabel = $derived(
		`${cpu.listings.length} live listing${cpu.listings.length === 1 ? '' : 's'}`
	);

	/** Every server with this CPU, auction and standard alike. */
	function cpuFilter(): ServerFilter {
		return {
			...createDefaultFilter(),
			showAuction: true,
			showStandard: true,
			selectedCpuModels: [...cpu.cpus]
		};
	}

	const historyFilter = $derived(cpuFilter());
	const searchHref = $derived(`/analyze?filter=${encodeFilter(cpuFilter())}`);

	function variantHref(v: CpuVariant): string {
		const ram = Math.log2(v.ramSize);
		const filter: ServerFilter = {
			...cpuFilter(),
			ramInternalSize: Number.isInteger(ram) ? [ram, ram] : [Math.floor(ram), Math.ceil(ram)],
			extrasECC: v.isEcc
		};
		return `/analyze?filter=${encodeFilter(filter)}`;
	}

	/** Net, IPv4 included: the basis v1 used for its search snippet and JSON-LD prices. */
	const SEO_VIEW: PriceView = { vatRate: 0, includeIpv4: true };
	const seoRange = $derived(priceRange(cpu.listings, (l) => monthlyPrice(l, SEO_VIEW)));
	const canonical = $derived(`https://radar.iodev.org/servers/cpu/${cpu.slug}`);
	const title = $derived(`Hetzner ${cpu.displayName} servers — price & deals`);

	const description = $derived.by(() => {
		const parts: string[] = [];
		if (cpu.cores) parts.push(`${cpu.cores} cores`);
		if (cpu.threads) parts.push(`${cpu.threads} threads`);
		if (cpu.multicoreScore)
			parts.push(`Geekbench 6 multicore ${cpu.multicoreScore.toLocaleString('en-US')}`);
		const specs = parts.length ? `${parts.join(', ')}.` : '';
		const price = seoRange
			? ` From €${seoRange.min.toFixed(2)}/mo across ${listedLabel}.`
			: ` ${listedLabel}.`;
		return `${cpu.displayName} dedicated server deals on Hetzner. ${specs}${price}`.slice(0, 158);
	});

	const breadcrumbJsonLd = $derived({
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: [
			{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://radar.iodev.org/' },
			{
				'@type': 'ListItem',
				position: 2,
				name: 'Servers',
				item: 'https://radar.iodev.org/servers/cpu'
			},
			{
				'@type': 'ListItem',
				position: 3,
				name: 'Browse by CPU',
				item: 'https://radar.iodev.org/servers/cpu'
			},
			{ '@type': 'ListItem', position: 4, name: cpu.displayName, item: canonical }
		]
	});

	const productJsonLd = $derived.by(() => {
		const props: Array<{ '@type': 'PropertyValue'; name: string; value: string | number }> = [];
		if (cpu.cores != null)
			props.push({ '@type': 'PropertyValue', name: 'Cores', value: cpu.cores });
		if (cpu.threads != null)
			props.push({ '@type': 'PropertyValue', name: 'Threads', value: cpu.threads });
		if (cpu.multicoreScore != null)
			props.push({
				'@type': 'PropertyValue',
				name: 'Geekbench 6 Multicore',
				value: cpu.multicoreScore
			});

		const offers = seoRange
			? {
					'@type': 'AggregateOffer',
					priceCurrency: 'EUR',
					lowPrice: seoRange.min.toFixed(2),
					highPrice: seoRange.max.toFixed(2),
					offerCount: cpu.listings.length,
					availability: 'https://schema.org/InStock',
					url: canonical
				}
			: undefined;

		return {
			'@context': 'https://schema.org',
			'@type': 'Product',
			name: `Hetzner dedicated server with ${cpu.displayName}`,
			description,
			category: 'Dedicated Server',
			brand: { '@type': 'Organization', name: 'Hetzner' },
			additionalProperty: props,
			offers
		};
	});
</script>

<Seo
	{title}
	{description}
	path="/servers/cpu/{cpu.slug}"
	jsonLd={[breadcrumbJsonLd, productJsonLd]}
/>

{#snippet status()}
	<LiveStatus at={data.generatedAt} state={data.state} count={cpu.listings.length} />
	<span class="max-sm:hidden">{cpu.vendor} · Hetzner auction</span>
{/snippet}

{#snippet actions()}
	<Button variant="secondary" href={searchHref}>Search all {cpu.displayName} servers</Button>
{/snippet}

<!-- A figure we do not know is left out, not shown as a dash. -->
{#snippet figures()}
	{#if range}
		<Readout
			label="From"
			value={prefs.price(range.min, true)}
			note={prefs.price(range.min, true) !== prefs.price(range.max, true)
				? `up to ${prefs.price(range.max, true)} per month`
				: 'per month'}
			tone="signal"
		/>
	{/if}
	<Readout label="Servers listed" value={cpu.listings.length} note="right now" />
	{#if cpu.cores && cpu.threads}
		<Readout label="Cores / threads" value={`${cpu.cores}/${cpu.threads}`} />
	{/if}
	{#if cpu.multicoreScore}
		<Readout label="Geekbench 6 multicore" value={cpu.multicoreScore.toLocaleString('en-US')} />
	{/if}
{/snippet}

<ConsoleHeader
	title={cpu.displayName}
	lede="What it costs in Hetzner’s server auction, how that moved over 90 days, and the configurations it comes in."
	{status}
	{actions}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<ReadoutBar label="This CPU" class="mt-6">{@render figures()}</ReadoutBar>
	{#if cheapest}
		<Panel title="Cheapest right now" class="mt-12">
			<div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
				<div class="min-w-0">
					<p class="figure text-2xl font-medium text-ink">
						{prefs.price(cost(cheapest))}
						<span class="text-label font-normal text-ink-3">/ month</span>
					</p>
					<p class="mt-1 text-ink-2">
						{cheapest.ram_size} GB{cheapest.is_ecc ? ' ECC' : ''} RAM · {storageLines(
							cheapest
						).join(' · ') || 'no drives'}
					</p>
					<p class="text-label text-ink-3">
						{datacenterName(cheapest.datacenter)}{cheapest.with_gpu ? ' · GPU' : ''} · seen {relativeTime(
							cheapest.seen
						)}
					</p>
				</div>
				<div class="flex shrink-0 flex-wrap gap-2">
					<Button variant="secondary" onclick={() => (sheetOpen = true)}>View details</Button>
					<Button
						variant="primary"
						href={hetznerUrl(cheapest, 'cpu-page')}
						target="_blank"
						rel="noopener"
					>
						Open at Hetzner <ExternalLink class="size-3.5" />
					</Button>
				</div>
			</div>
		</Panel>
	{/if}

	<Panel title="90-day price history" class="mt-12">
		<p class="mb-3 text-label text-ink-2">
			Lowest and median monthly price per day across the servers with {cpu.displayName}, in your
			price view.
		</p>
		<PriceHistory filter={historyFilter} />
	</Panel>

	{#if variants.length > 0}
		<Panel title="Common configurations" class="mt-12">
			<p class="mb-3 text-label text-ink-2">
				The configurations it is listed in most, with the cheapest monthly price of each.
				<span class="max-lg:hidden">
					Its line is that price over 90 days, the dot green when below usual.
				</span>
				A row opens the search for this CPU with that much memory.
			</p>
			<ul class="border-t border-line">
				{#each variants as v (`${v.ramSize}-${v.isEcc}-${v.nvme.count}-${v.nvme.size}-${v.sata.size}-${v.hdd.size}`)}
					{@const context = contexts[configKey(v.cheapest)]}
					{@const verdict = priceVerdict(v.cheapest, context, prefs.view)}
					<li
						class="relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-line py-3 transition-colors hover:bg-surface-2 md:grid-cols-[8rem_minmax(0,1fr)_6rem_10rem_7rem] md:items-baseline lg:grid-cols-[8rem_minmax(0,1fr)_6rem_10rem_6rem_7rem]"
					>
						<a
							href={variantHref(v)}
							class="font-semibold text-ink after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus)"
						>
							{v.ramSize} GB{v.isEcc ? ' ECC' : ''}
						</a>
						<!-- Its cheapest server's configuration; net prices, which VAT and IPv4 move alike. -->
						<span class="hidden self-center lg:order-last lg:block">
							{#if context && verdict && context.days >= LINE_MIN_DAYS}
								<Sparkline
									values={context.daily}
									now={v.cheapest.price}
									usual={context.usual}
									good={verdict.tone === 'good'}
									label="Price over 90 days, {verdict.text}"
									width={80}
									height={22}
								/>
							{/if}
						</span>
						<p class="figure text-right font-medium text-ink md:order-last">
							{prefs.price(cost(v.cheapest))}
						</p>
						<p class="col-span-2 text-label text-ink-2 md:col-span-1 md:text-sm">
							{storageLines(v.cheapest).join(' · ') || 'no drives'}
						</p>
						<p class="col-span-2 text-label text-ink-3 md:contents">
							<span class="md:text-sm md:text-ink-2">{v.count} listed</span>
							<span class="md:hidden">·</span>
							<span>{datacenterName(v.cheapest.datacenter)}</span>
						</p>
					</li>
				{/each}
			</ul>
		</Panel>
	{/if}

	{#if related.length > 0}
		<Panel title="Related CPUs" class="mt-12">
			<p class="mb-3 text-label text-ink-2">
				Other {cpu.vendor} CPUs listed right now, nearest in Geekbench 6 multicore score.
			</p>
			<ul class="grid border-t border-line md:grid-cols-2 md:gap-x-12">
				{#each related as r (r.slug)}
					{@const from = cheapestListing(r.listings, cost)}
					<li
						class="relative flex items-baseline justify-between gap-4 border-b border-line py-3 transition-colors hover:bg-surface-2"
					>
						<div class="min-w-0">
							<a
								href="/servers/cpu/{r.slug}"
								class="font-semibold text-ink after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus)"
							>
								{r.displayName}
							</a>
							<p class="text-label text-ink-3">
								{#if r.multicoreScore}Geekbench <span class="figure">
										{r.multicoreScore.toLocaleString('en-US')}
									</span> ·{/if}
								{r.listings.length} listed
							</p>
						</div>
						{#if from}
							<p class="shrink-0 text-right text-label whitespace-nowrap text-ink-3">
								from <span class="figure text-sm font-medium text-ink">
									{prefs.price(cost(from))}
								</span>
							</p>
						{/if}
					</li>
				{/each}
			</ul>
		</Panel>
	{/if}

	<p class="mt-12 text-label text-ink-3">
		<a class="link" href="/servers/cpu">← All CPUs</a>
	</p>
</div>

<ListingSheet bind:open={sheetOpen} listings={sheetListings} />
