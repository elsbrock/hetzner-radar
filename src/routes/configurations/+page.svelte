<script lang="ts">
	import { onMount } from 'svelte';
	import {
		IPV4_MONTHLY_FALLBACK_EUR,
		applyView,
		createDefaultFilter,
		monthlyPrice,
		type Listing,
		type ServerFilter
	} from '@server-radar/core';
	import Bell from '@lucide/svelte/icons/bell';
	import Seo from '#lib/components/shell/Seo.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import AlertDialog from '#lib/components/alerts/AlertDialog.svelte';
	import ListingSheet from '#lib/components/listings/ListingSheet.svelte';
	import Button from '#lib/ui/Button.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Hint from '#lib/ui/Hint.svelte';
	import PriceMark from '#lib/components/deals/PriceMark.svelte';
	import { answer, NEEDS, priceLevel, type Need, type NeedId } from '#lib/deals.ts';
	import Sparkline from '#lib/charts/Sparkline.svelte';
	import { configKey } from '#lib/listings.ts';
	import { LINE_MIN_DAYS, priceVerdict, type PriceContext } from '#lib/price-context.ts';
	import { encodeFilter } from '#lib/filter.ts';
	import { USD_PER_EUR, storageLines } from '#lib/format.ts';
	import { refreshEvery } from '#lib/live.ts';
	import { prefs } from '#lib/prefs.svelte.ts';

	let { data } = $props();

	onMount(() => refreshEvery('app:listings'));

	const verdict = $derived(answer(data.offers));

	/** What each need usually costs in the auction, net; without it the page goes without. */
	let usual: Partial<Record<NeedId, number>> = $state({});
	/** What each machine usually costs, for the sheet. */
	let contexts: Record<string, PriceContext> = $state({});
	onMount(() => {
		const get = (path: string) => fetch(path).then((r) => (r.ok ? r.json() : null));
		get('/api/usual-prices')
			.then((body) => (usual = body?.needs ?? {}))
			.catch(() => {});
		get('/api/price-context')
			.then((body) => (contexts = body?.configs ?? {}))
			.catch(() => {});
	});
	const lede = $derived(
		verdict
			? [verdict, priceLevel(data.offers, usual)].filter(Boolean).join(' ')
			: 'The cheapest servers in the auction for five needs.'
	);
	function usualPrice(id: NeedId): number | null {
		const net = usual[id];
		return net === undefined ? null : applyView(net, IPV4_MONTHLY_FALLBACK_EUR, prefs.view);
	}

	let selected: Listing[] = $state([]);
	let sheetOpen = $state(false);
	function open(l: Listing) {
		selected = [l];
		sheetOpen = true;
	}

	let alertOpen = $state(false);
	let alertFilter: ServerFilter = $state(createDefaultFilter());
	let alertPrice: number | null = $state(null);
	let alertSubject: string | undefined = $state();
	let alertServer: number | null = $state(null);
	/** Suggests a price in the visitor's currency, from one in EUR. */
	function createAlert(
		filter: ServerFilter,
		eur: number | null,
		{ subject, server = null }: { subject?: string; server?: number | null }
	) {
		alertFilter = filter;
		alertServer = server;
		alertSubject = subject;
		alertPrice =
			eur === null ? null : Math.floor(prefs.currency === 'USD' ? eur * USD_PER_EUR : eur);
		sheetOpen = false;
		alertOpen = true;
	}
	function alertFor(need: Need) {
		const cheapest = data.offers[need.id].auction[0];
		createAlert(
			need.filter(),
			usualPrice(need.id) ?? (cheapest ? monthlyPrice(cheapest, prefs.view) : null),
			{ subject: `with ${need.title.replace(/^A /, 'a ')}` }
		);
	}

	const search = (filter: ServerFilter) => `/analyze?filter=${encodeFilter(filter)}`;
	const gpuHref = $derived.by(() => {
		const f = createDefaultFilter();
		f.extrasGPU = true;
		return search(f);
	});

	/** A server's monthly price, whole: the overview is for comparing. */
	const whole = (l: Listing) => prefs.price(monthlyPrice(l, prefs.view), true);
	const setupFee = (l: Listing) => prefs.price(applyView(l.setup_price, 0, prefs.view), true);

	const drives = (l: Listing) => storageLines(l).join(' · ') || 'no drives';
	/** "20 cores · 64 GB · 2 × 1 TB NVMe": short enough for one line; the sheet has the rest. */
	const specLine = (need: Need, l: Listing) =>
		[need.measure?.(l), `${l.ram_size} GB`, drives(l)].filter(Boolean).join(' · ');

	/** The end of the price scale, a round figure past the highest price, in EUR. */
	const scaleEnd = $derived.by(() => {
		const rate = prefs.currency === 'USD' ? USD_PER_EUR : 1;
		const highest = Math.max(
			...NEEDS.flatMap(({ id }) => [
				...[data.offers[id].auction[0], data.offers[id].standard].map((l) =>
					l ? monthlyPrice(l, prefs.view) : 0
				),
				usualPrice(id) ?? 0
			])
		);
		return (Math.ceil((highest * rate) / 50 + 0.2) * 50) / rate;
	});
	const at = (eur: number) => `${(eur / scaleEnd) * 100}%`;

	/** "The auction is €204 a month cheaper.", for a scale's tooltip. */
	function gap(id: NeedId): string {
		const { auction, standard, cheaper } = data.offers[id];
		if (!auction[0]) return 'Nothing in the auction fits right now.';
		if (!standard) return 'No standard server fits.';
		if (cheaper === 'even') return 'Both cost about the same.';
		const by = Math.abs(monthlyPrice(auction[0], prefs.view) - monthlyPrice(standard, prefs.view));
		const side = cheaper === 'auction' ? 'The auction' : 'The standard server';
		return `${side} is ${prefs.price(by, true)} a month cheaper.`;
	}

	/** The auction's servers with the standard one where its price puts it. */
	function rows(id: NeedId): Listing[] {
		const { auction, standard } = data.offers[id];
		if (!standard) return auction;
		const price = (l: Listing) => l.price + l.ipv4_price;
		const at = auction.findIndex((l) => price(l) > price(standard));
		return auction.toSpliced(at === -1 ? auction.length : at, 0, standard);
	}
