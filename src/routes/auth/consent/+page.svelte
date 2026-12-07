<script lang="ts">
	import { enhance } from '$app/forms';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import Panel from '$lib/ui/Panel.svelte';
	import Button from '$lib/ui/Button.svelte';
	import Callout from '$lib/ui/Callout.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData | undefined } = $props();

	let submitting = $state(false);

	// Approving or denying both end at a URL Better Auth returns, which is the
	// requesting application's callback — outside this app, so it needs a real
	// navigation rather than client-side routing.
	function handleResult(result: { type: string; data?: Record<string, unknown> }) {
		submitting = false;
		const target = result.type === 'success' ? (result.data?.redirectTo as string) : undefined;
		if (target) window.location.assign(target);
	}
</script>

<svelte:head>
	<title>Authorize access — Server Radar</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<!-- The site container, so the page lines up under the logo like every other page. -->
<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<div class="max-w-md">
		<PageHeader title="Authorize access" />

		<div class="mt-2 grid gap-4">
			{#if !data.clientKnown}
				<Callout tone="danger">
					This application is not recognised. Only continue if you started this yourself.
				</Callout>
			{/if}

			<Panel>
				<p class="text-sm text-ink-2">
					<strong class="font-medium text-ink">{data.clientName}</strong>
					wants to connect to your Server Radar account{#if data.userEmail}
						&nbsp;({data.userEmail}){/if}.
				</p>

				<div class="mt-4 rounded-md bg-surface p-4">
					<p class="mb-2 text-label font-medium text-ink">It will be able to:</p>
					<ul class="list-disc space-y-1 pl-5 text-sm text-ink-2">
						{#each data.scopes as scope (scope.id)}
							<li>{scope.label}</li>
						{/each}
						<li>View and manage your price alerts</li>
					</ul>
				</div>

				<p class="mt-4 text-label text-ink-3">
					Anyone can register an application, so the name above is not verified. If you did not
					start this from {data.clientName}, deny it.
				</p>
			</Panel>

			{#if form?.error}
				<Callout tone="danger">
					<span class="font-medium">Error:</span>
					{form.error}
				</Callout>
			{/if}

			<div class="flex gap-3">
				<form
					method="POST"
					action="?/deny"
					class="flex-1"
					use:enhance={() => {
						submitting = true;
						return async ({ result }) => handleResult(result);
					}}
				>
					<input type="hidden" name="consent_code" value={data.consentCode} />
					<Button type="submit" class="w-full" disabled={submitting}>Deny</Button>
				</form>

				<form
					method="POST"
					action="?/approve"
					class="flex-1"
					use:enhance={() => {
						submitting = true;
						return async ({ result }) => handleResult(result);
					}}
				>
					<input type="hidden" name="consent_code" value={data.consentCode} />
					<Button type="submit" variant="primary" class="w-full" disabled={submitting}>
						Allow
					</Button>
				</form>
			</div>
		</div>
	</div>
</div>
