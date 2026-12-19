<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll, goto } from '$app/navigation';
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
	import PageHeader from '#lib/ui/PageHeader.svelte';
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

	let { data } = $props();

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
	let cloudEditing: EditableCloudAlert | null = $state(null);
	let cloudOpen = $state(false);
	let deleting: { kind: 'price' | 'cloud'; id: string; name: string } | null = $state(null);
	let deleteOpen = $state(false);
	let deleteBusy = $state(false);

	const keepsWatching = (a: EditableAlert) =>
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

	function viewLabel(vat: number, ipv4: boolean) {
		return `${vat > 0 ? `incl. ${vat}% VAT` : 'net'}${ipv4 ? ' · IPv4' : ''}`;
	}

	function channelList(a: {
		email_notifications: boolean;
		discord_notifications: boolean;
		webhook_notifications: boolean;
	}) {
		return [
			a.email_notifications && 'Email',
			a.discord_notifications && 'Discord',
			a.webhook_notifications && 'Webhook'
		].filter(Boolean);
	}

	function askDelete(kind: 'price' | 'cloud', id: string, name: string) {
		deleting = { kind, id, name };
		deleteOpen = true;
	}

	async function deleteCloud() {
		if (!deleting) return;
		deleteBusy = true;
		const response = await fetch(`/cloud-alerts/${deleting.id}`, { method: 'DELETE' }).catch(
			() => null
		);
		deleteBusy = false;
		if (!response?.ok) return toast('Could not delete the alert. Please try again.', 'danger');
		deleteOpen = false;
		toast('Cloud alert deleted.', 'success');
		await invalidateAll();
	}

	async function rearm(id: string) {
		const response = await fetch(`/cloud-alerts/${id}`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ isArmed: true })
		}).catch(() => null);
		if (!response?.ok) return toast('Could not re-arm the alert. Please try again.', 'danger');
		toast('Alert re-armed. It will fire on the next change.', 'success');
		await invalidateAll();
	}
</script>

