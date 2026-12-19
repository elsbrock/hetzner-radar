<script lang="ts">
	import { onMount } from 'svelte';
	import {
		IPV4_MONTHLY_FALLBACK_EUR,
		applyView,
		createDefaultFilter,
		hetznerUrl,
		monthlyPrice,
		type Listing,
		type ServerFilter
	} from '@server-radar/core';
	import Bell from '@lucide/svelte/icons/bell';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Seo from '#lib/components/shell/Seo.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import AlertDialog from '#lib/components/alerts/AlertDialog.svelte';
	import ListingSheet from '#lib/components/listings/ListingSheet.svelte';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import { answer, NEEDS, type Need, type NeedId } from '#lib/deals.ts';
	import { encodeFilter } from '#lib/filter.ts';
	import { USD_PER_EUR, datacenterName, storageLines } from '#lib/format.ts';
	import { refreshEvery } from '#lib/live.ts';
	import { prefs } from '#lib/prefs.svelte.ts';

	let { data } = $props();

	onMount(() => refreshEvery('app:listings'));

	const verdict = $derived(answer(data.offers));

	/** What each need usually costs in the auction, net; without it the page goes without. */
	let usual: Partial<Record<NeedId, number>> = $state({});
	onMount(() => {
		fetch('/api/usual-prices')
			.then((r) => (r.ok ? r.json() : null))
			.then((body) => (usual = body?.needs ?? {}))
			.catch(() => {});
	});
	function usualPrice(id: NeedId): number | null {
		const net = usual[id];
		return net === undefined ? null : applyView(net, IPV4_MONTHLY_FALLBACK_EUR, prefs.view);
	}

	let selected: Listing[] = $state([]);
	let sheetOpen = $state(false);
	function open(l: Listing) {
		selected = [l];
		sheetOpen = true;
	}

	let alertOpen = $state(false);
	let alertFilter: ServerFilter = $state(createDefaultFilter());
	let alertPrice: number | null = $state(null);
	/** Suggests a price in the visitor's currency, from one in EUR. */
	function createAlert(filter: ServerFilter, eur: number | null) {
		alertFilter = filter;
		alertPrice =
			eur === null ? null : Math.floor(prefs.currency === 'USD' ? eur * USD_PER_EUR : eur);
		sheetOpen = false;
		alertOpen = true;
	}
	function alertFor(need: Need) {
		const cheapest = data.offers[need.id].auction[0];
		createAlert(
			need.filter(),
			usualPrice(need.id) ?? (cheapest ? monthlyPrice(cheapest, prefs.view) : null)
		);
	}

	const search = (filter: ServerFilter) => `/analyze?filter=${encodeFilter(filter)}`;
	const gpuHref = $derived.by(() => {
		const f = createDefaultFilter();
		f.extrasGPU = true;
		return search(f);
	});

	/** A server's monthly price, whole: the overview is for comparing. */
	const whole = (l: Listing) => prefs.price(monthlyPrice(l, prefs.view), true);
	const setupFee = (l: Listing) => prefs.price(applyView(l.setup_price, 0, prefs.view), true);

	/**
	 * "64 GB ECC · 2 × 512 GB NVMe · Helsinki"; a line never starts with the dot.
	 * Standard servers come in several locations, so theirs goes without.
	 */
	function specLine(need: Need, l: Listing) {
		const measure = need.measure?.(l);
		return [
			...(measure ? [measure] : []),
			`${l.ram_size} GB${l.is_ecc ? ' ECC' : ''}`,
			...(storageLines(l).length ? storageLines(l) : ['no drives']),
			...(l.server_type === 'auction' ? [datacenterName(l.datacenter).split(' · ')[0]] : [])
		].join('\u00a0· ');
	}

	/** The auction's servers with the standard one where its price puts it. */
	function rows(id: NeedId): Listing[] {
		const { auction, standard } = data.offers[id];
		if (!standard) return auction;
		const price = (l: Listing) => l.price + l.ipv4_price;
		const at = auction.findIndex((l) => price(l) > price(standard));
		return auction.toSpliced(at === -1 ? auction.length : at, 0, standard);
	}
</script>

<Seo
	title="Best Hetzner Dedicated Server Deals"
	description="Is the Hetzner server auction worth it right now? The cheapest servers for storage, memory, NVMe, cores and CPU speed, next to Hetzner’s standard servers."
	path="/configurations"
/>

