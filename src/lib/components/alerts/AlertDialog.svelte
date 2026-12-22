<script lang="ts" module>
	import type { ServerFilter } from '#lib/filter.ts';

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
		push_notifications: boolean;
		/** Until when it keeps watching after it fires; null or past: it fires once. */
		keep_until: Date | null;
	}

	/** A fired alert to set up again, with its filter. */
	export type AlertTemplate = Omit<EditableAlert, 'id' | 'keep_until'> & { filter: ServerFilter };
</script>

<script lang="ts">
	import { ALERT_EMAILS_PER_DAY, ALERT_KEEP_DAYS } from '@server-radar/core';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Field from '#lib/ui/Field.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import BrowserCheckbox from './BrowserCheckbox.svelte';
	import { push } from '#lib/push.svelte.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { prefs } from '#lib/prefs.svelte.ts';
	import { formatDate, USD_PER_EUR } from '#lib/format.ts';
	import { SERVER_PARAM } from '#lib/listings.ts';

	/**
	 * Creates a price alert for a filter, or edits one (`alert` given). A new
	 * alert compares prices in the visitor's current view (VAT, IPv4) and keeps
	 * it; an edited one, or one set up `again`, keeps the view it was created with.
	 */
	let {
		open = $bindable(false),
		filter = null,
		server = null,
		subject = 'matching this filter',
		alert = null,
		again = null,
		suggestedPrice = null,
		signedIn,
		channels,
		onsaved
	}: {
		open?: boolean;
		filter?: ServerFilter | null;
		/** The server whose sidebar it was opened from, which signing in returns to. */
		server?: number | null;
		/** Which servers the filter finds, after "a server": "with 16+ cores". */
		subject?: string;
		alert?: EditableAlert | null;
		again?: AlertTemplate | null;
		/** In the visitor's currency. */
		suggestedPrice?: number | null;
		signedIn: boolean;
		/** Which instant channels the user has set up in settings. */
		channels: { discord: boolean; webhook: boolean };
		/** Runs before the dialog closes, which goes back in the history and so cancels a refresh. */
		onsaved?: () => unknown;
	} = $props();

	let name = $state('');
	let price = $state('');
	let email = $state(true);
	let discord = $state(false);
	let webhook = $state(false);
	let browser = $state(false);
	let keep = $state(false);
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
			browser = alert.push_notifications;
			keep = keptBefore;
		} else if (again) {
			name = again.name;
			price = String(toDisplay(again.price));
			// A channel may have been removed in settings since.
			discord = again.discord_notifications && channels.discord;
			webhook = again.webhook_notifications && channels.webhook;
			browser = again.push_notifications;
			email = again.email_notifications || (!discord && !webhook && !browser);
			keep = true;
		} else {
			name = '';
			price = suggestedPrice ? String(suggestedPrice) : '';
			email = true;
			discord = false;
			webhook = false;
			browser = false;
			keep = false;
		}
	});

	const keptUntil = formatDate(Date.now() + ALERT_KEEP_DAYS * 86_400_000, {
		day: 'numeric',
		month: 'long'
	});
	const keptBefore = $derived(
		Boolean(alert?.keep_until && alert.keep_until.getTime() > Date.now())
	);

	const stored = $derived(alert ?? again);
	const view = $derived(
		stored
			? { vat: stored.vat_rate, ipv4: stored.includes_ipv4_cost }
			: { vat: prefs.view.vatRate, ipv4: prefs.includeIpv4 }
	);
	const viewHint = $derived(
		`${view.vat > 0 ? `incl. ${view.vat}% VAT` : 'net, without VAT'}, ${view.ipv4 ? 'with' : 'without'} IPv4${prefs.currency === 'USD' ? ', in USD' : ''}. Whole amounts.`
	);
	// A shallow navigation (the filter in /analyze's address) leaves `page.url` as it was.
	const address = $derived(page.shallow?.url ?? page.url);
	const loginHref = $derived.by(() => {
		const back = new URL(address.href);
		if (server !== null) back.searchParams.set(SERVER_PARAM, String(server));
		return `/auth/login?destination=${encodeURIComponent(back.pathname + back.search)}`;
	});
</script>

<Dialog
	bind:open
	title={alert ? 'Edit price alert' : 'Create price alert'}
	description={alert
		? undefined
		: `We’ll tell you when a server ${subject} is offered at or below your price.`}
	size="sm"
>
	{#if !signedIn}
		<p class="text-sm text-ink-2">
			Alerts need an account so we know where to send them. Sign in with your email; no password
			needed. You’ll come back here afterwards.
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
					if (result.type === 'success') await onsaved?.();
					submitting = false;
					if (result.type === 'success') {
						open = false;
						const id = result.data?.alertId as string | undefined;
						const created = 'Alert created. You’ll find it under Alerts.';
						if (alert) toast('Alert saved.', 'success');
						else if (browser || !id || !push.offer({ kind: 'price', id }, 'Alert created.'))
							toast(created, 'success');
					} else if (result.type === 'failure') {
						const data = result.data as { error?: string; errors?: Record<string, string> };
						error =
							data?.error ?? Object.values(data?.errors ?? {})[0] ?? 'Could not save the alert.';
						// The alert is gone: the list behind the dialog is out of date.
						if (result.status === 409) onsaved?.();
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
				<input type="hidden" name="filter" value={JSON.stringify(again?.filter ?? filter)} />
				<input type="hidden" name="vatRate" value={view.vat} />
				<input type="hidden" name="includesIpv4" value={view.ipv4 ? 'true' : 'false'} />
			{/if}
			<input type="hidden" name="currency" value={prefs.currency} />
			<input type="hidden" name="emailNotifications" value={email ? 'true' : 'false'} />
			<input type="hidden" name="discordNotifications" value={discord ? 'true' : 'false'} />
			<input type="hidden" name="webhookNotifications" value={webhook ? 'true' : 'false'} />
			<input type="hidden" name="pushNotifications" value={browser ? 'true' : 'false'} />
			<input type="hidden" name="keepWatching" value={keep ? 'true' : 'false'} />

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
				<BrowserCheckbox bind:checked={browser} />
				<Checkbox
					bind:checked={discord}
					disabled={!channels.discord && !discord}
					label="Discord"
					aside={channels.discord ? undefined : 'not set up'}
				/>
				<Checkbox
					bind:checked={webhook}
					disabled={!channels.webhook && !webhook}
					label="Webhook"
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
			<fieldset class="grid gap-1">
				<legend class="mb-1 text-label font-medium text-ink">After the first match</legend>
				<Checkbox
					bind:checked={keep}
					label="Keep watching for {ALERT_KEEP_DAYS} days"
					aria-describedby="keep-hint"
				/>
				<p id="keep-hint" class="text-label text-ink-2" aria-live="polite">
					{#if keep}
						You hear about every new matching server until {keptUntil}, each one once. By email at
						most
						{ALERT_EMAILS_PER_DAY} times a day; the others have no limit.
						{#if again}
							Servers you were already told about come again only if you change the price.
						{:else if keptBefore}
							Saving starts the {ALERT_KEEP_DAYS} days again.
						{/if}
					{:else if keptBefore}
						The next match is the last one, then it closes. To stop it now, delete the alert.
					{:else}
						It fires once and closes.
					{/if}
				</p>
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
				disabled={push.busy || (!email && !discord && !webhook && !browser)}
			>
				{alert ? 'Save' : 'Create alert'}
			</Button>
		{:else}
			<Button variant="primary" href={loginHref}>Sign in</Button>
		{/if}
	{/snippet}
</Dialog>
