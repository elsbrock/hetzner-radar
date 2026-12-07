<script lang="ts">
	import type { Snippet } from 'svelte';
	import Info from '@lucide/svelte/icons/info';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import { cn } from './cn';

	type Tone = 'info' | 'success' | 'warn' | 'danger';

	let {
		tone = 'info',
		title,
		class: className = '',
		actions,
		children
	}: {
		tone?: Tone;
		title?: string;
		class?: string;
		actions?: Snippet;
		children?: Snippet;
	} = $props();

	const tones: Record<Tone, string> = {
		info: 'border-line bg-surface text-ink-2 [--icon:var(--signal)]',
		success: 'border-transparent bg-good-soft text-ink [--icon:var(--good)]',
		warn: 'border-transparent bg-warn-soft text-ink [--icon:var(--warn)]',
		danger: 'border-transparent bg-danger-soft text-ink [--icon:var(--danger)]'
	};
	const icons = { info: Info, success: CircleCheck, warn: TriangleAlert, danger: CircleAlert };
	const Icon = $derived(icons[tone]);
</script>

<div
	role={tone === 'danger' || tone === 'warn' ? 'alert' : 'status'}
	class={cn(
		'flex gap-3 rounded-md border border-l-2 border-l-(--icon) px-3.5 py-3 text-sm',
		tones[tone],
		className
	)}
>
	<Icon class="mt-0.5 size-4 shrink-0 text-(--icon)" aria-hidden="true" />
	<div class="min-w-0 flex-1">
		{#if title}
			<p class="font-mono text-xs font-medium tracking-[0.12em] text-ink uppercase">{title}</p>
		{/if}
		{#if children}<div class={title ? 'mt-1' : ''}>{@render children()}</div>{/if}
	</div>
	{#if actions}<div class="flex shrink-0 items-start gap-2">{@render actions()}</div>{/if}
</div>
