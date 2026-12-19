<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import X from '@lucide/svelte/icons/x';
	import { cn } from './cn';

	/**
	 * Modal dialog on the native <dialog> element: focus trap, Escape and the
	 * top layer come from the browser. `variant="sheet"` slides in from the
	 * right on wide screens and from the bottom on phones, and Back closes it.
	 */
	let {
		open = $bindable(false),
		title,
		description,
		variant = 'modal',
		size = 'md',
		class: className = '',
		footer,
		children,
		onclose
	}: {
		open?: boolean;
		title: string;
		description?: string;
		variant?: 'modal' | 'sheet';
		size?: 'sm' | 'md' | 'lg';
		class?: string;
		footer?: Snippet;
		children: Snippet;
		onclose?: () => void;
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let openedAt = 0;
	const uid = $props.id();
	const titleId = `dialog-${uid}`;

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) {
			const root = document.documentElement;
			root.toggleAttribute('data-scrollbar', window.innerWidth > root.clientWidth);
			dialog.showModal();
			openedAt = performance.now();
			// Once the router has started, and after the page's own effects, which may
			// put the open sheet in the address.
			if (variant === 'sheet') setTimeout(enter);
		}
		if (!open && dialog.open) dialog.close();
	});

	/*
	 * An open sheet has a history entry of its own, so Back closes it instead of
	 * leaving the page. Closing it any other way goes back over that entry.
	 */
	const entered = $derived(variant === 'sheet' && page.state.sheet === uid);
	let wasEntered = false;
	/** Where a link in the sheet leads, followed once its entry is gone. */
	let next: URL | null = null;

	function enter() {
		if (!dialog?.open || entered) return;
		goto(window.location.href, { shallow: true, state: { ...page.state, sheet: uid } });
	}

	$effect(() => {
		if (entered) {
			// Closed before its entry was there, or Forward onto an old one.
			if (!untrack(() => open)) window.history.back();
			else wasEntered = true;
		} else if (wasEntered) {
			wasEntered = false;
			if (next) goto(next);
			else dialog?.close();
			next = null;
		}
	});

	// A link inside leaves from the page under the sheet, so Back returns there and
	// does not stop at a closed sheet. (Replacing the entry would not do: the router
	// takes both for one page and would not load the first again.)
	beforeNavigate(({ type, to, shallow, willUnload, cancel }) => {
		if (!entered || shallow || willUnload || !to || type !== 'link') return;
		next = new URL(to.url);
		cancel();
		window.history.back();
	});

	function handleClose() {
		open = false;
		if (entered && !next) window.history.back();
		onclose?.();
	}

	// A click whose target is the <dialog> itself landed on the backdrop. Right
	// after opening it is the second half of a double-click, not a wish to close.
	function handleClick(event: MouseEvent) {
		if (event.target === dialog && performance.now() - openedAt > 400) dialog?.close();
	}

	const widths = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' };
</script>

<dialog
	bind:this={dialog}
	aria-labelledby={titleId}
	onclose={handleClose}
	onclick={handleClick}
	class={cn(
		'text-ink backdrop:bg-black/40 open:flex open:flex-col',
		variant === 'modal'
			? cn(
					'm-auto max-h-[min(90dvh,48rem)] w-[calc(100%-2rem)] rounded-lg border border-line bg-bg shadow-(--shadow-overlay)',
					widths[size]
				)
			: 'mt-auto mb-0 max-h-[92dvh] w-full max-w-none rounded-t-lg border-t border-line bg-bg sm:mt-0 sm:mr-0 sm:ml-auto sm:h-dvh sm:max-h-dvh sm:w-[32rem] sm:rounded-none sm:border-t-0 sm:border-l',
		className
	)}
>
	<header class="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
		<div class="min-w-0">
			<h2 id={titleId} class="text-lg leading-tight font-semibold">{title}</h2>
			{#if description}<p class="mt-1 text-sm whitespace-pre-line text-ink-2">{description}</p>{/if}
		</div>
		<button
			type="button"
			class="-mt-1 -mr-2 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink"
			aria-label="Close"
			onclick={() => dialog?.close()}
		>
			<X class="size-4" />
		</button>
	</header>
	<!-- Positioned, so hidden text inside (a chart's table) scrolls here and not the dialog. -->
	<div class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
		{#if open}{@render children()}{/if}
	</div>
	{#if footer}
		<footer class="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
			{@render footer()}
		</footer>
	{/if}
</dialog>
