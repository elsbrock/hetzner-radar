<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { cn } from './cn';

	type Props = {
		checked?: boolean;
		label: string;
		/** Secondary line under the label. */
		description?: string;
		class?: string;
	} & Omit<HTMLInputAttributes, 'class' | 'checked' | 'type'>;

	let {
		checked = $bindable(false),
		label,
		description,
		class: className = '',
		...rest
	}: Props = $props();
</script>

<label
	class={cn(
		'flex cursor-pointer items-start justify-between gap-4 select-none has-disabled:cursor-not-allowed has-disabled:opacity-50',
		className
	)}
>
	<span class="min-w-0">
		<span class="block text-sm text-ink">{label}</span>
		{#if description}<span class="block text-label text-ink-3">{description}</span>{/if}
	</span>
	<span class="relative mt-0.5 inline-flex shrink-0">
		<input type="checkbox" role="switch" bind:checked class="peer sr-only" {...rest} />
		<span
			class="h-5 w-9 rounded-full bg-line-strong transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--focus)"
		></span>
		<span
			class="absolute top-0.5 left-0.5 size-4 rounded-full bg-bg shadow-sm transition-transform peer-checked:translate-x-4"
		></span>
	</span>
</label>
