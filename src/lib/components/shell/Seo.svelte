<script lang="ts">
	/** Title, description, canonical URL and social cards for one page. */
	let {
		title,
		description,
		path,
		image = '/og.png',
		jsonLd
	}: {
		/** Without the site name; " — Server Radar" is appended. */
		title: string;
		description: string;
		/** Canonical path, e.g. "/analyze". */
		path: string;
		image?: string;
		jsonLd?: object | object[];
	} = $props();

	const ORIGIN = 'https://radar.iodev.org';
	const fullTitle = $derived(`${title} — Server Radar`);
	const url = $derived(ORIGIN + path);
	const imageUrl = $derived(image.startsWith('http') ? image : ORIGIN + image);
</script>

<svelte:head>
	<title>{fullTitle}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={url} />
	<meta property="og:title" content={fullTitle} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	<meta property="og:type" content="website" />
	<meta property="og:image" content={imageUrl} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={fullTitle} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={imageUrl} />
	{#if jsonLd}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- static JSON-LD built in code -->
		{@html `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</` +
			`script>`}
	{/if}
</svelte:head>
