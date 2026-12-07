<script lang="ts">
	import { hetznerUrl, monthlyPrice, type Listing, type PriceView } from '@server-radar/core';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Seo from '$lib/components/shell/Seo.svelte';
	import LiveStatus from '$lib/components/shell/LiveStatus.svelte';
	import ListingSheet from '$lib/components/listings/ListingSheet.svelte';
	import PriceHistory from '$lib/components/listings/PriceHistory.svelte';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import Stat from '$lib/ui/Stat.svelte';
	import Panel from '$lib/ui/Panel.svelte';
	import Button from '$lib/ui/Button.svelte';
	import { cheapestListing, priceRange, variantsOf, type CpuVariant } from '$lib/cpu-pages';
	import { createDefaultFilter, encodeFilter, type ServerFilter } from '$lib/filter';
	import { prefs } from '$lib/prefs.svelte';
	import { datacenterName, relativeTime, storageLines } from '$lib/format';

	let { data } = $props();

	const cpu = $derived(data.cpu);
	const cost = (l: Listing) => monthlyPrice(l, prefs.view);
	const cheapest = $derived(cheapestListing(cpu.listings, cost));
	const range = $derived(priceRange(cpu.listings, cost));
	const variants = $derived(variantsOf(cpu.listings, cost));
	const related = $derived(data.related);
	const sheetListings = $derived(cheapest ? [cheapest] : []);
	let sheetOpen = $state(false);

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
			parts.push(`Geekbench 5 multicore ${cpu.multicoreScore.toLocaleString('en-US')}`);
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
				name: 'Geekbench 5 Multicore',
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

<div class="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
	<PageHeader
		eyebrow="Browse by CPU"
		title={cpu.displayName}
		lede={`${listedLabel}${cheapest ? `, from ${prefs.price(cost(cheapest))}/mo` : ''}. Price history, common configurations and the best deal live right now.`}
	>
		<LiveStatus at={data.generatedAt} state={data.state} count={cpu.listings.length} />
		{#snippet actions()}
			<Button variant="secondary" href={searchHref}>Search all {cpu.displayName} servers</Button>
		{/snippet}
	</PageHeader>

	<section aria-label="Key figures" class="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-5">
		<Stat label="Cores / threads" value={`${cpu.cores ?? '—'} / ${cpu.threads ?? '—'}`} />
		<Stat label="Geekbench multicore" value={cpu.multicoreScore?.toLocaleString('en-US') ?? '—'} />
		<Stat label="Servers listed" value={cpu.listings.length} note="right now" />
		<Stat
			label="Cheapest now"
			value={cheapest ? prefs.price(cost(cheapest)) : '—'}
			note="per month"
		/>
		<Stat
			label="Price range"
			value={!range
				? '—'
				: prefs.price(range.min, true) === prefs.price(range.max, true)
					? prefs.price(range.min, true)
					: `${prefs.price(range.min, true)} – ${prefs.price(range.max, true)}`}
			note="per month"
		/>
	</section>

	{#if cheapest}
		<Panel title="Cheapest right now" class="mt-8">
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

	<Panel title="90-day price history" class="mt-8">
		<p class="mb-3 text-label text-ink-2">
			Lowest and median monthly price per day across the servers with {cpu.displayName}, in your
			price view.
		</p>
		<PriceHistory filter={historyFilter} />
	</Panel>

	{#if variants.length > 0}
		<Panel title="Common configurations" class="mt-8">
			<p class="mb-3 text-label text-ink-2">
				The most listed configurations. Each opens the auction filtered to that exact shape.
			</p>
			<ul class="grid gap-3 sm:grid-cols-2">
				{#each variants as v (`${v.ramSize}-${v.isEcc}-${v.nvme.count}-${v.nvme.size}-${v.sata.size}-${v.hdd.size}`)}
					<li>
						<a
							href={variantHref(v)}
							class="flex items-center justify-between gap-4 rounded-lg border border-line bg-bg p-4 transition-colors hover:bg-surface"
						>
							<span class="min-w-0">
								<span class="block font-medium text-ink">
									{v.ramSize} GB{v.isEcc ? ' ECC' : ''}
								</span>
								<span class="block truncate text-label text-ink-2">
									{storageLines(v.cheapest).join(' · ') || 'no drives'}
								</span>
								<span class="block text-label text-ink-3">
									{v.count} listed · {datacenterName(v.cheapest.datacenter)}
								</span>
							</span>
							<span class="shrink-0 text-right">
								<span class="figure block text-lg font-medium text-ink">
									{prefs.price(cost(v.cheapest))}
								</span>
								<span class="block text-label text-ink-3">/ month</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</Panel>
	{/if}

	{#if related.length > 0}
		<Panel title="Related CPUs" class="mt-8">
			<ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				{#each related as r (r.slug)}
					<li>
						<a
							href="/servers/cpu/{r.slug}"
							class="flex flex-col rounded-lg border border-line bg-bg p-3 transition-colors hover:bg-surface"
						>
							<span class="font-medium text-ink">{r.displayName}</span>
							<span class="text-label text-ink-2">
								{#if r.multicoreScore}Geekbench 5 {r.multicoreScore.toLocaleString('en-US')} ·
								{/if}
								{r.listings.length} listed
							</span>
						</a>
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
