<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import Info from '@lucide/svelte/icons/info';
	import Button from './Button.svelte';
	import { toasts, dismissToast } from './toast.svelte';

	/**
	 * A toast that asks something comes last in the page, out of reach of the
	 * keyboard: focus it (not its button, which a held Enter would press), and
	 * go back afterwards. Later, because a closing dialog moves the focus too.
	 */
	function takeFocus(node: HTMLElement) {
		let before: Element | null = null;
		node.tabIndex = -1;
		const timer = setTimeout(() => {
			before = document.activeElement;
			node.focus({ preventScroll: true });
		}, 50);
		return () => {
			clearTimeout(timer);
			const inside =
				node.contains(document.activeElement) || document.activeElement === document.body;
			if (inside && before instanceof HTMLElement && before.isConnected) {
				before.focus({ preventScroll: true });
			}
		};
	}

	const icons = { info: Info, success: CircleCheck, warn: CircleAlert, danger: CircleAlert };
	const iconTone = {
		info: 'text-ink-2',
		success: 'text-good',
		warn: 'text-warn',
		danger: 'text-danger'
	};
</script>

<div
	aria-live="polite"
	class="pointer-events-none fixed inset-x-4 bottom-[calc(var(--bottom-nav)+1rem)] z-50 flex flex-col items-end gap-2 sm:left-auto"
>
	{#each toasts as t (t.id)}
		{@const Icon = icons[t.tone]}
		<div
			role={t.action ? 'group' : undefined}
			aria-label={t.action ? t.message : undefined}
			{@attach t.action && takeFocus}
			class="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-md border border-line bg-bg px-3.5 py-3 text-sm shadow-(--shadow-overlay)"
		>
			<Icon class="mt-0.5 size-4 shrink-0 {iconTone[t.tone]}" aria-hidden="true" />
			<div class="min-w-0 flex-1">
				<p class="text-ink">{t.message}</p>
				{#if t.action}
					{@const { label, run } = t.action}
					<Button
						size="sm"
						class="mt-2.5"
						onclick={() => {
							dismissToast(t.id);
							run();
						}}
					>
						{label}
					</Button>
				{/if}
			</div>
			<button
				type="button"
				class="-m-1 inline-flex size-6 shrink-0 items-center justify-center rounded text-ink-3 hover:text-ink"
				aria-label="Dismiss"
				onclick={() => {
					dismissToast(t.id);
					t.action?.declined?.();
				}}
			>
				<X class="size-3.5" />
			</button>
		</div>
	{/each}
</div>
