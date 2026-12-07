<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { cn } from './cn';

	type Props = {
		checked?: boolean;
		/** Text after the box; or pass children for richer content. */
		label?: string;
		/** Right-aligned note, e.g. a count. */
		aside?: string | number;
		class?: string;
		children?: Snippet;
	} & Omit<HTMLInputAttributes, 'class' | 'checked' | 'type' | 'children'>;

	let {
		checked = $bindable(false),
		label,
		aside,
		class: className = '',
		children,
		...rest
	}: Props = $props();
</script>

<label
	class={cn(
		'flex min-h-8 cursor-pointer items-center gap-2.5 text-sm text-ink select-none has-disabled:cursor-not-allowed has-disabled:opacity-50',
		className
	)}
>
	<input type="checkbox" bind:checked class="size-4 shrink-0 accent-(--signal-strong)" {...rest} />
	<span class="min-w-0 flex-1 truncate">
		{#if children}{@render children()}{:else}{label}{/if}
	</span>
	{#if aside !== undefined}<span class="figure text-label text-ink-3">{aside}</span>{/if}
</label>
