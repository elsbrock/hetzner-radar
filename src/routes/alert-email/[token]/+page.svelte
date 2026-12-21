<script lang="ts">
	import { applyAction, enhance, type SubmitFunction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { tick } from 'svelte';
	import { ALERT_KEEP_DAYS } from '@server-radar/core';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import { formatDate } from '#lib/format.ts';
	import type { EmailAlert } from '#lib/api/backend/alert-email.ts';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const link = $derived(data.link);
	const one = $derived(link?.alerts.length === 1);
	/** "<alert key>:<answer>" of the button being answered. */
	let busy: string | null = $state(null);

	const STOP_BUTTONS = [
		{ value: 'got_one', text: 'I got one' },
		{ value: 'not_looking', text: 'I’m no longer looking' }
	];

	const day = (date: Date) => formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' });
	const stopped = (alert: EmailAlert) =>
		alert.answer === 'got_one' || alert.answer === 'not_looking';

	function describe(alert: EmailAlert): string {
		switch (alert.state) {
			case 'keeping':
				return `Watching until ${day(alert.keepUntil!)}.`;
			case 'armed':
				return alert.kind === 'price'
					? 'Watching. It closes after it next fires.'
					: 'Watching. It pauses after it next fires.';
			case 'closed':
				return alert.kind === 'price'
					? 'Closed: it no longer watches.'
					: 'Paused: it no longer watches, and stays under Alerts to turn on again.';
			case 'deleted':
				return 'You have deleted this alert since the email.';
		}
	}

	/**
	 * Every change reloads the page's state, also a refused one: the alert may
	 * have changed elsewhere. Focus stays with the alert.
	 */
	const submit =
		(key: string): SubmitFunction =>
		({ submitter }) => {
			busy = `${key}:${(submitter as HTMLButtonElement | null)?.value || 'keep'}`;
			return async ({ result, update }) => {
				if (result.type === 'redirect' || result.type === 'failure') {
					await invalidateAll();
					if (result.type === 'failure') await applyAction(result);
				} else {
					await update();
				}
				busy = null;
				await tick();
				document.getElementById(`alert-${key}`)?.focus();
			};
		};
</script>

<svelte:head>
	<title>
		{!link
			? 'This link doesn’t work'
			: link.expired
				? 'This link has expired'
				: one
					? 'Your alert'
					: 'Your alerts'} — Server Radar
	</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="page-centred flex w-full justify-center px-4 py-12 sm:px-6">
	<div class="w-full max-w-xl">
		{#if !link}
			<PageHeader
				title="This link doesn’t work"
				lede="Some mail apps cut long links in two. Your alerts are under Alerts, after you sign in."
			/>
			<Button href="/alerts" class="mt-6">Open your alerts</Button>
		{:else if link.expired}
			<PageHeader
				title="This link has expired"
				lede="Links in alert emails work for 30 days. Your alerts are under Alerts, after you sign in."
			/>
			<Button href="/alerts" class="mt-6">Open your alerts</Button>
		{:else}
			<PageHeader
				title={one ? 'Your alert' : 'Your alerts'}
				lede="From the alert email of {day(link.sentAt)}. No sign-in needed."
			/>

			<ul class="divide-y divide-line border-b border-line">
				{#each link.alerts as alert (alert.key)}
					{@const label = alert.name ?? 'deleted alert'}
					<li id="alert-{alert.key}" tabindex="-1" class="grid gap-3 py-5 outline-none">
						<div aria-live="polite">
							<p class="eyebrow text-ink-3">
								{alert.kind === 'price' ? 'Price alert' : 'Cloud alert'}
							</p>
							{#if alert.name}<p class="mt-1 font-semibold break-words">{alert.name}</p>{/if}
							<p class="text-sm text-ink-2">{describe(alert)}</p>
							{#if stopped(alert)}
								<p class="mt-1 text-sm text-ink-2">
									{alert.answer === 'got_one'
										? 'You told us you got one. Glad to hear it.'
										: 'You told us you are no longer looking.'}
								</p>
							{/if}
						</div>

						{#if form?.key === alert.key && form?.error}
							<Callout tone="danger">{form.error}</Callout>
						{/if}

						{#if alert.state === 'closed' && alert.blocked}
							<p class="text-sm text-ink-2">{alert.blocked}</p>
							<Button href="/alerts" size="sm" class="justify-self-start">Open your alerts</Button>
						{:else if alert.state === 'closed' || alert.state === 'armed'}
							<form method="POST" action="?/keep" use:enhance={submit(alert.key)}>
								<input type="hidden" name="key" value={alert.key} />
								<Button
									type="submit"
									variant={one ? 'primary' : 'secondary'}
									loading={busy === `${alert.key}:keep`}
									disabled={busy?.startsWith(`${alert.key}:`)}
								>
									Keep watching for {ALERT_KEEP_DAYS} days<span class="sr-only">: {label}</span>
								</Button>
							</form>
						{/if}

						{#if alert.state !== 'deleted' && !(alert.state === 'closed' && stopped(alert))}
							<form
								method="POST"
								action="?/stop"
								class="grid gap-2"
								use:enhance={submit(alert.key)}
							>
								<input type="hidden" name="key" value={alert.key} />
								<p class="text-sm text-ink-2">
									{alert.state === 'closed'
										? 'Got one, or no longer looking? Tell us; nothing else changes.'
										: 'Got one, or no longer looking? Stop it:'}
								</p>
								<div class="flex flex-wrap gap-2">
									{#each STOP_BUTTONS as button (button.value)}
										<Button
											type="submit"
											name="reason"
											value={button.value}
											loading={busy === `${alert.key}:${button.value}`}
											disabled={busy?.startsWith(`${alert.key}:`)}
										>
											{button.text}<span class="sr-only">: {label}</span>
										</Button>
									{/each}
								</div>
							</form>
						{/if}
					</li>
				{/each}
			</ul>

			<p class="mt-6 text-sm text-ink-3">
				Whoever has the email’s link can use this page, so don’t forward the email. To change
				anything else, open <a href="/alerts" class="link">your alerts</a>.
			</p>
		{/if}
	</div>
</div>
