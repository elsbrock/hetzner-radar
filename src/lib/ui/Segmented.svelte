<script lang="ts" generics="T">
	import { cn } from './cn';

	/**
	 * A small radio group drawn as joined buttons: tri-state extras
	 * (any / yes / no), size modes, AND / OR.
	 */
	let {
		value = $bindable(),
		options,
		label,
		size = 'md',
		onchange,
		class: className = ''
	}: {
		value: T;
		options: { value: T; label: string; title?: string }[];
		/** Accessible name for the group. */
		label: string;
		size?: 'sm' | 'md';
		/** Called with the picked value, after `value` is updated. */
		onchange?: (value: T) => void;
		class?: string;
	} = $props();

	const uid = $props.id();
	const name = `seg-${uid}`;
</script>

<div
	role="radiogroup"
	aria-label={label}
	class={cn(
		'inline-flex rounded-md border border-line-strong bg-bg p-0.5',
		size === 'sm' ? 'h-8' : 'h-10 sm:h-9',
		className
	)}
>
	{#each options as option, i (i)}
		<label
			title={option.title}
			class={cn(
				'flex cursor-pointer items-center rounded-[5px] px-2.5 whitespace-nowrap text-ink-2 transition-colors select-none hover:text-ink has-checked:bg-surface-2 has-checked:font-medium has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-(--focus)',
				size === 'sm' ? 'text-label' : 'text-sm'
			)}
		>
			<input
				type="radio"
				{name}
				class="sr-only"
				checked={value === option.value}
				onchange={() => {
					value = option.value;
					onchange?.(option.value);
				}}
			/>
			{option.label}
		</label>
	{/each}
</div>
