<script lang="ts">
	import { createDefaultFilter, monthlyPrice } from '@server-radar/core';
	import { COMPARED_MEMORY, type CloudOffer, type MemoryComparison } from '#lib/cloud-compare.ts';
	import { encodeFilter } from '#lib/filter.ts';
	import { shortCpu } from '#lib/filter-summary.ts';
	import { prefs } from '#lib/prefs.svelte.ts';

	/**
	 * Per memory size, the cheapest cloud type in stock against the cheapest
	 * auction server, so it shows from what size a dedicated server pays off.
	 */
	let { rows, oncloud }: { rows: MemoryComparison[]; oncloud: (offer: CloudOffer) => void } =
		$props();

	/** The search for auction servers with at least this much memory. */
	function searchUrl(memory: number): string {
		const filter = createDefaultFilter();
		filter.ramInternalSize = [Math.log2(memory), filter.ramInternalSize[1]];
		return `/analyze?filter=${encodeFilter(filter)}`;
	}
</script>

<!-- Without cents from three digits on, as in the matrix above the table. -->
{#snippet amount(price: number, cheaper: boolean)}
	<span class="figure block {cheaper ? 'font-medium text-good' : 'text-ink'}">
		{prefs.price(price, price >= 100)}{#if cheaper}<span class="sr-only">
				, the cheaper one
			</span>{/if}
	</span>
{/snippet}

<table class="table-ui comparison">
	<caption class="sr-only">Cheapest cloud type and auction server by memory</caption>
	<thead>
		<tr>
			<th scope="col">Memory</th>
			<th scope="col">Cloud, in stock</th>
			<th scope="col">Auction</th>
		</tr>
	</thead>
	<tbody>
		{#each rows as { memory, cloud, auction } (memory)}
			{@const cloudPrice = monthlyPrice(cloud.price, prefs.view)}
			{@const auctionPrice = monthlyPrice(auction, prefs.view)}
			<tr>
				<th
					scope="row"
					class="border-line py-2.5 align-top text-sm font-normal tracking-normal text-ink-2 normal-case"
				>
					≥ {memory} GB
				</th>
				<td>
					{@render amount(cloudPrice, cloudPrice < auctionPrice)}
					<button
						type="button"
						class="link cursor-pointer text-label"
						onclick={() => oncloud(cloud)}
					>
						{cloud.type.name.toUpperCase()}
					</button>
					<span class="block text-label text-ink-3">
						{cloud.type.cores}
						{cloud.type.cpu_type} vCPU, {cloud.type.memory}&nbsp;GB
					</span>
				</td>
				<td>
					{@render amount(auctionPrice, auctionPrice < cloudPrice)}
					<span class="block text-label text-ink-2">{shortCpu(auction.cpu)}</span>
					<span class="block text-label text-ink-3">
						{#if auction.cpu_cores}{auction.cpu_cores} cores,{/if}
						{auction.ram_size}&nbsp;GB
					</span>
					<a href={searchUrl(memory)} class="link text-label whitespace-nowrap">
						{memory === COMPARED_MEMORY[0] ? 'All servers' : `All from ${memory} GB`}
					</a>
				</td>
			</tr>
		{/each}
	</tbody>
</table>

<style>
	/* Phones: three columns in 328px, so the two that compare share what the first leaves. */
	@media (width < 40rem) {
		.comparison :global(:is(th, td)) {
			padding-inline: 0 0.5rem;
		}
	}
</style>
