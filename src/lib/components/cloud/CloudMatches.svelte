<script lang="ts">
	import { monthlyPrice } from '@server-radar/core';
	import type { CloudMatch, CloudOffer } from '#lib/cloud-compare.ts';
	import { serialiseScope } from '#lib/cloud.ts';
	import { prefs } from '#lib/prefs.svelte.ts';

	/**
	 * The Hetzner Cloud types closest to a search, beside the dedicated servers
	 * it found. Each row opens the type on the cloud status page, with its stock
	 * history, the way to order it and alerts.
	 */
	let { match, class: className = '' }: { match: CloudMatch; class?: string } = $props();
	const uid = $props.id();

	function href({ type, location }: CloudOffer, soldOut: boolean): string {
		const scope = soldOut
			? ({ kind: 'serverType', serverTypeId: type.id } as const)
			: ({ kind: 'pair', serverTypeId: type.id, locationId: location.id } as const);
		return `/cloud-status?hist=${serialiseScope(scope)}`;
	}
</script>

{#snippet row(offer: CloudOffer, soldOut: boolean)}
	<li
		class="relative flex items-baseline justify-between gap-3 border-b border-line py-2 transition-colors hover:bg-surface-2"
	>
		<span class="min-w-0">
			<a
				href={href(offer, soldOut)}
				aria-describedby="cloud-{uid}-{offer.type.id}-size cloud-{uid}-{offer.type.id}-price"
				class="figure text-sm font-medium uppercase after:absolute after:inset-0 hover:text-ink focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus) {soldOut
					? 'text-ink-2'
					: 'text-ink'}"
			>
				{offer.type.name}
			</a>
			<span id="cloud-{uid}-{offer.type.id}-size" class="block text-label text-ink-3">
				{offer.type.cores}
				{offer.type.cpu_type} vCPU · {offer.type.memory} GB
			</span>
		</span>
		<span id="cloud-{uid}-{offer.type.id}-price" class="shrink-0 text-right">
			<span class="figure block text-sm {soldOut ? 'text-ink-3' : 'font-medium text-ink'}">
				{prefs.price(monthlyPrice(offer.price, prefs.view))}
			</span>
			<span class="block text-label text-ink-3">
				{soldOut ? 'sold out in EU' : offer.location.city}
			</span>
		</span>
	</li>
{/snippet}

<section aria-labelledby="cloud-{uid}" class={className}>
	<h2 id="cloud-{uid}" class="text-sm font-medium text-ink">Closest in Hetzner Cloud</h2>
	<ul class="mt-2 border-t border-line-strong">
		{#each match.inStock as offer (offer.type.id)}{@render row(offer, false)}{/each}
		{#if match.soldOut}{@render row(match.soldOut, true)}{/if}
	</ul>
</section>
