<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import { cn } from './cn';

	type Props = {
		/** Required: an icon button has no visible text. */
		label: string;
		href?: string;
		size?: 'sm' | 'md';
		class?: string;
		children: Snippet;
	} & Omit<HTMLButtonAttributes, 'class' | 'children'> &
		Omit<HTMLAnchorAttributes, 'class' | 'children' | 'type'>;

	let {
		label,
		href,
		size = 'md',
		class: className = '',
		type = 'button',
		children,
		...rest
	}: Props = $props();

	const classes = $derived(
		cn(
			'inline-flex shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-50',
			size === 'sm' ? 'size-8' : 'size-10 sm:size-9',
			className
		)
	);
</script>

{#if href}
	<a {href} class={classes} aria-label={label} title={label} {...rest}>{@render children()}</a>
{:else}
	<button {type} class={classes} aria-label={label} title={label} {...rest}>
		{@render children()}
	</button>
{/if}
