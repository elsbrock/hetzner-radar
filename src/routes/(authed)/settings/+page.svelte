<script lang="ts">
	import { enhance, type ActionResult } from '$app/forms';
	import { goto } from '$app/navigation';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Mail from '@lucide/svelte/icons/mail';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Webhook from '@lucide/svelte/icons/webhook';
	import Download from '@lucide/svelte/icons/download';
	import Trash from '@lucide/svelte/icons/trash-2';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import Field from '#lib/ui/Field.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Switch from '#lib/ui/Switch.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Badge from '#lib/ui/Badge.svelte';
	import Dialog from '#lib/ui/Dialog.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { push } from '#lib/push.svelte.ts';
	import type { Browser } from '#lib/api/backend/push.ts';
	import { formatDate, toDate } from '#lib/format.ts';
	import { validateDiscordWebhookUrl, validateWebhookUrl } from '#lib/api/backend/user.ts';

	let { data } = $props();

	let confirmOpen = $state(false);
	let deleteForm: HTMLFormElement | null = $state(null);
	// Seeded once from the load data; later refreshes must not overwrite unsaved edits.
	let discordWebhookUrl = $state(untrack(() => data.user.discord_webhook_url || ''));
	let discordNotifications = $state(untrack(() => data.user.notification_preferences.discord));
	let isTestingDiscord = $state(false);
	let webhookUrl = $state(untrack(() => data.user.webhook_url || ''));
	let webhookNotifications = $state(untrack(() => data.user.notification_preferences.webhook));

	/** clientId currently being revoked, so only that row's button disables. */
	let revoking: string | null = $state(null);
	let isTestingWebhook = $state(false);

	// Test needs an address it can send to; Save also takes an empty one, to remove it.
	const discordValid = $derived(validateDiscordWebhookUrl(discordWebhookUrl.trim()));
	const webhookValid = $derived(validateWebhookUrl(webhookUrl.trim()));

	// Shared toast handling for the settings form actions
	function showActionToast(result: ActionResult) {
		if (result.type !== 'success' || !result.data || typeof result.data !== 'object') return;
		if ('success' in result.data && result.data.success) {
			toast((result.data as { message: string }).message, 'success');
		} else if ('error' in result.data) {
			toast((result.data as { error: string }).error, 'danger');
		}
	}

	onMount(() => void push.check());

	/** Endpoint of the browser being tested or removed. */
	let working: string | null = $state(null);

	async function turnOn() {
		const result = await push.enable();
		if (result.ok)
			toast('This browser is set up. Tick “Browser” in the alerts it is for.', 'success', 8000);
		else toast(result.reason, 'danger', 10_000);
	}

	async function withBrowser(browser: Browser, action: () => Promise<void>, done: string) {
		working = browser.endpoint;
		try {
			await action();
			toast(done, 'success');
		} catch (e) {
			toast(e instanceof Error ? e.message : 'Please try again.', 'danger');
		} finally {
			working = null;
		}
	}

	function confirmDelete() {
		confirmOpen = false;
		deleteForm?.requestSubmit();
	}
</script>

