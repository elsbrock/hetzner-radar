<script lang="ts">
	import { applyView, hetznerUrl, type Listing } from '@server-radar/core';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Search from '@lucide/svelte/icons/search';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { datacenterName, formatDay, storageLines } from '#lib/format.ts';
	import { describeFilter } from '#lib/filter-summary.ts';
	import { encodeFilter } from '#lib/filter.ts';
	import { parseFilter } from '@server-radar/core';

	/** The servers a fired price alert matched (`/alerts?view=<id>`). */
	let { open = $bindable(false), alertId }: { open?: boolean; alertId: string | null } = $props();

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

	function price(m: Match) {
		return applyView(m.price, m.listing?.ipv4_price ?? 1.7, prefs.view);
	}
</script>

<Dialog
	bind:open
	variant="sheet"
	title={result?.alert.name ?? 'Matched servers'}
	description={result
		? `Fired ${formatDay(result.alert.triggered_at)} at ${prefs.price(result.alert.trigger_price)}, target ${prefs.price(result.alert.price, true)}`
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
					<Button size="sm" class="mt-3" href="/analyze?filter={encodeFilter(filter)}">
						<Search class="size-4" /> Search with this filter
					</Button>
				</div>
			{/if}

			<section>
				<h3 class="mb-2 text-sm font-semibold">
					{result.matches.length}
					{result.matches.length === 1 ? 'server' : 'servers'} matched
				</h3>
				{#if result.matches.length === 0}
					<p class="text-sm text-ink-2">No match details were recorded for this alert.</p>
				{:else}
					<ul class="divide-y divide-line border-y border-line">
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
			</section>
		</div>
	{/if}
</Dialog>
