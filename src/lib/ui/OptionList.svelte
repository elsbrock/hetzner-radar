<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import { cn } from './cn';

	/**
	 * A searchable checklist for picking several values from a long list
	 * (CPU models, datacenters). Options can carry a count of matching listings,
	 * and a group: consecutive options of one group get a heading.
	 */
	let {
		selected = $bindable([]),
		options,
		label,
		searchable = true,
		maxHeight = '14rem',
		class: className = ''
	}: {
		selected: string[];
		options: { value: string; label?: string; count?: number; group?: string }[];
		label: string;
		searchable?: boolean;
		maxHeight?: string;
		class?: string;
	} = $props();

	let query = $state('');
	const visible = $derived(
		query.trim()
			? options.filter((o) =>
					(o.label ?? o.value).toLowerCase().includes(query.trim().toLowerCase())
				)
			: options
	);

	function toggle(value: string, on: boolean) {
		selected = on ? [...selected, value] : selected.filter((v) => v !== value);
	}
</script>

<div class={cn('min-w-0', className)}>
	{#if searchable && options.length > 8}
		<div
			class="mb-2 flex h-8 items-center gap-2 rounded-md border border-line-strong bg-bg px-2.5 focus-within:outline-2 focus-within:outline-(--focus)"
		>
			<Search class="size-3.5 text-ink-3" aria-hidden="true" />
			<input
				type="search"
				bind:value={query}
				placeholder="Search {label.toLowerCase()}"
				aria-label="Search {label.toLowerCase()}"
				class="h-full w-full min-w-0 bg-transparent text-base outline-none placeholder:text-ink-3 sm:text-label"
			/>
		</div>
	{/if}
	<fieldset class="overflow-y-auto pr-1" style:max-height={maxHeight}>
		<legend class="sr-only">{label}</legend>
		{#each visible as option, i (option.value)}
			{@const checked = selected.includes(option.value)}
			{#if option.group && option.group !== visible[i - 1]?.group}
				<p
					class="px-1 pt-2 pb-1 font-mono text-[0.6875rem] tracking-[0.12em] text-ink-3 uppercase first:pt-0"
				>
					{option.group}
				</p>
			{/if}
			<label
				class="flex min-h-8 cursor-pointer items-center gap-2.5 rounded px-1 text-sm text-ink select-none hover:bg-surface"
			>
				<input
					type="checkbox"
					class="size-4 shrink-0 accent-(--signal-strong)"
					{checked}
					onchange={(e) => toggle(option.value, e.currentTarget.checked)}
				/>
				<span class="min-w-0 flex-1 truncate">{option.label ?? option.value}</span>
				{#if option.count !== undefined}
					<span class="figure text-label text-ink-3">{option.count}</span>
				{/if}
			</label>
		{:else}
			<p class="px-1 py-2 text-label text-ink-3">No match for “{query}”.</p>
		{/each}
	</fieldset>
	{#if selected.length > 0}
		<button
			type="button"
			class="mt-1 text-label text-accent hover:underline"
			onclick={() => (selected = [])}
		>
			Clear {selected.length} selected
		</button>
	{/if}
</div>
