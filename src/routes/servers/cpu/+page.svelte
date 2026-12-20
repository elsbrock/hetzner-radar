<script lang="ts">
	import { monthlyPrice, type Listing } from '@server-radar/core';
	import Seo from '#lib/components/shell/Seo.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Readout from '#lib/ui/Readout.svelte';
	import ReadoutBar from '#lib/ui/ReadoutBar.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import CpuMap from '#lib/components/cpu/CpuMap.svelte';
	import Sparkline from '#lib/charts/Sparkline.svelte';
	import Hint from '#lib/ui/Hint.svelte';
	import { LINE_MIN_DAYS, priceVerdict, type PriceContext } from '#lib/price-context.ts';
	import { cheapestListing, valueFrontier, type CpuVendor } from '#lib/cpu-pages.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { refreshEvery } from '#lib/live.ts';
	import { onMount } from 'svelte';

	let { data } = $props();

	onMount(() => refreshEvery('app:listings'));

	/** What the cheapest server of each CPU model cost each day, by slug; the page does not wait for it. */
	let contexts: Record<string, PriceContext> = $state({});
	onMount(() => {
		fetch('/api/price-context?by=cpu')
			.then((r) => (r.ok ? r.json() : null))
			.then((body) => (contexts = body?.configs ?? {}))
			.catch(() => {});
	});
	const isAuction = (l: Listing) => l.server_type === 'auction';

	const VENDORS: CpuVendor[] = ['AMD', 'Intel', 'Other'];
	const cost = (l: Listing) => monthlyPrice(l, prefs.view);

	const groups = $derived(
		VENDORS.map((vendor) => ({
			vendor,
			cpus: data.cpus.filter((cpu) => cpu.vendor === vendor)
		})).filter((group) => group.cpus.length > 0)
	);

	/** Each model at its cheapest listing, in the visitor's price view. */
	const rows = $derived(
		data.cpus.flatMap((cpu) => {
			const cheapest = cheapestListing(cpu.listings, cost);
			return cheapest && cpu.multicoreScore
				? [{ cpu, price: cost(cheapest), score: cpu.multicoreScore }]
				: [];
		})
	);
	const best = $derived(
		new Set(
			valueFrontier(
				rows,
				(r) => r.price,
				(r) => r.score
			).map((r) => r.cpu.slug)
		)
	);
	const points = $derived(
		rows.map((r) => ({
			slug: r.cpu.slug,
			name: r.cpu.displayName,
			price: r.price,
			score: r.score,
			listed: r.cpu.listings.length,
			best: best.has(r.cpu.slug)
		}))
	);
	const perThousand = (r: { price: number; score: number }) => (r.price / r.score) * 1000;
	const bestValue = $derived(rows.toSorted((a, b) => perThousand(a) - perThousand(b))[0]);
	const lowest = $derived(rows.toSorted((a, b) => a.price - b.price)[0]);
	const fastest = $derived(rows[0]);

	const breadcrumbJsonLd = {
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
			}
		]
	};

	const itemListJsonLd = $derived({
		'@context': 'https://schema.org',
		'@type': 'ItemList',
		name: 'Hetzner servers by CPU',
		numberOfItems: data.cpus.length,
		itemListElement: data.cpus.map((cpu, i) => ({
			'@type': 'ListItem',
			position: i + 1,
			url: `https://radar.iodev.org/servers/cpu/${cpu.slug}`,
			name: cpu.displayName
		}))
	});
</script>

<Seo
	title="Browse Hetzner servers by CPU"
	description="Live Hetzner dedicated server auctions grouped by CPU model. Pick a CPU to see current price, 90-day history and common configurations."
	path="/servers/cpu"
	jsonLd={[breadcrumbJsonLd, itemListJsonLd]}
/>

