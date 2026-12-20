<script lang="ts">
	import { monthlyPrice, type Listing } from '@server-radar/core';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Hint from '#lib/ui/Hint.svelte';
	import Sparkline from '#lib/charts/Sparkline.svelte';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { datacenterName, relativeTime, storageLines } from '#lib/format.ts';
	import { configKey, type ListingGroup } from '#lib/listings.ts';
	import { LINE_MIN_DAYS, priceVerdict, type PriceContext } from '#lib/price-context.ts';
	import { scrollFade } from '#lib/ui/scroll-fade.ts';

	/**
	 * The result list. A table on wide screens, stacked rows on phones; one row
	 * per group of identical machines (a group of one when grouping is off).
	 */
	let {
		groups,
		onselect,
		pageSize = 50,
		contexts = {},
		against = 'usual'
	}: {
		groups: ListingGroup[];
		onselect: (group: ListingGroup) => void;
		pageSize?: number;
		/**
		 * What each machine usually costs, by configKey; empty shows no comparison.
		 * Null while it loads: auction rows keep its line free, so they do not grow
		 * when it arrives.
		 */
		contexts?: Record<string, PriceContext> | null;
		/** What a row compares its price with: the usual one, or the 90-day low when sorted by it. */
		against?: 'usual' | 'low';
	} = $props();

	// Back to the first page whenever the results change.
	let shown = $derived.by(() => {
		void groups;
		return pageSize;
	});
	const visible = $derived(groups.slice(0, shown));
	/** The column of price lines: kept while the comparison loads, gone where no row has one. */
	const trends = $derived(
		contexts === null ||
			groups.some((g) => (contexts[configKey(g.listings[0])]?.days ?? 0) >= LINE_MIN_DAYS)
	);

	function price(l: Listing) {
		return monthlyPrice(l, prefs.view);
	}

	function extras(l: Listing): string[] {
		return [
			l.is_ecc && 'ECC',
			l.with_gpu && 'GPU',
			l.with_inic && 'Intel NIC',
			l.with_hwr && 'HW RAID',
			l.with_rps && 'Redundant PSU'
		].filter((x): x is string => Boolean(x));
	}

	function dropNote(l: Listing): string | null {
		if (l.server_type === 'standard') return 'fixed price';
		if (l.fixed_price || !l.next_reduce_at) return 'no further drops';
		// Past its time: Hetzner has dropped it, and the next import shows the new price.
		if (Date.parse(l.next_reduce_at) <= Date.now()) return 'drops now';
		return `drops ${relativeTime(l.next_reduce_at)}`;
	}
</script>

