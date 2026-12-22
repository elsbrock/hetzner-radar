<script lang="ts">
	import { onMount } from 'svelte';
	import { push } from '#lib/push.svelte.ts';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Button from '#lib/ui/Button.svelte';

	let { data } = $props();

	// Ties this browser's notifications to the session about to end, which removes them.
	onMount(() => void (data.signedIn && push.check()));
</script>

<svelte:head>
	<title>Signed out — Server Radar</title>
</svelte:head>

<div class="w-full max-w-md">
	{#if data.signedIn}
		<PageHeader
			title="Sign out?"
			lede="Your alerts keep watching while you are signed out. Notifications in this browser stop."
			rule={false}
		/>
		<form method="POST" class="flex flex-wrap gap-2">
			<Button type="submit" variant="primary">Sign out</Button>
			<Button variant="secondary" href="/">Cancel</Button>
		</form>
	{:else}
		<PageHeader
			title="You’re signed out."
			lede="Your alerts keep watching. If you signed out here, this browser no longer shows them."
			rule={false}
		/>
		<div class="flex flex-wrap gap-2">
			<Button variant="primary" href="/">Go home</Button>
			<Button variant="secondary" href="/auth/login">Sign in again</Button>
		</div>
	{/if}
</div>
