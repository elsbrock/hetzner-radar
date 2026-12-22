<script lang="ts">
	import { onMount } from 'svelte';
	import { monthlyPrice, type Listing } from '@server-radar/core';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Bot from '@lucide/svelte/icons/bot';
	import Seo from '#lib/components/shell/Seo.svelte';
	import LiveStatus from '#lib/components/shell/LiveStatus.svelte';
	import Logo from '#lib/components/shell/Logo.svelte';
	import GitHubMark from '#lib/components/icons/GitHubMark.svelte';
	import Scope from '#lib/components/landing/Scope.svelte';
	import ListingSheet from '#lib/components/listings/ListingSheet.svelte';
	import { DISCORD_URL, GITHUB_URL } from '#lib/components/shell/nav.ts';
	import Button from '#lib/ui/Button.svelte';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { refreshEvery } from '#lib/live.ts';
	import { datacenterName, formatCountdown, formatDate, storageLines } from '#lib/format.ts';
	import { encodeFilter, filterForListing } from '#lib/filter.ts';

	let { data } = $props();

	// The clock the countdowns run on; null until mounted, so the server's time never shows.
	let now: number | null = $state(null);
	onMount(() => {
		now = Date.now();
		const tick = setInterval(() => (now = Date.now()), 1000);
		const stop = refreshEvery('app:listings');
		return () => {
			clearInterval(tick);
			stop();
		};
	});

	let active: number | null = $state(null);
	let sheetOpen = $state(false);
	let opened: Listing[] = $state([]);
	function open(l: Listing) {
		opened = [l];
		sheetOpen = true;
	}
	/** A plain click opens the server here; a modified one keeps the link to its search. */
	function openFrom(event: MouseEvent, l: Listing) {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
		event.preventDefault();
		open(l);
	}

	const HOUR = 3_600_000;
	/** Before the clock starts, the snapshot's own time stands in. */
	const at = $derived(now ?? (data.generatedAt ? Date.parse(data.generatedAt) : 0));
	const soon = $derived(data.dropTimes.filter((t) => t > at && t <= at + HOUR).length);
	const nextDrop = $derived(data.dropTimes.find((t) => t > at) ?? null);
	const board = $derived(
		data.drops.filter((l) => l.next_reduce_at && Date.parse(l.next_reduce_at) > at).slice(0, 5)
	);
	const clock = $derived(
		now === null
			? ''
			: formatDate(now, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
	);

	/** "in 2 h 14 min", for a next drop more than an hour away. */
	function later(ms: number): string {
		const min = Math.round(ms / 60_000);
		if (min < 60) return `${min} min`;
		if (min < 48 * 60) return `${Math.floor(min / 60)} h ${min % 60} min`;
		return `${Math.round(min / 1440)} days`;
	}
	/** A countdown read aloud: seconds under a minute, minutes above. */
	function spoken(ms: number): string {
		const sec = Math.max(0, Math.round(ms / 1000));
		if (sec < 60) return sec === 1 ? '1 second' : `${sec} seconds`;
		return later(ms);
	}
	const fmt = (n: number) => n.toLocaleString('en-US');

	/** What is watched, for the status strip; a figure that is not known is left out. */
	const watched = $derived(
		[
			`${fmt(data.auctions)} auction servers`,
			data.cloud && `${fmt(data.cloud.types)} cloud types`,
			data.watching && `${fmt(data.watching)} ${data.watching === 1 ? 'alert' : 'alerts'} set`
		]
			.filter(Boolean)
			.join(' · ')
	);

	const MCP_URL = 'https://radar.iodev.org/mcp';

	// Mirrored by the FAQPage JSON-LD below: keep the two identical.
	const faq = [
		{
			q: 'Is Server Radar free?',
			a: 'Yes. All features including alerts are free. The project is open source under the GNU AGPL v3 license.'
		},
		{
			q: 'How often is the data updated?',
			a: 'Auction and cloud availability data is polled every minute.'
		},
		{
			q: 'How do alerts work?',
			a: 'Create an account and configure alerts for auction prices or cloud availability. When a match is found, you receive a notification by email, in your browser, on Discord or by webhook.'
		},
		{
			q: 'What data do you collect?',
			a: 'Email address (for account and notifications), Discord or webhook URLs if configured, and the browsers you turned notifications on in. Server auction data is public information published by Hetzner.'
		},
		{
			q: 'Can I contribute?',
			a: 'Yes. The source code is on GitHub. Bug reports, feature requests, and pull requests are welcome.'
		}
	];

	const jsonLd = [
		{
			'@context': 'https://schema.org',
			'@type': 'FAQPage',
			mainEntity: faq.map((item) => ({
				'@type': 'Question',
				name: item.q,
				acceptedAnswer: { '@type': 'Answer', text: item.a }
			}))
		},
		{
			'@context': 'https://schema.org',
			'@type': 'WebSite',
			url: 'https://radar.iodev.org/',
			potentialAction: {
				'@type': 'SearchAction',
				target: {
					'@type': 'EntryPoint',
					urlTemplate: 'https://radar.iodev.org/analyze?filter={search_term_string}'
				},
				'query-input': 'required name=search_term_string'
			}
		}
	];

	const features = [
		{
			title: 'Auction and standard servers',
			cadence: 'Every minute',
			body: 'Every server in Hetzner’s auction and standard range in one search, filtered by CPU, memory, drives and location, with the price history behind each one so you can tell a real deal from a normal day.',
			href: '/analyze',
			cta: 'Search servers'
		},
		{
			title: 'Cloud availability',
			cadence: 'Every minute',
			body: 'Which Hetzner Cloud server types can be ordered where, with the history of when capacity came and went.',
			href: '/cloud-status',
			cta: 'See cloud availability'
		},
		{
			title: 'Alerts',
			cadence: 'Email · browser · Discord · webhook',
			body: 'Name a price for a search, or pick cloud types and locations. You hear the moment it happens.',
			href: '/alerts',
			cta: 'Set up an alert'
		}
	];

	/** Sections of the page: a rule across, then the heading. */
	const section = 'mx-auto max-w-7xl px-4 pt-16 sm:px-6';
</script>

<Seo
	title="Hetzner Server Price & Availability Tracker"
	description="Track Hetzner server auction (Serverbörse) prices over time, compare with standard and cloud pricing, and get email, browser, Discord or webhook alerts on price drops."
	path="/"
	{jsonLd}
/>

<section class="console" aria-labelledby="hero">
	<div class="mx-auto max-w-7xl px-4 sm:px-6">
		<div
			class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line py-3 font-mono text-[0.6875rem] tracking-[0.1em] text-ink-3 uppercase"
		>
			<LiveStatus at={data.generatedAt} state={data.state} />
			<span class="max-lg:hidden">{watched}</span>
			<time class="readout min-w-[8ch] text-right text-sm tracking-[0.08em] text-ink-2">
				{clock}
			</time>
		</div>

		<div class="grid items-center gap-10 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-12">
			<div>
				<h1
					id="hero"
					class="text-[2.5rem] leading-[1.02] font-semibold tracking-[-0.035em] text-ink sm:text-[3.75rem]"
				>
					<span class="readout tracking-normal">{fmt(data.auctions)}</span> servers at auction.
					<span class="mt-1 block text-ink-2">
						{#if data.cloud?.soldOut}
							<span class="readout tracking-normal text-signal">{data.cloud.soldOut}</span>
							cloud {data.cloud.soldOut === 1 ? 'type' : 'types'} sold out everywhere.
						{:else if soon > 0}
							<span class="readout tracking-normal text-signal">{soon}</span>
							{soon === 1 ? 'drops' : 'drop'} in price within the hour.
						{:else if nextDrop}
							The next price drop is in {later(nextDrop - at)}.
						{:else}
							Every one is at its floor price.
						{/if}
					</span>
				</h1>
				<p class="mt-6 max-w-xl text-lg text-pretty text-ink-2">
					Server Radar watches Hetzner’s <a class="link" href="/guide">server auction</a>
					(<span lang="de">Serverbörse</span>), where prices fall until someone buys, and the stock
					of every cloud server type. See 90 days of prices, and
					<!-- Signed out, /alerts is only a sign-in form; the guide says what an alert does. -->
					<a class="link" href={data.session ? '/alerts' : '/guide#alerts'}>set an alert</a> for your
					price or a sold-out type.
				</p>
				<div class="mt-8 flex flex-wrap gap-3">
					<Button variant="primary" size="lg" href="/analyze">
						Search servers <ArrowRight class="size-4" />
					</Button>
					<Button size="lg" href="/cloud-status">See cloud stock</Button>
				</div>
			</div>

			<div>
				{#if data.contacts.length}
					<Scope contacts={data.contacts} bind:active onopen={open} />
					<p class="eyebrow mt-2 text-center text-balance">
						Cheapest per CPU · cheaper towards the centre
					</p>
				{:else}
					<div class="mx-auto w-full max-w-[22rem] opacity-80">
						<Logo class="size-full" />
					</div>
				{/if}
			</div>
		</div>

		{#if board.length}
			<div class="pb-10" role="region" aria-labelledby="drops">
				<div class="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-line-strong pb-2">
					<h2 id="drops" class="eyebrow text-ink-2">
						{soon > 0 && data.cloud?.soldOut
							? `Next price drops · ${soon} within the hour`
							: 'Next price drops'}
					</h2>
					<a class="link mr-auto text-label" href="/guide">How the auction works</a>
					<span class="eyebrow">Price now, per month</span>
				</div>
				<ol>
					{#each board as l (l.id)}
						{@const left = Date.parse(l.next_reduce_at ?? '') - at}
						<li
							class="relative grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-x-4 border-b border-line py-2.5 transition-colors hover:bg-surface-2 sm:grid-cols-[7rem_minmax(0,1fr)_auto]"
						>
							<span
								class="readout text-xl sm:text-2xl {left < 60_000 ? 'text-signal' : 'text-accent'}"
								aria-hidden="true"
							>
								{formatCountdown(left)}
							</span>
							<span class="sr-only">Price drops in {spoken(left)}:</span>
							<div class="min-w-0">
								<button
									type="button"
									class="truncate text-left font-semibold text-ink after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus)"
									onclick={() => open(l)}
								>
									{l.cpu}
								</button>
								<p class="flex flex-col text-label text-ink-3 sm:flex-row sm:gap-1.5">
									<span class="truncate">
										{l.ram_size} GB{l.is_ecc ? ' ECC' : ''} · {storageLines(l).join(' · ') ||
											'no drives'}
									</span>
									<span class="max-sm:hidden" aria-hidden="true">·</span>
									<span class="shrink-0 truncate">{datacenterName(l.datacenter)}</span>
								</p>
							</div>
							<p class="figure text-right font-medium text-ink">
								{prefs.price(monthlyPrice(l, prefs.view))}
							</p>
						</li>
					{/each}
				</ol>
			</div>
		{/if}
	</div>
</section>

{#if data.contacts.length}
	<section class={section} aria-labelledby="contacts">
		<div class="flex flex-wrap items-baseline justify-between gap-3">
			<h2 id="contacts" class="text-title">Cheapest by CPU right now</h2>
			<a class="link text-sm" href="/analyze?sort=price">All servers by price</a>
		</div>
		<div class="mt-5 border-t border-line-strong">
			<div
				class="eyebrow hidden grid-cols-[minmax(0,2fr)_5rem_minmax(0,2fr)_minmax(0,1.4fr)_7rem] gap-4 border-b border-line py-2 md:grid"
				aria-hidden="true"
			>
				<span>CPU</span><span>Memory</span><span>Storage</span><span>Location</span>
				<span class="text-right">Per month</span>
			</div>
			<ul>
				{#each data.contacts.slice(0, 8) as l (l.id)}
					<li>
						<a
							href="/analyze?filter={encodeFilter(filterForListing(l))}"
							onclick={(e) => openFrom(e, l)}
							class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 border-b border-line py-3 transition-colors hover:bg-surface-2 data-active:bg-accent-soft md:grid-cols-[minmax(0,2fr)_5rem_minmax(0,2fr)_minmax(0,1.4fr)_7rem] md:py-2.5"
							data-active={active === l.id || undefined}
							onpointerenter={() => (active = l.id)}
							onpointerleave={() => (active = null)}
						>
							<span class="truncate font-medium text-ink">{l.cpu}</span>
							<span class="figure text-sm text-ink-2 max-md:hidden">{l.ram_size} GB</span>
							<span class="truncate text-sm text-ink-2 max-md:col-start-1 max-md:row-start-2">
								<span class="md:hidden">{l.ram_size} GB · </span>{storageLines(l).join(' · ') ||
									'no drives'}
							</span>
							<span class="truncate text-sm text-ink-3 max-md:hidden">
								{datacenterName(l.datacenter)}
							</span>
							<span
								class="figure text-right font-medium text-ink max-md:col-start-2 max-md:row-start-1"
							>
								{prefs.price(monthlyPrice(l, prefs.view))}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	</section>
{/if}

<section class={section} aria-labelledby="tracks">
	<h2 id="tracks" class="text-title">What Server Radar watches</h2>
	<dl class="mt-5 border-t border-line-strong">
		{#each features as f (f.title)}
			<div
				class="grid gap-x-8 gap-y-2 border-b border-line py-5 md:grid-cols-[16rem_minmax(0,1fr)_auto] md:items-baseline"
			>
				<dt>
					<span class="block font-semibold text-ink">{f.title}</span>
					<span class="eyebrow mt-1 block">{f.cadence}</span>
				</dt>
				<dd class="max-w-[62ch] text-ink-2">{f.body}</dd>
				<dd>
					<a
						class="group inline-flex items-center gap-1 text-sm font-medium text-accent"
						href={f.href}
					>
						{f.cta}
						<ArrowRight class="size-3.5 transition-transform group-hover:translate-x-0.5" />
					</a>
				</dd>
			</div>
		{/each}
	</dl>
</section>

<section id="mcp" class="{section} scroll-mt-16" aria-labelledby="agents">
	<h2 id="agents" class="text-title">Ask your assistant</h2>
	<div
		class="mt-5 grid gap-6 border-t border-line-strong pt-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-12"
	>
		<div>
			<p class="max-w-[56ch] text-ink-2">
				Server Radar speaks MCP. Connect Claude or any other MCP client and ask “is there a cheap
				64&nbsp;GB EPYC in Falkenstein right now?”. Searching needs no account; managing alerts
				signs you in.
			</p>
			<a class="link mt-3 inline-flex items-center gap-1 text-sm" href="/guide#mcp">
				<Bot class="size-4" /> How to connect
			</a>
		</div>
		<div class="min-w-0">
			<p class="eyebrow mb-1.5">Server URL</p>
			<pre
				class="overflow-x-auto rounded-md border border-line bg-surface px-4 py-3 font-mono text-sm text-ink"><code
					>{MCP_URL}</code
				></pre>
		</div>
	</div>
</section>

<section class={section} aria-labelledby="faq">
	<h2 id="faq" class="text-title">Questions</h2>
	<dl class="mt-5 grid border-t border-line-strong md:grid-cols-2 md:gap-x-12">
		{#each faq as item (item.q)}
			<div class="border-b border-line py-5">
				<dt class="font-semibold text-ink">{item.q}</dt>
				<dd class="mt-1.5 text-ink-2">{item.a}</dd>
			</div>
		{/each}
	</dl>
</section>

<section class="{section} pb-16" aria-labelledby="open">
	<div
		class="flex flex-col items-start gap-5 border-t border-line-strong pt-6 sm:flex-row sm:items-center"
	>
		<Logo class="size-10 shrink-0" />
		<div class="flex-1">
			<h2 id="open" class="font-semibold text-ink">Built in the open</h2>
			<p class="text-ink-2">An independent, open-source project. Questions, ideas or a bug?</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<Button href={GITHUB_URL}><GitHubMark class="size-4" /> GitHub</Button>
			<Button href={DISCORD_URL}>Discord</Button>
			<Button href="/contact">Contact</Button>
		</div>
	</div>
</section>

<ListingSheet bind:open={sheetOpen} listings={opened} />
