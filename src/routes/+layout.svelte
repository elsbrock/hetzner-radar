<script lang="ts">
	import '../app.css';
	import { push } from '#lib/push.svelte.ts';
	import Header from '#lib/components/shell/Header.svelte';
	import News from '#lib/components/shell/News.svelte';
	import Footer from '#lib/components/shell/Footer.svelte';
	import DataStatus from '#lib/components/shell/DataStatus.svelte';
	import Toaster from '#lib/ui/Toaster.svelte';

	let { data, children } = $props();

	const sessionId = $derived(data.session?.id);
	$effect(() => {
		if (sessionId) push.claim(sessionId);
	});

	const websiteJsonLd = {
		'@context': 'https://schema.org',
		'@type': 'WebSite',
		name: 'Server Radar',
		url: 'https://radar.iodev.org/',
		publisher: { '@type': 'Person', name: 'Simon Elsbrock' }
	};
</script>

<svelte:head>
	<meta name="author" content="Simon Elsbrock" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- static JSON-LD built in code -->
	{@html `<script type="application/ld+json">${JSON.stringify(websiteJsonLd).replace(/</g, '\\u003c')}</` +
		`script>`}
</svelte:head>

<a
	href="#main"
	class="sr-only z-50 rounded-md bg-bg px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
>
	Skip to content
</a>
<div class="flex min-h-svh flex-col pb-(--bottom-nav)">
	<News signedIn={Boolean(data.session)} />
	<Header signedIn={Boolean(data.session)} email={data.session?.email} />
	<DataStatus state={data.data.state} generatedAt={data.data.generatedAt} />
	<!-- A centred page (the auth layout) fills the space between header and footer. -->
	<main id="main" class="flex-1 has-[>.page-centred]:flex">
		{@render children()}
	</main>
	<Footer />
</div>
<Toaster />
