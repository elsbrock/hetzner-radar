<script lang="ts" generics="T extends string | number">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import type { HTMLSelectAttributes } from 'svelte/elements';
	import { cn } from './cn';

	type Props = {
		value?: T;
		options: { value: T; label: string }[];
		class?: string;
		size?: 'sm' | 'md';
	} & Omit<HTMLSelectAttributes, 'class' | 'value' | 'size'>;

	let {
		value = $bindable(),
		options,
		class: className = '',
		size = 'md',
		...rest
	}: Props = $props();
</script>

<div class={cn('relative min-w-0', className)}>
	<select
		bind:value
		class={cn(
			'w-full min-w-0 appearance-none rounded-md border border-line-strong bg-bg pr-8 pl-3 text-ink',
			size === 'sm' ? 'h-8 text-label' : 'h-10 text-base sm:h-9 sm:text-sm'
		)}
		{...rest}
	>
		{#each options as option (option.value)}
			<option value={option.value}>{option.label}</option>
		{/each}
	</select>
	<ChevronDown
		class="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-3"
		aria-hidden="true"
	/>
</div>
