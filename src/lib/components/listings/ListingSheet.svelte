<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { applyView, hetznerUrl, monthlyPrice, type Listing } from '@server-radar/core';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Bell from '@lucide/svelte/icons/bell';
	import Search from '@lucide/svelte/icons/search';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Badge from '#lib/ui/Badge.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import Comparables from './Comparables.svelte';
	import LineChart from '#lib/charts/LineChart.svelte';
	import type { LineSeries } from '#lib/charts/types.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { datacenterName, formatDay, relativeTime, storageLines } from '#lib/format.ts';
	import { encodeFilter, filterForListing, type ServerFilter } from '#lib/filter.ts';
	import { viewQuery } from '#lib/view.ts';
	import { configKey, SERVER_PARAM, serverIn } from '#lib/listings.ts';
	import type { Comparable } from '#lib/comparable.ts';
	import { priceVerdict, type PriceContext } from '#lib/price-context.ts';

	/**
	 * Details for one listing, or for a group of identical machines (then the
	 * offers are listed and one is shown in detail). The server shown is in the
	 * address (`?server=<id>`), and a page opened with one shows it, also when it
	 * is not among the page's listings or no longer offered.
	 */
	let {
		open = $bindable(false),
		listings,
		onalert,
		contexts = {}
	}: {
		open?: boolean;
		listings: Listing[];
		/** What each machine usually costs, by configKey; empty shows no comparison. */
		contexts?: Record<string, PriceContext> | null;
		/** Create an alert for a filter, given the listing's price in EUR; omitted where alerts are not offered. */
		onalert?: (filter: ServerFilter, priceEur: number, server: number) => void;
	} = $props();

	/** The server from the address the page was opened with, until it is closed. */
	let linked: number | null = $state(null);
	// A new selection starts at its cheapest offer, a server from the address at itself.
	let activeId = $derived.by((): number | null => {
		void listings;
		return linked;
	});
	/** Identical servers shown before "Show all": the cheapest few. */
	const OFFERS = 4;
	let allOffers = $derived.by(() => {
		void listings;
		return false;
	});
	const id = $derived(activeId ?? listings[0]?.id);

	type Prices = { day: string; price: number }[];
	/** This server's own prices, and the lowest of its configuration per day. */
	type History = {
		listing: Listing;
		prices: Prices;
		configuration: Prices;
		state: 'available' | 'unavailable';
		/** Null while the live listings are unavailable. */
		comparable: Comparable | null;
		/** Null while the live listings are unavailable. */
		available: boolean | null;
	};
	let history = $state<History | null>(null);
	let historyError = $state(false);
	/** No record of a server with this id. */
	let missing = $state(false);
	const listing = $derived(listings.find((l) => l.id === id) ?? history?.listing);
	const gone = $derived(history?.available === false);
	/** Not among the page's listings, and the live ones are unavailable: it may be gone. */
	const unsure = $derived(history?.available === null && !listings.some((l) => l.id === id));

	/** The address bar's URL: a shallow navigation leaves `page.url` as it was and records the new one in `page.shallow`. */
	const address = $derived(page.shallow?.url ?? page.url);
	/** Whether this history entry is the open sheet's. Only that one has the server in its address, so Back leaves it. */
	const inEntry = $derived(page.state.dialogs?.includes(SERVER_PARAM) ?? false);

	$effect(() => {
		if (!open || !inEntry || id === undefined) return;
		const url = new URL(address.href);
		if (url.searchParams.get(SERVER_PARAM) === String(id)) return;
		url.searchParams.set(SERVER_PARAM, String(id));
		goto(url, { shallow: true, replace: true, state: page.state, persistState: true });
	});

	function openLinked(server: number | null) {
		if (server === null) return;
		linked = server;
		open = true;
	}

	// The sheet's entry without the sheet: after a reload, or Back or Forward to it. Opens
	// it at once, as the dialog goes back from an entry it is not open in.
	$effect(() => {
		if (inEntry && !untrack(() => open)) openLinked(untrack(() => serverIn(address.searchParams)));
	});
	// A link's entry becomes the page under the sheet, which then gets one of its own.
	afterNavigate(async ({ shallow }) => {
		if (shallow || inEntry || !address.searchParams.has(SERVER_PARAM)) return;
		const url = new URL(address.href);
		const server = serverIn(url.searchParams);
		url.searchParams.delete(SERVER_PARAM);
		await goto(url, { shallow: true, replace: true, state: page.state });
		if (server === null) toast('The server in this link could not be read.', 'warn');
		openLinked(server);
	});

	$effect(() => {
		if (!open || id === undefined) return;
		const query = viewQuery(prefs.view);
		history = null;
		historyError = missing = false;
		const controller = new AbortController();
		fetch(`/api/listings/${id}?${query}`, { signal: controller.signal })
			.then((r) => {
				missing = r.status === 404;
				return r.ok ? r.json() : Promise.reject(new Error(String(r.status)));
			})
			.then((body: History) => (history = body))
			.catch((e) => {
				if (e.name !== 'AbortError') historyError = true;
			});
		return () => controller.abort();
	});

	const points = (prices: Prices) => prices.map((p) => ({ x: Date.parse(p.day), y: p.price }));

	const total = $derived(listing ? monthlyPrice(listing, prefs.view) : 0);
	const breakdown = $derived.by(() => {
		if (!listing) return [];
		const vat = prefs.view.vatRate;
		const ipv4 = prefs.includeIpv4 ? listing.ipv4_price : 0;
		const net = listing.price + ipv4;
		return [
			{ label: 'Server', value: listing.price },
			...(prefs.includeIpv4 ? [{ label: 'Primary IPv4', value: ipv4 }] : []),
			...(vat > 0 ? [{ label: `VAT ${vat}%`, value: total - net }] : [])
		];
	});

	const specs = $derived.by(() => {
		if (!listing) return [];
		const l = listing;
		return [
			[
				'CPU',
				`${l.cpu_count > 1 ? `${l.cpu_count}× ` : ''}${l.cpu}${l.cpu_cores ? ` · ${l.cpu_cores} cores, ${l.cpu_threads} threads` : ''}`
			],
			['Memory', `${l.ram_size} GB${l.is_ecc ? ' ECC' : ''}`],
			['Storage', storageLines(l).join(', ') || 'none'],
			[
				'Network',
				`${l.bandwidth >= 1000 ? `${l.bandwidth / 1000} Gbit/s` : `${l.bandwidth} Mbit/s`}, ${l.traffic} traffic`
			],
			['Location', datacenterName(l.datacenter)],
			...(l.cpu_multicore_score
				? [['Multi-core score', l.cpu_multicore_score.toLocaleString('en-US')]]
				: [])
		] as [string, string][];
	});

	/** Which server this is, in the header: the full specification comes last. */
	const summary = $derived(
		listing
			? [`${listing.ram_size} GB${listing.is_ecc ? ' ECC' : ''}`, ...storageLines(listing)].join(
					' · '
				)
			: ''
	);

	const extras = $derived(
		listing
			? [
					listing.with_gpu && 'GPU',
					listing.with_inic && 'Intel NIC',
					listing.with_hwr && 'Hardware RAID',
					listing.with_rps && 'Redundant PSU'
				].filter((x): x is string => Boolean(x))
			: []
	);