{#snippet status()}
	<LiveStatus at={data.generatedAt} state={data.state} count={data.listed} />
	<span class="max-sm:hidden">One page per CPU model</span>
{/snippet}

{#snippet figures()}
	<Readout
		label="Best value"
		value={prefs.price(perThousand(bestValue))}
		note="per 1,000 Geekbench points, {bestValue.cpu.displayName.replaceAll(' ', '\u00a0')}"
		tone="signal"
	/>
	<Readout
		label="Fastest"
		value={fastest.score.toLocaleString('en-US')}
		note={fastest.cpu.displayName}
	/>
	<Readout label="Cheapest" value={prefs.price(lowest.price, true)} note={lowest.cpu.displayName} />
	<Readout
		label="CPU models"
		value={data.cpus.length}
		note={groups.map((g) => `${g.cpus.length} ${g.vendor}`).join(' · ')}
	/>
{/snippet}

<ConsoleHeader
	title="Hetzner servers by CPU"
	lede="One page per CPU model with the current cheapest price, common configurations and 90 days of price history."
	{status}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if rows.length}
		<ReadoutBar label="The best CPUs for the money" class="mt-6">{@render figures()}</ReadoutBar>
		<Panel title="Price against performance" class="mt-12">
			<p class="mb-4 max-w-[75ch] text-label text-ink-2">
				Each CPU model at its cheapest listing right now, per month {prefs.vatLabel}. The orange
				steps join the CPUs that are fastest at their price: no cheaper CPU scores higher. Pick a
				dot for the CPU's page.
			</p>
			<CpuMap {points} formatPrice={(eur, whole) => prefs.price(eur, whole)} />
		</Panel>
	{/if}
	{#if groups.length === 0}
		<div class="mt-8">
			<EmptyState title="No CPU data yet">
				CPU pages appear once the engine has published a snapshot of the auction.
			</EmptyState>
		</div>
	{:else}
		{#each groups as group (group.vendor)}
			<Panel flush title={group.vendor} class="mt-12" aria-label="{group.vendor} CPUs">
				<div class="overflow-x-auto">
					<!-- Fixed column widths, so the AMD and Intel tables line up. -->
					<table class="table-ui sm:table-fixed">
						<thead>
							<tr>
								<th scope="col">CPU</th>
								<th scope="col" class="hidden sm:table-cell sm:w-36">Cores / threads</th>
								<th scope="col" class="text-right sm:w-48">
									Geekbench<span class="max-sm:hidden">&nbsp;6 multicore</span>
								</th>
								<th scope="col" class="hidden text-right sm:table-cell sm:w-24">Listed</th>
								<th scope="col" class="hidden lg:table-cell lg:w-32">
									<span class="inline-flex items-center gap-1">
										90 days
										<Hint
											label="About the price lines"
											text="The cheapest auction server with this CPU on each of the last 90 days. The dot is the cheapest now, green when below the dotted line, its usual price. There is no line where a standard server is cheaper, or where the CPU was listed on fewer than {LINE_MIN_DAYS} of those days."
										/>
									</span>
								</th>
								<th scope="col" class="text-right sm:w-36">
									From<span class="max-sm:hidden">, monthly</span>
								</th>
							</tr>
						</thead>
						<tbody>
							{#each group.cpus as cpu (cpu.slug)}
								{@const cheapest = cheapestListing(cpu.listings, cost)}
								{@const cheapestAuction = cheapestListing(cpu.listings.filter(isAuction), cost)}
								{@const context = contexts[cpu.slug]}
								{@const verdict =
									cheapestAuction && priceVerdict(cheapestAuction, context, prefs.view)}
								<tr>
									<td>
										<a class="link font-medium text-ink" href="/servers/cpu/{cpu.slug}">
											{cpu.displayName}
										</a>
										{#if best.has(cpu.slug)}
											<span class="ml-2 text-label whitespace-nowrap text-accent">
												Fastest at its price
											</span>
										{/if}
									</td>
									<td class="hidden text-ink-2 sm:table-cell">
										{cpu.cores ?? '—'} / {cpu.threads ?? '—'}
									</td>
									<td class="figure text-right text-ink">
										{cpu.multicoreScore?.toLocaleString('en-US') ?? '—'}
									</td>
									<td class="figure hidden text-right text-ink-2 sm:table-cell">
										{cpu.listings.length}
									</td>
									<td class="hidden py-1 align-middle lg:table-cell">
										<!-- Only beside its own price: a cheaper standard server shows in From. -->
										{#if cheapest === cheapestAuction && cheapestAuction && context && verdict && context.days >= LINE_MIN_DAYS}
											<!-- Net prices: VAT, IPv4 and the currency move every point alike. -->
											<Sparkline
												values={context.daily}
												now={cheapestAuction.price}
												usual={context.usual}
												good={verdict.tone === 'good'}
												label="Cheapest over 90 days, {verdict.text}"
											/>
										{/if}
									</td>
									<td class="figure text-right text-ink">
										{cheapest ? prefs.price(cost(cheapest)) : '—'}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</Panel>
		{/each}
	{/if}
</div>
