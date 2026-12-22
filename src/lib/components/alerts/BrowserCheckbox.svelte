<script lang="ts">
	import { onMount } from 'svelte';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import { push } from '#lib/push.svelte.ts';

	/**
	 * "Browser" among an alert's channels. Ticking it sets this browser up when it
	 * is not yet, which asks for permission.
	 */
	let { checked = $bindable(false) }: { checked?: boolean } = $props();

	let problem: string | null = $state(null);

	onMount(() => void push.check());

	const others = $derived(push.browsers.filter((b) => !push.isThis(b)).length);
	const available = $derived(push.supported || others > 0);

	async function changed(event: Event) {
		problem = null;
		if (!(event.currentTarget as HTMLInputElement).checked || push.on || !push.supported) return;
		const result = await push.enable();
		if (result.ok) return;
		problem = result.reason;
		// Another browser can still be told.
		if (others === 0) checked = false;
	}
</script>

{#if push.offered || checked}
	<Checkbox
		bind:checked
		onchange={changed}
		disabled={push.busy || (!available && !checked)}
		label="Browser"
		aside={!push.loaded
			? undefined
			: !available
				? 'not supported here'
				: push.on || !checked
					? undefined
					: others > 0
						? 'not in this browser'
						: 'not set up'}
	/>
	{#if problem}<p class="text-label text-danger" role="alert">{problem}</p>{/if}
{/if}
