<script lang="ts">
	/**
	 * The radar scope: a disc with range rings, a sweep and three blips, as on
	 * the first site, in the theme's scope colours. The sweep turns while the surrounding `.brand`
	 * link is hovered or focused (and stays put under reduced motion).
	 */
	let { class: className = 'size-7' }: { class?: string } = $props();
	const uid = $props.id();
	const sweepId = `sweep-${uid}`;
</script>

<svg viewBox="0 0 32 32" class="scope {className}" aria-hidden="true">
	<defs>
		<linearGradient id={sweepId} gradientUnits="userSpaceOnUse" x1="16" y1="3" x2="5" y2="12">
			<stop offset="0" stop-color="var(--signal)" stop-opacity="0.6" />
			<stop offset="1" stop-color="var(--signal)" stop-opacity="0" />
		</linearGradient>
	</defs>
	<circle cx="16" cy="16" r="14.5" fill="var(--scope)" stroke="var(--scope-line)" />
	<g fill="none" stroke="var(--scope-line)" stroke-width="1">
		<circle cx="16" cy="16" r="10" />
		<circle cx="16" cy="16" r="5" />
		<path d="M16 1.5v29M1.5 16h29" stroke-opacity="0.6" />
	</g>
	<g class="sweep">
		<path d="M16 16 16 1.5A14.5 14.5 0 0 0 3.44 8.75Z" fill="url(#{sweepId})" />
		<path d="M16 16V1.5" stroke="var(--signal)" stroke-width="1.25" stroke-linecap="round" />
	</g>
	<g fill="var(--signal)">
		<circle cx="24.4" cy="8.2" r="2.1" />
		<circle cx="7.6" cy="24.6" r="2.1" />
		<circle cx="11.6" cy="11.8" r="1.7" />
	</g>
</svg>

<style>
	.sweep {
		transform-origin: 16px 16px;
	}
	:global(.brand:hover) .sweep,
	:global(.brand:focus-visible) .sweep {
		animation: sweep 2.4s linear infinite;
	}
	@keyframes sweep {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		:global(.brand:hover) .sweep,
		:global(.brand:focus-visible) .sweep {
			animation: none;
		}
	}
</style>
