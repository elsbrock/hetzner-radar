<script lang="ts" module>
	export interface EditableCloudAlert {
		id: string;
		name: string;
		server_type_ids: number[];
		location_ids: number[];
		alert_on: 'available' | 'unavailable' | 'both';
		email_notifications: boolean;
		discord_notifications: boolean;
		webhook_notifications: boolean;
		push_notifications: boolean;
		is_armed: boolean;
		/** Until when it keeps watching after it fires; null or past: it fires once. */
		keep_until: Date | null;
	}
</script>

<script lang="ts">
	import {
		ALERT_KEEP_DAYS,
		CLOUD_ALERT_EMAIL_GAP_HOURS,
		type CloudStatusData
	} from '@server-radar/core';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Field from '#lib/ui/Field.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import OptionList from '#lib/ui/OptionList.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import BrowserCheckbox from './BrowserCheckbox.svelte';
	import { push } from '#lib/push.svelte.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { compareTypes, familyOf, typeSpecs } from '#lib/cloud.ts';
	import { formatDate } from '#lib/format.ts';

	/**
	 * Creates or edits a cloud availability alert: which server types, where,
	 * and whether to hear when they become available, unavailable or both.
	 * `rearm`: arms a paused one again, and suggests to keep it watching.
	 */
	let {
		open = $bindable(false),
		alert = null,
		rearm = false,
		status,
		channels,
		initial = null,
		onsaved
	}: {
		open?: boolean;
		alert?: EditableCloudAlert | null;
		rearm?: boolean;
		status: CloudStatusData;
		channels: { discord: boolean; webhook: boolean };
		/** Preselection for a new alert, e.g. from the cloud status page. */
		initial?: { serverTypeIds?: number[]; locationIds?: number[] } | null;
		/** Runs before the dialog closes, which goes back in the history and so cancels a refresh. */
		onsaved?: () => unknown;
	} = $props();

	let name = $state('');
	let types: string[] = $state([]);
	let locations: string[] = $state([]);
	let alertOn: 'available' | 'unavailable' | 'both' = $state('available');
	let email = $state(true);
	let discord = $state(false);
	let webhook = $state(false);
	let browser = $state(false);
	let keep = $state(false);
	let error: string | null = $state(null);
	let nameError: string | null = $state(null);
	let nameField: HTMLElement | undefined = $state();
	let saving = $state(false);

	$effect(() => {
		if (!open) return;
		error = null;
		nameError = null;
		name = alert?.name ?? '';
		types = (alert?.server_type_ids ?? initial?.serverTypeIds ?? []).map(String);
		locations = (alert?.location_ids ?? initial?.locationIds ?? []).map(String);
		alertOn = alert?.alert_on ?? 'available';
		email = alert?.email_notifications ?? true;
		discord = alert?.discord_notifications ?? false;
		webhook = alert?.webhook_notifications ?? false;
		browser = alert?.push_notifications ?? false;
		keep = rearm || keptBefore;
	});

	const keptUntil = formatDate(Date.now() + ALERT_KEEP_DAYS * 86_400_000, {
		day: 'numeric',
		month: 'long'
	});
	const keptBefore = $derived(
		Boolean(alert?.is_armed && alert.keep_until && alert.keep_until.getTime() > Date.now())
	);

	const typeOptions = $derived(
		status.serverTypes
			.filter((t) => !t.deprecated || types.includes(String(t.id)))
			.toSorted(compareTypes)
			.map((t) => ({
				value: String(t.id),
				label: `${t.name.toUpperCase()} · ${typeSpecs(t)}`,
				group: familyOf(t)
			}))
	);
	const locationOptions = $derived(
		status.locations.map((l) => ({ value: String(l.id), label: `${l.city} (${l.name})` }))
	);

	async function save() {
		error = null;
		nameError = null;
		if (!name.trim()) {
			nameError = 'Give the alert a name.';
			nameField?.querySelector('input')?.focus();
			return;
		}
		if (types.length === 0) return (error = 'Pick at least one server type.');
		if (locations.length === 0) return (error = 'Pick at least one location.');
		if (!email && !discord && !webhook && !browser)
			return (error = 'Pick at least one way to be notified.');
		saving = true;
		try {
			const response = await fetch(alert ? `/cloud-alerts/${alert.id}` : '/cloud-alerts', {
				method: alert ? 'PATCH' : 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					name: name.trim(),
					serverTypeIds: types.map(Number),
					locationIds: locations.map(Number),
					alertOn,
					emailNotifications: email,
					discordNotifications: discord,
					webhookNotifications: webhook,
					pushNotifications: browser,
					keepWatching: keep,
					...(rearm && { isArmed: true })
				})
			});
			if (!response.ok) {
				const body = (await response.json().catch(() => null)) as { error?: string } | null;
				error = body?.error ?? 'Could not save the alert. Please try again.';
				return;
			}
			const { alertId } = (await response.json()) as { alertId?: string };
			await onsaved?.();
			open = false;
			if (alertId && !browser && push.offer({ kind: 'cloud', id: alertId }, 'Cloud alert created.'))
				return;
			toast(
				rearm
					? `Alert re-armed${keep ? `, watching until ${keptUntil}` : ''}.`
					: alert
						? 'Cloud alert saved.'
						: 'Cloud alert created.',
				'success'
			);
		} catch {
			error = 'Could not save the alert. Please try again.';
		} finally {
			saving = false;
		}
	}
