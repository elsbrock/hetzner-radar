<script lang="ts" module>
	/** What the dialog needs of a stored alert to edit it. */
	export interface EditableAlert {
		id: string;
		name: string;
		/** Whole euros, in the alert's own price view. */
		price: number;
		vat_rate: number;
		includes_ipv4_cost: boolean;
		email_notifications: boolean;
		discord_notifications: boolean;
		webhook_notifications: boolean;
	}
</script>

<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Field from '#lib/ui/Field.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { USD_PER_EUR } from '#lib/format.ts';
	import type { ServerFilter } from '#lib/filter.ts';

	/**
	 * Creates a price alert for a filter, or edits one (`alert` given). A new
	 * alert compares prices in the visitor's current view (VAT, IPv4) and keeps
	 * it; an edited one keeps the view it was created with.
	 */
	let {
		open = $bindable(false),
		filter = null,
		alert = null,
		suggestedPrice = null,
		signedIn,
		channels,
		onsaved
	}: {
		open?: boolean;
		filter?: ServerFilter | null;
		alert?: EditableAlert | null;
		/** In the visitor's currency. */
		suggestedPrice?: number | null;
		signedIn: boolean;
		/** Which instant channels the user has set up in settings. */
		channels: { discord: boolean; webhook: boolean };
		onsaved?: () => void;
	} = $props();

	let name = $state('');
	let price = $state('');
	let email = $state(true);
	let discord = $state(false);
	let webhook = $state(false);
	let error: string | null = $state(null);
	let submitting = $state(false);

	const toDisplay = (eur: number) => Math.round(prefs.currency === 'USD' ? eur * USD_PER_EUR : eur);

	$effect(() => {
		if (!open) return;
		error = null;
		if (alert) {
			name = alert.name;
			price = String(toDisplay(alert.price));
			email = alert.email_notifications;
			discord = alert.discord_notifications;
			webhook = alert.webhook_notifications;
		} else {
			name = '';
			price = suggestedPrice ? String(suggestedPrice) : '';
			email = true;
			discord = false;
			webhook = false;
		}
	});

	const view = $derived(
		alert
			? { vat: alert.vat_rate, ipv4: alert.includes_ipv4_cost }
			: { vat: prefs.view.vatRate, ipv4: prefs.includeIpv4 }
	);
	const viewHint = $derived(
		`${view.vat > 0 ? `incl. ${view.vat}% VAT` : 'net, without VAT'}, ${view.ipv4 ? 'with' : 'without'} IPv4${prefs.currency === 'USD' ? ', in USD' : ''}. Whole amounts.`
	);
	// A shallow navigation (the filter in /analyze's address) leaves `page.url` as it was.
	const address = $derived(page.shallow?.url ?? page.url);
	const loginHref = $derived(
		`/auth/login?destination=${encodeURIComponent(address.pathname + address.search)}`
	);
</script>

<Dialog
	bind:open
	title={alert ? 'Edit price alert' : 'Create price alert'}
	description={alert
		? undefined
		: 'We’ll tell you once a server matching this filter is offered at or below your price. Each alert fires once.'}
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
			action={alert ? '/alerts?/edit' : '/alerts?/add'}
			class="grid gap-4"
			use:enhance={() => {
				submitting = true;
				error = null;
				return async ({ result }) => {
					submitting = false;
					if (result.type === 'success') {
						open = false;
						toast(
							alert ? 'Alert saved.' : 'Alert created. You’ll find it under Alerts.',
							'success'
						);
						onsaved?.();
					} else if (result.type === 'failure') {
						const data = result.data as { error?: string; errors?: Record<string, string> };
						error =
							data?.error ?? Object.values(data?.errors ?? {})[0] ?? 'Could not save the alert.';
					} else if (result.type === 'redirect') {
						window.location.href = result.location;
					} else {
						error = 'Could not save the alert. Please try again.';
					}
				};
			}}
		>
			{#if alert}
				<input type="hidden" name="alertId" value={alert.id} />
			{:else}
				<input type="hidden" name="filter" value={JSON.stringify(filter)} />
				<input type="hidden" name="vatRate" value={prefs.view.vatRate} />
				<input type="hidden" name="includesIpv4" value={prefs.includeIpv4 ? 'true' : 'false'} />
			{/if}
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
			<Field label="Target price per month" hint={viewHint}>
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
					disabled={!channels.discord && !discord}
					label="Discord"
					aside={channels.discord ? undefined : 'not set up'}
				/>
				<Checkbox
					bind:checked={webhook}
					disabled={!channels.webhook && !webhook}
					label="Webhook / ntfy"
					aside={channels.webhook ? undefined : 'not set up'}
				/>
				{#if !channels.discord || !channels.webhook}
					<p class="mt-1 text-label text-ink-2">
						{!channels.discord && !channels.webhook
							? 'Discord and webhooks are'
							: !channels.discord
								? 'Discord is'
								: 'Webhooks are'} set up once, in
						<a class="link" href="/settings#notifications">Settings</a>.
					</p>
				{/if}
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
				{alert ? 'Save' : 'Create alert'}
			</Button>
		{:else}
			<Button variant="primary" href={loginHref}>Sign in</Button>
		{/if}
	{/snippet}
</Dialog>
