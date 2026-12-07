<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Dialog from '$lib/ui/Dialog.svelte';
	import Field from '$lib/ui/Field.svelte';
	import Input from '$lib/ui/Input.svelte';
	import Button from '$lib/ui/Button.svelte';
	import Checkbox from '$lib/ui/Checkbox.svelte';
	import Callout from '$lib/ui/Callout.svelte';
	import { toast } from '$lib/ui/toast.svelte';
	import { prefs } from '$lib/prefs.svelte';
	import type { ServerFilter } from '$lib/filter';

	/**
	 * Creates a price alert for a filter. The target is compared in the
	 * visitor's current price view (VAT, IPv4), which the alert keeps.
	 */
	let {
		open = $bindable(false),
		filter,
		suggestedPrice,
		signedIn,
		channels
	}: {
		open?: boolean;
		filter: ServerFilter;
		suggestedPrice: number | null;
		signedIn: boolean;
		/** Which instant channels the user has set up in settings. */
		channels: { discord: boolean; webhook: boolean };
	} = $props();

	let name = $state('');
	let price = $state('');
	let email = $state(true);
	let discord = $state(false);
	let webhook = $state(false);
	let error: string | null = $state(null);
	let submitting = $state(false);

	$effect(() => {
		if (!open) return;
		price = suggestedPrice ? String(suggestedPrice) : '';
		name = '';
		error = null;
	});

	const loginHref = $derived(
		`/auth/login?destination=${encodeURIComponent(page.url.pathname + page.url.search)}`
	);
</script>

<Dialog
	bind:open
	title="Create price alert"
	description="We’ll tell you once a server matching this filter is offered at or below your price. Each alert fires once."
	size="sm"
>
	{#if !signedIn}
		<p class="text-sm text-ink-2">
			Alerts need an account so we know where to send them. Sign in with your email; no password
			needed. You’ll come back to this search afterwards.
		</p>
	{:else}
		<form
			id="alert-form"
			method="POST"
			action="/alerts?/add"
			class="grid gap-4"
			use:enhance={() => {
				submitting = true;
				error = null;
				return async ({ result }) => {
					submitting = false;
					if (result.type === 'success') {
						open = false;
						toast('Alert created. You’ll find it under Alerts.', 'success');
					} else if (result.type === 'failure') {
						const data = result.data as { error?: string; errors?: Record<string, string> };
						error =
							data?.error ?? Object.values(data?.errors ?? {})[0] ?? 'Could not create the alert.';
					} else if (result.type === 'redirect') {
						window.location.href = result.location;
					} else {
						error = 'Could not create the alert. Please try again.';
					}
				};
			}}
		>
			<input type="hidden" name="filter" value={JSON.stringify(filter)} />
			<input type="hidden" name="vatRate" value={prefs.view.vatRate} />
			<input type="hidden" name="includesIpv4" value={prefs.includeIpv4 ? 'true' : 'false'} />
			<input type="hidden" name="currency" value={prefs.currency} />
			<input type="hidden" name="emailNotifications" value={email ? 'true' : 'false'} />
			<input type="hidden" name="discordNotifications" value={discord ? 'true' : 'false'} />
			<input type="hidden" name="webhookNotifications" value={webhook ? 'true' : 'false'} />

			<Field label="Name" hint="So you recognise it in your alerts and emails.">
				{#snippet children({ id, describedby })}
					<Input
						{id}
						name="name"
						bind:value={name}
						required
						maxlength={100}
						aria-describedby={describedby}
						placeholder="e.g. Ryzen 9 with 128 GB"
					/>
				{/snippet}
			</Field>
			<Field
				label="Target price per month"
				hint="{prefs.vatLabel}{prefs.includeIpv4
					? ', with IPv4'
					: ', without IPv4'}{prefs.currency === 'USD' ? ', in USD' : ''}. Whole amounts."
			>
				{#snippet children({ id, describedby })}
					<Input
						{id}
						name="price"
						bind:value={price}
						required
						inputmode="numeric"
						pattern="[0-9]+"
						suffix={prefs.currency === 'EUR' ? '€' : '$'}
						aria-describedby={describedby}
					/>
				{/snippet}
			</Field>
			<fieldset class="grid gap-1">
				<legend class="mb-1 text-label font-medium text-ink">Notify me by</legend>
				<Checkbox bind:checked={email} label="Email" />
				<Checkbox
					bind:checked={discord}
					disabled={!channels.discord}
					label="Discord"
					aside={channels.discord ? undefined : 'set up in Settings'}
				/>
				<Checkbox
					bind:checked={webhook}
					disabled={!channels.webhook}
					label="Webhook / ntfy"
					aside={channels.webhook ? undefined : 'set up in Settings'}
				/>
			</fieldset>
			{#if error}<Callout tone="danger">{error}</Callout>{/if}
		</form>
	{/if}
	{#snippet footer()}
		<Button onclick={() => (open = false)}>Cancel</Button>
		{#if signedIn}
			<Button
				variant="primary"
				type="submit"
				form="alert-form"
				loading={submitting}
				disabled={!email && !discord && !webhook}
			>
				Create alert
			</Button>
		{:else}
			<Button variant="primary" href={loginHref}>Sign in</Button>
		{/if}
	{/snippet}
</Dialog>
