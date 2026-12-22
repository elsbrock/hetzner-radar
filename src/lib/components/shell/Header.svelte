<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import Menu from '@lucide/svelte/icons/menu';
	import Bell from '@lucide/svelte/icons/bell';
	import Settings from '@lucide/svelte/icons/settings';
	import User from '@lucide/svelte/icons/user';
	import Button from '#lib/ui/Button.svelte';
	import IconButton from '#lib/ui/IconButton.svelte';
	import Dialog from '#lib/ui/Dialog.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import { prefs } from '#lib/prefs.svelte.ts';
	import BottomNav from './BottomNav.svelte';
	import Logo from './Logo.svelte';
	import PriceSettings from './PriceSettings.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';
	import { BOTTOM_NAV, NAV, isActive } from './nav';

	let { signedIn }: { signedIn: boolean } = $props();

	let menuOpen = $state(false);
	let pricesOpen = $state(false);

	let menuOpenedAt = 0;
	$effect(() => {
		if (menuOpen) menuOpenedAt = performance.now();
	});

	function active(href: string) {
		return isActive(page.url.pathname, href);
	}

	const inBottomNav = (href: string) => BOTTOM_NAV.some((item) => item.href === href);

	// Close the mobile menu when navigating.
	afterNavigate(({ shallow, type }) => {
		if (shallow && type === 'goto') return;
		menuOpen = false;
	});
</script>

<!-- Scrolls away on phones, where the navigation is at the bottom. -->
<header
	class="site-header relative z-30 border-b border-line bg-bg/90 backdrop-blur sm:sticky sm:top-0"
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
					class="relative rounded-md px-2.5 py-1.5 text-sm text-ink-2 transition-colors after:absolute after:inset-x-2.5 after:-bottom-[13px] after:h-0.5 after:rounded-full after:bg-signal after:opacity-0 after:transition-opacity hover:bg-surface-2 hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink aria-[current=page]:after:opacity-100"
				>
					{item.label}
				</a>
			{/each}
		</nav>

		<div class="ml-auto flex items-center gap-1">
			<button
				type="button"
				onclick={() => (pricesOpen = true)}
				class="hidden h-9 items-center gap-1.5 rounded-md px-2.5 text-label text-ink-2 hover:bg-surface-2 hover:text-ink sm:inline-flex"
				title="Change how prices are shown"
			>
				<span class="sr-only">Prices: </span>
				<span class="figure text-ink">{prefs.currency === 'EUR' ? '€' : '$'}</span>
				{prefs.vatLabel}{prefs.includeIpv4 ? ' · IPv4' : ''}
			</button>
			<ThemeSwitch class="max-sm:hidden" />
			{#if signedIn}
				<IconButton label="Alerts" href="/alerts" class="hover:bg-surface-2 max-sm:hidden">
					<Bell class="size-4" />
				</IconButton>
				<IconButton
					label="Account settings"
					href="/settings"
					aria-current={active('/settings') ? 'page' : undefined}
					class="hover:bg-surface-2 max-sm:aria-[current=page]:text-accent"
				>
					<Settings class="size-4 max-sm:hidden" />
					<User class="size-5 sm:hidden" />
				</IconButton>
			{:else}
				<Button size="sm" href="/auth/login" class="ml-1">Sign in</Button>
			{/if}
			<IconButton
				label="Menu"
				class="hover:bg-surface-2 max-sm:hidden lg:hidden"
				onclick={() => (menuOpen = true)}
			>
				<Menu class="size-5" />
			</IconButton>
		</div>
	</div>
	{#if navigating.to}
		<!-- The scan line: shown while a page loads. -->
		<div
			class="scan absolute inset-x-0 -bottom-px h-0.5 overflow-hidden max-sm:hidden"
			aria-hidden="true"
		></div>
	{/if}
</header>

<BottomNav bind:menuOpen />

<Dialog bind:open={menuOpen} variant="sheet" title="Server Radar">
	<nav aria-label="Main" class="-mx-2 flex flex-col">
		{#each NAV as item (item.href)}
			<a
				href={item.href}
				aria-current={active(item.href) ? 'page' : undefined}
				class="rounded-md px-2 py-2.5 text-ink hover:bg-surface-2 aria-[current=page]:bg-accent-soft aria-[current=page]:font-medium aria-[current=page]:text-accent {inBottomNav(
					item.href
				)
					? 'max-sm:hidden'
					: ''}"
			>
				{item.label}
			</a>
		{/each}
		{#if signedIn}
			<a href="/alerts" class="rounded-md px-2 py-2.5 text-ink hover:bg-surface-2 max-sm:hidden">
				Alerts
			</a>
			<a href="/settings" class="rounded-md px-2 py-2.5 text-ink hover:bg-surface-2 max-sm:hidden">
				Settings
			</a>
			<!-- On phones the account is top right, and signing out is on its page. -->
			<form method="POST" action="/auth/logout" class="max-sm:hidden">
				<button
					type="submit"
					class="w-full rounded-md px-2 py-2.5 text-left text-ink hover:bg-surface-2"
				>
					Sign out
				</button>
			</form>
		{/if}
	</nav>
	<div class="mt-4 grid gap-4 border-t border-line pt-4">
		<div class="flex items-center justify-between gap-4 sm:hidden">
			<span class="text-sm text-ink">Theme</span>
			<Segmented
				label="Theme"
				bind:value={prefs.theme}
				onchange={() => prefs.save()}
				options={[
					{ value: 'system', label: 'System' },
					{ value: 'light', label: 'Light' },
					{ value: 'dark', label: 'Dark' }
				]}
			/>
		</div>
		<Button
			class="w-full"
			onclick={() => {
				// It appears where "More" was: the second half of a double tap is not for it.
				if (performance.now() - menuOpenedAt < 500) return;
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
