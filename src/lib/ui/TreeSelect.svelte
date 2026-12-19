<script lang="ts" module>
	export interface TreeSelectNode {
		id: string;
		label: string;
		count?: number;
		children?: TreeSelectNode[];
	}
</script>

<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Search from '@lucide/svelte/icons/search';
	import { SvelteSet } from 'svelte/reactivity';
	import { cn } from './cn';

	/**
	 * A checkbox tree: picking a group picks everything under it, and a
	 * partly picked group shows as indeterminate. Selection is the set of leaf
	 * ids; groups are derived. Clicking a group's row opens or closes it; only
	 * its checkbox picks.
	 */
	let {
		nodes,
		selected,
		onchange,
		label,
		searchLabel = `Search ${label.toLowerCase()}`,
		searchable = true,
		class: className = ''
	}: {
		nodes: TreeSelectNode[];
		selected: Set<string>;
		onchange: (next: Set<string>) => void;
		/** Accessible name, e.g. "Locations". */
		label: string;
		/** The search field's placeholder and name, when lower-casing `label` reads wrong. */
		searchLabel?: string;
		searchable?: boolean;
		class?: string;
	} = $props();

	let query = $state('');
	// Every group starts closed, so only the top level shows; a search opens what matches.
	const expanded = new SvelteSet<string>();
	/** Groups closed by hand during the current search. */
	const folded = new SvelteSet<string>();
	const searching = $derived(Boolean(query.trim()));

	const isOpen = (id: string) => (searching ? !folded.has(id) : expanded.has(id));

	function flip(id: string) {
		const set = searching ? folded : expanded;
		if (!set.delete(id)) set.add(id);
	}

	function leaves(node: TreeSelectNode): string[] {
		return node.children?.length ? node.children.flatMap(leaves) : [node.id];
	}

	function stateOf(node: TreeSelectNode): 'all' | 'some' | 'none' {
		const ids = leaves(node);
		const on = ids.filter((id) => selected.has(id)).length;
		return on === 0 ? 'none' : on === ids.length ? 'all' : 'some';
	}

	function countOf(node: TreeSelectNode): number | undefined {
		if (!node.children?.length) return node.count;
		const counts = node.children.map(countOf);
		return counts.every((c) => c === undefined)
			? undefined
			: counts.reduce<number>((a, c) => a + (c ?? 0), 0);
	}

	function toggle(node: TreeSelectNode) {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a fresh value handed to onchange
		const next = new Set(selected);
		const ids = leaves(node);
		if (stateOf(node) === 'all') ids.forEach((id) => next.delete(id));
		else ids.forEach((id) => next.add(id));
		onchange(next);
	}

	/** Under a search, keep matching leaves and the groups that lead to them. */
	function prune(list: TreeSelectNode[], q: string): TreeSelectNode[] {
		if (!q) return list;
		return list.flatMap((node) => {
			if (node.label.toLowerCase().includes(q)) return [node];
			if (!node.children?.length) return [];
			const children = prune(node.children, q);
			return children.length ? [{ ...node, children }] : [];
		});
	}

	const visible = $derived(prune(nodes, query.trim().toLowerCase()));
	const total = $derived(nodes.flatMap(leaves).length);
</script>

{#snippet checkbox(node: TreeSelectNode, state: 'all' | 'some' | 'none')}
	<input
		type="checkbox"
		class="size-4 shrink-0 accent-(--signal-strong)"
		aria-label={node.label}
		checked={state === 'all'}
		{@attach (el: HTMLInputElement) => {
			el.indeterminate = state === 'some';
		}}
		onchange={() => toggle(node)}
	/>
{/snippet}

{#snippet text(node: TreeSelectNode, count: number | undefined)}
	<span
		class={cn(
			'min-w-0 flex-1 truncate text-sm select-none',
			node.children?.length ? 'text-ink' : 'text-ink-2'
		)}
	>
		{node.label}
	</span>
	{#if count !== undefined}
		<span class="figure text-label text-ink-3">{count}</span>
	{/if}
{/snippet}

{#snippet branch(list: TreeSelectNode[], depth: number)}
	{#each list as node (node.id)}
		{@const hasChildren = Boolean(node.children?.length)}
		{@const open = isOpen(node.id)}
		{@const state = stateOf(node)}
		{@const count = countOf(node)}
		<li
			role="treeitem"
			aria-expanded={hasChildren ? open : undefined}
			aria-selected={state === 'all'}
		>
			<div
				class="relative flex min-h-8 items-center gap-1 rounded pr-1 hover:bg-surface-2"
				style:padding-left="{depth * 1.25}rem"
			>
				{#if hasChildren}
					<button
						type="button"
						class="inline-flex size-6 shrink-0 items-center justify-center rounded text-ink-3 after:absolute after:inset-0 after:rounded hover:text-ink focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus)"
						aria-label="{open ? 'Collapse' : 'Expand'} {node.label}"
						onclick={() => flip(node.id)}
					>
						<ChevronRight class={cn('size-3.5 transition-transform', open && 'rotate-90')} />
					</button>
					<!-- Above the button that covers the row, with some room to hit it. -->
					<label
						class="relative z-10 -ml-1 flex h-8 shrink-0 cursor-pointer items-center pr-1.5 pl-1"
					>
						{@render checkbox(node, state)}
					</label>
					{@render text(node, count)}
				{:else}
					<span class="w-6 shrink-0"></span>
					<label
						class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-sm select-none"
					>
						{@render checkbox(node, state)}
						{@render text(node, count)}
					</label>
				{/if}
			</div>
			{#if hasChildren && open}
				<ul role="group">{@render branch(node.children!, depth + 1)}</ul>
			{/if}
		</li>
	{/each}
{/snippet}

<div class={cn('min-w-0', className)}>
	{#if searchable && total > 10}
		<div
			class="mb-2 flex h-8 items-center gap-2 rounded-md border border-line-strong bg-bg px-2.5 focus-within:outline-2 focus-within:outline-(--focus)"
		>
			<Search class="size-3.5 text-ink-3" aria-hidden="true" />
			<input
				type="search"
				bind:value={query}
				oninput={() => folded.clear()}
				placeholder={searchLabel}
				aria-label={searchLabel}
				class="h-full w-full min-w-0 bg-transparent text-base outline-none placeholder:text-ink-3 sm:text-label"
			/>
		</div>
	{/if}
	<ul role="tree" aria-label={label} aria-multiselectable="true">
		{@render branch(visible, 0)}
	</ul>
	{#if visible.length === 0}
		<p class="px-1 py-2 text-label text-ink-3">No match for “{query}”.</p>
	{/if}
</div>