</script>

<Seo
	title="Best Hetzner Dedicated Server Deals"
	description="Is the Hetzner server auction worth it right now? The cheapest servers for storage, memory, NVMe, cores and CPU speed, next to Hetzner’s standard servers."
	path="/configurations"
/>

{#snippet status()}
	<LiveStatus at={data.generatedAt} state={data.state} count={data.listed} />
{/snippet}

<ConsoleHeader
	title={verdict ? 'Is the auction worth it right now?' : 'The best deals in the auction right now'}
	{lede}
	{status}
/>

{#snippet scale(need: Need)}
	{@const { auction, standard, cheaper } = data.offers[need.id]}
	{@const typical = usualPrice(need.id)}
	{@const a = auction[0] ? monthlyPrice(auction[0], prefs.view) : null}
	{@const s = standard ? monthlyPrice(standard, prefs.view) : null}
	<Hint label="Prices for {need.title}" class="group block h-10 w-full" tipClass="w-80 p-3">
		<span class="relative block h-px bg-line group-hover:bg-line-strong">
			{#if a !== null && s !== null}
				<span
					class="absolute top-1/2 h-0.5 -translate-y-1/2 bg-ink-3"
					style:left={at(Math.min(a, s))}
					style:width={at(Math.abs(a - s))}
				></span>
			{/if}
			{#if typical !== null}
				<span class="absolute top-1/2 flex -translate-1/2" style:left={at(typical)}>
					<PriceMark of="usual" />
				</span>
			{/if}
			{#if s !== null}
				<span class="absolute top-1/2 flex -translate-1/2" style:left={at(s)}>
					<PriceMark of="standard" good={cheaper === 'standard'} class="size-3" />
				</span>
			{/if}
			{#if a !== null}
				<span class="absolute top-1/2 flex -translate-1/2" style:left={at(a)}>
					<PriceMark of="auction" good={cheaper === 'auction'} class="size-3" />
				</span>
			{/if}
		</span>
		{#snippet tip()}
			<span class="grid grid-cols-[0.75rem_minmax(0,1fr)_auto] items-center gap-x-2">
				{#if typical !== null}
					<span class="flex justify-center"><PriceMark of="usual" /></span>
					<span>Usually in the auction</span>
					<span class="figure text-right text-ink">{prefs.price(typical, true)}</span>
				{/if}
				{#if auction[0]}
					<span class="mt-2 flex justify-center">
						<PriceMark of="auction" good={cheaper === 'auction'} />
					</span>
					<span class="mt-2">Auction now</span>
					<span class="figure mt-2 text-right text-ink">{whole(auction[0])}</span>
					<span class="col-span-2 col-start-2 truncate text-ink-3">
						{specLine(need, auction[0])}
					</span>
				{/if}
				{#if standard}
					<span class="mt-2 flex justify-center">
						<PriceMark of="standard" good={cheaper === 'standard'} />
					</span>
					<span class="mt-2">
						Standard {standard.information[0] ?? 'server'}{standard.setup_price > 0
							? `, + ${setupFee(standard)} setup`
							: ''}
					</span>
					<span class="figure mt-2 text-right text-ink">{whole(standard)}</span>
					<span class="col-span-2 col-start-2 truncate text-ink-3">
						{specLine(need, standard)}
					</span>
				{/if}
			</span>
			<span class="mt-2.5 block border-t border-line pt-2 text-ink">{gap(need.id)}</span>
		{/snippet}
	</Hint>
{/snippet}

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if verdict}
		<table class="table-ui mt-6 [&_tr>:first-child]:pl-0 [&_tr>:last-child]:pr-0">
			<caption class="sr-only">
				What each need costs a month: usually in the auction, in the auction now, and as a standard
				server
			</caption>
			<thead>
				<tr class="max-sm:[&>th]:px-1.5 max-sm:[&>th]:tracking-normal">
					<th scope="col">You need</th>
					<th scope="col" class="w-1/2 max-lg:hidden">
						<span class="flex justify-between" aria-hidden="true">
							<span>{prefs.price(0, true)}</span><span>{prefs.price(scaleEnd, true)}</span>
						</span>
						<span class="sr-only">Compared</span>
					</th>
					{#each [['usual', 'Usually'], ['auction', 'Auction'], ['standard', 'Standard']] as const as [mark, name] (mark)}
						<th scope="col">
							<span class="flex items-center justify-end gap-2">
								<PriceMark of={mark} class="max-lg:hidden" />{name}
							</span>
						</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each NEEDS as need (need.id)}
					{@const { auction, standard, cheaper } = data.offers[need.id]}
					{@const typical = usualPrice(need.id)}
					{@const price = 'figure text-right text-base max-sm:px-1.5'}
					{@const best = 'font-semibold text-good'}
					<tr class="hover:bg-transparent [&>*]:align-middle">
						<th
							scope="row"
							class="border-line py-3 font-sans text-sm tracking-normal whitespace-normal text-ink normal-case sm:text-base"
						>
							<a class="underline-offset-4 hover:underline" href="#{need.anchor}">{need.title}</a>
						</th>
						<td class="py-1 max-lg:hidden">{@render scale(need)}</td>
						<td class="{price} text-ink-3">{typical === null ? '' : prefs.price(typical, true)}</td>
						<td class="{price} {cheaper === 'auction' ? best : 'text-ink'}">
							{auction[0] ? whole(auction[0]) : 'none'}
						</td>
						<td class="{price} {cheaper === 'standard' ? best : 'text-ink'}">
							{standard ? whole(standard) : 'none'}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="mt-3 max-w-[95ch] text-label text-ink-3">
			A month, {prefs.vatLabel}, {prefs.includeIpv4 ? 'with' : 'without'} an IPv4 address. Usually is
			the cheapest auction server on a typical day of the last 90. The line beside each auction server
			below is its configuration’s cheapest price on each of those days, the dot green when below usual.
			Standard servers add a setup fee and can take weeks to arrive:
			<a
				class="underline underline-offset-2 hover:text-ink"
				href="https://docs.hetzner.com/general/infrastructure-and-availability/order-processing"
				target="_blank"
				rel="noopener"
			>
				delivery times
			</a>.
		</p>
	{/if}

	<div class="mt-14 grid gap-x-10 gap-y-12 md:grid-cols-2 xl:grid-cols-3">
		{#each NEEDS as need (need.id)}
			{@const { count } = data.offers[need.id]}
			{@const servers = rows(need.id)}
			<section
				id={need.anchor}
				class="min-w-0 scroll-mt-20 border-t border-line-strong pt-4"
				aria-labelledby="{need.id}-title"
			>
				<h2 id="{need.id}-title" class="text-title">
					{need.title}{#if need.note}<span class="ml-1"><Hint text={need.note} /></span>{/if}
				</h2>
				{#if servers.length}
					<ul class="mt-2">
						{#each servers as l, i (l.id)}
							{@const context = contexts[configKey(l)]}
							{@const verdict = priceVerdict(l, context, prefs.view)}
							<li class="relative border-b border-line py-2.5 text-sm hover:bg-surface-2">
								<div class="flex items-baseline gap-2">
									<button
										type="button"
										class="truncate text-left text-ink after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus) {i ===
										0
											? 'font-semibold'
											: ''}"
										onclick={() => open(l)}
									>
										{l.cpu}
									</button>
									{#if l.server_type === 'standard'}
										<span class="shrink-0 text-label text-ink-3">
											Standard {l.information[0] ?? ''}
										</span>
									{/if}
									<span class="ml-auto flex shrink-0 items-center gap-3 self-center">
										{#if context && verdict && context.days >= LINE_MIN_DAYS}
											<!-- Net prices: VAT, IPv4 and the currency move every point alike. -->
											<Sparkline
												values={context.daily}
												now={l.price}
												usual={context.usual}
												good={verdict.tone === 'good'}
												label="Price over 90 days, {verdict.text}"
												width={64}
												height={18}
											/>
										{/if}
										<span class="figure text-ink {i === 0 ? 'font-semibold' : ''}">
											{prefs.price(monthlyPrice(l, prefs.view))}
										</span>
									</span>
								</div>
								<p class="truncate text-label text-ink-3" title={specLine(need, l)}>
									{specLine(need, l)}
								</p>
							</li>
						{/each}
					</ul>
				{/if}
				<div class="mt-3 flex items-center justify-between gap-4 text-sm text-ink-2">
					{#if count > 0}
						<a
							class="underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-current"
							href={search(need.filter())}
						>
							{count === 1 ? 'See it in the search' : `Show all ${count} in the auction`}
						</a>
					{:else}
						<span>Nothing in the auction fits right now.</span>
					{/if}
					<button
						type="button"
						class="inline-flex shrink-0 items-center gap-1.5 underline-offset-4 hover:text-ink hover:underline"
						onclick={() => alertFor(need)}
					>
						<Bell class="size-3.5" aria-hidden="true" /> Alert me
					</button>
				</div>
			</section>
		{/each}

		<section class="min-w-0 border-t border-line-strong pt-4" aria-labelledby="else-title">
			<h2 id="else-title" class="text-title">Something else?</h2>
			<p class="mt-2 text-sm text-ink-2">
				Search every server by CPU, memory, drives, location and price{#if data.gpuCount > 0}, or
					see
					<a
						class="underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-current"
						href={gpuHref}
					>
						the {data.gpuCount === 1 ? 'one' : data.gpuCount} with a GPU
					</a>{/if}.
			</p>
			<Button href="/analyze" class="mt-4">Search all servers</Button>
		</section>
	</div>
</div>

<ListingSheet
	bind:open={sheetOpen}
	listings={selected}
	{contexts}
	onalert={(filter, eur, server) => createAlert(filter, eur, { server })}
/>

<AlertDialog
	bind:open={alertOpen}
	filter={alertFilter}
	server={alertServer}
	subject={alertSubject}
	suggestedPrice={alertPrice}
	signedIn={data.signedIn}
	channels={data.channels}
/>
