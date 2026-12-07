<script lang="ts">
	import { page } from '$app/state';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import Button from '$lib/ui/Button.svelte';
	import { GITHUB_URL } from '$lib/components/shell/nav';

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
	<PageHeader {title} {lede}>
		<p class="eyebrow mt-1">Error {page.status} · no signal</p>
		<div class="mt-6 flex flex-wrap gap-2">
			{#if cpu}
				<Button variant="primary" href="/servers/cpu">All CPUs</Button>
				<Button href="/analyze">Search the auction</Button>
			{:else if notFound || refused}
				<Button variant="primary" href="/">Go home</Button>
				<Button href="/analyze">Search the auction</Button>
			{:else}
				<Button variant="primary" onclick={() => location.reload()}>Try again</Button>
				<Button href="{GITHUB_URL}/issues/new" target="_blank" rel="noopener">Report it</Button>
			{/if}
		</div>
	</PageHeader>
</div>
