<script lang="ts">
	let { children }: { children: import('svelte').Snippet } = $props();
</script>

<svelte:head>
	<title>Sign in — Server Radar</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

{@render children()}
