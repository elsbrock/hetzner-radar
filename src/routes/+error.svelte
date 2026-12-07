<script lang="ts">
	import { page } from '$app/state';
	import Bug from '@lucide/svelte/icons/bug';
	import CircleQuestionMark from '@lucide/svelte/icons/circle-question-mark';
	import { GITHUB_URL } from '$lib/components/shell/nav';
</script>

<svelte:head>
	<title>{page.status === 500 ? 'Server Error' : 'Not Found'} — Server Radar</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center sm:px-6">
	{#if page.status === 500}
		<Bug class="mb-6 size-16 text-ink-3" aria-hidden="true" />
		<h1 class="text-title font-semibold text-ink">Server Error</h1>
		<p class="mt-3 text-ink-2">
			Uh-oh! It seems you have hit a bug. Please consider <a
				href="{GITHUB_URL}/issues/new"
				class="link">reporting</a
			> it. We will do our best to fix it. Thank you.
		</p>
	{:else}
		<CircleQuestionMark class="mb-6 size-16 text-ink-3" aria-hidden="true" />
		<h1 class="text-title font-semibold text-ink">Not Found</h1>
		<p class="mt-3 text-ink-2">
			The page you are looking for does not exist. Please consider <a
				href="{GITHUB_URL}/issues/new"
				class="link">reporting</a
			> this in case you have followed a link on this page. Thank you.
		</p>
	{/if}
</div>
