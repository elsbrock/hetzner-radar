<script lang="ts">
	import { cn } from '#lib/ui/cn.ts';

	/**
	 * The marks of the price scale on Best deals: a tick for what the auction
	 * usually costs, a dot for the auction, a ring for a standard server. The
	 * same marks stand on the scale, in the column heads and in its tooltip.
	 */
	let {
		of,
		good = false,
		class: className = ''
	}: {
		of: 'usual' | 'auction' | 'standard';
		/** The cheaper side. */
		good?: boolean;
		class?: string;
	} = $props();

	const shapes = {
		usual: 'h-3 w-0.5 bg-ink-3',
		auction: 'size-2.5 rounded-full',
		standard: 'size-2.5 rounded-full border-2 bg-bg'
	};
	const tone = $derived(
		of === 'auction'
			? good
				? 'bg-good'
				: 'bg-ink-2'
			: of === 'standard'
				? good
					? 'border-good'
					: 'border-ink-2'
				: ''
	);
</script>

<span class={cn('inline-block shrink-0', shapes[of], tone, className)} aria-hidden="true"></span>
