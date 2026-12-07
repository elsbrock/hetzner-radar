<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { cn } from './cn';

	type Props = {
		value?: string | number | null;
		/** Short unit shown inside the field, e.g. "€" or "GB". */
		suffix?: string;
		invalid?: boolean;
		/** Control height: sm 32 px; md 40 px, 36 px from the sm breakpoint. */
		size?: 'sm' | 'md';
		class?: string;
	} & Omit<HTMLInputAttributes, 'class' | 'value' | 'size'>;

	let {
		value = $bindable(),
		suffix,
		invalid = false,
		size = 'md',
		class: className = '',
		type = 'text',
		...rest
	}: Props = $props();
</script>

<div
	class={cn(
		'flex min-w-0 items-center rounded-md border bg-bg focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-(--focus)',
		size === 'sm' ? 'h-8' : 'h-10 sm:h-9',
		invalid ? 'border-danger' : 'border-line-strong',
		className
	)}
>
	<input
		{type}
		bind:value
		aria-invalid={invalid || undefined}
		class={cn(
			'h-full w-full min-w-0 bg-transparent text-ink outline-none placeholder:text-ink-3',
			size === 'sm' ? 'px-2.5 text-label' : 'px-3 text-base sm:text-sm'
		)}
		{...rest}
	/>
	{#if suffix}<span class={cn('text-ink-3', size === 'sm' ? 'pr-2.5 text-label' : 'pr-3 text-sm')}
			>{suffix}</span
		>{/if}
</div>
