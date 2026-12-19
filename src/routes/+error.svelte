<script lang="ts">
	import { page } from '$app/state';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Button from '#lib/ui/Button.svelte';
	import { GITHUB_URL } from '#lib/components/shell/nav.ts';

	const places = [
		{ href: '/analyze', label: 'Search', use: 'Every server in the auction, filtered and sorted.' },
		{
			href: '/configurations',
			label: 'Best deals',
			use: 'The cheapest server for what you need, auction against standard.'
		},
		{
			href: '/servers/cpu',
			label: 'CPUs',
			use: 'A page per CPU: price, 90 days of history, configurations.'
		},
		{
			href: '/cloud-status',
			label: 'Cloud',
			use: 'Hetzner Cloud stock for every type in every location.'
		},
		{
			href: '/statistics',
			label: 'Statistics',
			use: 'How auction prices and volume move over time.'
		}
	];

	const notFound = $derived(page.status === 404);
	/** A request we refused (400–499 but 404): its message says why. */
	const refused = $derived(!notFound && page.status >= 400 && page.status < 500);
	const cpu = $derived(notFound && page.url.pathname.startsWith('/servers/cpu/'));

	const title = $derived(
		cpu
			? 'We don’t track that CPU'
			: notFound
				? 'This page doesn’t exist'
				: refused
					? 'That didn’t work'
					: 'Something went wrong on our side'
	);
	const lede = $derived(
		cpu
			? 'No server with this CPU has been in the auction in the last 90 days, or the address is mistyped.'
			: notFound
				? 'The address may be mistyped, or the page has moved.'
				: refused
					? (page.error?.message ?? 'The request could not be completed.')
					: 'Try again in a moment. If it keeps happening, please report it.'
	);
</script>

<svelte:head>
	<title>{notFound ? 'Not found' : 'Error'} — Server Radar</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader {title} {lede} rule={false}>
		<p class="eyebrow mt-1">Error {page.status} · no signal</p>
		<div class="mt-6 flex flex-wrap gap-2">
			{#if cpu}
				<Button variant="primary" href="/servers/cpu">All CPUs</Button>
				<Button href="/analyze">Search the auction</Button>
			{:else if notFound || refused}
				<Button variant="primary" href="/">Go home</Button>
			{:else}
				<Button variant="primary" onclick={() => location.reload()}>Try again</Button>
				<Button href="{GITHUB_URL}/issues/new" target="_blank" rel="noopener">Report it</Button>
			{/if}
		</div>
	</PageHeader>

	{#if notFound || refused}
		<nav class="mt-4 max-w-3xl" aria-labelledby="elsewhere">
			<h2 id="elsewhere" class="eyebrow mb-3">Where to look instead</h2>
			<ul class="border-t border-line-strong">
				{#each places as place (place.href)}
					<li
						class="relative grid gap-x-4 border-b border-line py-3 transition-colors hover:bg-surface-2 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-baseline"
					>
						<a
							href={place.href}
							class="font-semibold text-ink after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus)"
						>
							{place.label}
						</a>
						<p class="text-sm text-ink-2">{place.use}</p>
					</li>
				{/each}
			</ul>
		</nav>
	{/if}
</div>
