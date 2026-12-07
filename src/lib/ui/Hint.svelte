<script lang="ts">
	import CircleHelp from '@lucide/svelte/icons/circle-help';

	/** A small "?" that explains a term on hover or focus. */
	let { text, label = 'More information' }: { text: string; label?: string } = $props();
	const uid = $props.id();
	const id = `hint-${uid}`;
</script>

<span class="group relative inline-flex align-middle">
	<button
		type="button"
		class="inline-flex size-5 items-center justify-center rounded-full text-ink-3 hover:text-ink"
		aria-label={label}
		aria-describedby={id}
	>
		<CircleHelp class="size-3.5" aria-hidden="true" />
	</button>
	<span
		{id}
		role="tooltip"
		class="pointer-events-none invisible absolute bottom-full left-1/2 z-40 mb-1.5 w-60 -translate-x-1/2 rounded-md border border-line bg-bg px-2.5 py-2 text-label font-normal text-ink-2 opacity-0 shadow-(--shadow-overlay) transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
	>
		{text}
	</span>
</span>
