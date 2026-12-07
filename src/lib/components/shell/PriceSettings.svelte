<script lang="ts">
	import Dialog from '$lib/ui/Dialog.svelte';
	import Field from '$lib/ui/Field.svelte';
	import Segmented from '$lib/ui/Segmented.svelte';
	import Select from '$lib/ui/Select.svelte';
	import Switch from '$lib/ui/Switch.svelte';
	import Button from '$lib/ui/Button.svelte';
	import { prefs } from '$lib/prefs.svelte';
	import { VAT_OPTIONS } from '$lib/vat';

	/** How every price on the site is shown: VAT, currency, IPv4. */
	let { open = $bindable(false) }: { open?: boolean } = $props();

	$effect(() => {
		// Persist whenever a choice changes.
		void [prefs.vatCountry, prefs.currency, prefs.includeIpv4];
		prefs.save();
	});
</script>

<Dialog
	bind:open
	title="Price display"
	description="Applies to every price on the site. Alerts keep the settings they were created with."
	size="sm"
>
	<div class="grid gap-5">
		<Field label="VAT">
			{#snippet children({ id })}
				<Select {id} bind:value={prefs.vatCountry} options={VAT_OPTIONS} />
			{/snippet}
		</Field>
		<div class="flex items-center justify-between gap-4">
			<span class="text-sm text-ink">Currency</span>
			<Segmented
				label="Currency"
				bind:value={prefs.currency}
				options={[
					{ value: 'EUR', label: 'EUR' },
					{ value: 'USD', label: 'USD', title: 'Hetzner’s USD prices: euro × 1.10' }
				]}
			/>
		</div>
		<Switch
			bind:checked={prefs.includeIpv4}
			label="Include a primary IPv4 address"
			description="Hetzner charges for it separately. Leave on unless you run IPv6-only."
		/>
	</div>
	{#snippet footer()}
		<Button variant="primary" onclick={() => (open = false)}>Done</Button>
	{/snippet}
</Dialog>
