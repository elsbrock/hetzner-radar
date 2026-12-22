<script lang="ts">
	import { refreshEvery } from '#lib/live.ts';
	import { onMount, tick, untrack } from 'svelte';
	import { navigating, page } from '$app/state';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { matchesFilter, monthlyPrice, type HistoryRange, type Listing } from '@server-radar/core';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import Bell from '@lucide/svelte/icons/bell';
	import Link from '@lucide/svelte/icons/link';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import SearchX from '@lucide/svelte/icons/search-x';
	import CloudOff from '@lucide/svelte/icons/cloud-off';
	import Seo from '#lib/components/shell/Seo.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Readout from '#lib/ui/Readout.svelte';
	import ReadoutBar from '#lib/ui/ReadoutBar.svelte';
	import FilterPanel from '#lib/components/filter/FilterPanel.svelte';
	import ActiveFilters, { type Chip } from '#lib/components/filter/ActiveFilters.svelte';
	import StarterSetups from '#lib/components/filter/StarterSetups.svelte';
	import { priceVerdict, type PriceContext } from '#lib/price-context.ts';
	import { filterParts } from '#lib/filter-summary.ts';
	import ListingTable from '#lib/components/listings/ListingTable.svelte';
	import ListingSheet from '#lib/components/listings/ListingSheet.svelte';
	import PriceHistory from '#lib/components/listings/PriceHistory.svelte';
	import AlertDialog from '#lib/components/alerts/AlertDialog.svelte';
	import CloudMatches from '#lib/components/cloud/CloudMatches.svelte';
	import { closestCloud, cloudNeed, statesSize } from '#lib/cloud-compare.ts';
	import Button from '#lib/ui/Button.svelte';
	import Dialog from '#lib/ui/Dialog.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Hint from '#lib/ui/Hint.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import Select from '#lib/ui/Select.svelte';
	import Switch from '#lib/ui/Switch.svelte';
	import Tabs from '#lib/ui/Tabs.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { parsePrice, USD_PER_EUR } from '#lib/format.ts';
	import { HISTORY_RANGE_LABELS } from '#lib/constants.ts';
	import {
		createDefaultFilter,
		defaultFilter,
		encodeFilter,
		decodeFilterString,
		sameFilter,
		type ServerFilter
	} from '#lib/filter.ts';
	import {
		SERVER_PARAM,
		SORT_OPTIONS,
		configKey,
		groupListings,
		serverIn,
		sortListings,
		type ListingGroup,
		type SortKey
	} from '#lib/listings.ts';

	let { data } = $props();

	// The page owns the filter from here on; the server only seeds it.
	let filter: ServerFilter = $state(untrack(() => data.urlFilter ?? createDefaultFilter()));
	const sortIn = (params: Pick<URLSearchParams, 'get'>): SortKey =>
		SORT_OPTIONS.find((o) => o.value === params.get('sort'))?.value ?? 'price';
	const viewIn = (params: Pick<URLSearchParams, 'get'>) =>
		params.get('view') === 'history' ? 'history' : 'list';
	let sort: SortKey = $state(sortIn(page.url.searchParams));
	let grouped = $state(page.url.searchParams.get('group') === '1');
	/** What is available now, or what such servers have cost. */
	let view: 'list' | 'history' = $state(viewIn(page.url.searchParams));
	let maxPrice = $state(page.url.searchParams.get('max') ?? '');
	/** Only servers below their usual price. */
	let dealsOnly = $state(page.url.searchParams.get('deals') === '1');
	/** What each machine usually costs, by configKey; null while it loads, empty on failure. */
	let contexts: Record<string, PriceContext> | null = $state(null);

	// The comparison is an extra: if it cannot load, rows simply go without it.
	onMount(() => {
		fetch('/api/price-context')
			.then((r) => (r.ok ? r.json() : null))
			.then((body) => (contexts = body?.configs ?? {}))
			.catch(() => (contexts = {}));
	});
	let ready = $state(false);

	let filtersOpen = $state(false);
	let historyRange = $state<HistoryRange>('90d');
	let historyRanges = $state<HistoryRange[]>(untrack(() => data.historyRanges));
	let selected: Listing[] = $state([]);
	let sheetOpen = $state(false);
	let alertOpen = $state(false);
	let alertFilter: ServerFilter = $state(createDefaultFilter());
	let alertPrice: number | null = $state(null);
	let alertServer: number | null = $state(null);

	onMount(() => {
		if (data.invalidFilter) {
			toast('The filter in this link could not be read, so all servers are shown.', 'warn');
		}
		// The server in the address opens in the sidebar, with the group its row stands for.
		const server = serverIn(address.searchParams);
		selected =
			groups.find((g) => g.listings.some((l) => l.id === server))?.listings ??
			data.listings.filter((l) => l.id === server);
		ready = true;
		return refreshEvery('app:listings');
	});

	/** Whether this history entry is the open sidebar's, which has the server in its address. */
	const inSheet = $derived(page.state.dialogs?.includes(SERVER_PARAM) ?? false);

	// Closing a dialog goes back over its history entry, within the same search. The
	// sidebar's can also be left for another search, by Forward.
	let leftDialog = false;
	beforeNavigate(() => {
		leftDialog = Boolean(page.state.dialogs?.length) && !inSheet;
	});

	// The address is the search. A link to this page with another filter, such as
	// "Same configuration" in the sheet, replaces the current one and keeps the
	// order; a link without one starts over, and Back restores what was there.
	// The page's own address updates (shallow goto) and the minute's refresh are
	// not navigations.
	afterNavigate(({ type, shallow, to }) => {
		if ((shallow && type === 'goto') || type === 'enter' || !to) return;
		const back = type === 'popstate';
		if (back && leftDialog) return;
		const params = to.url.searchParams;
		// A link says how many servers it shows; a price limit left from before would hide some.
		if (!back && maxPrice && !params.get('max')) toast('Max price cleared, to show all matches.');
		follow(params, back);
		if (!inSheet) sheetOpen = false;
	});

	/** Takes the search from an address. A link with a filter keeps the order and the view. */
	function follow(params: Pick<URLSearchParams, 'get'>, back: boolean) {
		const encoded = params.get('filter');
		const linked = encoded ? decodeFilterString(encoded) : null;
		filter = linked ?? createDefaultFilter();
		dealsOnly = params.get('deals') === '1';
		if (back || !linked) {
			sort = sortIn(params);
			grouped = params.get('group') === '1';
			view = viewIn(params);
		}
		maxPrice = params.get('max') ?? '';
		settled = inAddress().search;
	}

	const limit = $derived(parsePrice(maxPrice, prefs.currency));

	/** The address bar's URL: a shallow navigation leaves `page.url` as it was and records the new one in `page.shallow`. */
	const address = $derived(page.shallow?.url ?? page.url);

	/** The address with the current search in it. */
	function inAddress(): URL {
		const current = $state.snapshot(filter) as ServerFilter;
		const url = new URL(address.href);
		const set = (key: string, value: string | null) =>
			value === null ? url.searchParams.delete(key) : url.searchParams.set(key, value);
		const encoded = url.searchParams.get('filter');
		if (sameFilter(current, defaultFilter)) set('filter', null);
		// A link's filter can be written another way and mean the same.
		else if (!encoded || !sameFilter(current, decodeFilterString(encoded) ?? defaultFilter))
			set('filter', encodeFilter(current));
		set('sort', sort === 'price' ? null : sort);
		set('group', grouped ? '1' : null);
		set('view', view === 'history' ? view : null);
		set('deals', dealsOnly ? '1' : null);
		set('max', limit === null ? null : String(limit));
		return url;
	}

	/** The search this history entry stands for; one that differs is a new step for Back. */
	let settled = untrack(() => inAddress().search);

	// Keep the address in step, so a reload or a shared link shows the same view, and
	// Back undoes the last change. Changes in the phone's filter sheet are one step,
	// taken when it closes: Back out of it lands on the address from before it.
	$effect(() => {
		const url = inAddress();
		if (!ready) return;
		const timer = setTimeout(() => {
			const inDialog = Boolean(page.state.dialogs?.length);
			const replace = inDialog || url.search === settled;
			if (!inDialog) settled = url.search;
			// The open sidebar's entry has to survive a reload still.
			if (url.search !== address.search)
				goto(url, { shallow: true, replace, state: page.state, persistState: inSheet });
		}, 300);
		return () => clearTimeout(timer);
	});

	// Back to the search the page was opened with is no navigation to the router, only
	// another address, so afterNavigate does not hear of it.
	let before = untrack(() => ({ search: address.search, inDialog: false }));
	$effect(() => {
		const now = {
			search: address.search,
			inDialog: Boolean(page.state.dialogs?.length)
		};
		untrack(() => {
			if (now.search !== before.search && !before.inDialog && !navigating.to)
				follow(address.searchParams, true);
			before = now;
		});
	});

	const priceTerms = $derived(`${prefs.vatLabel}${prefs.includeIpv4 ? ', with IPv4' : ''}`);

	function display(eur: number) {
		return prefs.currency === 'USD' ? eur * USD_PER_EUR : eur;
	}

	const currencySign = $derived(prefs.currency === 'USD' ? '$' : '€');
	/** Typed, but not a price: it limits nothing, and the field says so. */
	const unreadable = $derived(
		limit === null && maxPrice.trim() !== '' && maxPrice.trim() !== currencySign
	);
	const underLimit = (l: Listing, max: number | null) =>
		max === null || display(monthlyPrice(l, prefs.view)) <= max;
	const verdict = (l: Listing) =>
		contexts ? priceVerdict(l, contexts[configKey(l)], prefs.view) : null;
	const isDeal = (l: Listing) => verdict(l)?.tone === 'good';
	const fitting = $derived(
		data.listings.filter((l) => matchesFilter(filter, l) && underLimit(l, limit))
	);
	const deals = $derived(fitting.filter(isDeal));
	/** Whether any server here has a usual price to compare with. */
	const comparable = $derived(fitting.some((l) => verdict(l)));
	/** Everything that fits while the comparison loads, so a link to the deals does not open on "none". */
	const matching = $derived(dealsOnly && contexts ? deals : fitting);

	/**
	 * Each part of the search, with how many more servers its removal would show.
	 * The price history follows the filter alone, so its view leaves out the rest.
	 */
	const chips: Chip[] = $derived.by(() => {
		const base = $state.snapshot(filter) as ServerFilter;
		const count = (f: ServerFilter, max: number | null) =>
			data.listings.filter(
				(l) => matchesFilter(f, l) && underLimit(l, max) && (!dealsOnly || isDeal(l))
			).length;
		const out: Chip[] = filterParts(base).map((part) => {
			const without = structuredClone(base);
			part.clear(without);
			return {
				label: part.label,
				gain: count(without, limit) - matching.length,
				clear: () => part.clear(filter)
			};
		});
		if (view === 'history') return out;
		if (dealsOnly) {
			out.push({
				label: 'Below usual price',
				gain: fitting.length - matching.length,
				clear: () => (dealsOnly = false)
			});
		}
		if (limit !== null) {
			const decimals = Number.isInteger(limit) ? 0 : 2;
			out.push({
				label: `≤ ${currencySign}${limit.toLocaleString('en-US', { minimumFractionDigits: decimals })} a month`,
				name: 'the max price',
				gain: count(base, null) - matching.length,
				clear: () => (maxPrice = '')
			});
		}
		return out;
	});
	/** The parts whose removal would bring servers back, most first. */
	const ways = $derived(
		chips
			.filter((c) => c.gain > 0)
			.toSorted((a, b) => b.gain - a.gain)
			.slice(0, 3)
	);
	const sorted = $derived(sortListings(matching, sort, prefs.view, verdict));
	const groups: ListingGroup[] = $derived(
		grouped ? groupListings(sorted) : sorted.map((l) => ({ key: String(l.id), listings: [l] }))
	);

	const prices = $derived(matching.map((l) => monthlyPrice(l, prefs.view)).sort((a, b) => a - b));
	const median = $derived(
		prices.length === 0
			? null
			: prices.length % 2
				? prices[prices.length >> 1]
				: (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2
	);
	/** Cloud types that would do, once the search says what size it needs or finds nothing. */
	const cloudMatch = $derived(
		statesSize(filter) || fitting.length === 0
			? closestCloud(
					data.cloud,
					cloudNeed(filter),
					prefs.view,
					(price) => limit === null || display(monthlyPrice(price, prefs.view)) <= limit
				)
			: null
	);
	/** The list has nothing to show, so the cloud types go under that message instead of beside it. */
	const emptyList = $derived(view === 'list' && matching.length === 0);
	const isDefault = $derived(
		sameFilter(filter, defaultFilter) && maxPrice.trim() === '' && !dealsOnly
	);

	function reset() {
		filter = createDefaultFilter();
		maxPrice = '';
		dealsOnly = false;
	}

	/** The count line over the results: where focus and scrolling land after a change. */
	let resultsTop: HTMLElement | undefined = $state();

	async function clearAll() {
		reset();
		await tick();
		resultsTop?.focus();
	}

	/** Closes the phone filter sheet and shows the top of the results, chips first. */
	async function showResults() {
		filtersOpen = false;
		await tick();
		resultsTop?.scrollIntoView({ block: 'start' });
	}

	function open(group: ListingGroup) {
		selected = group.listings;
		sheetOpen = true;
	}

	/** The button goes away with the click, so focus moves to the count. */
	async function showDeals() {
		dealsOnly = true;
		await tick();
		resultsTop?.focus();
	}

	/** An alert watches the whole filter, so its price starts from the cheapest of that, not of the deals. */
	function alertForSearch() {
		const lowest = Math.min(...fitting.map((l) => monthlyPrice(l, prefs.view)));
		createAlert(
			$state.snapshot(filter) as ServerFilter,
			fitting.length ? Math.floor(display(lowest)) : null
		);
	}

	function createAlert(target: ServerFilter, price: number | null, server: number | null = null) {
		alertFilter = target;
		alertServer = server;
		alertPrice = price;
		sheetOpen = false;
		alertOpen = true;
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(window.location.href);
			toast('Link copied. It opens this search with the same filter.', 'success');
		} catch {
			toast('Could not copy. Copy the address from the address bar instead.', 'warn');
		}
	}
