<script lang="ts">
	import Seo from '#lib/components/shell/Seo.svelte';
	import { OPERATOR } from '#lib/operator.ts';
	import PageHeader from '#lib/ui/PageHeader.svelte';

	let { data } = $props();
</script>

<Seo
	title="Imprint"
	description="Who runs Server Radar and how to reach them (Impressum)."
	path="/imprint"
/>

<svelte:head>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader title="Imprint (Impressum)" />

	<div class="max-w-3xl pt-8">
		<div class="prose-ui">
			<p>Information under § 18 MStV. Server Radar is run by:</p>
			<address class="mb-4 not-italic">
				{#each data.address as line (line)}{line}<br />{/each}
			</address>
			<p>Email: <a href="mailto:{OPERATOR.email}">{OPERATOR.email}</a></p>
			<p>
				Server Radar is an independent project. It is not affiliated with, endorsed by or sponsored
				by Hetzner Online GmbH.
			</p>
		</div>
	</div>
</div>
