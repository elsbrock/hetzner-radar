<script lang="ts">
	import type { Snippet } from 'svelte';
	import CircleHelp from '@lucide/svelte/icons/circle-help';
	import { cn } from './cn';

	/**
	 * A small "?" that explains a term, or, with `children`, anything small that
	 * needs explaining, such as a chart in a table row. Only the button opens it:
	 * a mouse over it, keyboard focus, or a tap. The tooltip opens in the top
	 * layer (a popover), so no scrolling panel crops it, and it flips below the
	 * button when there is no room above.
	 */
	let {
		text,
		label = 'More information',
		class: className = '',
		tipClass = 'w-60',
		tip: content,
		children
	}: {
		text?: string;
		label?: string;
		/** For the button, when it holds `children`. */
		class?: string;
		/** The tooltip's width. */
		tipClass?: string;
		/** Instead of text, for a tooltip with its own markup. */
		tip?: Snippet;
		/** Instead of the "?". */
		children?: Snippet;
	} = $props();
	const uid = $props.id();
	const id = `hint-${uid}`;
	const GAP = 6;
	const MARGIN = 8;

	let button: HTMLButtonElement;
	let tip: HTMLSpanElement;
	let open = $state(false);

	function show() {
		if (open) return;
		tip.showPopover();
		open = true;
		const b = button.getBoundingClientRect();
		const t = tip.getBoundingClientRect();
		const above = b.top - GAP - t.height;
		const left = b.left + b.width / 2 - t.width / 2;
		tip.style.top = `${above >= MARGIN ? above : b.bottom + GAP}px`;
		tip.style.left = `${Math.min(Math.max(left, MARGIN), window.innerWidth - t.width - MARGIN)}px`;
	}

	function hide() {
		if (!open) return;
		tip.hidePopover();
		open = false;
	}
</script>

<svelte:window onscrollcapture={hide} onresize={hide} />

<button
	bind:this={button}
	type="button"
	class={children
		? className
		: 'inline-flex size-5 items-center justify-center rounded-full align-middle text-ink-3 hover:text-ink'}
	aria-label={label}
	aria-describedby={id}
	onpointerenter={(e) => e.pointerType !== 'touch' && show()}
	onpointerleave={(e) => e.pointerType !== 'touch' && hide()}
	onfocus={show}
	onblur={hide}
	onclick={show}
	onkeydown={(e) => e.key === 'Escape' && hide()}
>
	{#if children}{@render children()}{:else}<CircleHelp class="size-3.5" aria-hidden="true" />{/if}
</button>
<span
	bind:this={tip}
	{id}
	role="tooltip"
	popover="manual"
	class={cn(
		// Plain text wherever it sits: inside a table header it would take on its capitals and mono.
		'fixed inset-auto m-0 max-w-[calc(100vw-1rem)] rounded-md border border-line bg-bg px-2.5 py-2 text-left font-sans text-label font-normal tracking-normal whitespace-normal text-ink-2 normal-case shadow-(--shadow-overlay)',
		tipClass
	)}
>
	{#if content}{@render content()}{:else}{text}{/if}
</span>
