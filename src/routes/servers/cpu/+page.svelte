<script lang="ts">
	import { monthlyPrice, type Listing } from '@server-radar/core';
	import Seo from '$lib/components/shell/Seo.svelte';
	import LiveStatus from '$lib/components/shell/LiveStatus.svelte';
	import ConsoleHeader from '$lib/ui/ConsoleHeader.svelte';
	import Readout from '$lib/ui/Readout.svelte';
	import ReadoutBar from '$lib/ui/ReadoutBar.svelte';
	import Panel from '$lib/ui/Panel.svelte';
	import EmptyState from '$lib/ui/EmptyState.svelte';
	import { cheapestListing, type CpuVendor } from '$lib/cpu-pages';
	import { prefs } from '$lib/prefs.svelte';

	let { data } = $props();

	const VENDORS: CpuVendor[] = ['AMD', 'Intel', 'Other'];
	const cost = (l: Listing) => monthlyPrice(l, prefs.view);

	const groups = $derived(
		VENDORS.map((vendor) => ({
			vendor,
			cpus: data.cpus.filter((cpu) => cpu.vendor === vendor)
		})).filter((group) => group.cpus.length > 0)
	);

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
	<Readout label="CPU models" value={data.cpus.length} note="listed right now" tone="signal" />
	{#each groups as group (group.vendor)}
		<Readout
			label={group.vendor}
			value={group.cpus.length}
			note={group.cpus.length === 1 ? 'model' : 'models'}
		/>
	{/each}
{/snippet}

<ConsoleHeader
	title="Hetzner servers by CPU"
	lede="One page per CPU model with the current cheapest price, common configurations and 90 days of price history."
	{status}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if groups.length}
		<ReadoutBar class="mt-6">{@render figures()}</ReadoutBar>
	{/if}
	{#if groups.length === 0}
		<div class="mt-8">
			<EmptyState title="No CPU data yet">
				CPU pages appear once the engine has published a snapshot of the auction.
			</EmptyState>
		</div>
	{:else}
		{#each groups as group (group.vendor)}
			<Panel flush title={group.vendor} class="mt-8" aria-label="{group.vendor} CPUs">
				<div class="overflow-x-auto">
					<!-- Fixed column widths, so the AMD and Intel tables line up. -->
					<table class="table-ui sm:table-fixed">
						<thead>
							<tr>
								<th scope="col">CPU</th>
								<th scope="col" class="hidden sm:table-cell sm:w-36">Cores / threads</th>
								<th scope="col" class="text-right sm:w-48">
									Geekbench<span class="max-sm:hidden">&nbsp;5 multicore</span>
								</th>
								<th scope="col" class="hidden text-right sm:table-cell sm:w-24">Listed</th>
								<th scope="col" class="text-right sm:w-36">
									From<span class="max-sm:hidden">, monthly</span>
								</th>
							</tr>
						</thead>
						<tbody>
							{#each group.cpus as cpu (cpu.slug)}
								{@const cheapest = cheapestListing(cpu.listings, cost)}
								<tr>
									<td>
										<a class="link font-medium text-ink" href="/servers/cpu/{cpu.slug}">
											{cpu.displayName}
										</a>
									</td>
									<td class="hidden text-ink-2 sm:table-cell">
										{cpu.cores ?? '—'} / {cpu.threads ?? '—'}
									</td>
									<td class="figure text-right text-ink">
										{cpu.multicoreScore?.toLocaleString('en-US') ?? '—'}
									</td>
									<td class="figure hidden text-right text-ink-2 sm:table-cell"
										>{cpu.listings.length}</td
									>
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
