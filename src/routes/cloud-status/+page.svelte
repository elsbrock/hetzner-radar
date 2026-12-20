<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		monthlyPrice,
		type AvailabilityDataPoint,
		type CloudPrice,
		type CloudStatusData
	} from '@server-radar/core';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import Bell from '@lucide/svelte/icons/bell';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Search from '@lucide/svelte/icons/search';
	import Seo from '#lib/components/shell/Seo.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import CloudAlertDialog from '#lib/components/alerts/CloudAlertDialog.svelte';
	import CloudOrAuction from '#lib/components/cloud/CloudOrAuction.svelte';
	import StockRecord from '#lib/components/cloud/StockRecord.svelte';
	import { stockSummary, type StockSummary } from '#lib/cloud-stock.ts';
	import Heatmap from '#lib/charts/Heatmap.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Readout from '#lib/ui/Readout.svelte';
	import ReadoutBar from '#lib/ui/ReadoutBar.svelte';
	import Switch from '#lib/ui/Switch.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import IconButton from '#lib/ui/IconButton.svelte';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { formatDate, relativeTime } from '#lib/format.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { refreshEvery } from '#lib/live.ts';
	import { scrollFade } from '#lib/ui/scroll-fade.ts';
	import { compareByMemory } from '#lib/cloud-compare.ts';
	import { SUPPORTED_VS_AVAILABLE_NOTE } from '#lib/cloud-insights.ts';
	import {
		HISTORY_RANGES,
		cellStatus,
		consoleCreateUrl,
		historyRows,
		knownScope,
		lastSeenAt,
		lowestPrice,
		parseScope,
		priceAt,
		readView,
		scopeLabel,
		serialiseScope,
		statusState,
		summarise,
		typeSpecs,
		visibleGroups,
		writeView,
		type CloudView,
		type HistScope,
		type HistoryRange,
		type HistoryRow
	} from '#lib/cloud.ts';

	let { data } = $props();

	/** Analytics Engine keeps about three months. */
	const RETENTION_MS = 90 * 86_400_000;

	let view: CloudView = $state(readView(new URLSearchParams(page.url.search)));
	let scope: HistScope | null = $state(parseScope(page.url.searchParams.get('hist')));
	let historyOpen = $state(page.url.searchParams.has('hist'));
	let range: HistoryRange = $state('7d');
	/** Windows back from now. */
	let offset = $state(0);
	let alertOpen = $state(false);

	/** The router can rewrite the URL only once it has started. */
	let mounted = $state(false);

	/** The address bar's URL: a shallow navigation leaves `page.url` as it was and records the new one in `page.shallow`. */
	const address = $derived(page.shallow?.url ?? page.url);

	// Keep the view and the open history in the URL, so either can be shared.
	$effect(() => {
		if (!mounted) return;
		const url = new URL(address.href);
		writeView(url.searchParams, view);
		if (scope && historyOpen) url.searchParams.set('hist', serialiseScope(scope));
		else url.searchParams.delete('hist');
		if (url.search !== address.search)
			goto(url, { shallow: true, replace: true, state: page.state });
	});

	// Fires after the first load too, once the router is ready.
	afterNavigate(({ shallow, type }) => {
		if (shallow && type === 'goto') return;
		mounted = true;
	});

	onMount(() => refreshEvery('app:cloud-status'));

	const status = $derived(data.status);

	$effect(() => {
		if (status && scope && !knownScope(status, scope)) {
			scope = null;
			historyOpen = false;
		}
	});
	const groups = $derived(status ? visibleGroups(status, view) : []);
	const shownTypes = $derived(groups.reduce((n, g) => n + g.types.length, 0));

	const summary = $derived(status ? summarise(status) : null);

	function openHistory(next: HistScope) {
		scope = next;
		offset = 0;
		historyOpen = true;
	}

	function selected(locationId: number | null, typeId: number | null): boolean {
		if (!scope || !historyOpen) return false;
		if (scope.kind === 'pair')
			return scope.locationId === locationId && scope.serverTypeId === typeId;
		if (scope.kind === 'location') return locationId !== null && scope.locationId === locationId;
		return typeId !== null && scope.serverTypeId === typeId;
	}

	function cellTitle(s: CloudStatusData, locationId: number, typeId: number, city: string): string {
		const state = cellStatus(s, locationId, typeId);
		if (state === 'unsupported') return `Not offered in ${city}`;
		const price = priceAt(s, locationId, typeId);
		const cost = price ? ` · ${priceText(price)} a month` : '';
		if (state === 'available') return `In stock in ${city}${cost}`;
		const seen = lastSeenAt(s, locationId, typeId);
		return `Out of stock in ${city}${seen ? ` · last in stock ${relativeTime(seen)}` : ''}${cost}`;
	}

	/** A price in the visitor's price view; from three digits on without cents, to fit a cell. */
	function priceText(price: CloudPrice): string {
		const amount = monthlyPrice(price, prefs.view);
		return prefs.price(amount, amount >= 100);
	}

	const hasPrices = $derived(Object.keys(status?.prices ?? {}).length > 0);
	const comparison = $derived(status ? compareByMemory(status, data.auctions, prefs.view) : []);
	const priceNote = $derived(
		`per month, ${prefs.vatLabel}${prefs.includeIpv4 ? ', with IPv4' : ''}`
	);

	/** "3h", "2d": the age of the last sighting, short enough for a cell. */
	function shortAge(at: string): string {
		const minutes = Math.max(0, (Date.now() - Date.parse(at)) / 60_000);
		if (minutes < 60) return `${Math.round(minutes)}m`;
		if (minutes < 48 * 60) return `${Math.round(minutes / 60)}h`;
		return `${Math.round(minutes / 1440)}d`;
	}

	/* ------------------------------------------------------------ history */

	const windowMs = $derived(HISTORY_RANGES[range]);
	const maxOffset = $derived(Math.max(0, Math.floor(RETENTION_MS / windowMs) - 1));
	const windowEnd = $derived(Date.now() - offset * windowMs);
	const windowStart = $derived(windowEnd - windowMs);

	let history: { rows: HistoryRow[]; columns: string[]; ticks: (string | null)[] } | null =
		$state(null);
	let historyError: string | null = $state(null);
	let historyLoading = $state(false);

	$effect(() => {
		if (!historyOpen || !scope || !status) return;
		const current = scope;
		const s = status;
		const start = windowStart;
		const end = windowEnd;
		const query: Record<string, string> = {
			startDate: new Date(start).toISOString(),
			endDate: new Date(end).toISOString()
		};
		if (current.kind !== 'serverType') query.locationId = String(current.locationId);
		if (current.kind !== 'location') query.serverTypeId = String(current.serverTypeId);
		const params = new URLSearchParams(query);

		const controller = new AbortController();
		historyLoading = true;
		historyError = null;
		fetch(`/api/cloud-status/history?${params}`, { signal: controller.signal })
			.then(async (r) => {
				const body = await r.json();
				if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
				return body.data as AvailabilityDataPoint[];
			})
			.then((points) => {
				const built = historyRows({ status: s, scope: current, points, start, end });
				const span = end - start;
				history = {
					rows: built.rows,
					columns: built.bucketStarts.map((t, i) =>
						bucketLabel(t, built.bucketStarts[i + 1] ?? end, span)
					),
					ticks: tickLabels(built.bucketStarts, span)
				};
			})
			.catch((e: unknown) => {
				if (controller.signal.aborted) return;
				historyError = e instanceof Error ? e.message : 'Could not load the history.';
				history = null;
			})
			.finally(() => {
				if (!controller.signal.aborted) historyLoading = false;
			});
		return () => controller.abort();
	});

	/* ------------------------------------------------- one pair's last 30 days */

	const STOCK_WINDOW_MS = 30 * 86_400_000;
	/** The summary barely moves; a pair opened again within this is not fetched again. */
	const STOCK_KEEP_MS = 10 * 60_000;
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a cache: nothing renders from it
	const stockCache = new Map<string, { at: number; summary: Promise<StockSummary | null> }>();
	/** `failed` when the history could not be read; a null summary when nothing is known. */
	let stock = $state<{ key: string; summary: StockSummary | null; failed?: boolean } | null>(null);

	// Its own window, whatever the heatmap shows, so the figures stay put while it pages.
	$effect(() => {
		if (!historyOpen || scope?.kind !== 'pair') return;
		const { serverTypeId, locationId } = scope;
		const key = `${serverTypeId}:${locationId}`;
		let entry = stockCache.get(key);
		if (!entry || Date.now() - entry.at > STOCK_KEEP_MS) {
			const end = Date.now();
			const start = end - STOCK_WINDOW_MS;
			const params = new URLSearchParams({
				startDate: new Date(start).toISOString(),
				endDate: new Date(end).toISOString(),
				serverTypeId: String(serverTypeId),
				locationId: String(locationId)
			});
			const summary = fetch(`/api/cloud-status/history?${params}`).then(async (r) => {
				const body = await r.json();
				if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
				// Nothing recorded means no change in that time: the matrix says which state it held.
				const now = status ? cellStatus(status, locationId, serverTypeId) : null;
				const current = now === 'available' ? true : now === 'supported' ? false : null;
				return stockSummary(body.data as AvailabilityDataPoint[], start, end, current);
			});
			const created = { at: end, summary };
			stockCache.set(key, created);
			summary.catch(() => stockCache.get(key) === created && stockCache.delete(key));
			entry = created;
		}
		let current = true;
		entry.summary.then(
			(summary) => current && (stock = { key, summary }),
			() => current && (stock = { key, summary: null, failed: true })
		);
		return () => {
			current = false;
		};
	});
	/** Undefined while it loads. */
	const stockShown = $derived(
		scope?.kind === 'pair' && stock?.key === `${scope.serverTypeId}:${scope.locationId}`
			? stock
			: undefined
	);

	const timeOf = (t: number) => formatDate(t, { hour: '2-digit', minute: '2-digit' });
	const dayOf = (t: number) => formatDate(t, { weekday: 'short', day: 'numeric', month: 'short' });

	/** A bucket's whole span, for the tooltip and table: "Mon 1 Dec, 14:00–16:00". */
	function bucketLabel(from: number, to: number, span: number): string {
		if (span > HISTORY_RANGES['7d']) return dayOf(from);
		return `${dayOf(from)}, ${timeOf(from)}–${timeOf(to)}`;
	}

	/**
	 * Ticks on the first bucket after a boundary of the reader's clock: every
	 * four hours over a day, each midnight over a week, every fifth over a month.
	 * The first bucket is labelled with the period it falls in, as the heatmap's
	 * table starts a period at each tick.
	 */
	function tickLabels(starts: number[], span: number): (string | null)[] {
		const hours = span <= HISTORY_RANGES['24h'] ? 4 : 24;
		const every = span > HISTORY_RANGES['7d'] ? 5 : 1;
		const step = hours * 3_600_000;
		const local = (t: number) => t - new Date(t).getTimezoneOffset() * 60_000;
		let crossed = 0;
		return starts.map((t, i) => {
			if (i > 0 && Math.floor(local(t) / step) === Math.floor(local(starts[i - 1]) / step)) {
				return null;
			}
			if (i > 0) {
				crossed += 1;
				if ((crossed - 1) % every !== 0) return null;
			}
			const boundary = t - (local(t) % step);
			if (hours < 24) return timeOf(boundary);
			return formatDate(
				boundary,
				span > HISTORY_RANGES['7d'] ? { day: 'numeric', month: 'short' } : { weekday: 'short' }
			);
		});
	}

	const windowLabel = $derived.by(() => {
		const fmt = (t: number) =>
			formatDate(t, {
				day: 'numeric',
				month: 'short',
				...(range === '30d' ? {} : { hour: '2-digit', minute: '2-digit' })
			});
		return `${fmt(windowStart)} – ${offset === 0 ? 'now' : fmt(windowEnd)}`;
	});

	const historyHint = $derived(
		!scope
			? ''
			: scope.kind === 'location'
				? 'One row per server type offered here.'
				: scope.kind === 'serverType'
					? 'One row per location offering this type.'
					: 'Shaded by how much of each interval it was in stock.'
	);

	/** What the open history's type costs, there or at its cheapest. */
	const scopePrice = $derived.by(() => {
		if (!status || !scope || scope.kind === 'location') return null;
		const price =
			scope.kind === 'pair'
				? priceAt(status, scope.locationId, scope.serverTypeId)
				: lowestPrice(status, scope.serverTypeId);
		return price && `${scope.kind === 'pair' ? '' : 'From '}${priceText(price)}`;
	});

	const pairLink = $derived.by(() => {
		if (!status || scope?.kind !== 'pair') return null;
		const { serverTypeId, locationId } = scope;
		if (cellStatus(status, locationId, serverTypeId) !== 'available') return null;
		const type = status.serverTypes.find((t) => t.id === serverTypeId);
		const location = status.locations.find((l) => l.id === locationId);
		return type && location ? consoleCreateUrl(type.name, location.name) : null;
	});

	const alertInitial = $derived(
		scope && historyOpen
			? {
					serverTypeIds: scope.kind === 'location' ? [] : [scope.serverTypeId],
					locationIds: scope.kind === 'serverType' ? [] : [scope.locationId]
				}
			: null
	);

	/* ---------------------------------------------------------------- SEO */

	const description =
		'Live Hetzner Cloud server availability in every location. See which Cost-Optimized (CX, CAX), CPX and CCX types are in stock right now, plus 30-day patterns.';
	const jsonLd = [
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://radar.iodev.org/' },
				{
					'@type': 'ListItem',
					position: 2,
					name: 'Cloud Status',
					item: 'https://radar.iodev.org/cloud-status'
				}
			]
		},
		{
			'@context': 'https://schema.org',
			'@type': 'Dataset',
			name: 'Hetzner Cloud Server Availability',
			description:
				'Live availability of Hetzner Cloud server types across every Hetzner Cloud location, polled from the public Hetzner Cloud API once per minute. Tracks which server types are offered per location, which are currently in stock, and how availability changed over the past 24 hours, 7 days and 30 days.',
			url: 'https://radar.iodev.org/cloud-status',
			isAccessibleForFree: true,
			keywords: [
				'Hetzner Cloud',
				'cloud server availability',
				'cloud server stock',
				'Hetzner availability'
			],
			creator: { '@type': 'Person', name: 'Simon Elsbrock', url: 'https://radar.iodev.org/about' },
			temporalCoverage: 'P30D',
			variableMeasured: [
				{
					'@type': 'PropertyValue',
					name: 'Availability',
					description: 'Whether a server type is in stock at a location now.'
				},
				{
					'@type': 'PropertyValue',
					name: 'Support',
					description: 'Whether a server type is offered at a location at all.'
				},
				{
					'@type': 'PropertyValue',
					name: 'Last seen available',
					description: 'When a server type was last in stock at a location.'
				},
				{
					'@type': 'PropertyValue',
					name: 'Availability pattern over time',
					description: 'Share of each interval a type was in stock, over 24h, 7d or 30d windows.'
				}
			]
		}
	];
