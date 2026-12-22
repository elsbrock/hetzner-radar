<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Settings from '@lucide/svelte/icons/settings';
	import User from '@lucide/svelte/icons/user';
	import IconButton from '#lib/ui/IconButton.svelte';
	import { isActive } from './nav';

	/**
	 * The account, top right: who is signed in, their settings and signing out.
	 * The menu is a popover, so Escape or a click elsewhere closes it; it opens
	 * under the button, right-aligned with it.
	 */
	let { email }: { email?: string } = $props();

	const uid = $props.id();
	const buttonId = `account-${uid}`;
	const menuId = `account-menu-${uid}`;
	const GAP = 6;
	const MARGIN = 8;

	let menu: HTMLDivElement;

	function place(event: ToggleEvent) {
		if (event.newState !== 'open') return;
		const button = document.getElementById(buttonId)?.getBoundingClientRect();
		if (!button) return;
		menu.style.top = `${button.bottom + GAP}px`;
		menu.style.right = `${Math.max(document.documentElement.clientWidth - button.right, MARGIN)}px`;
	}

	function close() {
		if (menu?.matches(':popover-open')) menu.hidePopover();
	}

	afterNavigate(close);
</script>

<svelte:window onscrollcapture={close} onresize={close} />

<IconButton
	id={buttonId}
	label="Account"
	popovertarget={menuId}
	aria-current={isActive(page.url.pathname, '/settings') ? 'page' : undefined}
	class="hover:bg-surface-2 max-sm:aria-[current=page]:text-accent"
>
	<User class="size-5 sm:size-4" />
</IconButton>
<div
	bind:this={menu}
	id={menuId}
	popover
	onbeforetoggle={place}
	class="fixed inset-auto m-0 w-64 max-w-[calc(100vw-1rem)] rounded-md border border-line bg-bg p-1 text-sm text-ink shadow-(--shadow-overlay)"
>
	{#if email}
		<p class="px-2.5 pt-2 pb-2 text-label text-ink-3">
			Signed in as
			<span class="block truncate text-sm text-ink">{email}</span>
		</p>
		<div class="mx-1 mb-1 border-t border-line"></div>
	{/if}
	<a href="/settings" class="flex items-center gap-2.5 rounded px-2.5 py-2 hover:bg-surface-2">
		<Settings class="size-4 text-ink-3" aria-hidden="true" />
		Settings
	</a>
	<form method="POST" action="/auth/logout">
		<button
			type="submit"
			class="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left hover:bg-surface-2"
		>
			<LogOut class="size-4 text-ink-3" aria-hidden="true" />
			Sign out
		</button>
	</form>
</div>
