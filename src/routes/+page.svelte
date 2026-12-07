<script lang="ts">
	import { onMount } from 'svelte';
	import { monthlyPrice } from '@server-radar/core';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Bell from '@lucide/svelte/icons/bell';
	import Bot from '@lucide/svelte/icons/bot';
	import Cloud from '@lucide/svelte/icons/cloud';
	import History from '@lucide/svelte/icons/history';
	import Mail from '@lucide/svelte/icons/mail';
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
			icon: History,
			title: 'Auction and standard servers',
			body: 'Every server in Hetzner’s auction and standard range in one search, filtered by CPU, memory, drives and location, with ninety days of prices behind each one so you can tell a real deal from a normal day.',
			href: '/analyze',
			cta: 'Search servers'
		},
		{
			icon: Cloud,
			title: 'Cloud availability',
			body: 'Which Hetzner Cloud server types can be ordered where, checked every minute, with the history of when capacity came and went.',
			href: '/cloud-status',
			cta: 'See cloud availability'
		},
		{
			icon: Bell,
			title: 'Alerts',
			body: 'Name a price for a search, or pick cloud types and locations. We tell you by email, Discord or webhook the moment it happens.',
			href: '/alerts',
			cta: 'Set up an alert'
		}
	];
</script>

<Seo
	title="Hetzner Server Price & Availability Tracker"
	description="Track Hetzner dedicated server auction prices over time, compare against standard and cloud pricing, and get email, Discord or webhook alerts on price drops."
	path="/"
	{jsonLd}
/>

