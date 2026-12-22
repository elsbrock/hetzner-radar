<script lang="ts">
	import { navigating, page } from '$app/state';
	import Bell from '@lucide/svelte/icons/bell';
	import Cloud from '@lucide/svelte/icons/cloud';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Search from '@lucide/svelte/icons/search';
	import Tag from '@lucide/svelte/icons/tag';
	import { BOTTOM_NAV, isActive } from './nav';

	/** The main navigation on phones, in reach of the thumb. "More" opens the header's menu sheet. */
	let { menuOpen = $bindable(false) }: { menuOpen?: boolean } = $props();

	const icons = {
		'/analyze': Search,
		'/configurations': Tag,
		'/cloud-status': Cloud,
		'/alerts': Bell
	};

	/** The pages that are only in the sheet. */
	const inMore = $derived(
		['/servers/cpu', '/statistics', '/settings'].some((href) => isActive(page.url.pathname, href))
	);

	const item =
		'flex flex-col items-center justify-center gap-0.5 text-label text-ink-2 transition-colors hover:text-ink focus-visible:-outline-offset-2 aria-[current]:font-medium aria-[current]:text-accent';
</script>

<nav
	aria-label="Main"
	class="fixed inset-x-0 bottom-0 z-30 grid h-(--bottom-nav) grid-cols-5 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] sm:hidden"
>
	{#each BOTTOM_NAV as { href, label } (href)}
		{@const Icon = icons[href]}
		<a {href} aria-current={isActive(page.url.pathname, href) ? 'page' : undefined} class={item}>
			<Icon class="size-5" aria-hidden="true" />
			{label}
		</a>
	{/each}
	<button
		type="button"
		aria-haspopup="dialog"
		aria-current={inMore ? 'true' : undefined}
		class={item}
		onclick={() => (menuOpen = true)}
	>
		<Ellipsis class="size-5" aria-hidden="true" />
		More
	</button>
	{#if navigating.to}
		<!-- The header, with its own scan line, may be scrolled away. -->
		<div class="scan absolute inset-x-0 -top-px h-0.5 overflow-hidden" aria-hidden="true"></div>
	{/if}
</nav>
