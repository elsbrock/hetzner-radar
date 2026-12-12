<script lang="ts">
	let { children }: { children: import('svelte').Snippet } = $props();
</script>

<svelte:head>
	<title>Sign in — Server Radar</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<!-- Sign-in, consent and sign-out are one narrow task each: centred between
     header and footer rather than on the site's left edge. -->
<div class="page-centred flex w-full items-center justify-center px-4 py-12 sm:px-6">
	{@render children()}
</div>
