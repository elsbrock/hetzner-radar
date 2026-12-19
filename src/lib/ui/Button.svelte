<script lang="ts" module>
	export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
	export type ButtonSize = 'sm' | 'md' | 'lg';

	const base =
		'inline-flex items-center justify-center gap-2 rounded-md whitespace-nowrap select-none transition-colors disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50';

	const sizes: Record<ButtonSize, string> = {
		sm: 'h-8 px-2.5 text-label',
		md: 'h-10 px-3.5 text-sm sm:h-9',
		lg: 'h-11 px-5 text-base'
	};

	const variants: Record<ButtonVariant, string> = {
		primary: 'button-primary font-semibold',
		secondary: 'border border-line-strong font-medium bg-bg text-ink hover:bg-surface-2',
		ghost: 'font-medium text-ink-2 hover:bg-surface-2 hover:text-ink',
		danger: 'bg-danger-fill font-medium text-white hover:opacity-90'
	};

	export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md') {
		return `${base} ${sizes[size]} ${variants[variant]}`;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import Spinner from './Spinner.svelte';
	import { cn } from './cn';

	type Props = {
		variant?: ButtonVariant;
		size?: ButtonSize;
		/** Shows a spinner and disables the button. */
		loading?: boolean;
		/** Renders a link styled as a button. */
		href?: string;
		class?: string;
		children: Snippet;
	} & Omit<HTMLButtonAttributes, 'class' | 'children'> &
		Omit<HTMLAnchorAttributes, 'class' | 'children' | 'type'>;

	let {
		variant = 'secondary',
		size = 'md',
		loading = false,
		href,
		class: className = '',
		type = 'button',
		disabled,
		children,
		...rest
	}: Props = $props();
</script>

{#if href}
	<a
		href={disabled ? undefined : href}
		aria-disabled={disabled || undefined}
		class={cn(buttonClass(variant, size), className)}
		{...rest}
	>
		{@render children()}
	</a>
{:else}
	<button
		{type}
		class={cn(buttonClass(variant, size), className)}
		disabled={disabled || loading}
		aria-busy={loading || undefined}
		{...rest}
	>
		{#if loading}<Spinner label="Working" />{/if}
		{@render children()}
	</button>
{/if}
