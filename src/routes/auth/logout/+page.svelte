<script lang="ts">
	import Hand from '@lucide/svelte/icons/hand';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import Panel from '$lib/ui/Panel.svelte';
	import Button from '$lib/ui/Button.svelte';
	import EmptyState from '$lib/ui/EmptyState.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>Signed out — Server Radar</title>
</svelte:head>

<div class="mx-auto max-w-md px-4 pb-16 sm:px-6">
	{#if data.signedIn}
		<PageHeader eyebrow="Account" title="Sign out?" />

		<Panel class="mt-2">
			<form method="POST" class="flex flex-wrap justify-end gap-2">
				<Button variant="secondary" href="/">Cancel</Button>
				<Button type="submit" variant="primary">Sign out</Button>
			</form>
		</Panel>
	{:else}
		<PageHeader eyebrow="Signed out" title="Goodbye." />

		<Panel class="mt-2">
			<EmptyState title="You’re signed out." icon={Hand} class="border-0 py-6">
				{#snippet actions()}
					<Button variant="primary" href="/">Go home</Button>
				{/snippet}
			</EmptyState>
		</Panel>
	{/if}
</div>
