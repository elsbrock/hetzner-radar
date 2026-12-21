<script lang="ts">
	import { monthlyPrice, type Listing } from '@server-radar/core';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Hint from '#lib/ui/Hint.svelte';
	import Sparkline from '#lib/charts/Sparkline.svelte';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { datacenterName, relativeTime, storageLines } from '#lib/format.ts';
	import { configKey, type ListingGroup, type SortKey } from '#lib/listings.ts';
	import { LINE_MIN_DAYS, priceVerdict, type PriceContext } from '#lib/price-context.ts';
	import { scrollFade } from '#lib/ui/scroll-fade.ts';

	/**
	 * The result list. A table on wide screens, stacked rows on phones; one row
	 * per group of identical machines (a group of one when grouping is off). The
	 * table's column headings sort it.
	 */
	let {
		groups,
		onselect,
		sort,
		onsort,
		pageSize = 50,
		contexts = {}
	}: {
		groups: ListingGroup[];
		onselect: (group: ListingGroup) => void;
		/** The order the groups are in. */
		sort: SortKey;
		onsort: (sort: SortKey) => void;
		pageSize?: number;
		/**
		 * What each machine usually costs, by configKey; empty shows no comparison.
		 * Null while it loads: auction rows keep its line free, so they do not grow
		 * when it arrives.
		 */
		contexts?: Record<string, PriceContext> | null;
	} = $props();

	/** What a row compares its price with: the usual one, or the 90-day low when sorted by it. */
	const against = $derived(sort === 'low' || sort === 'low-desc' ? 'low' : 'usual');

	/** Each column's orders; the first is what its first click gives. */
	const COLUMNS = {
		cpu: { ascending: 'cpu-asc', descending: 'cpu', first: 'cpu' },
		memory: { ascending: 'ram-asc', descending: 'ram', first: 'ram' },
		storage: { ascending: 'storage-asc', descending: 'storage', first: 'storage' },
		location: { ascending: 'location', descending: 'location-desc', first: 'location' },
		trend: { ascending: 'low', descending: 'low-desc', first: 'low' },
		price: { ascending: 'price', descending: 'price-desc', first: 'price' }
	} satisfies Record<string, { ascending: SortKey; descending: SortKey; first: SortKey }>;
	type Column = keyof typeof COLUMNS;

	function direction(column: Column): 'ascending' | 'descending' | undefined {
		const { ascending, descending } = COLUMNS[column];
		return sort === ascending ? 'ascending' : sort === descending ? 'descending' : undefined;
	}

	function sortBy(column: Column) {
		const { ascending, descending, first } = COLUMNS[column];
		const now = direction(column);
		onsort(now ? (now === 'ascending' ? descending : ascending) : first);
	}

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

	/** Where a group's servers are. Sorted by location, the one it is sorted by leads. */
	function locations({ listings }: ListingGroup): string {
		const first = datacenterName(listings[0].datacenter);
		const count = new Set(listings.map((l) => l.datacenter)).size;
		if (count === 1) return first;
		return direction('location') ? `${first} +${count - 1}` : `${count} locations`;
	}

	function dropNote(l: Listing): string | null {
		if (l.server_type === 'standard') return 'fixed price';
		if (l.fixed_price || !l.next_reduce_at) return 'no further drops';
		// Past its time: Hetzner has dropped it, and the next import shows the new price.
		if (Date.parse(l.next_reduce_at) <= Date.now()) return 'drops now';
		return `drops ${relativeTime(l.next_reduce_at)}`;
	}
</script>

{#snippet heading(column: Column, label: string)}
	{@const now = direction(column)}
	{@const { ascending, first } = COLUMNS[column]}
	{@const Arrow = (now ? now === 'ascending' : first === ascending) ? ArrowUp : ArrowDown}
	<!-- The whole cell takes the click (its heading is `relative`). -->
	<button
		type="button"
		class="group inline-flex items-center gap-1 align-middle uppercase underline-offset-4 after:absolute after:inset-0 hover:text-ink hover:underline {now
			? 'text-ink'
			: ''} {column === 'price' ? 'flex-row-reverse' : ''}"
		onclick={() => sortBy(column)}
	>
		{label}
		<!-- Its place is kept, so a heading does not move when it is sorted by. -->
		<Arrow
			class="size-3 {now ? '' : 'opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60'}"
			aria-hidden="true"
		/>
	</button>
{/snippet}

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
		{@const others = group.listings.slice(1).map(price)}
		{@const least = Math.min(...others)}
		<p class="text-label text-ink-2">
			+{others.length} more {least < price(l)
				? `from ${prefs.price(least, true)}`
				: `up to ${prefs.price(Math.max(...others), true)}`}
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
				<th scope="col" class="relative" aria-sort={direction('cpu')}>
					{@render heading('cpu', 'CPU')}
				</th>
				<th scope="col" class="relative" aria-sort={direction('memory')}>
					{@render heading('memory', 'Memory')}
				</th>
				<th scope="col" class="relative" aria-sort={direction('storage')}>
					{@render heading('storage', 'Storage')}
				</th>
				<th scope="col" class="relative" aria-sort={direction('location')}>
					{@render heading('location', 'Location')}
				</th>
				{#if trends}
					<th scope="col" class="relative" aria-sort={direction('trend')}>
						<span class="inline-flex items-center gap-1 align-middle">
							{@render heading('trend', '90 days')}
							<span class="relative z-10 flex">
								<Hint
									label="About the price lines"
									text="The cheapest offer of the same configuration on each of the last 90 days. The dot is this server’s price, the dotted line what the configuration usually costs. A configuration listed on fewer than {LINE_MIN_DAYS} of those days has no line."
								/>
							</span>
						</span>
					</th>
				{/if}
				<th scope="col" class="relative text-right" aria-sort={direction('price')}>
					{@render heading('price', 'Price / month')}
				</th>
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
						{locations(group)}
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
