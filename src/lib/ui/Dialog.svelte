<script lang="ts" module>
	/** Pending while the browser goes back over the entry of a closed dialog. One that opens meanwhile waits for it. */
	let returning: Promise<void> | null = null;
	/** Called once the router has applied the state from before that entry, which is after the popstate event. */
	let returned: (() => void) | null = null;

	function goBack(steps = 1) {
		returning = new Promise((resolve) => {
			returned = () => {
				returning = returned = null;
				resolve();
			};
		});
		window.history.go(-steps);
	}
</script>

<script lang="ts">
	import { onDestroy, untrack, type Snippet } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import X from '@lucide/svelte/icons/x';
	import { cn } from './cn';

	/**
	 * Modal dialog on the native <dialog> element: focus trap, Escape and the
	 * top layer come from the browser, and Back closes it. `variant="sheet"`
	 * slides in from the right on wide screens and from the bottom on phones.
	 */
	let {
		open = $bindable(false),
		title,
		description,
		variant = 'modal',
		size = 'md',
		class: className = '',
		entry,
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
		/**
		 * Names its history entry, which then survives a reload and a link followed
		 * from it: for a dialog that is in the address, whose owner opens it again
		 * when the page is back on that entry. Unique on the page.
		 */
		entry?: string;
		footer?: Snippet;
		children: Snippet;
		onclose?: () => void;
	} = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let openedAt = 0;
	const uid = $props.id();
	const titleId = `dialog-${uid}`;
	const key = $derived(entry ?? uid);

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) {
			const root = document.documentElement;
			root.toggleAttribute('data-scrollbar', window.innerWidth > root.clientWidth);
			dialog.showModal();
			openedAt = performance.now();
			// Once the router has started, and after the page's own effects, which may
			// put the open dialog in the address.
			setTimeout(enter);
		}
		if (!open && dialog.open) {
			dialog.close();
			// Not only on the close event, which can come after another dialog has opened.
			leave();
		}
	});

	/*
	 * An open dialog has a history entry of its own, so Back closes it instead of
	 * leaving the page. Closing it any other way goes back over that entry. The
	 * entry lists every dialog open in it: one opened over another adds itself,
	 * and Back closes the upper one first.
	 */
	const entered = $derived(page.state.dialogs?.includes(key) ?? false);
	let wasEntered = false;
	/** Where a link in the dialog leads, followed once its entry is gone. */
	let next: URL | null = null;

	async function enter() {
		while (returning) await returning;
		if (!dialog?.open || entered) return;
		const dialogs = [...(page.state.dialogs ?? []), key];
		goto(window.location.href, {
			shallow: true,
			state: { ...page.state, dialogs },
			persistState: entry !== undefined
		});
	}

	async function leave() {
		do await returning;
		while (returning);
		if (entered && !open && !next) goBack();
	}

	$effect(() => {
		if (entered) {
			wasEntered = true;
			// Closed before its entry was there, or Forward onto an old one.
			if (!untrack(() => open)) leave();
		} else if (wasEntered) {
			wasEntered = false;
			returned?.();
			if (next) goto(next);
			else dialog?.close();
			next = null;
		}
	});

	onDestroy(() => wasEntered && returned?.());

	// A link inside leaves from the page under the dialogs, so Back returns there and
	// does not stop at a closed one. (Replacing the entry would not do: the router
	// takes both for one page and would not load the first again.) A dialog that opens
	// again from its entry is left as it is, so Back returns to it.
	beforeNavigate(({ type, to, shallow, willUnload, cancel }) => {
		if (entry) return;
		const dialogs = page.state.dialogs ?? [];
		if (dialogs.at(-1) !== key || shallow || willUnload || !to || type !== 'link') return;
		next = new URL(to.url);
		cancel();
		goBack(dialogs.length);
	});

	function handleClose() {
		open = false;
		leave();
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
			: 'mt-auto mb-0 max-h-[92dvh] w-full max-w-none rounded-t-lg border-t border-line bg-bg pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] sm:mt-0 sm:mr-0 sm:ml-auto sm:h-dvh sm:max-h-dvh sm:w-[32rem] sm:rounded-none sm:border-t-0 sm:border-l',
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
