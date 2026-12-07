<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	/**
	 * Label, control, hint and error for one form field. The control snippet
	 * receives the ids to wire up: `id` for the control, `describedby` for
	 * aria-describedby.
	 */
	let {
		label,
		hint,
		error,
		required = false,
		class: className = '',
		children
	}: {
		label: string;
		hint?: string;
		error?: string | null;
		required?: boolean;
		class?: string;
		children: Snippet<[{ id: string; describedby: string | undefined; invalid: boolean }]>;
	} = $props();

	const uid = $props.id();
	const id = `field-${uid}`;
	const describedby = $derived(
		[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
	);
</script>

<div class={cn('flex min-w-0 flex-col gap-1.5', className)}>
	<label for={id} class="text-label font-medium text-ink">
		{label}{#if required}<span class="text-ink-3" aria-hidden="true"> *</span>{/if}
	</label>
	{@render children({ id, describedby, invalid: Boolean(error) })}
	{#if hint && !error}<p id="{id}-hint" class="text-label text-ink-3">{hint}</p>{/if}
	{#if error}<p id="{id}-error" class="text-label text-danger">{error}</p>{/if}
</div>