<svelte:head>
	<title>Settings — Server Radar</title>
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader
		title="Account settings"
		lede="Your account, where your alerts reach you, the apps connected to it, and your data."
		rule={false}
	/>

	{#if page.data.session}
		<div class="grid max-w-5xl gap-10">
			<Panel split title="Account information">
				<Field
					label="Email address"
					hint="Your email address is used for authentication and notifications."
				>
					{#snippet children({ id, describedby })}
						<Input
							{id}
							value={data.user.email}
							autocomplete="email"
							disabled
							aria-describedby={describedby}
						/>
					{/snippet}
				</Field>
				<form method="POST" action="/auth/logout" class="mt-4 flex justify-end">
					<Button type="submit" size="sm">Sign out</Button>
				</form>
			</Panel>

			<Panel split title="Notifications" id="notifications" class="scroll-mt-20">
				<p class="text-sm text-ink-2">
					Set up here how your alerts can reach you, then choose in each
					<a class="link" href="/alerts">alert</a> which of them it uses.
				</p>

				<div class="mt-5 flex flex-wrap items-center gap-2">
					<Mail class="size-4 text-ink-2" aria-hidden="true" />
					<span class="font-medium text-ink">Email</span>
					<Badge>Ready</Badge>
				</div>
				<p class="mt-1 text-label text-ink-3">Sent to {data.user.email}</p>

				<!-- Browsers -->
				{#if push.offered}
					<div class="mt-6 grid gap-4 border-t border-line pt-6">
						<div class="flex items-center gap-2">
							<BellRing class="size-4 text-ink-2" aria-hidden="true" />
							<span class="font-medium text-ink">Browser</span>
						</div>
						<p class="text-label text-ink-3">
							A notification on your screen as soon as an alert with “Browser” ticked fires, also
							while Server Radar is closed. On a computer, the browser itself has to be running. It
							does not replace the emails of alerts that have “Email” ticked.
						</p>
						{#if push.browsers.length > 0}
							<ul class="grid divide-y divide-line border-y border-line">
								{#each push.browsers as browser (browser.endpoint)}
									<li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
										<div class="min-w-0">
											<p class="flex flex-wrap items-center gap-2 text-sm text-ink">
												{browser.label}
												{#if push.isThis(browser)}<Badge>This browser</Badge>{/if}
											</p>
											<p class="text-label text-ink-3">
												Added {formatDate(toDate(browser.created_at), {
													day: 'numeric',
													month: 'long',
													year: 'numeric'
												})}
											</p>
										</div>
										<div class="flex gap-2">
											<Button
												size="sm"
												aria-label="Test {browser.label}"
												disabled={working !== null}
												onclick={() =>
													withBrowser(
														browser,
														() => push.test(browser),
														'Test sent. Nothing to see? Check whether your system hides notifications.'
													)}
											>
												Test
											</Button>
											<Button
												size="sm"
												aria-label="Remove {browser.label}"
												disabled={working !== null}
												onclick={() =>
													withBrowser(
														browser,
														() => push.remove(browser),
														push.browsers.length === 1
															? 'Browser removed. Alerts that only used it now come by email.'
															: 'Browser removed.'
													)}
											>
												Remove
											</Button>
										</div>
									</li>
								{/each}
							</ul>
						{/if}
						{#if push.needsHomeScreen}
							<div class="text-label text-ink-2">
								<p>
									On an iPhone or iPad (iOS 16.4 or later), notifications need Server Radar on the
									Home Screen:
								</p>
								<ol class="mt-1.5 list-decimal space-y-1 pl-5">
									<li>Tap Share, then “Add to Home Screen”.</li>
									<li>Open Server Radar from there and sign in again.</li>
									<li>Come back to these settings and tap “Notify this browser”.</li>
									<li>Tick “Browser” in each alert that should notify you.</li>
								</ol>
							</div>
						{:else if !push.supported}
							<p class="text-label text-ink-2">
								This browser cannot show notifications from websites.
							</p>
						{:else if push.blocked}
							<p class="text-label text-ink-2">
								You have blocked notifications from Server Radar here. Allow them in your browser’s
								site settings, then reload this page.
							</p>
						{:else if !push.on}
							<div class="flex justify-end">
								<Button variant="primary" size="sm" loading={push.busy} onclick={turnOn}>
									Notify this browser
								</Button>
							</div>
						{/if}
					</div>
				{/if}

				<!-- Discord -->
				<form
					method="POST"
					action="?/updateDiscordSettings"
					use:enhance={({ submitter }) => {
						const isTest = submitter?.getAttribute('formaction') === '?/testDiscordWebhook';
						if (isTest) {
							isTestingDiscord = true;
						}
						return async ({ result, update }) => {
							if (isTest) {
								isTestingDiscord = false;
							}
							showActionToast(result);
							// The server only keeps a channel enabled while it has a URL.
							if (result.type === 'success' && result.data?.success && !discordWebhookUrl) {
								discordNotifications = false;
							}
							update({ reset: false });
						};
					}}
					class="mt-6 grid gap-4 border-t border-line pt-6"
				>
					<div class="flex items-center gap-2">
						<MessageCircle class="size-4 text-ink-2" aria-hidden="true" />
						<span class="font-medium text-ink">Discord</span>
					</div>
					<p class="text-label text-ink-3">
						Rich notifications in your Discord server. Create a webhook under Server Settings →
						Integrations → Webhooks and paste its URL below.
					</p>
					<Field label="Webhook URL">
						{#snippet children({ id, describedby })}
							<Input
								{id}
								name="discord_webhook_url"
								type="url"
								bind:value={discordWebhookUrl}
								placeholder="https://discord.com/api/webhooks/..."
								aria-describedby={describedby}
							/>
						{/snippet}
					</Field>
					<Switch
						name="discord_notifications"
						label="Enabled"
						bind:checked={discordNotifications}
						disabled={!discordWebhookUrl}
					/>
					<div class="flex flex-wrap justify-end gap-2">
						<Button
							type="submit"
							size="sm"
							formaction="?/testDiscordWebhook"
							disabled={!discordValid || isTestingDiscord}
							loading={isTestingDiscord}
						>
							Test
						</Button>
						<Button type="submit" variant="primary" size="sm">Save</Button>
					</div>
				</form>

				<!-- Custom webhook -->
				<form
					method="POST"
					action="?/updateWebhookSettings"
					use:enhance={({ submitter }) => {
						const isTest = submitter?.getAttribute('formaction') === '?/testWebhook';
						if (isTest) {
							isTestingWebhook = true;
						}
						return async ({ result, update }) => {
							if (isTest) {
								isTestingWebhook = false;
							}
							showActionToast(result);
							// The server only keeps a channel enabled while it has a URL.
							if (result.type === 'success' && result.data?.success && !webhookUrl) {
								webhookNotifications = false;
							}
							update({ reset: false });
						};
					}}
					class="mt-6 grid gap-4 border-t border-line pt-6"
				>
					<div class="flex items-center gap-2">
						<Webhook class="size-4 text-ink-2" aria-hidden="true" />
						<span class="font-medium text-ink">Webhook</span>
					</div>
					<p class="text-label text-ink-3">
						A JSON payload sent via HTTP POST to your own endpoint — ideal for home automation or
						custom bots. Must be a public HTTPS URL. ntfy.sh is not supported: it rate-limits our
						servers, so messages do not arrive.
					</p>
					<Field label="Endpoint URL">
						{#snippet children({ id, describedby })}
							<Input
								{id}
								name="webhook_url"
								type="url"
								bind:value={webhookUrl}
								placeholder="https://example.com/hooks/server-radar"
								aria-describedby={describedby}
							/>
						{/snippet}
					</Field>
					<Switch
						name="webhook_notifications"
						label="Enabled"
						bind:checked={webhookNotifications}
						disabled={!webhookUrl}
					/>
					<div class="flex flex-wrap justify-end gap-2">
						<Button
							type="submit"
							size="sm"
							formaction="?/testWebhook"
							disabled={!webhookValid || isTestingWebhook}
							loading={isTestingWebhook}
						>
							Test
						</Button>
						<Button type="submit" variant="primary" size="sm">Save</Button>
					</div>
				</form>
			</Panel>

			<Panel split title="Your data">
				<p class="text-sm text-ink-2">
					Download all your account information — profile, notification settings, sessions, price
					and availability alerts with their history, and any connected applications — as a JSON
					file.
				</p>
				<!--
					data-sveltekit-reload is required: this endpoint replies with a file
					download rather than a page, so the client router would otherwise
					start a navigation that never completes and leave the loading bar
					animating forever.
				-->
				<div class="mt-4">
					<Button href="/settings/export" data-sveltekit-reload download>
						<Download class="size-4" aria-hidden="true" /> Export my data
					</Button>
				</div>
			</Panel>

			<Panel split title="Connected applications">
				<p class="text-sm text-ink-2">
					Apps you have allowed to read your data and manage your alerts through Server Radar's MCP
					server. Revoking takes effect immediately and the app must ask again.
				</p>

				{#if data.connectedApps.length === 0}
					<p class="mt-4 text-sm text-ink-3">No applications are connected.</p>
				{:else}
					<ul class="mt-4 divide-y divide-line">
						{#each data.connectedApps as app (app.clientId)}
							<li class="flex items-center justify-between gap-4 py-3">
								<div class="min-w-0">
									<p class="truncate font-medium text-ink">{app.name}</p>
									<p class="text-label text-ink-3">
										Connected {formatDate(new Date(app.authorizedAt), {
											day: 'numeric',
											month: 'short',
											year: 'numeric'
										})}
										{#if !app.active}· access expired{/if}
										{#if app.scopes.length}· {app.scopes.join(', ')}{/if}
									</p>
								</div>
								<form
									method="POST"
									action="?/revokeApp"
									use:enhance={() => {
										revoking = app.clientId;
										return async ({ update }) => {
											await update();
											revoking = null;
										};
									}}
								>
									<input type="hidden" name="client_id" value={app.clientId} />
									<Button type="submit" size="sm" loading={revoking === app.clientId}>
										{revoking === app.clientId ? 'Revoking…' : 'Revoke'}
									</Button>
								</form>
							</li>
						{/each}
					</ul>
				{/if}
			</Panel>

			<Panel split title="Danger zone" class="border-danger/50">
				<p class="text-sm text-ink-2">
					Deleting your account will permanently remove all associated information, including any
					alerts you've set up. This action cannot be undone, but you're welcome to sign up again
					later.
				</p>

				<form
					bind:this={deleteForm}
					id="delete-form"
					method="POST"
					action="?/delete"
					use:enhance={() => {
						return async () => {
							toast('Account deleted successfully.', 'success');
							await goto(resolve('/'), { invalidateAll: true });
						};
					}}
				>
					<!-- This form is submitted programmatically -->
				</form>
				<div class="mt-4">
					<Button variant="danger" onclick={() => (confirmOpen = true)}>
						<Trash class="size-4" aria-hidden="true" /> Delete my account
					</Button>
				</div>
			</Panel>
		</div>

		<Dialog bind:open={confirmOpen} title="Delete your account?" size="sm">
			<p class="text-sm text-ink-2">
				Are you sure you want to delete your account? This permanently removes your price and cloud
				alerts and their history, your notification settings and your sign-in sessions. It can’t be
				undone.
			</p>
			{#snippet footer()}
				<Button autofocus onclick={() => (confirmOpen = false)}>Cancel</Button>
				<Button variant="danger" onclick={confirmDelete}>Delete account</Button>
			{/snippet}
		</Dialog>
	{:else}
		<EmptyState title="Not logged in" class="mt-6">
			You are not logged in.
			{#snippet actions()}
				<Button variant="primary" href="/auth/login">Sign in</Button>
			{/snippet}
		</EmptyState>
	{/if}
</div>