<section class="relative isolate overflow-hidden border-b border-line">
	<div class="page-band absolute inset-0 -z-10" aria-hidden="true"></div>
	<div
		class="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-12 pb-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-16"
	>
		<div>
			<p class="eyebrow">Hetzner server auction · Live</p>
			<h1 class="mt-4 text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.03em] sm:text-5xl">
				Track Hetzner server prices and availability over time
			</h1>
			<p class="mt-5 max-w-xl text-lg text-ink-2">
				Server Radar watches Hetzner’s server auction and cloud every minute and keeps ninety days
				of prices. Find the configuration you need, see what it usually costs, and get told when it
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
			<div class="mt-6">
				<LiveStatus at={data.generatedAt} state={data.state} count={data.listed} />
			</div>
		</div>

		<div>
			{#if data.contacts.length}
				<Scope contacts={data.contacts} bind:active />
				<p
					class="mt-2 text-center font-mono text-[0.6875rem] tracking-[0.12em] text-ink-3 uppercase"
				>
					Closer to the centre is cheaper
				</p>
			{:else}
				<div class="mx-auto w-full max-w-[22rem] opacity-80">
					<Logo class="size-full" />
				</div>
			{/if}
		</div>
	</div>
</section>

<section aria-label="Right now" class="border-b border-line bg-surface">
	<div class="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-6 px-4 py-7 sm:px-6 md:grid-cols-4">
		<Stat
			label="In the auction"
			value={fmt(data.auctions)}
			note="+ {fmt(data.listed - data.auctions)} standard servers"
		/>
		<Stat
			label="Cheapest now"
			value={cheapest === null ? '—' : prefs.price(cheapest)}
			tone="accent"
			note="per month"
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
	<section class="mx-auto max-w-6xl px-4 pt-14 sm:px-6" aria-labelledby="contacts">
		<p class="eyebrow">On the scope</p>
		<div class="mt-2 flex flex-wrap items-end justify-between gap-3">
			<h2 id="contacts" class="text-title">Cheapest by CPU right now</h2>
			<a class="link text-sm" href="/analyze?sort=price">All servers by price</a>
		</div>
		<ul
			class="mt-5 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2"
		>
			{#each data.contacts.slice(0, 8) as l (l.id)}
				<li>
					<a
						href="/analyze?filter={encodeFilter(filterForListing(l))}"
						class="flex h-full items-center gap-4 bg-bg px-4 py-3 transition-colors hover:bg-surface data-active:bg-accent-soft"
						data-active={active === l.id || undefined}
						onpointerenter={() => (active = l.id)}
						onpointerleave={() => (active = null)}
					>
						<span class="signal-dot shrink-0" data-state="live" aria-hidden="true"></span>
						<span class="min-w-0 flex-1">
							<span class="block truncate font-medium text-ink">{l.cpu}</span>
							<span class="block truncate text-label text-ink-2">
								{l.ram_size} GB · {storageLines(l).join(' · ') || 'no drives'}
							</span>
							<span class="block text-label text-ink-3">{datacenterName(l.datacenter)}</span>
						</span>
						<span class="figure shrink-0 font-medium"
							>{prefs.price(monthlyPrice(l, prefs.view))}</span
						>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<section class="mx-auto max-w-6xl px-4 pt-16 sm:px-6" aria-labelledby="tracks">
	<p class="eyebrow">Coverage</p>
	<h2 id="tracks" class="mt-2 text-title">What Server Radar watches</h2>
	<div class="mt-6 grid gap-4 md:grid-cols-3">
		{#each features as f (f.title)}
			<a
				href={f.href}
				class="signal-edge group relative flex flex-col overflow-hidden rounded-lg border border-line bg-bg p-5"
			>
				<div
					class="radar-grid pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(90%_70%_at_100%_0%,black,transparent)]"
					aria-hidden="true"
				></div>
				<span
					class="relative flex size-9 items-center justify-center rounded-md bg-accent-soft text-accent"
				>
					<f.icon class="size-[1.125rem]" />
				</span>
				<h3 class="relative mt-4 font-semibold text-ink">{f.title}</h3>
				<p class="relative mt-1.5 flex-1 text-sm text-ink-2">{f.body}</p>
				<span class="relative mt-4 inline-flex items-center gap-1 text-sm font-medium text-accent">
					{f.cta}
					<ArrowRight class="size-3.5 transition-transform group-hover:translate-x-0.5" />
				</span>
			</a>
		{/each}
	</div>
</section>

<section class="mx-auto max-w-6xl px-4 pt-16 sm:px-6" aria-labelledby="agents">
	<div
		class="grid gap-6 rounded-lg border border-line bg-surface p-6 md:grid-cols-[1fr_1.1fr] md:items-center md:p-8"
	>
		<div>
			<p class="eyebrow">For agents</p>
			<h2 id="agents" class="mt-2 text-title">Ask your assistant</h2>
			<p class="mt-2 text-ink-2">
				Server Radar speaks MCP. Connect Claude or any other MCP client and ask “is there a cheap
				64&nbsp;GB EPYC in Falkenstein right now?”. Searching needs no account; managing alerts
				signs you in.
			</p>
			<a class="link mt-3 inline-flex items-center gap-1 text-sm" href="/guide#mcp">
				<Bot class="size-4" /> How to connect
			</a>
		</div>
		<div class="min-w-0">
			<p class="mb-1.5 font-mono text-[0.6875rem] tracking-[0.12em] text-ink-3 uppercase">
				Server URL
			</p>
			<pre
				class="overflow-x-auto rounded-md border border-line bg-bg px-4 py-3 font-mono text-sm text-ink"><code
					>{MCP_URL}</code
				></pre>
		</div>
	</div>
</section>

<section class="mx-auto max-w-3xl px-4 pt-16 sm:px-6" aria-labelledby="faq">
	<p class="eyebrow">Questions</p>
	<h2 id="faq" class="mt-2 text-title">Frequently asked</h2>
	<div class="mt-5 divide-y divide-line border-y border-line">
		{#each faq as item (item.q)}
			<details class="group py-1">
				<summary
					class="flex cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium text-ink [&::-webkit-details-marker]:hidden"
				>
					{item.q}
					<span class="text-ink-3 transition-transform group-open:rotate-45" aria-hidden="true"
						>+</span
					>
				</summary>
				<p class="pb-4 text-ink-2">{item.a}</p>
			</details>
		{/each}
	</div>
</section>

<section class="mx-auto max-w-6xl px-4 pt-16 pb-20 sm:px-6">
	<div
		class="relative isolate flex flex-col items-start gap-5 overflow-hidden rounded-lg border border-line p-6 sm:flex-row sm:items-center md:p-8"
	>
		<div class="page-band absolute inset-0 -z-10" aria-hidden="true"></div>
		<Logo class="size-12 shrink-0" />
		<div class="flex-1">
			<h2 class="text-title">Built in the open</h2>
			<p class="mt-1 text-ink-2">
				An independent, open-source project. Questions, ideas or a bug? Say hello.
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<Button href={GITHUB_URL}><GitHubMark class="size-4" /> GitHub</Button>
			<Button href={DISCORD_URL}>Discord</Button>
			<Button href="/contact"><Mail class="size-4" /> Contact</Button>
		</div>
	</div>
</section>
