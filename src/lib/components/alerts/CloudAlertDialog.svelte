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
	}
</script>

<script lang="ts">
	import type { CloudStatusData } from '@server-radar/core';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Field from '#lib/ui/Field.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import OptionList from '#lib/ui/OptionList.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { compareTypes, familyOf, typeSpecs } from '#lib/cloud.ts';

	/**
	 * Creates or edits a cloud availability alert: which server types, where,
	 * and whether to hear when they become available, unavailable or both.
	 */
	let {
		open = $bindable(false),
		alert = null,
		status,
		channels,
		initial = null,
		onsaved
	}: {
		open?: boolean;
		alert?: EditableCloudAlert | null;
		status: CloudStatusData;
		channels: { discord: boolean; webhook: boolean };
		/** Preselection for a new alert, e.g. from the cloud status page. */
		initial?: { serverTypeIds?: number[]; locationIds?: number[] } | null;
		onsaved?: () => void;
	} = $props();

	let name = $state('');
	let types: string[] = $state([]);
	let locations: string[] = $state([]);
	let alertOn: 'available' | 'unavailable' | 'both' = $state('available');
	let email = $state(true);
	let discord = $state(false);
	let webhook = $state(false);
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
	});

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
		if (!email && !discord && !webhook) return (error = 'Pick at least one way to be notified.');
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
					webhookNotifications: webhook
				})
			});
			if (!response.ok) {
				const body = (await response.json().catch(() => null)) as { error?: string } | null;
				error = body?.error ?? 'Could not save the alert. Please try again.';
				return;
			}
			open = false;
			toast(alert ? 'Cloud alert saved.' : 'Cloud alert created.', 'success');
			onsaved?.();
		} catch {
			error = 'Could not save the alert. Please try again.';
		} finally {
			saving = false;
		}
	}
</script>

<Dialog
	bind:open
	title={alert ? 'Edit cloud alert' : 'Create cloud alert'}
	description={alert
		? undefined
		: 'Hear when Hetzner Cloud server types become orderable (or stop being) in the locations you pick.'}
>
	<div class="grid gap-4">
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
		<fieldset class="grid gap-1">
			<legend class="mb-1 text-label font-medium text-ink">Notify me by</legend>
			<Checkbox bind:checked={email} label="Email" />
			<Checkbox
				bind:checked={discord}
				disabled={!channels.discord && !discord}
				label="Discord"
				aside={channels.discord ? undefined : 'set up in Settings'}
			/>
			<Checkbox
				bind:checked={webhook}
				disabled={!channels.webhook && !webhook}
				label="Webhook / ntfy"
				aside={channels.webhook ? undefined : 'set up in Settings'}
			/>
		</fieldset>
		{#if error}<Callout tone="danger">{error}</Callout>{/if}
	</div>
	{#snippet footer()}
		<Button onclick={() => (open = false)}>Cancel</Button>
		<Button variant="primary" loading={saving} onclick={save}>
			{alert ? 'Save' : 'Create alert'}
		</Button>
	{/snippet}
</Dialog>