{#snippet cpuCell(group: ListingGroup)}
	{@const l = group.listings[0]}
	<button
		type="button"
		class="text-left font-medium text-ink underline-offset-2 hover:underline focus-visible:underline"
		onclick={(e) => {
			e.stopPropagation();
			onselect(group);
		}}
	>
		{l.cpu_count > 1 ? `${l.cpu_count}× ` : ''}{l.cpu}
	</button>
	<p class="text-label text-ink-3">
		{#if l.cpu_cores}{l.cpu_cores} cores · {l.cpu_threads} threads{:else}—{/if}
	</p>
	{#if l.server_type === 'standard' || extras(l).length}
		<div class="mt-1 flex flex-wrap gap-1">
			{#if l.server_type === 'standard'}<Badge tone="outline">Standard</Badge>{/if}
			{#each extras(l) as extra (extra)}<Badge>{extra}</Badge>{/each}
		</div>
	{/if}
{/snippet}

{#snippet priceCell(group: ListingGroup)}
	{@const l = group.listings[0]}
	{@const note = dropNote(l)}
	{@const verdict = contexts && priceVerdict(l, contexts[configKey(l)], prefs.view)}
	<p class="figure text-base font-medium text-ink">{prefs.price(price(l))}</p>
	{#if verdict}
		<p
			class="text-label whitespace-nowrap {verdict.tone === 'good' && against === 'usual'
				? 'text-good'
				: 'text-ink-3'}"
			title="Usually {prefs.price(verdict.usual)} for this machine; 90-day low {prefs.price(
				verdict.low
			)}"
		>
			{#if verdict.atLow}<Badge tone="good" class="h-[1.125rem] align-top">
					{verdict.text}
				</Badge>{:else}{against === 'low' ? verdict.lowText : verdict.text}{/if}
		</p>
	{:else if contexts === null && l.server_type === 'auction'}
		<p class="text-label" aria-hidden="true">&nbsp;</p>
	{/if}
	{#if group.listings.length > 1}
		<p class="text-label text-ink-2">
			+{group.listings.length - 1} more up to {prefs.price(price(group.listings.at(-1)!), true)}
		</p>
	{:else if note}
		<p
			class="text-label whitespace-nowrap text-ink-3"
			title={note.startsWith('drops') ? 'Hetzner’s next scheduled price drop' : undefined}
		>
			{#if note.startsWith('drops')}<TrendingDown
					class="inline size-3 align-[-1px]"
					aria-hidden="true"
				/>{/if}
			{note}
		</p>
	{/if}
{/snippet}

{#snippet trendCell(l: Listing)}
	{@const context = contexts?.[configKey(l)]}
	{@const verdict = priceVerdict(l, context, prefs.view)}
	{#if context && verdict && context.days >= LINE_MIN_DAYS}
		<!-- Net prices: VAT, IPv4 and the currency move every point alike, so the shape is the same. -->
		<Sparkline
			values={context.daily}
			now={l.price}
			usual={context.usual}
			good={verdict.tone === 'good'}
			label="Price over 90 days, lowest {prefs.price(verdict.low)}"
		/>
	{:else if contexts}
		<!-- Nothing to draw, rather than nothing loaded yet. -->
		<span class="text-ink-3">—</span>
	{/if}
{/snippet}

<!-- Wide screens: the table needs about 780px beside the filter sidebar. -->
<div use:scrollFade class="scroll-fade hidden overflow-x-auto xl:block">
	<table class="table-ui">
		<thead>
			<tr>
				<th scope="col">CPU</th>
				<th scope="col">Memory</th>
				<th scope="col">Storage</th>
				<th scope="col">Location</th>
				{#if trends}
					<th scope="col">
						<span class="inline-flex items-center gap-1">
							90 days
							<Hint
								label="About the price lines"
								text="The cheapest offer of the same configuration on each of the last 90 days. The dot is this server’s price, the dotted line what the configuration usually costs. A configuration listed on fewer than {LINE_MIN_DAYS} of those days has no line."
							/>
						</span>
					</th>
				{/if}
				<th scope="col" class="text-right">Price / month</th>
			</tr>
		</thead>
		<tbody>
			{#each visible as group (group.key + group.listings[0].id)}
				{@const l = group.listings[0]}
				<tr class="cursor-pointer" onclick={() => onselect(group)}>
					<td class="min-w-56">{@render cpuCell(group)}</td>
					<td class="figure whitespace-nowrap">{l.ram_size} GB</td>
					<td class="min-w-40 text-ink-2">
						{#each storageLines(l) as line (line)}<div>{line}</div>{:else}—{/each}
					</td>
					<td class="whitespace-nowrap text-ink-2">
						{group.listings.length > 1
							? `${new Set(group.listings.map((m) => m.datacenter)).size} locations`
							: datacenterName(l.datacenter)}
					</td>
					{#if trends}<td class="w-30">{@render trendCell(l)}</td>{/if}
					<td class="w-40 text-right whitespace-nowrap">{@render priceCell(group)}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<!-- Phones, tablets and narrow windows -->
<ul class="divide-y divide-line border-y border-line xl:hidden">
	{#each visible as group (group.key + group.listings[0].id)}
		{@const l = group.listings[0]}
		<li class="flex gap-3 px-1 py-3">
			<div class="min-w-0 flex-1">
				{@render cpuCell(group)}
				<p class="mt-1 text-label text-ink-2">
					{l.ram_size} GB · {storageLines(l).join(' · ') || 'no drives'}
				</p>
				<p class="text-label text-ink-3">{datacenterName(l.datacenter)}</p>
			</div>
			<div class="shrink-0 text-right">{@render priceCell(group)}</div>
		</li>
	{/each}
</ul>

{#if groups.length > shown}
	<div class="mt-4 flex justify-center">
		<Button onclick={() => (shown += pageSize)}>
			Show {Math.min(pageSize, groups.length - shown)} more of {groups.length - shown}
		</Button>
	</div>
{/if}
