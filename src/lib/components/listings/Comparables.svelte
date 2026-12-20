<script lang="ts">
	import type { Snippet } from 'svelte';
	import { monthlyPrice } from '@server-radar/core';
	import Badge from '#lib/ui/Badge.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { storageLines } from '#lib/format.ts';
	import type { Comparable } from '#lib/comparable.ts';

	/**
	 * What else could do this server's job: other configurations, and other
	 * CPUs. Every row, and "Show all", opens the search filtered to just that.
	 */
	let {
		comparable,
		same
	}: {
		comparable: Comparable;
		/** The way to this very configuration, under the others. */
		same: Snippet;
	} = $props();

	const configurations = $derived(comparable.configurations);
	const cpus = $derived(comparable.cpus);
	const hasOthers = $derived(cpus.rows.some((c) => !c.own));
	const memory = $derived(
		comparable.ram[0] === comparable.ram[1]
			? `${comparable.ram[0]} GB`
			: `${comparable.ram[0]} to ${comparable.ram[1]} GB`
	);

	const href = (filter: string) => `/analyze?filter=${filter}`;

	function speed(faster: number | null): string {
		const pct = Math.round((faster ?? 0) * 100);
		return pct === 0 ? 'Same speed' : pct > 0 ? `${pct}% faster` : `${-pct}% slower`;
	}

	const row =
		'relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-line py-2.5 transition-colors hover:bg-surface-2';
	const cover =
		'font-medium text-ink after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus)';
</script>

{#snippet showAll(what: string, total: number, filter: string)}
	<a
		class="link text-label whitespace-nowrap"
		href={href(filter)}
		aria-label="Show all {total} {what}"
	>
		Show all <span class="figure">{total}</span>
	</a>
{/snippet}

<Panel level={3} title="Comparable configurations" class="-mx-5 px-5">
	{#snippet actions()}
		{#if configurations.rows.length}
			{@render showAll('comparable servers', configurations.total, configurations.filter)}
		{/if}
	{/snippet}
	{#if configurations.rows.length}
		<p class="mb-2 text-label text-ink-3">
			{hasOthers ? 'CPUs within 15% in speed' : 'The same CPU'}, {memory} of memory and similar storage.
		</p>
		<ul class="border-t border-line text-sm">
			{#each configurations.rows as c (c.listing.id)}
				{@const l = c.listing}
				{@const name = `${l.cpu_count > 1 ? `${l.cpu_count}× ` : ''}${l.cpu}`}
				{@const spec = `${l.ram_size} GB${l.is_ecc ? ' ECC' : ''} · ${storageLines(l).join(' · ') || 'no drives'}`}
				{@const price = prefs.price(monthlyPrice(l, prefs.view))}
				<li class={row}>
					<div class="min-w-0">
						<!-- Rows often share a CPU, so the link's name carries what tells them apart. -->
						<a href={href(c.filter)} class={cover} aria-label="{name}, {spec}, {price}">{name}</a>
						{#if l.server_type === 'standard'}<Badge tone="outline" class="ml-1">
								Standard
							</Badge>{/if}
						<p class="text-label text-ink-2">{spec}</p>
					</div>
					<div class="text-right">
						<p class="figure font-medium text-ink">{price}</p>
						<p class="text-label text-ink-3"><span class="figure">{c.count}</span> listed</p>
					</div>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="text-sm text-ink-2">No comparable configuration is listed right now.</p>
	{/if}
	<div class="mt-3">{@render same()}</div>
</Panel>

<Panel level={3} title="Comparable CPUs" class="-mx-5 px-5">
	{#snippet actions()}
		{#if hasOthers}
			{@render showAll('servers with these CPUs', cpus.total, cpus.filter)}
		{/if}
	{/snippet}
	<p class="mb-2 text-label text-ink-3">
		{#if hasOthers}
			Within 15% in Geekbench 6 multi-core score, with at least {comparable.ram[0]} GB of memory.
		{:else}
			No comparable CPU is listed with at least {comparable.ram[0]} GB of memory right now.
		{/if}
	</p>
	{#if cpus.rows.length}
		<ul class="border-t border-line text-sm">
			{#each cpus.rows as c (c.cpu)}
				<li class={row}>
					<div class="min-w-0">
						<a href={href(c.filter)} class={cover}>{c.cpu}</a>
						<p class="text-label text-ink-2">
							{c.own ? 'This CPU, any storage' : speed(c.faster)}
						</p>
					</div>
					<div class="text-right">
						<p class="text-label text-ink-3">
							from <span class="figure text-sm font-medium text-ink">
								{prefs.price(monthlyPrice(c.cheapest, prefs.view))}
							</span>
						</p>
						<p class="text-label text-ink-3"><span class="figure">{c.count}</span> listed</p>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</Panel>
