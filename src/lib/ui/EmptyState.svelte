<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { LucideIcon } from '@lucide/svelte';
	import { cn } from './cn';

	let {
		title,
		icon: Icon,
		class: className = '',
		actions,
		children
	}: {
		title: string;
		icon?: LucideIcon;
		class?: string;
		actions?: Snippet;
		children?: Snippet;
	} = $props();
</script>

<div
	class={cn(
		'flex flex-col items-center justify-center rounded-lg bg-surface px-6 py-10 text-center',
		className
	)}
>
	{#if Icon}<Icon class="mb-3 size-6 text-ink-3" aria-hidden="true" />{/if}
	<h2 class="font-medium text-ink">{title}</h2>
	{#if children}<div class="mt-1 max-w-md text-sm text-ink-2">{@render children()}</div>{/if}
	{#if actions}<div class="mt-4 flex flex-wrap justify-center gap-2">{@render actions()}</div>{/if}
</div>
