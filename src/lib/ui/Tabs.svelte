<script lang="ts" generics="T extends string">
	import { cn } from './cn';

	/**
	 * A row of tabs. Owns only the selection; the caller renders the panel for
	 * `value`. For tabs that navigate, pass `href` and they render as links.
	 */
	let {
		value = $bindable(),
		tabs,
		label,
		class: className = ''
	}: {
		value: T;
		tabs: { value: T; label: string; href?: string; count?: number }[];
		label: string;
		class?: string;
	} = $props();

	function onKeydown(event: KeyboardEvent, index: number) {
		const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
		if (!step) return;
		event.preventDefault();
		const next = tabs[(index + step + tabs.length) % tabs.length];
		value = next.value;
		const list = (event.currentTarget as HTMLElement).parentElement;
		(list?.querySelector(`[data-tab="${next.value}"]`) as HTMLElement | null)?.focus();
	}
</script>

<div
	role="tablist"
	aria-label={label}
	class={cn('flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_var(--line)]', className)}
>
	{#each tabs as tab, i (tab.value)}
		{@const active = tab.value === value}
		<svelte:element
			this={tab.href ? 'a' : 'button'}
			href={tab.href}
			type={tab.href ? undefined : 'button'}
			role="tab"
			data-tab={tab.value}
			aria-selected={active}
			tabindex={active ? 0 : -1}
			onclick={() => (value = tab.value)}
			onkeydown={(e: KeyboardEvent) => onKeydown(e, i)}
			class={cn(
				'inline-flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm whitespace-nowrap transition-colors',
				active
					? 'border-signal font-medium text-ink'
					: 'border-transparent text-ink-2 hover:text-ink'
			)}
		>
			{tab.label}
			{#if tab.count !== undefined}
				<span class="figure text-label text-ink-3">{tab.count}</span>
			{/if}
		</svelte:element>
	{/each}
</div>
