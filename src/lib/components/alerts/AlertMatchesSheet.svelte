<script lang="ts">
	import { applyView, hetznerUrl, type Listing } from '@server-radar/core';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Bell from '@lucide/svelte/icons/bell';
	import Search from '@lucide/svelte/icons/search';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { datacenterName, relativeTime, storageLines } from '#lib/format.ts';
	import { describeFilter } from '#lib/filter-summary.ts';
	import { encodeFilter, type ServerFilter } from '#lib/filter.ts';
	import { parseFilter } from '@server-radar/core';
	import type { AlertTemplate } from './AlertDialog.svelte';

	/** The servers one firing of a price alert matched (`/alerts?view=<id>`). */
	let {
		open = $bindable(false),
		alertId,
		full,
		onagain
	}: {
		open?: boolean;
		alertId: string | null;
		/** The user has as many price alerts as they can. */
		full: boolean;
		/** Sets the alert up again; offered when it is closed. */
		onagain: (alert: AlertTemplate) => void;
	} = $props();

	type Match = {
		id: number;
		price: number;
		matched_at: string;
		available: boolean;
		listing: Listing | null;
	};
	type Result = {
		alert: {
			id: string;
			name: string;
			filter: string;
			price: number;
			vat_rate: number;
			trigger_price: number;
			triggered_at: string;
			/** Null for firings from before it was recorded. */
			includes_ipv4_cost: number | null;
			email_notifications: number;
			discord_notifications: number;
			webhook_notifications: number;
			push_notifications: number;
			watching: number;
		};
		matches: Match[];
	};

	let result = $state<Result | null>(null);
	let failed = $state<string | null>(null);

	$effect(() => {
		if (!open || !alertId) return;
		result = null;
		failed = null;
		const controller = new AbortController();
		fetch(`/alerts/${encodeURIComponent(alertId)}/auctions`, { signal: controller.signal })
			.then(async (r) => {
				if (r.status === 404) throw new Error('This alert could not be found.');
				if (!r.ok) throw new Error('The matched servers could not be loaded.');
				result = (await r.json()) as Result;
			})
			.catch((e: Error) => {
				if (e.name !== 'AbortError') failed = e.message;
			});
		return () => controller.abort();
	});

	const filter = $derived(result ? parseFilter(result.alert.filter) : null);

	function watchAgain(filter: ServerFilter, fired: Result['alert']) {
		open = false;
		onagain({
			filter,
			name: fired.name,
			price: fired.price,
			vat_rate: fired.vat_rate,
			includes_ipv4_cost: fired.includes_ipv4_cost !== 0,
			email_notifications: Boolean(fired.email_notifications),
			discord_notifications: Boolean(fired.discord_notifications),
			webhook_notifications: Boolean(fired.webhook_notifications),
			push_notifications: Boolean(fired.push_notifications)
		});
	}

	function price(m: Match) {
		return applyView(m.price, m.listing?.ipv4_price ?? 1.7, prefs.view);
	}
</script>

<Dialog
	bind:open
	variant="sheet"
	title={result?.alert.name ?? 'Matched servers'}
	description={result
		? `Fired ${relativeTime(result.alert.triggered_at)} at ${prefs.price(result.alert.trigger_price)}, target ${prefs.price(result.alert.price, true)}`
		: undefined}
>
	{#if failed}
		<Callout tone="danger">{failed}</Callout>
	{:else if !result}
		<div class="grid gap-3">
			<Skeleton class="h-16 w-full" />
			<Skeleton class="h-16 w-full" />
		</div>
	{:else}
		<div class="grid gap-5">
			{#if filter}
				<div>
					<p class="mb-1.5 text-label text-ink-3">Filter</p>
					<div class="flex flex-wrap gap-1">
						{#each describeFilter(filter) as part (part)}<Badge tone="outline">{part}</Badge>{/each}
					</div>
					<div class="mt-3 flex flex-wrap items-center gap-2">
						{#if result.alert.watching}
							<p class="w-full text-label text-ink-2">You have an active alert for this filter.</p>
						{:else}
							{@const fired = result.alert}
							<Button
								size="sm"
								variant="primary"
								disabled={full}
								onclick={() => watchAgain(filter, fired)}
							>
								<Bell class="size-4" /> Watch again
							</Button>
						{/if}
						<Button size="sm" href="/analyze?filter={encodeFilter(filter)}">
							<Search class="size-4" /> Search with this filter
						</Button>
						{#if full && !result.alert.watching}
							<p class="w-full text-label text-ink-2">
								You have as many price alerts as you can. Delete one to watch this again.
							</p>
						{/if}
					</div>
				</div>
			{/if}

			<Panel
				level={3}
				title="{result.matches.length} {result.matches.length === 1 ? 'server' : 'servers'} matched"
				class="-mx-5 px-5"
			>
				{#if result.matches.length === 0}
					<p class="text-sm text-ink-2">No match details were recorded for this alert.</p>
				{:else}
					<ul class="divide-y divide-line border-y border-line text-sm">
						{#each result.matches as m (m.id)}
							<li class="flex gap-3 py-3">
								<div class="min-w-0 flex-1">
									<p class="font-medium text-ink">{m.listing?.cpu ?? `Auction #${m.id}`}</p>
									{#if m.listing}
										<p class="text-label text-ink-2">
											{m.listing.ram_size} GB · {storageLines(m.listing).join(' · ') || 'no drives'}
										</p>
										<p class="text-label text-ink-3">{datacenterName(m.listing.datacenter)}</p>
									{/if}
									<div class="mt-1.5">
										{#if m.available && m.listing}
											<Button
												size="sm"
												variant="ghost"
												href={hetznerUrl(m.listing, 'alert')}
												target="_blank"
												rel="noopener"
											>
												Still offered: open at Hetzner <ExternalLink class="size-3.5" />
											</Button>
										{:else}
											<Badge>No longer offered</Badge>
										{/if}
									</div>
								</div>
								<div class="shrink-0 text-right">
									<p class="figure font-medium">{prefs.price(price(m))}</p>
									<p class="text-label text-ink-3">when matched</p>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</Panel>
		</div>
	{/if}
</Dialog>