<Seo
	title="Your alerts"
	description="Manage your Server Radar price and cloud availability alerts."
	path="/alerts"
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader
		title="Your alerts"
		lede="Price alerts fire when a matching server reaches your price: once, or for every new server if you ask them to keep watching. Cloud alerts tell you when Hetzner Cloud capacity changes, and can be re-armed."
		rule={false}
	/>

	<Tabs
		class="mt-6"
		label="Alert type"
		bind:value={tab}
		tabs={[
			{ value: 'price-alerts', label: 'Price alerts', count: priceCount },
			{ value: 'cloud-alerts', label: 'Cloud alerts', count: cloudCount }
		]}
	/>

	{#if tab === 'price-alerts'}
		<section class="mt-6" aria-labelledby="price-active">
			<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
				<h2 id="price-active" class="text-title">Active</h2>
				<div class="flex items-center gap-3">
					<span class="text-label text-ink-3">{priceCount} of {data.limits.price} used</span>
					<Button size="sm" href="/analyze" disabled={priceCount >= data.limits.price}>
						<Plus class="size-4" /> New from a search
					</Button>
				</div>
			</div>

			{#if priceCount === 0}
				<EmptyState title="No price alerts yet" icon={Bell}>
					Narrow down a search to the servers you want, then press “Alert me” and name your price.
					{#snippet actions()}
						<Button variant="primary" href="/analyze">
							<Search class="size-4" /> Start a search
						</Button>
					{/snippet}
				</EmptyState>
			{:else}
				<ul class="border-t border-line-strong">
					{#each data.alerts.active as alert (alert.id)}
						{@const filter = parseFilter(alert.filter)}
						<li class="border-b border-line py-4">
							<div class="flex flex-wrap items-start gap-x-6 gap-y-3">
								<div class="min-w-0 flex-1 basis-64">
									<h3 class="flex flex-wrap items-center gap-2 font-semibold text-ink">
										{alert.name}
										{#if keepsWatching(alert)}<Badge tone="accent">Keeps watching</Badge>{/if}
									</h3>
									<div class="mt-1.5 flex flex-wrap gap-1">
										{#if filter}
											{#each describeFilter(filter) as part (part)}
												<Badge tone="outline">{part}</Badge>
											{/each}
										{:else}
											<Badge tone="warn">Filter unreadable</Badge>
										{/if}
									</div>
								</div>
								<div class="shrink-0">
									<p class="figure text-lg font-medium text-accent">
										≤ {prefs.price(alert.price, true)}
									</p>
									<p class="text-label text-ink-3">
										{viewLabel(alert.vat_rate, alert.includes_ipv4_cost)}
									</p>
								</div>
								<div class="flex shrink-0 items-center gap-1">
									<IconButton
										label="Search with this filter"
										href={filter ? `/analyze?filter=${encodeFilter(filter)}` : '/analyze'}
									>
										<Search class="size-4" />
									</IconButton>
									<IconButton
										label="Edit alert"
										onclick={() => {
											editing = alert;
											again = null;
											editOpen = true;
										}}
									>
										<Pencil class="size-4" />
									</IconButton>
									<IconButton
										label="Delete alert"
										onclick={() => askDelete('price', alert.id, alert.name)}
									>
										<Trash class="size-4" />
									</IconButton>
								</div>
							</div>
							<p class="mt-3 text-label text-ink-3">
								{channelList(alert).join(', ')} · created {formatDay(
									alert.created_at
								)}{alert.keep_until && keepsWatching(alert)
									? ` · until ${formatDay(alert.keep_until)}`
									: ''}
							</p>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		{#if data.alerts.triggered.length}
			<section class="mt-10" aria-labelledby="price-fired">
				<h2 id="price-fired" class="mb-3 text-title">Recently fired</h2>
				<table class="table-ui">
					<thead>
						<tr>
							<th scope="col">Alert</th>
							<th scope="col">Fired</th>
							<th scope="col" class="text-right">Price</th>
							<th scope="col"><span class="sr-only">Matches</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.alerts.triggered as fired (fired.id)}
							<tr>
								<td class="font-medium">{fired.name}</td>
								<td class="text-ink-2 sm:whitespace-nowrap">
									{relativeTime(fired.triggered_at)}
									{#if fired.firings > 1}
										<span class="block text-label text-ink-3">latest of {fired.firings}</span>
									{/if}
								</td>
								<td class="figure text-right">
									{prefs.price(fired.trigger_price)}
									<span class="block text-label text-ink-3">
										target {prefs.price(fired.price, true)}
									</span>
								</td>
								<td class="text-right">
									<Button
										size="sm"
										onclick={() => {
											viewing = fired.id;
											matchesOpen = true;
										}}
									>
										<Server class="size-4" /><span class="max-sm:sr-only">Servers</span>
									</Button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}
	{:else}
		<section class="mt-6" aria-labelledby="cloud-active">
			<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
				<h2 id="cloud-active" class="text-title">Active</h2>
				<div class="flex items-center gap-3">
					<span class="text-label text-ink-3">{cloudCount} of {data.limits.cloud} used</span>
					<Button
						size="sm"
						disabled={!data.cloudStatus || cloudCount >= data.limits.cloud}
						onclick={() => {
							cloudEditing = null;
							cloudOpen = true;
						}}
					>
						<Plus class="size-4" /> New cloud alert
					</Button>
				</div>
			</div>

			{#if !data.cloudStatus}
				<Callout tone="warn" class="mb-3">
					Cloud availability is unavailable right now, so names may be missing and new alerts can’t
					be created.
				</Callout>
			{/if}

			{#if cloudCount === 0}
				<EmptyState title="No cloud alerts yet" icon={Cloud}>
					Pick server types and locations, and we’ll tell you when Hetzner lets you order them
					again.
					{#snippet actions()}
						<Button href="/cloud-status">See cloud availability</Button>
					{/snippet}
				</EmptyState>
			{:else}
				<ul class="border-t border-line-strong">
					{#each data.cloudAlerts.active as alert (alert.id)}
						<li class="border-b border-line py-4">
							<div class="flex flex-wrap items-start gap-x-6 gap-y-3">
								<div class="min-w-0 flex-1 basis-64">
									<h3 class="flex flex-wrap items-center gap-2 font-semibold text-ink">
										{alert.name}
										{#if alert.is_armed}
											<Badge tone="accent">Armed</Badge>
										{:else}
											<Badge>Fired</Badge>
										{/if}
									</h3>
									<p class="mt-1 text-sm text-ink-2">
										{names(alert.server_type_ids, typeName)}
										<span class="text-ink-3">in</span>
										{names(alert.location_ids, locationName)}
									</p>
									<p class="text-label text-ink-3">
										When {alert.alert_on === 'both' ? 'available or unavailable' : alert.alert_on} · {channelList(
											alert
										).join(', ')}
									</p>
								</div>
								<div class="flex shrink-0 items-center gap-1">
									{#if !alert.is_armed}
										<Button size="sm" onclick={() => rearm(alert.id)}>
											<RotateCcw class="size-4" /> Re-arm
										</Button>
									{/if}
									<IconButton
										label="Edit alert"
										disabled={!data.cloudStatus}
										onclick={() => {
											cloudEditing = alert;
											cloudOpen = true;
										}}
									>
										<Pencil class="size-4" />
									</IconButton>
									<IconButton
										label="Delete alert"
										onclick={() => askDelete('cloud', alert.id, alert.name)}
									>
										<Trash class="size-4" />
									</IconButton>
								</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		{#if data.cloudAlerts.triggered.length}
			<section class="mt-10" aria-labelledby="cloud-fired">
				<h2 id="cloud-fired" class="mb-3 text-title">Recent changes you were told about</h2>
				<table class="table-ui">
					<thead>
						<tr>
							<th scope="col">Server type</th>
							<th scope="col">Location</th>
							<th scope="col">Became</th>
							<th scope="col">When</th>
						</tr>
					</thead>
					<tbody>
						{#each data.cloudAlerts.triggered as event (event.id)}
							<tr>
								<td class="font-medium">{event.server_type_name.toUpperCase()}</td>
								<td>{event.location_name}</td>
								<td>
									<Badge tone={event.event_type === 'available' ? 'accent' : 'neutral'}>
										{event.event_type}
									</Badge>
								</td>
								<td class="whitespace-nowrap text-ink-2">{relativeTime(event.triggered_at)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}
	{/if}
</div>

<AlertDialog
	bind:open={editOpen}
	alert={editing}
	{again}
	signedIn
	channels={data.channels}
	onsaved={invalidateAll}
/>

{#if data.cloudStatus}
	<CloudAlertDialog
		bind:open={cloudOpen}
		alert={cloudEditing}
		status={data.cloudStatus}
		channels={data.channels}
		onsaved={invalidateAll}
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
					return async ({ result, update }) => {
						deleteBusy = false;
						if (result.type === 'success') {
							deleteOpen = false;
							toast('Price alert deleted.', 'success');
							await update();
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
