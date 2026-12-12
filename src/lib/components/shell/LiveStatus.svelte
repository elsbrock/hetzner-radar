<script lang="ts">
	import type { SnapshotState } from '@server-radar/core';
	import { relativeTime } from '#lib/format.ts';

	/** "● LIVE 193 listed · updated 2 minutes ago": green while fresh, amber when stale. */
	let { at, state, count }: { at: string | null; state: SnapshotState; count?: number } = $props();
</script>

{#if at}
	<p class="flex flex-wrap items-center gap-x-2 text-label text-ink-2">
		<span class="signal-dot" data-state={state === 'fresh' ? 'live' : 'stale'} aria-hidden="true"
		></span>
		<span class="font-mono tracking-wide text-ink-3 uppercase">
			{state === 'fresh' ? 'Live' : 'Delayed'}
		</span>
		{#if count !== undefined}
			<span>{count.toLocaleString('en-US')} listed</span>
			<span class="text-ink-3" aria-hidden="true">·</span>
		{/if}
		<span>updated {relativeTime(at)}</span>
	</p>
{/if}
