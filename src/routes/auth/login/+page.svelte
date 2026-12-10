<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import Field from '$lib/ui/Field.svelte';
	import Input from '$lib/ui/Input.svelte';
	import Checkbox from '$lib/ui/Checkbox.svelte';
	import Button from '$lib/ui/Button.svelte';
	import Callout from '$lib/ui/Callout.svelte';
	import { toast } from '$lib/ui/toast.svelte';
	import type { ActionData, PageData } from './$types';
	let email: string = $state('');

	let { form, data }: { form: ActionData | undefined; data: PageData } = $props();
	let authForm: HTMLFormElement | undefined = $state();

	let identifying = $state(false);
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

	let codeInputs: HTMLInputElement[] = $state([]);

	// Handles input events on the code fields
	async function handleCodeInput(index: number, event: Event) {
		const input = event.target as HTMLInputElement;
		const value = input.value;

		// Allow only single digits
		if (/^\d$/.test(value)) {
			input.value = value; // Keep the entered digit
			code = code.slice(0, index) + value + code.slice(index + 1);
			submitIfComplete();

			// Auto-advance focus to the next input if available
			if (index < codeInputs.length - 1) {
				await tick(); // Wait for DOM update
				codeInputs[index + 1].focus();
			}
		} else {
			// Clear the input if it's not a single digit (e.g., paste, non-numeric)
			input.value = '';
			// Update code state if the input was cleared
			if (code.length > index) {
				code = code.slice(0, index) + code.slice(index + 1);
			}
		}
	}

	// Handles keydown events for navigation (Backspace, Arrows)
	async function handleCodeKeyDown(index: number, event: KeyboardEvent) {
		const input = event.target as HTMLInputElement;

		if (event.key === 'Backspace') {
			// If the current input is empty and we press backspace,
			// move focus to the previous input field if it exists.
			if (input.value === '' && index > 0) {
				event.preventDefault(); // Prevent default backspace behavior (like browser back navigation)
				await tick(); // Wait for DOM update
				codeInputs[index - 1].value = '';
				code = code.slice(0, index - 1) + code.slice(index);
				codeInputs[index - 1].focus();
			} else if (input.value !== '') {
				// If current input is not empty, allow backspace to clear it.
				// The 'input' event will handle the state update.
				// We still might want to prevent default if focus management is complex elsewhere
				// event.preventDefault(); // Optional: uncomment if needed
				code = code.slice(0, index) + code.slice(index + 1); // Update code state immediately
			}
		} else if (event.key === 'ArrowLeft') {
			if (index > 0) {
				event.preventDefault();
				await tick();
				codeInputs[index - 1].focus();
			}
		} else if (event.key === 'ArrowRight') {
			if (index < codeInputs.length - 1) {
				event.preventDefault();
				await tick();
				codeInputs[index + 1].focus();
			}
		}
		// Non-digit keys are ignored here, handled by the 'input' event filtering
	}

	// Handle paste events on any of the code inputs
	async function handleCodePaste(event: ClipboardEvent) {
		event.preventDefault();
		try {
			const text = event.clipboardData?.getData('text') || '';
			const digits = text.replace(/\D/g, ''); // Remove non-digits

			if (digits.length > 0) {
				// Clear all inputs first
				clearCode();

				// Fill inputs with pasted digits (up to 6)
				const maxDigits = Math.min(digits.length, codeInputs.length);
				for (let i = 0; i < maxDigits; i++) {
					codeInputs[i].value = digits[i];
				}

				// Update the code state
				code = digits.slice(0, codeInputs.length);

				// Focus the next empty input or the last filled input
				const focusIndex = Math.min(maxDigits, codeInputs.length - 1);
				await tick();
				codeInputs[focusIndex].focus();

				submitIfComplete();
			}
		} catch (err) {
			console.error('Failed to handle paste: ', err);
		}
	}

	function clearCode() {
		code = '';
		codeInputs.forEach((input) => (input.value = ''));
		codeInputs[0].focus();
	}

	// Define an action to register inputs
	function registerInput(node: HTMLInputElement, index: number) {
		codeInputs[index] = node;
	}

	// Deliberately NOT $state: it is only a guard, and a complete `code` must not
	// submit a second time while the first request is still in flight.
	let submitting = false;

	/** Problems found before sending the email form; the browser's own bubbles are off. */
	let problems = $state<{ email?: string; consent?: string }>({});

	// Called once a digit or paste completes the code.
	function submitIfComplete() {
		if (code.length === 6 && !submitting) {
			tick().then(() => authForm?.requestSubmit());
		}
	}
</script>

<svelte:head>
	<title>Sign in — Server Radar</title>
</svelte:head>

<div
	class="mx-auto grid max-w-7xl gap-12 px-4 pb-16 sm:px-6 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:gap-16"
>
	<div>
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
						Enter your email and we’ll send you a six-digit code. No password, and no separate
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
								const target = (result.data?.redirectTo as string) ?? resolve('/analyze');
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
					<fieldset class="grid justify-items-center gap-3">
						<legend class="w-full text-center text-sm text-ink-2">Code sent to {email}</legend>
						<input type="hidden" name="email" bind:value={email} />
						<input type="hidden" name="code" bind:value={code} />
						{#if data.oauthResume}
							<input
								type="hidden"
								name="oauth_resume"
								value={data.oauthResume.split('?')[1] ?? ''}
							/>
						{/if}
						{#if data.destination}
							<input type="hidden" name="destination" value={data.destination} />
						{/if}
						<div class="flex justify-center gap-2 py-2">
							{#each Array(6) as _, index (index)}
								<input
									use:registerInput={index}
									class="size-12 rounded-md border border-line-strong bg-bg text-center text-xl text-ink caret-transparent outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--focus) sm:size-13"
									type="tel"
									inputmode="numeric"
									autocomplete="one-time-code"
									aria-label="Digit {index + 1}"
									maxlength="1"
									oninput={(e) => handleCodeInput(index, e)}
									onkeydown={(e) => handleCodeKeyDown(index, e)}
									onpaste={handleCodePaste}
									required
								/>
							{/each}
						</div>
						<p class="text-label text-ink-3">The code is valid for 15 minutes.</p>
						<Button
							variant="ghost"
							size="sm"
							type="submit"
							form="resend-form"
							disabled={resendIn > 0}
						>
							{resendIn > 0 ? `Send a new code in ${resendIn} s` : 'Send a new code'}
						</Button>
					</fieldset>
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

						<Button type="submit" variant="primary" loading={code.length === 6}>
							{code.length === 6 ? 'Verifying' : 'Sign in'}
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
				<dt class="font-semibold text-ink">Email, Discord or webhook</dt>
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
