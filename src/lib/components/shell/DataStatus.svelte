<script lang="ts">
	import type { SnapshotState } from '@server-radar/core';
	import { relativeTime } from '#lib/format.ts';

	/** A thin bar under the header when listing data is old or missing. Silent when fresh. */
	let { state, generatedAt }: { state: SnapshotState; generatedAt: string | null } = $props();
</script>

{#if state !== 'fresh'}
	<div
		role="status"
		class="border-b text-sm {state === 'stale'
			? 'border-transparent bg-warn-soft'
			: 'border-transparent bg-danger-soft'}"
	>
		<p class="mx-auto max-w-7xl px-4 py-2 text-ink sm:px-6">
			{#if state === 'stale' && generatedAt}
				<strong class="font-medium">Prices last updated {relativeTime(generatedAt)}.</strong>
				The latest import from Hetzner did not complete; listings may have changed since.
			{:else}
				<strong class="font-medium">Live listings are unavailable right now.</strong>
				Search and prices will be back once the next import completes.
			{/if}
		</p>
	</div>
{/if}