</script>

<Seo
	title="Hetzner Cloud Availability & Stock Tracker"
	{description}
	path="/cloud-status"
	{jsonLd}
/>

{#snippet liveStatus()}
	{#if status}
		<LiveStatus at={status.lastUpdated} state={statusState(status.lastUpdated)} />
		<span class="max-sm:hidden">Hetzner Cloud stock</span>
	{/if}
{/snippet}

{#snippet figures()}
	{#if status && summary}
		<Readout
			label="In stock now"
			value={summary.inStock}
			note="of {summary.pairs} type × location pairs"
			tone="signal"
		/>
		<Readout
			label="Types in stock"
			value={summary.typesInStock}
			note="of {summary.types}, somewhere"
		/>
		<Readout
			label="Sold out everywhere"
			value={summary.soldOut}
			note={summary.soldOut === 1 ? 'server type' : 'server types'}
			tone={summary.soldOut > 0 ? 'warn' : 'ink'}
		/>
		<Readout label="Locations" value={status.locations.length} note="checked every minute" />
	{/if}
{/snippet}

{#snippet actions()}
	{#if status}
		{#if data.signedIn}
			<Button variant="primary" onclick={() => (alertOpen = true)}>
				<Bell class="size-4" aria-hidden="true" /> Create cloud alert
			</Button>
		{:else}
			<Button
				variant="primary"
				href="/auth/login?destination={encodeURIComponent('/cloud-status')}"
			>
				<Bell class="size-4" aria-hidden="true" /> Create cloud alert
			</Button>
		{/if}
	{/if}
{/snippet}

<ConsoleHeader
	title="Cloud availability"
	lede="Hetzner's reported stock for every Cloud server type in every location, from Cost-Optimized (CX and CAX) to dedicated CCX, checked once a minute. Pick a type, a location or a cell for its history, or get an alert the minute a sold-out type is back."
	status={liveStatus}
	{actions}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if status && summary}
		<ReadoutBar label="Right now" class="mt-6">{@render figures()}</ReadoutBar>
	{/if}
	{#if !status || !summary}
		<EmptyState title="Cloud availability is unavailable right now." class="mt-8">
			The status service did not answer. This page retries every minute.
		</EmptyState>
	{:else}
		{#if data.insights.length}
			<ul
				class="mt-8 grid gap-x-10 gap-y-3 border-t border-line pt-4 text-sm text-ink-2 md:grid-cols-3"
				aria-label="Right now"
			>
				{#each data.insights as insight (insight)}
					<li>{insight}</li>
				{/each}
			</ul>
		{/if}

		<div class="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3">
			<Switch bind:checked={view.inStock} label="In stock only" />
			<Segmented
				bind:value={view.arch}
				label="Architecture"
				size="sm"
				options={[
					{ value: 'all', label: 'All' },
					{ value: 'x86', label: 'x86' },
					{ value: 'arm', label: 'Arm' }
				]}
			/>
			<Segmented
				bind:value={view.cpu}
				label="vCPU"
				size="sm"
				options={[
					{ value: 'all', label: 'All' },
					{ value: 'shared', label: 'Shared' },
					{ value: 'dedicated', label: 'Dedicated' }
				]}
			/>
			<label class="relative w-full sm:ml-auto sm:w-56">
				<span class="sr-only">Search server types</span>
				<Search
					class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3"
					aria-hidden="true"
				/>
				<Input
					bind:value={view.search}
					placeholder="Search types, e.g. cax"
					class="pl-9"
					type="search"
				/>
			</label>
		</div>

		{#if shownTypes === 0}
			<EmptyState title="No server type matches." class="mt-6">
				<Button
					size="sm"
					onclick={() => (view = { inStock: false, arch: 'all', cpu: 'all', search: '' })}
				>
					Clear filters
				</Button>
			</EmptyState>
		{:else}
			<div use:scrollFade class="scroll-fade relative mt-4 overflow-x-auto">
				<table class="table-ui matrix">
					<caption class="sr-only">
						Availability of {shownTypes} server types in {status.locations.length} locations
					</caption>
					<thead>
						<tr>
							<th scope="col" class="sticky left-0 z-10 bg-bg">Server type</th>
							{#each status.locations as location (location.id)}
								<th
									scope="col"
									class="text-center {selected(location.id, null) ? 'bg-accent-soft' : ''}"
								>
									<button
										type="button"
										class="w-full cursor-pointer rounded-sm px-1 py-0.5 hover:text-ink max-sm:px-0"
										title="{location.city} · history"
										onclick={() => openHistory({ kind: 'location', locationId: location.id })}
									>
										<span class="hidden font-sans text-xs tracking-normal normal-case lg:inline">
											{location.city}
										</span>
										<span class="lg:ml-1">{location.name}</span>
									</button>
								</th>
							{/each}
							<th scope="col" class="hidden text-right sm:table-cell">In stock</th>
						</tr>
					</thead>
					<tbody>
						{#each groups as group (group.family)}
							<tr class="group-row">
								<th
									scope="colgroup"
									colspan={status.locations.length + 2}
									class="sticky left-0 bg-surface text-ink-2"
								>
									{group.family}
								</th>
							</tr>
							{#each group.types as type (type.id)}
								{@const count = status.locations.filter((l) =>
									status.availability[l.id]?.includes(type.id)
								).length}
								{@const offered = status.locations.filter((l) =>
									status.supported[l.id]?.includes(type.id)
								).length}
								{@const from = lowestPrice(status, type.id)}
								<tr>
									<th
										scope="row"
										class="sticky left-0 z-10 bg-bg font-sans tracking-normal normal-case {selected(
											null,
											type.id
										)
											? 'bg-accent-soft'
											: ''}"
									>
										<button
											type="button"
											class="flex cursor-pointer flex-col items-start text-left"
											title="{type.name.toUpperCase()} · history"
											onclick={() => openHistory({ kind: 'serverType', serverTypeId: type.id })}
										>
											<span
												class="flex items-center gap-1.5 font-mono text-sm font-medium text-ink uppercase"
											>
												{type.name}
												{#if type.deprecated}<Badge tone="warn">Deprecated</Badge>{/if}
											</span>
											<span class="text-xs text-ink-3 xl:flex xl:gap-1">
												{typeSpecs(type)}
												{#if from}
													<span class="max-xl:block">
														<span class="max-xl:hidden">·</span> from
														<span class="figure text-ink-2">{priceText(from)}</span>
													</span>
												{/if}
											</span>
										</button>
									</th>
									{#each status.locations as location (location.id)}
										{@const state = cellStatus(status, location.id, type.id)}
										{@const seen = lastSeenAt(status, location.id, type.id)}
										{@const price = priceAt(status, location.id, type.id)}
										<td
											class="text-center {selected(location.id, type.id) ? 'bg-accent-soft' : ''}"
											data-state={state}
										>
											{#if state === 'unsupported'}
												<span
													class="text-ink-3/60"
													title={cellTitle(status, location.id, type.id, location.city)}
												>
													<span aria-hidden="true">–</span>
													<span class="sr-only">Not offered in {location.city}</span>
												</span>
											{:else}
												<button
													type="button"
													class="cell"
													title="{cellTitle(status, location.id, type.id, location.city)} · history"
													aria-label="{cellTitle(
														status,
														location.id,
														type.id,
														location.city
													)}, show history"
													onclick={() =>
														openHistory({
															kind: 'pair',
															serverTypeId: type.id,
															locationId: location.id
														})}
												>
													<span class="dot" data-state={state} aria-hidden="true"></span>
													{#if state !== 'available'}
														<span class="figure text-[11px] text-ink-3">
															{seen ? shortAge(seen) : 'never'}
														</span>
													{:else if price}
														<!-- Six prices do not fit across a phone; the row says from what price. -->
														<span class="figure text-[11px] text-ink-2 max-sm:hidden">
															{priceText(price)}
														</span>
													{/if}
												</button>
											{/if}
										</td>
									{/each}
									<td class="figure hidden text-right text-ink-2 sm:table-cell">
										{count}/{offered}
									</td>
								</tr>
							{/each}
						{/each}
					</tbody>
				</table>
			</div>
			<p class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-label text-ink-3">
				<span class="flex items-center gap-1.5">
					<span class="dot" data-state="available"></span>
					<span>
						In stock{#if hasPrices}<span class="max-sm:hidden">, with the price there</span>{/if}
					</span>
				</span>
				<span class="flex items-center gap-1.5">
					<span class="dot" data-state="supported"></span> Out of stock, with time since last in stock
				</span>
				<span class="flex items-center gap-1.5">
					<span aria-hidden="true">–</span> Not offered there
				</span>
				{#if hasPrices}<span>Prices {priceNote}</span>{/if}
			</p>
		{/if}

		{#if comparison.length}
			<Panel title="Cloud or auction?" split class="mt-12">
				<p class="mb-4 max-w-prose text-sm text-ink-2">
					The cheapest cloud type in stock against the cheapest dedicated server in Hetzner’s
					auction, by memory. Both in Germany or Finland, x86 only. Prices {priceNote}.
				</p>
				<CloudOrAuction
					rows={comparison}
					oncloud={({ type, location }) =>
						openHistory({ kind: 'pair', serverTypeId: type.id, locationId: location.id })}
				/>
			</Panel>
		{/if}

		<p class="mt-6 max-w-prose text-label text-ink-3">{SUPPORTED_VS_AVAILABLE_NOTE}</p>

		<Dialog
			bind:open={historyOpen}
			variant="sheet"
			title={scope ? `${scopeLabel(status, scope)} · history` : 'History'}
			description={historyHint}
		>
			{#if scopePrice}
				<p class="mb-4 text-sm text-ink-2">
					<span class="figure font-medium text-ink">{scopePrice}</span>
					{priceNote}
				</p>
			{/if}
			{#if scope?.kind === 'pair' && (stockShown === undefined || stockShown.summary || stockShown.failed)}
				<div class="mb-6 border-b border-line pb-5">
					{#if stockShown === undefined}
						<Skeleton class="h-24 w-full" />
					{:else if stockShown.summary}
						<StockRecord summary={stockShown.summary} />
					{:else}
						<p class="text-sm text-ink-3">Could not load the last 30 days.</p>
					{/if}
				</div>
			{/if}
			<div class="flex flex-wrap items-center justify-between gap-3">
				<Segmented
					bind:value={range}
					label="Window"
					size="sm"
					options={[
						{ value: '24h', label: '24h' },
						{ value: '7d', label: '7d' },
						{ value: '30d', label: '30d' }
					]}
					onchange={() => (offset = 0)}
				/>
				<div class="flex items-center gap-1">
					<IconButton
						label="Earlier"
						size="sm"
						disabled={offset >= maxOffset}
						onclick={() => (offset += 1)}
					>
						<ChevronLeft class="size-4" />
					</IconButton>
					<span class="figure min-w-0 text-label text-ink-2">{windowLabel}</span>
					<IconButton label="Later" size="sm" disabled={offset === 0} onclick={() => (offset -= 1)}>
						<ChevronRight class="size-4" />
					</IconButton>
				</div>
			</div>

			<div class="mt-5">
				{#if historyError}
					<Callout tone="danger" title="Could not load the history">{historyError}</Callout>
				{:else if !history || historyLoading}
					<Skeleton class="h-40 w-full" />
				{:else if history.rows.length === 0}
					<p class="text-sm text-ink-3">Nothing recorded for this window.</p>
				{:else}
					<Heatmap
						rows={history.rows}
						columns={history.columns}
						ticks={history.ticks}
						label="Share of each interval in stock"
						formatValue={(v) => `${Math.round(v * 100)}% in stock`}
					/>
				{/if}
			</div>

			{#snippet footer()}
				{#if pairLink}
					<Button href={pairLink} target="_blank" rel="noopener noreferrer">
						Try in Hetzner Console <ArrowUpRight class="size-4" aria-hidden="true" />
					</Button>
				{/if}
				{#if data.signedIn}
					<Button
						variant="primary"
						onclick={() => {
							alertOpen = true;
						}}
					>
						<Bell class="size-4" aria-hidden="true" /> Alert me
					</Button>
				{:else}
					<Button
						variant="primary"
						href="/auth/login?destination={encodeURIComponent(address.pathname + address.search)}"
					>
						Sign in for alerts
					</Button>
				{/if}
			{/snippet}
		</Dialog>

		{#if data.signedIn}
			<CloudAlertDialog
				bind:open={alertOpen}
				{status}
				channels={data.channels}
				initial={alertInitial}
				onsaved={() => (alertOpen = false)}
			/>
		{/if}
	{/if}
</div>

<style>
	.matrix :global(td) {
		padding: 0.25rem;
		vertical-align: middle;
	}
	.matrix :global(th[scope='row']) {
		padding: 0.5rem 0.75rem;
		white-space: nowrap;
		/* A row's rule, the same weight across the row. */
		border-bottom-color: var(--line);
	}
	.matrix :global(.group-row th) {
		padding: 0.375rem 0.75rem;
	}
	.cell {
		display: inline-flex;
		min-width: 2.25rem;
		flex-direction: column;
		align-items: center;
		gap: 0.125rem;
		vertical-align: middle;
		border-radius: 0.25rem;
		padding: 0.375rem 0.25rem;
		cursor: pointer;
	}
	.dot {
		display: inline-block;
		width: 0.625rem;
		height: 0.625rem;
		border-radius: 9999px;
		border: 1.5px solid var(--ink-3);
	}
	.dot[data-state='available'] {
		border-color: var(--good);
		background: var(--good);
	}
	/* Phones: tighter cells, so all six locations fit without scrolling. */
	@media (width < 40rem) {
		.matrix :global(th),
		.matrix :global(td) {
			padding-inline: 0.25rem;
		}
		.matrix :global(th[scope='row']),
		.matrix :global(.group-row th),
		.matrix :global(thead th:first-child) {
			padding-inline: 0 0.5rem;
		}
		.matrix :global(thead th) {
			letter-spacing: 0;
		}
		.cell {
			min-width: 1.75rem;
		}
	}
</style>
