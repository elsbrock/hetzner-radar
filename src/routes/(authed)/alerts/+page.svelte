<script lang="ts">
	import { enhance } from '$app/forms';
	import { afterNavigate, refreshAll, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { parseFilter } from '@server-radar/core';
	import Bell from '@lucide/svelte/icons/bell';
	import Cloud from '@lucide/svelte/icons/cloud';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Search from '@lucide/svelte/icons/search';
	import Server from '@lucide/svelte/icons/server';
	import Trash from '@lucide/svelte/icons/trash-2';
	import Seo from '#lib/components/shell/Seo.svelte';
	import AlertDialog, {
		type AlertTemplate,
		type EditableAlert
	} from '#lib/components/alerts/AlertDialog.svelte';
	import CloudAlertDialog, {
		type EditableCloudAlert
	} from '#lib/components/alerts/CloudAlertDialog.svelte';
	import AlertMatchesSheet from '#lib/components/alerts/AlertMatchesSheet.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Tabs from '#lib/ui/Tabs.svelte';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import IconButton from '#lib/ui/IconButton.svelte';
	import Dialog from '#lib/ui/Dialog.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { formatDay, relativeTime } from '#lib/format.ts';
	import { describeFilter } from '#lib/filter-summary.ts';
	import { encodeFilter } from '#lib/filter.ts';
	import { cellStatus, statusState } from '#lib/cloud.ts';
	import { refreshEvery } from '#lib/live.ts';
	import { onMount, tick, untrack } from 'svelte';

	let { data } = $props();

	onMount(() => refreshEvery('app:alerts'));

	/*
	 * Active and past alerts share one set of columns, so they line up down the
	 * page. Below lg the alert goes across and its cells under it, in one line on
	 * tablets and two a line on phones.
	 */
	const ROW =
		'grid grid-cols-2 gap-x-5 gap-y-3 border-b border-line py-4 lg:items-start lg:px-3 lg:py-3';
	const PRICE_GRID =
		'sm:grid-cols-[repeat(3,minmax(0,1fr))_7rem] lg:grid-cols-[minmax(0,1fr)_9rem_10rem_9rem_7rem]';
	const CLOUD_GRID =
		'sm:grid-cols-[repeat(3,minmax(0,1fr))_11rem] lg:grid-cols-[minmax(0,1fr)_9rem_10rem_9rem_11rem]';
	const ACROSS = 'col-span-2 min-w-0 sm:col-span-4 lg:col-span-1';
	const ACTIONS = 'flex items-center justify-end self-end lg:self-center';

	type Tab = 'price-alerts' | 'cloud-alerts';
	let tab: Tab = $state(
		page.url.searchParams.get('tab') === 'cloud-alerts' ? 'cloud-alerts' : 'price-alerts'
	);
	/** The address bar's URL: a shallow navigation leaves `page.url` as it was and records the new one in `page.shallow`. */
	const address = $derived(page.shallow?.url ?? page.url);
	$effect(() => {
		const url = new URL(address.href);
		if (tab === 'cloud-alerts') url.searchParams.set('tab', tab);
		else url.searchParams.delete('tab');
		if (url.search !== address.search)
			goto(url, { shallow: true, replace: true, state: page.state });
	});

	// A link to the cloud alerts while this page is open, like the one in the news line.
	afterNavigate(({ type, to }) => {
		if (type === 'link' && to?.url.searchParams.get('tab') === 'cloud-alerts') tab = 'cloud-alerts';
	});

	// `?view=<id of a firing>`, the link in alert emails, opens the matched servers.
	let viewing: string | null = $state(page.url.searchParams.get('view'));
	let matchesOpen = $state(page.url.searchParams.has('view'));
	$effect(() => {
		if (matchesOpen) return;
		viewing = null;
		if (address.searchParams.has('view')) {
			const url = new URL(address.href);
			url.searchParams.delete('view');
			goto(url, { shallow: true, replace: true, state: page.state });
		}
	});

	let editing: EditableAlert | null = $state(null);
	let again: AlertTemplate | null = $state(null);
	let editOpen = $state(false);
	// `?rearm=<id>`, the link in the email of a cloud alert that paused, opens it to re-arm.
	const asked = untrack(() =>
		data.cloudAlerts.active.find((a) => a.id === page.url.searchParams.get('rearm') && !a.is_armed)
	);
	let cloudEditing: EditableCloudAlert | null = $state(asked ?? null);
	let cloudRearm = $state(Boolean(asked));
	let cloudOpen = $state(Boolean(asked));
	$effect(() => {
		// At once: on closing, this would cancel the refresh of the list after saving.
		if (!address.searchParams.has('rearm')) return;
		const url = new URL(address.href);
		url.searchParams.delete('rearm');
		goto(url, { shallow: true, replace: true, state: page.state });
	});

	let deleting: { kind: 'price' | 'cloud'; id: string; name: string } | null = $state(null);
	let deleteOpen = $state(false);
	let deleteBusy = $state(false);

	const keepsWatching = (a: { keep_until: Date | null }) =>
		a.keep_until !== null && a.keep_until.getTime() > Date.now();

	const priceCount = $derived(data.alerts.active.length);
	const cloudCount = $derived(data.cloudAlerts.active.length);

	const typeName = $derived(
		new Map(data.cloudStatus?.serverTypes.map((t) => [t.id, t.name.toUpperCase()]) ?? [])
	);
	const locationName = $derived(
		new Map(data.cloudStatus?.locations.map((l) => [l.id, l.city]) ?? [])
	);

	function names(ids: number[], map: Map<number, string>, max = 4) {
		const all = ids.map((id) => map.get(id) ?? `#${id}`);
		return all.length <= max
			? all.join(', ')
			: `${all.slice(0, max).join(', ')} +${all.length - max}`;
	}

	const cloudAlertName = $derived(new Map(data.cloudAlerts.active.map((a) => [a.id, a.name])));

	const FIRES_WHEN = {
		available: 'Becomes available',
		unavailable: 'Becomes unavailable',
		both: 'Stock changes'
	};

	function vatLabel(vat: number) {
		return vat > 0 ? `incl. ${vat}% VAT` : 'net';
	}

	function viewLabel(vat: number, ipv4: boolean) {
		return `${vatLabel(vat)}${ipv4 ? ' · IPv4' : ''}`;
	}

	/** The age of what the open tab is checked against: the auction, or the cloud's stock. */
	const live = $derived.by(() => {
		if (tab === 'price-alerts') return { at: data.auction.generatedAt, state: data.auction.state };
		const at = data.cloudStatus?.lastUpdated ?? null;
		return { at, state: statusState(at) };
	});

	type Standing = { value: string; note: string; tone?: string };

	/** How far the market is from a price alert's target. */
	function standing(alert: {
		filter: string;
		price: number;
		cheapest: number | null;
		vat_rate: number;
		includes_ipv4_cost: boolean;
	}): Standing {
		if (!parseFilter(alert.filter))
			return { value: '–', note: 'can’t be matched', tone: 'text-ink-3' };
		if (data.auction.state === 'unavailable')
			return { value: '–', note: 'prices unavailable', tone: 'text-ink-3' };
		if (alert.cheapest === null) return { value: '–', note: 'nothing listed', tone: 'text-ink-3' };
		const gap = alert.cheapest - alert.price;
		const note = gap > 0 ? `${prefs.price(gap)} above target` : 'meets your target';
		// In the alert's own price view; say so where the rest of the site shows another.
		const sameView =
			alert.vat_rate === prefs.view.vatRate && alert.includes_ipv4_cost === prefs.view.includeIpv4;
		return {
			value: prefs.price(alert.cheapest),
			note: sameView ? note : `${note}, ${viewLabel(alert.vat_rate, alert.includes_ipv4_cost)}`,
			tone: gap > 0 ? undefined : 'text-good'
		};
	}

	/** How many of the type and location pairs a cloud alert watches are in stock. */
	function stock(alert: { server_type_ids: number[]; location_ids: number[] }): Standing {
		const status = data.cloudStatus;
		if (!status) return { value: '–', note: 'unavailable', tone: 'text-ink-3' };
		const cells = alert.location_ids
			.flatMap((l) => alert.server_type_ids.map((t) => ({ t, state: cellStatus(status, l, t) })))
			.filter((cell) => cell.state !== 'unsupported');
		if (cells.length === 0) return { value: '–', note: 'not offered there', tone: 'text-ink-3' };
		const inStock = cells.filter((cell) => cell.state === 'available');
		const types = alert.server_type_ids.filter((t) => inStock.some((cell) => cell.t === t));
		return {
			value: `${inStock.length} of ${cells.length}`,
			note: types.length ? names(types, typeName, 2) : 'all sold out',
			tone: types.length ? 'text-good' : undefined
		};
	}

	function channelList(a: {
		email_notifications: boolean;
		discord_notifications: boolean;
		webhook_notifications: boolean;
		push_notifications: boolean;
	}) {
		return [
			a.email_notifications && 'Email',
			a.discord_notifications && 'Discord',
			a.webhook_notifications && 'Webhook',
			a.push_notifications && 'Browser'
		].filter(Boolean);
	}

	function askDelete(kind: 'price' | 'cloud', id: string, name: string) {
		deleting = { kind, id, name };
		deleteOpen = true;
	}

	function openCloud(alert: EditableCloudAlert | null, rearm = false) {
		cloudEditing = alert;
		cloudRearm = rearm;
		cloudOpen = true;
	}

	/**
	 * Before closing a dialog, not after: closing goes back in the history, which
	 * cancels a refresh. A failed one keeps the page as it is.
	 */
	const refresh = () => refreshAll().catch(() => {});

	/** Deleting or re-arming removes the button that had the focus; carry on from the list. */
	async function focusList() {
		await tick(); // the dialog has closed
		const heading = tab === 'price-alerts' ? 'price-active' : 'cloud-active';
		document.getElementById(heading)?.focus({ preventScroll: true });
	}

	async function deleteCloud() {
		if (!deleting) return;
		deleteBusy = true;
		const response = await fetch(`/cloud-alerts/${deleting.id}`, { method: 'DELETE' }).catch(
			() => null
		);
		if (response?.ok) await refresh();
		deleteBusy = false;
		if (!response?.ok) return toast('Could not delete the alert. Please try again.', 'danger');
		deleteOpen = false;
		toast('Cloud alert deleted.', 'success');
		focusList();
	}
</script>

<Seo
	title="Your alerts"
	description="Manage your Server Radar price and cloud availability alerts."
	path="/alerts"
/>

{#snippet status()}
	{#if live.at}
		<LiveStatus at={live.at} state={live.state} />
		<span class="max-sm:hidden">Checked every minute</span>
	{:else}
		<span>Live data unavailable</span>
	{/if}
{/snippet}

{#snippet actions()}
	<div class="flex flex-col items-start gap-2 sm:items-end">
		{#if tab === 'cloud-alerts' ? cloudCount >= data.limits.cloud : priceCount >= data.limits.price}
			<p class="text-label text-ink-2">Limit reached. Delete one to add another.</p>
		{/if}
		{#if tab === 'cloud-alerts'}
			<Button
				variant="primary"
				disabled={!data.cloudStatus || cloudCount >= data.limits.cloud}
				onclick={() => openCloud(null)}
			>
				<Plus class="size-4" /> New cloud alert
			</Button>
		{:else if priceCount > 0}
			<Button variant="primary" href="/analyze" disabled={priceCount >= data.limits.price}>
				<Plus class="size-4" /> New alert from a search
			</Button>
		{/if}
	</div>
{/snippet}

<!-- Column names over a list on wide screens; on phones each cell shows its own. -->
{#snippet columns(grid: string, labels: string[])}
	<div
		class="hidden border-b border-line-strong px-3 py-2 lg:grid lg:gap-x-5 {grid}"
		aria-hidden="true"
	>
		{#each labels as label (label)}<span class="eyebrow">{label}</span>{/each}
	</div>
{/snippet}

{#snippet figureCell(label: string, { value, note, tone = 'text-ink' }: Standing)}
	<div class="min-w-0">
		<p class="eyebrow mb-1 lg:sr-only">{label}</p>
		<p class="figure font-medium {tone}">{value}</p>
		<p class="text-label text-ink-3">{note}</p>
	</div>
{/snippet}

<!-- Text that explains itself: no label on phones. -->
{#snippet textCell(label: string, value: string, note: string)}
	<div class="min-w-0 self-end lg:self-auto">
		<p class="sr-only">{label}</p>
		<p class="text-sm/6 text-ink-2">{value}</p>
		<p class="text-label text-ink-3">{note}</p>
	</div>
{/snippet}

{#snippet watched(name: string, stored: string, keeps = false)}
	{@const filter = parseFilter(stored)}
	<div class={ACROSS}>
		<h3 class="flex flex-wrap items-center gap-x-2 font-medium wrap-anywhere text-ink">
			{name}
			{#if keeps}<Badge tone="accent">Keeps watching</Badge>{/if}
		</h3>
		{#if filter}
			<p class="text-label text-ink-2">{describeFilter(filter).join(' · ')}</p>
		{:else}
			<Badge tone="warn">Filter unreadable</Badge>
		{/if}
	</div>
{/snippet}

<ConsoleHeader
	title="Your alerts"
	lede="Price alerts fire when a matching server reaches your price, cloud alerts when Hetzner Cloud capacity changes: once, or for 30 days if you ask them to keep watching."
	{status}
	{actions}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<div class="mt-3 flex">
		<Tabs
			class="min-w-0 flex-1"
			label="Alert type"
			bind:value={tab}
			tabs={[
				{ value: 'price-alerts', label: 'Price alerts', count: priceCount },
				{ value: 'cloud-alerts', label: 'Cloud alerts', count: cloudCount }
			]}
		/>
		<p
			class="flex items-center border-b border-line pl-3 text-label whitespace-nowrap text-ink-3 lg:pr-3"
		>
			{#if tab === 'price-alerts'}
				{priceCount} of {data.limits.price} used
			{:else}
				{cloudCount} of {data.limits.cloud} used
			{/if}
		</p>
	</div>

	{#if tab === 'price-alerts'}
		<section aria-labelledby="price-active">
			<h2 id="price-active" class="sr-only" tabindex="-1">Active price alerts</h2>
			{#if priceCount === 0}
				<EmptyState title="No price alerts yet" icon={Bell} class="mt-6">
					Narrow down a search to the servers you want, then press “Alert me” and name your price.
					{#snippet actions()}
						<Button variant="primary" href="/analyze">
							<Search class="size-4" /> Start a search
						</Button>
					{/snippet}
				</EmptyState>
			{:else}
				{@render columns(PRICE_GRID, ['Alert', 'Target', 'Cheapest now', 'Notifies by'])}
				<ul>
					{#each data.alerts.active as alert (alert.id)}
						{@const filter = parseFilter(alert.filter)}
						<li class="{ROW} {PRICE_GRID}">
							{@render watched(alert.name, alert.filter, keepsWatching(alert))}
							{@render figureCell('Target', {
								value: prefs.price(alert.price, true),
								note: viewLabel(alert.vat_rate, alert.includes_ipv4_cost),
								tone: 'text-accent'
							})}
							{@render figureCell('Cheapest now', standing(alert))}
							{@render textCell(
								'Notifies by',
								channelList(alert).join(', '),
								alert.keep_until && keepsWatching(alert)
									? `until ${formatDay(alert.keep_until)}`
									: `created ${formatDay(alert.created_at)}`
							)}
							<div class={ACTIONS}>
								<IconButton
									label="Search with this filter: {alert.name}"
									href={filter ? `/analyze?filter=${encodeFilter(filter)}` : '/analyze'}
								>
									<Search class="size-4" />
								</IconButton>
								<IconButton
									label="Edit alert: {alert.name}"
									onclick={() => {
										editing = alert;
										again = null;
										editOpen = true;
									}}
								>
									<Pencil class="size-4" />
								</IconButton>
								<IconButton
									label="Delete alert: {alert.name}"
									onclick={() => askDelete('price', alert.id, alert.name)}
								>
									<Trash class="size-4" />
								</IconButton>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		{#if data.alerts.triggered.length}
			<Panel title="Recently fired" flush class="mt-10">
				{@render columns(PRICE_GRID, ['Alert', 'Target', 'Fired at', 'When'])}
				<ul class="border-t border-line lg:border-t-0">
					{#each data.alerts.triggered as fired (fired.id)}
						<li class="{ROW} {PRICE_GRID}">
							{@render watched(fired.name, fired.filter)}
							{@render figureCell('Target', {
								value: prefs.price(fired.price, true),
								note: vatLabel(fired.vat_rate)
							})}
							{@render figureCell('Fired at', {
								value: prefs.price(fired.trigger_price),
								note:
									fired.trigger_price < fired.price
										? `${prefs.price(fired.price - fired.trigger_price)} under target`
										: 'on target',
								tone: 'text-good'
							})}
							{@render textCell(
								'When',
								relativeTime(fired.triggered_at),
								fired.firings > 1 ? `latest of ${fired.firings}` : formatDay(fired.triggered_at)
							)}
							<div class={ACTIONS}>
								<Button
									size="sm"
									onclick={() => {
										viewing = fired.id;
										matchesOpen = true;
									}}
								>
									<Server class="size-4" /> Servers<span class="sr-only">
										matched by {fired.name}
									</span>
								</Button>
							</div>
						</li>
					{/each}
				</ul>
			</Panel>
		{/if}
	{:else}
		<section aria-labelledby="cloud-active">
			<h2 id="cloud-active" class="sr-only" tabindex="-1">Active cloud alerts</h2>
			{#if !data.cloudStatus}
				<Callout tone="warn" class="my-4">
					Cloud availability is unavailable right now, so names may be missing and new alerts can’t
					be created.
				</Callout>
			{/if}

			{#if cloudCount === 0}
				<EmptyState title="No cloud alerts yet" icon={Cloud} class="mt-6">
					Pick server types and locations, and we’ll tell you when Hetzner lets you order them
					again.
					{#snippet actions()}
						<Button href="/cloud-status">See cloud availability</Button>
					{/snippet}
				</EmptyState>
			{:else}
				{@render columns(CLOUD_GRID, ['Alert', 'Fires when', 'In stock now', 'Notifies by'])}
				<ul>
					{#each data.cloudAlerts.active as alert (alert.id)}
						<li class="{ROW} {CLOUD_GRID}">
							<div class={ACROSS}>
								<h3 class="flex flex-wrap items-center gap-x-2 font-medium wrap-anywhere text-ink">
									{alert.name}
									{#if alert.is_armed}
										<Badge tone="accent">{keepsWatching(alert) ? 'Keeps watching' : 'Armed'}</Badge>
									{:else}
										<Badge>Fired</Badge>
									{/if}
								</h3>
								<p class="text-label text-ink-2">
									{names(alert.server_type_ids, typeName)}
									<span class="text-ink-3">in</span>
									{names(alert.location_ids, locationName)}
								</p>
							</div>
							<div class="min-w-0">
								<p class="eyebrow mb-1 lg:sr-only">Fires when</p>
								<p class="text-sm/6 text-ink">{FIRES_WHEN[alert.alert_on]}</p>
							</div>
							{@render figureCell('In stock now', stock(alert))}
							{@render textCell(
								'Notifies by',
								channelList(alert).join(', '),
								alert.is_armed && alert.keep_until && keepsWatching(alert)
									? `until ${formatDay(alert.keep_until)}`
									: `created ${formatDay(alert.created_at)}`
							)}
							<div class={ACTIONS}>
								{#if !alert.is_armed}
									<Button
										size="sm"
										class="mr-1"
										disabled={!data.cloudStatus}
										onclick={() => openCloud(alert, true)}
									>
										<RotateCcw class="size-4" /> Re-arm<span class="sr-only"> {alert.name}</span>
									</Button>
								{/if}
								<IconButton
									label="Edit alert: {alert.name}"
									disabled={!data.cloudStatus}
									onclick={() => openCloud(alert)}
								>
									<Pencil class="size-4" />
								</IconButton>
								<IconButton
									label="Delete alert: {alert.name}"
									onclick={() => askDelete('cloud', alert.id, alert.name)}
								>
									<Trash class="size-4" />
								</IconButton>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		{#if data.cloudAlerts.triggered.length}
			<Panel title="Recent changes you were told about" flush class="mt-10">
				{@render columns(CLOUD_GRID, ['Server type', 'Became', 'When', 'Alert'])}
				<ul class="border-t border-line lg:border-t-0">
					{#each data.cloudAlerts.triggered as event (event.id)}
						<li
							class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 border-b border-line py-2.5 text-sm lg:px-3 {CLOUD_GRID}"
						>
							<p>
								<span class="font-medium text-ink">{event.server_type_name.toUpperCase()}</span>
								<span class="text-ink-2">in {event.location_name}</span>
							</p>
							<p class={event.event_type === 'available' ? 'text-good' : 'text-ink-2'}>
								{event.event_type}
							</p>
							<p class="text-label text-ink-3 sm:text-sm sm:text-ink-2">
								{relativeTime(event.triggered_at)}
							</p>
							<p class="hidden truncate text-ink-2 sm:block lg:col-span-2">
								{cloudAlertName.get(event.alert_id) ?? ''}
							</p>
						</li>
					{/each}
				</ul>
			</Panel>
		{/if}
	{/if}
</div>

<AlertDialog
	bind:open={editOpen}
	alert={editing}
	{again}
	signedIn
	channels={data.channels}
	onsaved={refresh}
/>

{#if data.cloudStatus}
	<CloudAlertDialog
		bind:open={cloudOpen}
		alert={cloudEditing}
		rearm={cloudRearm}
		status={data.cloudStatus}
		channels={data.channels}
		onsaved={async () => {
			await refresh();
			cloudOpen = false;
			if (cloudRearm) focusList();
		}}
	/>
{/if}

<AlertMatchesSheet
	bind:open={matchesOpen}
	alertId={viewing}
	full={priceCount >= data.limits.price}
	onagain={(alert) => {
		again = alert;
		editing = null;
		editOpen = true;
	}}
/>

<Dialog bind:open={deleteOpen} title="Delete this alert?" size="sm">
	<p class="text-sm text-ink-2">
		“{deleting?.name}” will stop watching for servers. This can’t be undone.
	</p>
	{#snippet footer()}
		<Button onclick={() => (deleteOpen = false)}>Keep it</Button>
		{#if deleting?.kind === 'price'}
			<form
				method="POST"
				action="?/delete"
				use:enhance={() => {
					deleteBusy = true;
					return async ({ result }) => {
						if (result.type === 'success') await refresh();
						deleteBusy = false;
						if (result.type === 'success') {
							deleteOpen = false;
							toast('Price alert deleted.', 'success');
							focusList();
						} else {
							toast('Could not delete the alert. Please try again.', 'danger');
						}
					};
				}}
			>
				<input type="hidden" name="alertId" value={deleting.id} />
				<Button variant="danger" type="submit" loading={deleteBusy}>Delete</Button>
			</form>
		{:else}
			<Button variant="danger" loading={deleteBusy} onclick={deleteCloud}>Delete</Button>
		{/if}
	{/snippet}
</Dialog>
