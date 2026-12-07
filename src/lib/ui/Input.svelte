<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { cn } from './cn';

	type Props = {
		value?: string | number | null;
		/** Short unit shown inside the field, e.g. "€" or "GB". */
		suffix?: string;
		invalid?: boolean;
		class?: string;
	} & Omit<HTMLInputAttributes, 'class' | 'value'>;

	let {
		value = $bindable(),
		suffix,
		invalid = false,
		class: className = '',
		type = 'text',
		...rest
	}: Props = $props();
</script>

<div
	class={cn(
		'flex h-10 min-w-0 items-center rounded-md border bg-bg focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-(--focus)',
		invalid ? 'border-danger' : 'border-line-strong',
		className
	)}
>
	<input
		{type}
		bind:value
		aria-invalid={invalid || undefined}
		class="h-full w-full min-w-0 bg-transparent px-3 text-base text-ink outline-none placeholder:text-ink-3 sm:text-sm"
		{...rest}
	/>
	{#if suffix}<span class="pr-3 text-sm text-ink-3">{suffix}</span>{/if}
</div>
