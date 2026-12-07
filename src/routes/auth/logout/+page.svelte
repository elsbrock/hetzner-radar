<script lang="ts">
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import Button from '$lib/ui/Button.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>Signed out — Server Radar</title>
</svelte:head>

<!-- The site container, so the page lines up under the logo like every other page. -->
<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	{#if data.signedIn}
		<PageHeader
			title="Sign out?"
			lede="Your alerts keep watching while you are signed out."
			rule={false}
		/>
		<form method="POST" class="flex flex-wrap gap-2">
			<Button type="submit" variant="primary">Sign out</Button>
			<Button variant="secondary" href="/">Cancel</Button>
		</form>
	{:else}
		<PageHeader
			title="You’re signed out."
			lede="Your alerts keep watching, and you hear from them as before."
			rule={false}
		/>
		<div class="flex flex-wrap gap-2">
			<Button variant="primary" href="/">Go home</Button>
			<Button variant="secondary" href="/auth/login">Sign in again</Button>
		</div>
	{/if}
</div>
