<script lang="ts">
	import { onMount } from 'svelte';
	import { monthlyPrice } from '@server-radar/core';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Bot from '@lucide/svelte/icons/bot';
	import Seo from '$lib/components/shell/Seo.svelte';
	import LiveStatus from '$lib/components/shell/LiveStatus.svelte';
	import Logo from '$lib/components/shell/Logo.svelte';
	import GitHubMark from '$lib/components/icons/GitHubMark.svelte';
	import Scope from '$lib/components/landing/Scope.svelte';
	import { DISCORD_URL, GITHUB_URL } from '$lib/components/shell/nav';
	import Button from '$lib/ui/Button.svelte';
	import Stat from '$lib/ui/Stat.svelte';
	import { prefs } from '$lib/prefs.svelte';
	import { refreshEvery } from '$lib/live';
	import { datacenterName, storageLines } from '$lib/format';
	import { encodeFilter, filterForListing } from '$lib/filter';

	let { data } = $props();

	onMount(() => refreshEvery('app:listings'));

	let active: number | null = $state(null);

	const cheapest = $derived(
		data.contacts.length ? Math.min(...data.contacts.map((l) => monthlyPrice(l, prefs.view))) : null
	);
	const fmt = (n: number | null) => (n === null ? '—' : n.toLocaleString('en-US'));

	const MCP_URL = 'https://radar.iodev.org/mcp';

	// Mirrored by the FAQPage JSON-LD below: keep the two identical.
	const faq = [
		{
			q: 'Is Server Radar free?',
			a: 'Yes. All features including alerts are free. The project is open source under the MIT license.'
		},
		{
			q: 'How often is the data updated?',
			a: 'Auction and cloud availability data is polled every minute.'
		},
		{
			q: 'How do alerts work?',
			a: 'Create an account and configure alerts for auction prices or cloud availability. When a match is found, you receive a notification by email, Discord or webhook.'
		},
		{
			q: 'What data do you collect?',
			a: 'Email address (for account and notifications) and Discord or webhook URLs if configured. Server auction data is public information published by Hetzner.'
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
			cadence: 'Email · Discord · webhook',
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
	description="Track Hetzner dedicated server auction prices over time, compare against standard and cloud pricing, and get email, Discord or webhook alerts on price drops."
	path="/"
	{jsonLd}
/>

<section class="relative isolate overflow-hidden border-b border-line">
	<div
		class="radar-grid absolute inset-0 -z-10 [mask-image:linear-gradient(to_left,black,transparent_75%)]"
		aria-hidden="true"
	></div>
	<div
		class="mx-auto grid max-w-7xl items-center gap-10 px-4 pt-10 pb-12 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pt-14"
	>
		<div>
			<LiveStatus at={data.generatedAt} state={data.state} count={data.listed} />
			<h1
				class="mt-5 text-[2.5rem] leading-[1.04] font-semibold tracking-[-0.03em] sm:text-[3.25rem]"
			>
				Track Hetzner server prices and availability over time
			</h1>
			<p class="mt-5 max-w-xl text-lg text-ink-2">
				Server Radar watches Hetzner’s server auction and cloud every minute and keeps every day’s
				prices. Find the configuration you need, see what it usually costs, and get told when it
				gets cheaper.
			</p>
			<div class="mt-7 flex flex-wrap gap-3">
				<Button variant="primary" size="lg" href="/analyze">
					Search servers <ArrowRight class="size-4" />
				</Button>
				<Button size="lg" href={GITHUB_URL}>
					<GitHubMark class="size-4" /> Open source
				</Button>
			</div>
		</div>

		<div>
			{#if data.contacts.length}
				<Scope contacts={data.contacts} bind:active />
				<p class="eyebrow mt-2 text-center">Closer to the centre is cheaper</p>
			{:else}
				<div class="mx-auto w-full max-w-[22rem] opacity-80">
					<Logo class="size-full" />
				</div>
			{/if}
		</div>
	</div>
</section>

<section aria-label="Right now" class="border-b border-line">
	<div
		class="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-6 px-4 py-6 sm:px-6 md:grid-cols-4 md:gap-x-0 md:divide-x md:divide-line md:*:px-6 md:*:first:pl-0"
	>
		<Stat
			label="In the auction"
			value={fmt(data.auctions)}
			note="+ {fmt(data.listed - data.auctions)} standard servers"
		/>
		<Stat
			label="Cheapest now"
			value={cheapest === null ? '—' : prefs.price(cheapest)}
			tone="accent"
			note="per month, {prefs.vatLabel}"
		/>
		<Stat
			label="CPU models"
			value={fmt(data.cpuModels)}
			note="in {fmt(data.datacenters)} datacenters"
		/>
		<Stat
			label="Alerts delivered"
			value={fmt(data.delivered)}
			note={data.watching
				? `${fmt(data.watching)} alerts watching`
				: 'by email, Discord or webhook'}
		/>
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
							class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 border-b border-line py-3 transition-colors hover:bg-surface data-active:bg-accent-soft md:grid-cols-[minmax(0,2fr)_5rem_minmax(0,2fr)_minmax(0,1.4fr)_7rem] md:py-2.5"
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
							<span class="truncate text-sm text-ink-3 max-md:hidden"
								>{datacenterName(l.datacenter)}</span
							>
							<span
								class="figure text-right font-medium text-ink max-md:col-start-2 max-md:row-start-1"
								>{prefs.price(monthlyPrice(l, prefs.view))}</span
							>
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
