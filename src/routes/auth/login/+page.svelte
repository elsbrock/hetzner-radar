<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import Field from '#lib/ui/Field.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { ActionData, PageData } from './$types';
	let email: string = $state('');

	let { form, data }: { form: ActionData | undefined; data: PageData } = $props();
	let authForm: HTMLFormElement | undefined = $state();

	let identifying = $state(false);
	/** As the server sends it: OTP_LENGTH in src/lib/server/auth.ts. */
	const CODE_LENGTH = 8;
	let code: string = $state('');

	const IDENTIFY = 1,
		AUTHENTICATE = 2;

	let currentStep = $state(IDENTIFY);

	/** Matches the server's limit of one code per address a minute. */
	const RESEND_SECONDS = 60;
	let resendIn = $state(0);

	$effect(() => {
		if (resendIn === 0) return;
		const timer = setTimeout(() => (resendIn -= 1), 1000);
		return () => clearTimeout(timer);
	});

	const destinationNote = $derived.by(() => {
		const destination = page.url.searchParams.get('destination');
		if (!destination) return null;
		if (destination.startsWith('/alerts')) return 'Sign in to see your alerts.';
		if (destination.startsWith('/settings')) return 'Sign in to open your settings.';
		return 'Sign in to continue.';
	});

	let codeInput: HTMLInputElement | undefined = $state();

	/**
	 * One field for the whole code, so typing, pasting, the keyboard's
	 * clipboard suggestion, iOS and Android code autofill and password
	 * managers all work alike. Anything but digits is dropped, so a pasted
	 * "1234 5678" or "Code: 12345678" still fits.
	 */
	function handleCodeInput(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		code = input.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
		// Rewrite only when something was dropped, so the caret stays put.
		if (input.value !== code) input.value = code;
		submitIfComplete();
	}

	function clearCode() {
		code = '';
		codeInput?.focus();
	}

	// Deliberately NOT $state: it is only a guard, and a complete `code` must not
	// submit a second time while the first request is still in flight.
	let submitting = false;

	/** Problems found before sending the email form; the browser's own bubbles are off. */
	let problems = $state<{ email?: string; consent?: string }>({});

	// Called once a digit or paste completes the code.
	function submitIfComplete() {
		if (code.length === CODE_LENGTH && !submitting) {
			tick().then(() => authForm?.requestSubmit());
		}
	}
</script>

<svelte:head>
	<title>Sign in — Server Radar</title>
</svelte:head>

<div
	class="grid w-full max-w-md gap-12 lg:max-w-4xl lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:gap-16"
