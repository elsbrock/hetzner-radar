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

	/** Ticked, but this browser would show nothing: say how to change that. */
	const missing = $derived(checked && push.loaded && push.supported && !push.on && !push.busy);

	async function setUp() {
		problem = null;
		const result = await push.enable();
		if (result.ok) return;
		problem = result.reason;
		// Another browser can still be told.
		if (others === 0) checked = false;
	}

	function changed(event: Event) {
		problem = null;
		const ticked = (event.currentTarget as HTMLInputElement).checked;
		if (ticked && !push.on && push.supported) setUp();
	}
</script>

{#if push.offered || checked}
	<Checkbox
		bind:checked
		onchange={changed}
		disabled={push.busy || (!available && !checked)}
		label="Browser"
		aside={!push.loaded || available
			? undefined
			: push.needsHomeScreen
				? 'needs the Home Screen'
				: 'not supported here'}
	/>
	{#if push.loaded && push.needsHomeScreen}
		<p class="text-label text-ink-2">
			To get it on this device{others > 0 ? ' too' : ''}, add Server Radar to your Home Screen:
			<a class="link" href="/settings#notifications">how it works</a>.
		</p>
	{:else if missing && !problem}
		<p class="text-label text-ink-2">
			This browser is not set up yet.
			<button type="button" class="link" onclick={setUp}>Notify this browser</button>
		</p>
	{/if}
	{#if problem}<p class="text-label text-danger" role="alert">{problem}</p>{/if}
{/if}
