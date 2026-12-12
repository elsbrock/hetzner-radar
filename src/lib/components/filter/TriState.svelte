<script lang="ts">
	import Segmented from '#lib/ui/Segmented.svelte';
	import Hint from '#lib/ui/Hint.svelte';

	/** Any / Yes / No for one hardware feature (null means "don't care"). */
	let {
		value = $bindable(),
		label,
		hint
	}: { value: boolean | null; label: string; hint?: string } = $props();
</script>

<div class="flex items-center justify-between gap-3">
	<span class="text-sm text-ink">
		{label}
		{#if hint}<Hint text={hint} />{/if}
	</span>
	<Segmented
		{label}
		size="sm"
		bind:value
		options={[
			{ value: null, label: 'Any' },
			{ value: true, label: 'Yes' },
			{ value: false, label: 'No' }
		]}
	/>
</div>