>
	<div class="max-w-md">
		<PageHeader title="Sign in" lede={destinationNote ?? undefined} />

		<div class="mt-6">
			<p class="eyebrow mb-4">
				{currentStep === IDENTIFY ? 'Step 1 of 2 · Your email' : 'Step 2 of 2 · The code'}
			</p>
			{#if currentStep === 1}
				<form
					id="email-form"
					method="POST"
					class="grid gap-5"
					action="?/identify"
					novalidate
					use:enhance={({ formData, cancel }) => {
						const found: typeof problems = {};
						if (!/^\S+@\S+\.\S+$/.test(String(formData.get('email') ?? '').trim())) {
							found.email = 'Enter the email address the code should go to.';
						}
						if (!formData.get('tosagree') || !formData.get('cookieconsent')) {
							found.consent = 'Tick both boxes to continue.';
						}
						problems = found;
						if (found.email || found.consent) {
							cancel();
							return;
						}
						identifying = true;
						return async ({ result }) => {
							identifying = false;
							// Check result type before accessing data
							if (result.type === 'success' && result.data?.success === true) {
								currentStep = AUTHENTICATE;
								resendIn = RESEND_SECONDS;
								form = undefined; // Clear form on success
								// Focus opens the number pad, with the code suggestion above it.
								await tick();
								codeInput?.focus();
							} else if (result.type === 'failure') {
								// Assign the data returned on failure to the form variable
								// Construct ActionData for failure case
								form = {
									success: false,
									error: (result.data?.error as string) ?? 'An unknown error occurred.'
								};
							} else {
								// Handle unexpected results (e.g., redirect, error)
								form = { success: false, error: 'An unexpected server response.' };
							}
						};
					}}
				>
					<p class="text-sm text-ink-2">
						Enter your email and we’ll send you an eight-digit code. No password, and no separate
						sign-up: the first code creates your account.
					</p>

					<Field label="Email address" error={problems.email}>
						{#snippet children({ id, describedby, invalid })}
							<Input
								{id}
								type="email"
								name="email"
								placeholder="you@example.com"
								autocomplete="email"
								required
								{invalid}
								bind:value={email}
								aria-describedby={describedby}
							/>
						{/snippet}
					</Field>

					<div class="grid gap-3">
						<Checkbox name="tosagree" required>
							I agree with the <a href="/terms" class="link">terms and conditions</a>.
						</Checkbox>
						<Checkbox
							name="cookieconsent"
							required
							label="I acknowledge the use of a session cookie."
						/>
						{#if problems.consent}<p class="text-label text-danger">{problems.consent}</p>{/if}
					</div>

					{#if form?.error}
						<Callout tone="danger">{form?.error}</Callout>
					{/if}

					<Button type="submit" variant="primary" class="w-full" loading={identifying}>
						Request code
					</Button>
				</form>
			{:else}
				<form
					bind:this={authForm}
					method="POST"
					class="grid gap-5"
					action="?/authenticate"
					use:enhance={({ formData }) => {
						// Correctly access formData
						form = undefined; // Clear form state before submission attempt
						submitting = true;
						return async ({ result }) => {
							submitting = false;
							// Check result type before accessing data
							if (result.type === 'success' && result.data?.success === true) {
								toast('Signed in successfully.', 'success');
								const target = (result.data?.redirectTo as string) ?? resolve('analyze');
								// Resuming OAuth lands either on a server route (/api/auth/...)
								// or straight on the client's absolute callback URL. Neither is
								// a SvelteKit page, so goto() cannot route to them.
								if (target.startsWith('/api/') || /^https?:\/\//.test(target)) {
									window.location.assign(target);
								} else {
									// The root layout's session is stale until it reloads.
									await goto(target, { invalidateAll: true });
								}
							} else if (result.type === 'failure') {
								// Construct ActionData for failure case
								form = {
									success: false,
									error: (result.data?.error as string) ?? 'Authentication failed.'
								};
								clearCode();
							} else {
								// Handle unexpected results
								form = {
									success: false,
									error: 'An unexpected server response during authentication.'
								};
								clearCode();
							}
						};
					}}
				>
					<p class="text-sm text-ink-2">Please check your inbox and enter the received code.</p>
					{#if form?.error}
						<Callout tone="danger">{form?.error}</Callout>
					{/if}
					<input type="hidden" name="email" bind:value={email} />
					{#if data.oauthResume}
						<input type="hidden" name="oauth_resume" value={data.oauthResume.split('?')[1] ?? ''} />
					{/if}
					{#if data.destination}
						<input type="hidden" name="destination" value={data.destination} />
					{/if}
					<Field label={`Code sent to ${email}`} hint="The code is valid for 15 minutes.">
						{#snippet children({ id, describedby })}
							<input
								{id}
								bind:this={codeInput}
								name="code"
								value={code}
								oninput={handleCodeInput}
								type="text"
								inputmode="numeric"
								autocomplete="one-time-code"
								placeholder="00000000"
								aria-describedby={describedby}
								class="h-12 w-full rounded-md border border-line-strong bg-bg px-3 font-mono text-2xl tracking-[0.3em] text-ink placeholder:text-ink-3 focus-visible:outline-offset-1"
							/>
						{/snippet}
					</Field>
					<div>
						<Button
							variant="ghost"
							size="sm"
							type="submit"
							form="resend-form"
							disabled={resendIn > 0}
						>
							{resendIn > 0 ? `Send a new code in ${resendIn} s` : 'Send a new code'}
						</Button>
					</div>
					<div class="flex items-center justify-between gap-3">
						<Button
							variant="ghost"
							type="button"
							onclick={() => {
								currentStep = 1;
								form = undefined;
							}}
						>
							Back
						</Button>

						<Button type="submit" variant="primary" loading={code.length === CODE_LENGTH}>
							{code.length === CODE_LENGTH ? 'Verifying' : 'Sign in'}
						</Button>
					</div>
				</form>
				<!-- Requests a new code for the same address; the consent was given in step 1. -->
				<form
					id="resend-form"
					method="POST"
					action="?/identify"
					class="hidden"
					use:enhance={() => {
						return async ({ result }) => {
							if (result.type === 'success' && result.data?.success === true) {
								resendIn = RESEND_SECONDS;
							} else if (result.type === 'failure') {
								form = {
									success: false,
									error: (result.data?.error as string) ?? 'Could not send a new code.'
								};
							}
						};
					}}
				>
					<input type="hidden" name="email" value={email} />
					<input type="hidden" name="tosagree" value="on" />
					<input type="hidden" name="cookieconsent" value="on" />
				</form>
			{/if}
		</div>
	</div>

	<aside class="hidden border-l border-line pt-10 pl-12 lg:block" aria-labelledby="account-gets">
		<h2 id="account-gets" class="eyebrow">With an account</h2>
		<dl class="mt-4 grid max-w-md gap-4">
			<div>
				<dt class="font-semibold text-ink">Price alerts</dt>
				<dd class="text-ink-2">Name a price for any search and hear when a server reaches it.</dd>
			</div>
			<div>
				<dt class="font-semibold text-ink">Cloud alerts</dt>
				<dd class="text-ink-2">Know when a Hetzner Cloud type can be ordered where you need it.</dd>
			</div>
			<div>
				<dt class="font-semibold text-ink">Email, browser, Discord or webhook</dt>
				<dd class="text-ink-2">Wherever you will see it first.</dd>
			</div>
			<div>
				<dt class="font-semibold text-ink">Your assistant too</dt>
				<dd class="text-ink-2">Manage alerts from Claude or any other MCP client.</dd>
			</div>
		</dl>
		<p class="mt-6 text-label text-ink-3">Search, price history and statistics need no account.</p>
	</aside>
</div>
