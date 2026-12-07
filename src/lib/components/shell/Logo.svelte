<script lang="ts">
	let { class: className = 'size-6' }: { class?: string } = $props();
</script>

<!-- Two signal arcs from a ground station and one blip: the radar mark. -->
<svg viewBox="0 0 32 32" class={className} aria-hidden="true">
	<g fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round">
		<path d="M7 16a9 9 0 0 1 9 9" />
		<path d="M7 8a17 17 0 0 1 17 17" />
	</g>
	<circle cx="7.5" cy="24.5" r="2.6" fill="var(--accent)" />
	<circle cx="22" cy="10" r="2.6" fill="var(--accent)" />
</svg>