{#snippet status()}
	<LiveStatus at={data.generatedAt} state={data.state} count={data.listed} />
	{#if verdict}<span class="max-sm:hidden">Auction against standard</span>{/if}
{/snippet}

<ConsoleHeader
	title={verdict ? 'Is the auction worth it right now?' : 'The best deals in the auction right now'}
	lede={verdict ?? 'The cheapest servers in the auction for five needs.'}
	{status}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if verdict}
		<div class="mt-6 grid gap-x-12 gap-y-6 xl:grid-cols-2">
			<table class="table-ui table-fixed self-start">
				<caption class="sr-only">
					The cheapest auction server and the cheapest standard server for each need, per month
				</caption>
				<thead>
					<tr>
						<th scope="col" class="max-sm:px-2">You need</th>
						<th scope="col" class="w-24 px-2 text-right sm:w-36">Auction</th>
						<th scope="col" class="w-24 px-2 text-right sm:w-36">Standard</th>
					</tr>
				</thead>
				<tbody>
					{#each NEEDS as need (need.id)}
						{@const { auction, standard, cheaper } = data.offers[need.id]}
						{@const typical = usualPrice(need.id)}
						<tr>
							<th
								scope="row"
								class="border-line font-sans text-sm font-normal tracking-normal whitespace-normal normal-case max-sm:px-2"
							>
								<a class="link" href="#{need.anchor}">{need.title}</a>
							</th>
							<td class="px-2 text-right">
								<span
									class="figure text-base {cheaper === 'auction'
										? 'font-semibold text-good'
										: 'text-ink-2'}"
								>
									{auction[0] ? whole(auction[0]) : 'none'}
								</span>
								{#if typical !== null}
									<p class="text-label text-ink-3">usually {prefs.price(typical, true)}</p>
								{/if}
							</td>
							<td class="px-2 text-right">
								<span
									class="figure text-base {cheaper === 'standard'
										? 'font-semibold text-good'
										: 'text-ink-2'}"
								>
									{standard ? whole(standard) : 'none'}
								</span>
								{#if standard && standard.setup_price > 0}
									<p class="text-label text-ink-3">+ {setupFee(standard)} setup</p>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>

			<dl class="grid content-start gap-3 text-sm text-ink-2 [&_dt]:font-medium [&_dt]:text-ink">
				<div>
					<dt>Auction</dt>
					<dd>
						Each server’s price falls until someone takes it, with no setup fee. Usually ready
						within minutes.
					</dd>
				</div>
				<div>
					<dt>Usually</dt>
					<dd>
						The cheapest auction server that fits on a typical day of the last 90. The best ones
						often go within hours; an alert tells you when one appears.
					</dd>
				</div>
				<div>
					<dt>Standard</dt>
					<dd>
						Hetzner’s regular range, at a fixed price plus a setup fee paid once. Some take weeks to
						arrive:
						<a
							class="link"
							href="https://docs.hetzner.com/general/infrastructure-and-availability/order-processing"
							target="_blank"
							rel="noopener"
						>
							current delivery times
						</a>.
					</dd>
				</div>
				<div>
					<dt>Prices</dt>
					<dd>
						A month, {prefs.vatLabel}, {prefs.includeIpv4 ? 'with' : 'without'} an IPv4 address.
					</dd>
				</div>
			</dl>
		</div>
	{/if}

	<div class="mt-14 grid gap-x-12 gap-y-14 xl:grid-cols-2">
		{#each NEEDS as need (need.id)}
			{@const { count } = data.offers[need.id]}
			{@const servers = rows(need.id)}
			{@const typical = usualPrice(need.id)}
			<section id={need.anchor} class="min-w-0 scroll-mt-20" aria-labelledby="{need.id}-title">
				<div class="flex items-start justify-between gap-4">
					<div>
						<h2 id="{need.id}-title" class="text-title">{need.title}</h2>
						<p class="mt-1 text-sm text-ink-2">{need.tagline}</p>
					</div>
					<Button size="sm" onclick={() => alertFor(need)}>
						<Bell class="size-3.5" aria-hidden="true" /> Alert me
					</Button>
				</div>
				{#if servers.length}
					<table class="table-ui mt-3 table-fixed">
						<thead>
							<tr>
								<th scope="col" class="max-sm:px-2">Server</th>
								<th scope="col" class="w-28 px-2 text-right">Per month</th>
								<th scope="col" class="w-12 max-sm:hidden"><span class="sr-only">Link</span></th>
							</tr>
						</thead>
						<tbody>
							{#each servers as l, i (l.id)}
								{@const pad = i === 0 ? 'py-4' : ''}
								{@const lead =
									i === 0
										? 'text-base leading-tight font-semibold sm:text-lg sm:leading-tight'
										: 'font-medium'}
								<tr
									class="cursor-pointer {i === 0 ? 'bg-accent-soft hover:bg-surface-2' : ''}"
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
											{#if l.server_type === 'standard'}
												<Badge tone="outline">Standard {l.information[0] ?? ''}</Badge>
											{/if}
										</div>
										<p class="text-label text-ink-2">{specLine(need, l)}</p>
									</td>
									<td class="px-2 text-right {pad}">
										<span class="figure text-ink {lead}">
											{prefs.price(monthlyPrice(l, prefs.view))}
										</span>
										{#if l.setup_price > 0}
											<p class="text-label text-ink-3">+ {setupFee(l)} setup</p>
										{/if}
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
				<p
					class="text-sm text-ink-2 {servers.length
						? 'mt-3'
						: 'mt-4 border-t border-line-strong pt-4'}"
				>
					{#if count === 0}Nothing in the auction fits right now.{/if}
					{#if typical !== null}Usually from {prefs.price(typical, true)}.{/if}
					{#if count > 0}
						<a class="link" href={search(need.filter())}>
							{count === 1 ? 'See it in the search' : `Show all ${count} in the auction`}
						</a>
					{/if}
				</p>
			</section>
		{/each}

		<section class="min-w-0" aria-labelledby="else-title">
			<h2 id="else-title" class="text-title">Something else?</h2>
			<p class="mt-1 max-w-prose text-sm text-ink-2">
				The search filters every server by CPU, memory, drives, location and price.
				{#if data.gpuCount > 0}
					It also finds <a class="link" href={gpuHref}>
						the {data.gpuCount === 1 ? 'one' : data.gpuCount} with a GPU
					</a>.
				{/if}
			</p>
			<Button href="/analyze" class="mt-4">Search all servers</Button>
		</section>
	</div>
</div>

<ListingSheet bind:open={sheetOpen} listings={selected} onalert={createAlert} />

<AlertDialog
	bind:open={alertOpen}
	filter={alertFilter}
	suggestedPrice={alertPrice}
	signedIn={data.signedIn}
	channels={data.channels}
/>