</script>

{#snippet after()}
	<fieldset class="grid gap-1">
		<legend class="mb-1 text-label font-medium text-ink">After the first change</legend>
		<Checkbox
			bind:checked={keep}
			label="Keep watching for {ALERT_KEEP_DAYS} days"
			aria-describedby="cloud-keep-hint"
		/>
		<p id="cloud-keep-hint" class="text-label text-ink-2" aria-live="polite">
			{#if keep}
				It stays on until {keptUntil}, then fires once more and pauses. Browser, Discord and
				webhooks tell you every time. Emails come at most every {CLOUD_ALERT_EMAIL_GAP_HOURS} hours and
				include what came back in between, if it is still in stock.
				{#if keptBefore}
					Saving starts the {ALERT_KEEP_DAYS} days again.
				{:else if alert && !alert.is_armed && !rearm}
					Saving also re-arms this alert.
				{/if}
			{:else if keptBefore}
				The next change is the last one, then it pauses.
			{:else if alert && !alert.is_armed && !rearm}
				It stays paused until you re-arm it.
			{:else}
				It fires once, then pauses until you re-arm it.
			{/if}
		</p>
	</fieldset>
{/snippet}

<Dialog
	bind:open
	title={rearm ? 'Re-arm cloud alert' : alert ? 'Edit cloud alert' : 'Create cloud alert'}
	description={alert
		? undefined
		: 'Hear when Hetzner Cloud server types become orderable (or stop being) in the locations you pick.'}
>
	<div class="grid gap-4">
		<!-- First when re-arming: it is ticked already, and what most come to decide. -->
		{#if rearm}{@render after()}{/if}
		<div bind:this={nameField} class="contents">
			<Field label="Name" error={nameError}>
				{#snippet children({ id, describedby, invalid })}
					<Input
						{id}
						bind:value={name}
						required
						{invalid}
						aria-describedby={describedby}
						maxlength={100}
						placeholder="e.g. CAX in Falkenstein"
					/>
				{/snippet}
			</Field>
		</div>
		<div class="grid gap-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
			<div>
				<p class="mb-1.5 text-label font-medium text-ink">Server types</p>
				<OptionList label="Server types" options={typeOptions} bind:selected={types} />
			</div>
			<div>
				<p class="mb-1.5 text-label font-medium text-ink">Locations</p>
				<OptionList label="Locations" options={locationOptions} bind:selected={locations} />
			</div>
		</div>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<span class="text-label font-medium text-ink">Tell me when they become</span>
			<Segmented
				label="Tell me when they become"
				size="sm"
				bind:value={alertOn}
				options={[
					{ value: 'available', label: 'Available' },
					{ value: 'unavailable', label: 'Unavailable' },
					{ value: 'both', label: 'Either' }
				]}
			/>
		</div>
		{#if !rearm}{@render after()}{/if}
		<fieldset class="grid gap-1">
			<legend class="mb-1 text-label font-medium text-ink">Notify me by</legend>
			<Checkbox bind:checked={email} label="Email" />
			<BrowserCheckbox bind:checked={browser} />
			<Checkbox
				bind:checked={discord}
				disabled={!channels.discord && !discord}
				label="Discord"
				aside={channels.discord ? undefined : 'set up in Settings'}
			/>
			<Checkbox
				bind:checked={webhook}
				disabled={!channels.webhook && !webhook}
				label="Webhook"
				aside={channels.webhook ? undefined : 'set up in Settings'}
			/>
		</fieldset>
	</div>
	{#snippet footer()}
		<!-- Here and not at the end of the form, which is out of sight. -->
		{#if error}<Callout tone="danger" class="w-full">{error}</Callout>{/if}
		<Button onclick={() => (open = false)}>Cancel</Button>
		<Button variant="primary" loading={saving} disabled={push.busy} onclick={save}>
			{rearm ? 'Re-arm' : alert ? 'Save' : 'Create alert'}
		</Button>
	{/snippet}
</Dialog>
