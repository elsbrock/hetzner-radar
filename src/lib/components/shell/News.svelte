<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import IconButton from '#lib/ui/IconButton.svelte';
	import { prefs } from '#lib/prefs.svelte.ts';

	/**
	 * One line above the header about the latest feature, until dismissed. For the
	 * next one, change the text and `ID`: it shows again for everyone. The server
	 * always renders it; app.html hides a dismissed one before first paint.
	 */
	const ID = 'keep-watching-cloud';

	let { signedIn }: { signedIn: boolean } = $props();

	function dismiss() {
		prefs.newsSeen = ID;
		prefs.save();
	}
</script>

{#if prefs.newsSeen !== ID}
	<aside
		id="news-{ID}"
		aria-label="News"
		class="site-header border-b border-line bg-surface text-sm"
	>
		<div class="mx-auto flex max-w-7xl items-center gap-3 px-4 py-1 sm:px-6">
			<p class="min-w-0 flex-1 py-1 text-ink-2">
				<strong class="font-semibold text-accent">New:</strong>
				<a href={signedIn ? '/alerts?tab=cloud-alerts' : '/guide#alerts'} class="link">
					cloud and price alerts can keep watching
				</a>
				for 30 days, not just until they first fire.
			</p>
			<IconButton label="Dismiss" size="sm" onclick={dismiss}><X class="size-4" /></IconButton>
		</div>
	</aside>
{/if}