</script>

<Seo
	title="Hetzner Auction Server Search & Price History"
	description="Filter live Hetzner auction and standard servers by CPU, memory, storage and location. See the price history for any filter and get an alert when a matching server gets cheap."
	path="/analyze"
	jsonLd={{
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: [
			{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://radar.iodev.org/' },
			{
				'@type': 'ListItem',
				position: 2,
				name: 'Server Search',
				item: 'https://radar.iodev.org/analyze'
			}
		]
	}}
/>

{#snippet filterHeader()}
	<div class="flex items-center justify-between gap-2">
		<h2 class="panel-title">Filter</h2>
		{#if !isDefault}
			<Button variant="ghost" size="sm" onclick={reset}>
				<RotateCcw class="size-3.5" /> Reset
			</Button>
		{/if}
	</div>
{/snippet}

{#snippet status()}
	<LiveStatus at={data.generatedAt} state={data.state} count={data.listings.length} />
	<span class="max-sm:hidden">Auction and standard servers</span>
{/snippet}

{#snippet figures()}
	<Readout
		label="Matching"
		value={matching.length.toLocaleString('en-US')}
		note="of {data.listings.length.toLocaleString('en-US')} listed"
	/>
	<Readout
		label="Lowest"
		value={prices.length ? prefs.price(prices[0], true) : '—'}
		note="per month, {prefs.vatLabel}"
		tone="signal"
	/>
	<Readout
		label="Median"
		value={median === null ? '—' : prefs.price(median, true)}
		note="per month"
	/>
{/snippet}

<ConsoleHeader
	title="Find your next Hetzner server"
	lede="Every server in Hetzner’s auction and standard range, filtered your way, with the price history behind each search."
	{status}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if data.listings.length === 0}
		<EmptyState title="Listings are unavailable right now" icon={CloudOff}>
			We could not load the current listings. They refresh every minute, so please try again
			shortly.
		</EmptyState>
	{:else}
		<div class="mt-6 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8">
			<!-- Stays in view with a scroll area of its own; the padding keeps focus rings and the scrollbar clear. -->
			<aside
				class="sticky top-14 -mx-3 -mt-3 hidden max-h-[calc(100dvh-3.5rem)] scroll-pt-16 self-start overflow-y-auto px-3 pb-6 lg:block"
				aria-label="Filter"
			>
				<!-- Stays while the filter scrolls under it, so Reset is always at hand. -->
				<!-- The gutter too, so a focus ring scrolled under it does not show beside it; scroll-pt-16 keeps focus clear of it. -->
				<div class="sticky top-0 z-20 -mx-3 bg-bg px-3 pt-4">
					<div class="border-b border-line-strong pb-2">{@render filterHeader()}</div>
				</div>
				<FilterPanel bind:filter listings={data.listings} />
				<!-- Last, so a block that comes and goes with the filter never moves its controls. -->
				{#if cloudMatch && !emptyList}<CloudMatches match={cloudMatch} class="mt-6" />{/if}
			</aside>

			<div class="min-w-0">
				<ReadoutBar label="Matching servers" class="mb-6">{@render figures()}</ReadoutBar>
				<Tabs
					label="Show"
					bind:value={view}
					tabs={[
						{ value: 'list', label: 'Available now', count: matching.length },
						{ value: 'history', label: 'Price history' }
					]}
				/>

				<div role="tabpanel" aria-label={view === 'list' ? 'Available now' : 'Price history'}>
					<div
						class="sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-1.5 border-b border-line bg-bg/95 px-4 py-3 backdrop-blur sm:top-14 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
					>
						<Button size="sm" class="lg:hidden" onclick={() => (filtersOpen = true)}>
							<SlidersHorizontal class="size-4 max-[380px]:hidden" /> Filter
							{#if chips.length}<span
									class="figure rounded-full bg-signal px-1.5 text-[0.6875rem] leading-4 text-signal-ink"
								>
									<span class="sr-only">(</span>{chips.length}<span class="sr-only"> active)</span>
								</span>{/if}
						</Button>
						{#if view === 'list'}
							<Select
								size="sm"
								aria-label="Sort by"
								bind:value={sort}
								options={SORT_OPTIONS}
								class="w-44 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1 [&>select]:text-ellipsis"
							/>
							<!-- On phones these and Share live in the filter sheet, so the sort label fits one row. -->
							<div class="contents max-sm:hidden">{@render viewControls('bar')}</div>
						{:else if historyRanges.length > 1}
							<Segmented
								label="Price history range"
								size="sm"
								bind:value={historyRange}
								options={historyRanges.map((r) => ({ value: r, label: HISTORY_RANGE_LABELS[r] }))}
							/>
						{/if}
						<div class="ml-auto flex gap-2">
							<Button
								size="sm"
								variant="ghost"
								class="max-sm:hidden"
								onclick={copyLink}
								aria-label="Copy link to this search"
							>
								<Link class="size-4" />Share
							</Button>
							<Button size="sm" variant="primary" onclick={alertForSearch}>
								<Bell class="size-4 max-[380px]:hidden" /> Alert me
							</Button>
						</div>
					</div>

					{#if chips.length}
						<div class="mt-3">
							<ActiveFilters {chips} onclearall={clearAll} onempty={() => resultsTop?.focus()} />
						</div>
					{:else if view === 'list'}
						<div class="mt-1 max-lg:mt-3">
							<StarterSetups listings={data.listings} onpick={(next) => (filter = next)} />
						</div>
					{/if}

					<div
						class="mt-3 mb-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-label"
					>
						<p
							bind:this={resultsTop}
							tabindex="-1"
							class="scroll-mt-48 text-ink-3 outline-none lg:scroll-mt-32"
							aria-live="polite"
						>
							{#if view === 'list'}
								<span class="figure">{matching.length.toLocaleString('en-US')}</span>
								{matching.length === 1 ? 'server' : 'servers'}{grouped
									? ` in ${groups.length} ${groups.length === 1 ? 'configuration' : 'configurations'}`
									: ''} · prices per month, {priceTerms}
							{:else}
								Price per month of every server matching the filter{dealsOnly || limit !== null
									? ', whatever its price'
									: ''}{historyRanges.length > 1 ? '' : ', last 90 days'} · {priceTerms}
							{/if}
						</p>
						{#if view === 'list' && !dealsOnly}
							<!-- A line of its own until it fits beside the count, held while the comparison loads, so the list does not move. -->
							<p class="flex min-h-5 flex-wrap items-center gap-x-1.5 text-ink-2 max-xl:w-full">
								{#if contexts === null}
									<span aria-hidden="true">&nbsp;</span>
								{:else if deals.length}
									<span class="font-medium text-good">
										<span class="figure">{deals.length}</span>
										{deals.length === 1
											? 'is below its usual price'
											: 'are below their usual price'}
									</span>
									<Hint
										text="Usual is what the same machine costs on a typical day: its cheapest price each day, over the last 90 days."
									/>
									<button type="button" class="link" onclick={showDeals}>
										Show only {deals.length === 1 ? 'this one' : 'these'}
									</button>
								{:else if comparable}
									None is below its usual price now.
									<button type="button" class="link" onclick={alertForSearch}>
										Get an alert
									</button>
								{:else if sort === 'low' || sort === 'low-desc'}
									No 90-day low to compare with, so these are by price.
								{/if}
							</p>
						{/if}
					</div>

					{#if view === 'history'}
						<PriceHistory {filter} range={historyRange} onranges={(r) => (historyRanges = r)} />
					{:else if matching.length === 0}
						<EmptyState title="No servers match this filter" icon={SearchX}>
							{#if dealsOnly && fitting.length && !comparable}
								These servers have no usual price to compare with, so none can be below it.
							{:else if ways.length}
								Drop one part of it to see servers again. Or create an alert, and we’ll tell you
								once a matching server shows up.
							{:else}
								Widen a range or pick more locations or CPUs. You can also create an alert, and
								we’ll tell you once a matching server shows up.
							{/if}
							{#snippet actions()}
								{#each ways as way (way.label)}
									<Button onclick={way.clear}>
										Without {way.name ?? `“${way.label}”`}: {way.gain}
										{way.gain === 1 ? 'server' : 'servers'}
									</Button>
								{/each}
								<Button variant="ghost" onclick={reset}>
									<RotateCcw class="size-4" /> Reset filter
								</Button>
							{/snippet}
						</EmptyState>
						{#if cloudMatch}<CloudMatches match={cloudMatch} class="mx-auto mt-8 max-w-md" />{/if}
					{:else}
						<!-- Under the count, so "Show servers" in the phone's filter sheet still lands on the chips. -->
						{#if cloudMatch}<CloudMatches match={cloudMatch} class="mt-4 mb-6 lg:hidden" />{/if}
						<ListingTable {groups} onselect={open} {contexts} {sort} onsort={(by) => (sort = by)} />
					{/if}
				</div>
			</div>
		</div>
	{/if}
</div>

{#snippet viewControls(place: string)}
	<Input
		bind:value={maxPrice}
		inputmode="decimal"
		placeholder="Max price"
		aria-label="Maximum monthly price"
		suffix={currencySign}
		size="sm"
		class="w-32"
		invalid={unreadable}
		aria-describedby={unreadable ? `max-price-error-${place}` : undefined}
	/>
	<Switch bind:checked={grouped} label="Group identical" class="ml-1" />
	{#if unreadable}
		<p id="max-price-error-{place}" role="alert" class="order-last w-full text-label text-danger">
			That is not a price in {currencySign}, so it limits nothing. Write it like 50 or 49.50.
		</p>
	{/if}
{/snippet}

<Dialog bind:open={filtersOpen} variant="sheet" title="Filter">
	{#if view === 'list'}
		<div class="mb-4 flex flex-wrap items-center gap-3 border-b border-line pb-4 sm:hidden">
			{@render viewControls('sheet')}
		</div>
	{/if}
	<!-- Share sits here on phones; in the bar from sm. -->
	<div class="-mt-2 mb-1 flex items-center {isDefault ? 'sm:hidden' : ''}">
		<Button size="sm" variant="ghost" class="sm:hidden" onclick={copyLink}>
			<Link class="size-4" /> Copy link
		</Button>
		{#if !isDefault}
			<Button variant="ghost" size="sm" class="ml-auto" onclick={reset}>
				<RotateCcw class="size-3.5" /> Reset
			</Button>
		{/if}
	</div>
	<FilterPanel bind:filter listings={data.listings} />
	{#snippet footer()}
		<Button variant="primary" class="w-full" onclick={showResults}>
			{#if view === 'history'}
				Show price history
			{:else}
				Show {matching.length.toLocaleString('en-US')}
				{matching.length === 1 ? 'server' : 'servers'}
			{/if}
		</Button>
	{/snippet}
</Dialog>

<ListingSheet
	bind:open={sheetOpen}
	listings={selected}
	{contexts}
	onalert={(target, eur, server) => createAlert(target, Math.floor(display(eur)), server)}
/>

<AlertDialog
	bind:open={alertOpen}
	filter={alertFilter}
	server={alertServer}
	suggestedPrice={alertPrice}
	signedIn={data.signedIn}
	channels={data.channels}
/>