</script>

{#snippet same()}
	{#if listing}
		<Button size="sm" href="/analyze?filter={encodeFilter(filterForListing(listing))}">
			<Search class="size-3.5" /> Same configuration
		</Button>
	{/if}
{/snippet}

{#snippet buttons()}
	{#if listing && onalert}
		<Button
			variant={gone ? 'primary' : 'secondary'}
			class="max-sm:flex-1"
			onclick={() => onalert(filterForListing(listing), total, listing.id)}
		>
			<Bell class="size-4" /> Alert me
		</Button>
	{/if}
	{#if listing && !gone}
		<Button
			variant="primary"
			class="max-sm:flex-1"
			href={hetznerUrl(listing, 'listing')}
			target="_blank"
			rel="noopener"
		>
			Open at Hetzner <ExternalLink class="size-3.5" />
		</Button>
	{/if}
{/snippet}

<Dialog
	bind:open
	variant="sheet"
	entry={SERVER_PARAM}
	title={listing
		? `${listing.cpu_count > 1 ? `${listing.cpu_count}× ` : ''}${listing.cpu}`
		: 'Server details'}
	description={listing &&
		`${summary}\n${listing.server_type === 'auction' ? `Auction #${listing.id}` : `Standard server ${listing.information[0] ?? ''}`.trim()} · ${datacenterName(listing.datacenter)}`}
	footer={listing && (onalert || !gone) ? buttons : undefined}
	onclose={() => (linked = null)}
>
	{#if listing}
		{@const verdict = contexts && priceVerdict(listing, contexts[configKey(listing)], prefs.view)}
		<div class="grid gap-7">
			{#if gone}
				<Callout title="No longer offered">
					Last seen {formatDay(listing.seen)}, {relativeTime(listing.seen)}.
				</Callout>
			{:else if unsure}
				<Callout tone="warn" title="This server may no longer be offered">
					The live listings are unavailable right now. Last seen {formatDay(listing.seen)},
					{relativeTime(listing.seen)}.
				</Callout>
			{/if}
			<section>
				<p class="text-label text-ink-3">
					{gone || unsure ? 'Last monthly price' : 'Monthly price'} · {prefs.vatLabel}
				</p>
				<p class="mt-0.5 text-[2rem] leading-tight font-semibold">{prefs.price(total)}</p>
				<dl class="mt-2 grid gap-1 text-sm">
					{#each breakdown as row (row.label)}
						<div class="flex justify-between gap-4">
							<dt class="text-ink-2">{row.label}</dt>
							<dd class="figure">{prefs.price(row.value)}</dd>
						</div>
					{/each}
					{#if listing.setup_price > 0}
						<div class="flex justify-between gap-4">
							<dt class="text-ink-2">One-time setup</dt>
							<dd class="figure">{prefs.price(applyView(listing.setup_price, 0, prefs.view))}</dd>
						</div>
					{/if}
				</dl>
				{#if listing.server_type === 'auction' && !gone && !unsure}
					<p class="mt-2 text-label text-ink-2">
						{#if listing.fixed_price || !listing.next_reduce_at}
							This price is final; it will not drop further.
						{:else if Date.parse(listing.next_reduce_at) <= Date.now()}
							Hetzner’s auction schedule is lowering this price now; the new price shows within a
							minute.
						{:else}
							Hetzner’s auction schedule lowers this price {relativeTime(listing.next_reduce_at)},
							unless someone buys it first.
						{/if}
					</p>
				{/if}
				{#if verdict}
					<p class="mt-2 text-label text-ink-2">
						<!-- Not its price's place in the last 90 days, which it may not have been listed in. -->
						{#if !gone && !unsure}
							<span class="font-medium {verdict.tone === 'good' ? 'text-good' : 'text-ink'}">
								{verdict.text[0].toUpperCase() + verdict.text.slice(1)}.
							</span>
						{/if}
						This machine usually goes for {prefs.price(verdict.usual)}: its cheapest price on a
						typical day over the last 90 days. The lowest in that time was {prefs.price(
							verdict.low
						)}.
					</p>
				{/if}
			</section>

			{#if listings.length > 1}
				<Panel level={3} title={`Identical servers · ${listings.length}`} class="-mx-5 px-5">
					<table class="table-ui">
						<tbody>
							{#each allOffers ? listings : listings.slice(0, OFFERS) as offer (offer.id)}
								<tr
									class="cursor-pointer {offer.id === listing.id ? 'bg-surface' : ''}"
									onclick={() => (activeId = offer.id)}
								>
									<td>
										<button
											type="button"
											class="text-left underline-offset-2 hover:underline"
											onclick={() => (activeId = offer.id)}
										>
											{datacenterName(offer.datacenter)}
										</button>
									</td>
									<td class="figure text-right">{prefs.price(monthlyPrice(offer, prefs.view))}</td>
								</tr>
							{/each}
						</tbody>
					</table>
					{#if listings.length > OFFERS && !allOffers}
						<Button size="sm" variant="ghost" class="mt-2" onclick={() => (allOffers = true)}>
							Show all {listings.length}
						</Button>
					{/if}
				</Panel>
			{/if}

			<Panel level={3} title="Price history" class="-mx-5 px-5">
				{#if historyError}
					<Callout tone="danger">
						The price history and comparable servers could not be loaded.
					</Callout>
				{:else if !history}
					<Skeleton class="h-64 w-full" />
				{:else if history.state === 'unavailable'}
					<p class="text-sm text-ink-2">The price history is unavailable right now.</p>
				{:else if history.configuration.length < 2}
					<p class="text-sm text-ink-2">
						{history.configuration.length === 1
							? `This configuration was first seen ${formatDay(history.configuration[0].day)}, so there is no history to show yet.`
							: 'No history recorded for this configuration yet.'}
					</p>
				{:else}
					<p class="mb-3 text-label text-ink-3">
						The lowest price each day of any server with this configuration, including ones that
						have since sold.
					</p>
					<LineChart
						label="Lowest daily price of this configuration, and the price of this server"
						height={180}
						formatY={(v) => prefs.price(v, true)}
						series={[
							{
								id: 'configuration',
								label: 'This configuration',
								slot: 1,
								points: points(history.configuration)
							},
							{
								id: 'server',
								label: 'This server',
								slot: 2,
								dash: true,
								points: points(history.prices)
							}
						].filter((s) => s.points.length) as LineSeries[]}
					/>
				{/if}
			</Panel>

			{#if history?.comparable}
				<Comparables comparable={history.comparable} {same} />
			{:else if history || historyError}
				<div>{@render same()}</div>
			{:else}
				<Skeleton class="h-64 w-full" />
			{/if}

			<Panel level={3} title="Specification" class="-mx-5 px-5">
				<dl class="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[8rem_1fr]">
					{#each specs as [term, value] (term)}
						<dt class="text-ink-3">{term}</dt>
						<dd class="text-ink">{value}</dd>
					{/each}
				</dl>
				{#if extras.length}
					<div class="mt-2 flex flex-wrap gap-1">
						{#each extras as extra (extra)}<Badge>{extra}</Badge>{/each}
					</div>
				{/if}
				{#if listing.information.length}
					<h4 class="mt-5 mb-1.5 text-label font-medium text-ink-2">Hetzner’s description</h4>
					<ul class="list-disc pl-5 text-sm text-ink-2">
						{#each listing.information as line, i (i)}<li>{line}</li>{/each}
					</ul>
				{/if}
			</Panel>
		</div>
	{:else if missing}
		<p class="text-sm text-ink-2">
			We have no record of a server with the number {id}. The link may be incomplete, or the server
			may have been sold before our records begin.
		</p>
		<Button href="/analyze" class="mt-4"><Search class="size-4" /> Search all servers</Button>
	{:else if historyError}
		<Callout tone="danger">This server could not be loaded. Please try again shortly.</Callout>
	{:else}
		<div class="grid gap-7">
			<Skeleton class="h-32 w-full" />
			<Skeleton class="h-64 w-full" />
		</div>
	{/if}
</Dialog>
