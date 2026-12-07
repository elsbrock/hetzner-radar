<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import Menu from '@lucide/svelte/icons/menu';
	import Bell from '@lucide/svelte/icons/bell';
	import Settings from '@lucide/svelte/icons/settings';
	import Button from '$lib/ui/Button.svelte';
	import IconButton from '$lib/ui/IconButton.svelte';
	import Dialog from '$lib/ui/Dialog.svelte';
	import { prefs } from '$lib/prefs.svelte';
	import Logo from './Logo.svelte';
	import PriceSettings from './PriceSettings.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';
	import { NAV } from './nav';

	let { signedIn }: { signedIn: boolean } = $props();

	let menuOpen = $state(false);
	let pricesOpen = $state(false);

	function active(href: string) {
		return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
	}

	/** On the landing page the header joins the dark console below it. */
	const onConsole = $derived(page.url.pathname === '/');

	// Close the mobile menu when navigating.
	afterNavigate(() => {
		menuOpen = false;
	});
</script>

<!-- text-ink restates the colour under the console's scheme; inherited, it would keep the page's. -->
<header
	class="sticky top-0 z-30 border-b border-line text-ink {onConsole
		? 'bg-bg'
		: 'bg-bg/90 backdrop-blur'}"
	style:color-scheme={onConsole ? 'dark' : null}
>
	<div class="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 sm:px-6">
		<a
			href="/"
			class="brand mr-4 flex shrink-0 items-center gap-2.5 rounded-md text-[1.0625rem] font-semibold tracking-tight"
		>
			<Logo />
			<span>Server Radar</span>
		</a>

		<nav aria-label="Main" class="hidden items-center gap-1 lg:flex">
			{#each NAV as item (item.href)}
				<a
					href={item.href}
					aria-current={active(item.href) ? 'page' : undefined}
					class="relative rounded-md px-2.5 py-1.5 text-sm text-ink-2 transition-colors after:absolute after:inset-x-2.5 after:-bottom-[13px] after:h-0.5 after:rounded-full after:bg-signal after:opacity-0 after:transition-opacity hover:bg-surface hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink aria-[current=page]:after:opacity-100"
				>
					{item.label}
				</a>
			{/each}
		</nav>

		<div class="ml-auto flex items-center gap-1">
			<button
				type="button"
				onclick={() => (pricesOpen = true)}
				class="hidden h-9 items-center gap-1.5 rounded-md px-2.5 text-label text-ink-2 hover:bg-surface hover:text-ink sm:inline-flex"
				title="Change how prices are shown"
			>
				<span class="sr-only">Prices: </span>
				<span class="figure text-ink">{prefs.currency === 'EUR' ? '€' : '$'}</span>
				{prefs.vatLabel}{prefs.includeIpv4 ? ' · IPv4' : ''}
			</button>
			<ThemeSwitch />
			{#if signedIn}
				<IconButton label="Alerts" href="/alerts"><Bell class="size-4" /></IconButton>
				<IconButton label="Account settings" href="/settings" class="hidden sm:inline-flex">
					<Settings class="size-4" />
				</IconButton>
			{:else}
				<Button size="sm" href="/auth/login" class="ml-1">Sign in</Button>
			{/if}
			<IconButton label="Menu" class="lg:hidden" onclick={() => (menuOpen = true)}>
				<Menu class="size-5" />
			</IconButton>
		</div>
	</div>
	{#if navigating.to}
		<!-- The scan line: shown while a page loads. -->
		<div class="scan absolute inset-x-0 -bottom-px h-0.5 overflow-hidden" aria-hidden="true"></div>
	{/if}
</header>

<Dialog bind:open={menuOpen} variant="sheet" title="Server Radar">
	<nav aria-label="Main" class="-mx-2 flex flex-col">
		{#each NAV as item (item.href)}
			<a
				href={item.href}
				aria-current={active(item.href) ? 'page' : undefined}
				class="rounded-md px-2 py-2.5 text-ink hover:bg-surface aria-[current=page]:bg-accent-soft aria-[current=page]:font-medium aria-[current=page]:text-accent"
			>
				{item.label}
			</a>
		{/each}
		{#if signedIn}
			<a href="/alerts" class="rounded-md px-2 py-2.5 text-ink hover:bg-surface">Alerts</a>
			<a href="/settings" class="rounded-md px-2 py-2.5 text-ink hover:bg-surface">Settings</a>
			<form method="POST" action="/auth/logout">
				<button
					type="submit"
					class="w-full rounded-md px-2 py-2.5 text-left text-ink hover:bg-surface"
				>
					Sign out
				</button>
			</form>
		{/if}
	</nav>
	<div class="mt-4 border-t border-line pt-4">
		<Button
			class="w-full"
			onclick={() => {
				menuOpen = false;
				pricesOpen = true;
			}}
		>
			Prices: {prefs.currency}
			{prefs.vatLabel}{prefs.includeIpv4 ? ' · IPv4' : ''}
		</Button>
	</div>
</Dialog>

<PriceSettings bind:open={pricesOpen} />

<style>
	.scan::after {
		content: '';
		position: absolute;
		inset-block: 0;
		width: 40%;
		background: linear-gradient(to right, transparent, var(--signal), transparent);
		animation: scan 1.1s ease-in-out infinite;
	}
	@keyframes scan {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(250%);
		}
	}
</style>
