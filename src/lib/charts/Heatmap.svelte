<script lang="ts">
	import ViewToggle from './ViewToggle.svelte';
	/**
	 * Rows × columns of cells shaded by a 0–1 share (one hue, light to dark):
	 * cloud availability per server type over time. A null cell has no data and
	 * stays empty. Every cell has its own tooltip and accessible label.
	 *
	 * Neither view scrolls: the cells shrink to the width there is, and the
	 * table averages each labelled period instead of listing every column.
	 */
	let {
		rows,
		columns,
		label,
		ticks,
		max = 1,
		formatValue = (v: number) => `${Math.round(v * 100)}%`
	}: {
		rows: { key: string; label: string; values: (number | null)[] }[];
		/** Column labels, same length as each row's values. */
		columns: string[];
		/**
		 * Axis labels, same length as `columns`, null where there is no tick: for
		 * labels at meaningful boundaries (midnight, every four hours). Each one
		 * also starts a period of the table view, so label column 0 too. Without
		 * it every few columns are labelled with the column itself.
		 */
		ticks?: (string | null)[];
		label: string;
		/** The share shaded darkest, for rows whose shares stay small; larger ones are as dark. */
		max?: number;
		formatValue?: (v: number) => string;
	} = $props();

	let tip: { row: number; col: number; left: number; top: number } | null = $state(null);
	let showTable = $state(false);
	const labelEvery = $derived(Math.max(1, Math.ceil(columns.length / 8)));
	/** Many columns sit edge to edge; a gap between 84 slivers would be half the chart. */
	const dense = $derived(columns.length > 40);
	/** About a label's width, in columns: closer ticks than this would collide or run off. */
	const room = $derived(Math.max(1, Math.ceil(columns.length / 12)));

	const tickAt = (c: number): string | null =>
		ticks ? ticks[c] : c % labelEvery === 0 ? columns[c] : null;

	/** The axis drops a first tick right before the next one and ticks too near the end. */
	function axisTick(c: number): string | null {
		if (c > columns.length - room) return null;
		if (c === 0) for (let k = 1; k < room; k++) if (tickAt(k)) return null;
		return tickAt(c);
	}

	let width = $state(0);

	/**
	 * Table columns: each period from one tick to the next, averaged per row.
	 * Where the width cannot hold a column per period, neighbours merge and the
	 * header names where each starts, as an axis tick would.
	 */
	const periods = $derived.by(() => {
		const starts = columns.map((_, c) => c).filter((c) => c === 0 || tickAt(c) !== null);
		const single = starts.map((from, i) => ({
			label: tickAt(from) ?? columns[from],
			first: columns[from],
			last: columns[(starts[i + 1] ?? columns.length) - 1],
			from,
			to: starts[i + 1] ?? columns.length
		}));
		// About 2.5rem per figure ("100%") beside a row label taking 28%.
		const fits = width ? Math.max(2, Math.floor((width * 0.72) / 40)) : single.length;
		const k = Math.ceil(single.length / fits);
		if (k <= 1) return single;
		const merged: typeof single = [];
		for (let i = 0; i < single.length; i += k) {
			const group = single.slice(i, i + k);
			const end = group[group.length - 1];
			merged.push({ ...group[0], last: end.last, to: end.to });
		}
		return merged;
	});

	function mean(values: (number | null)[], from: number, to: number): number | null {
		const known = values.slice(from, to).filter((v): v is number => v !== null);
		return known.length ? known.reduce((a, v) => a + v, 0) / known.length : null;
	}

	function shade(v: number | null): string {
		if (v === null) return 'transparent';
		// 12% floor keeps a zero visibly "measured, nothing available" rather than blank.
		return `color-mix(in oklab, var(--series-1) ${Math.round(12 + Math.min(1, v / max) * 88)}%, var(--surface))`;
	}

	function show(event: PointerEvent | FocusEvent, row: number, col: number) {
		const cell = event.currentTarget as HTMLElement;
		const box = cell.offsetParent as HTMLElement | null;
		if (!box) return;
		tip = { row, col, left: cell.offsetLeft + cell.offsetWidth / 2, top: cell.offsetTop };
	}

	/** Centred over the cell, but pinned to whichever edge it would run past. */
	function tipAlign(col: number): string {
		if (col < columns.length / 4) return '-translate-x-4';
		if (col >= (columns.length * 3) / 4) return '-translate-x-[calc(100%-1rem)]';
		return '-translate-x-1/2';
	}
</script>

<figure class="min-w-0" bind:clientWidth={width}>
	<div class="mb-2 flex items-center justify-between gap-2">
		<div class="flex items-center gap-2 text-label text-ink-3" aria-hidden="true">
			<span>0%</span>
			<span
				class="h-2 w-24 rounded-full"
				style:background="linear-gradient(to right, {shade(0)}, {shade(max)})"
			></span>
			<span>{Math.round(max * 100)}%{max < 1 ? ' or more' : ''}</span>
		</div>
		<ViewToggle bind:table={showTable} />
	</div>

	{#if !showTable}
		<div class="relative overflow-x-clip" aria-label={label} role="group">
			<div
				class="grid gap-y-[3px] text-label {dense ? '' : 'gap-x-[2px]'}"
				style:grid-template-columns="fit-content(9rem) repeat({columns.length}, minmax(0, 1fr))"
				onpointerleave={() => (tip = null)}
				role="presentation"
			>
				{#each rows as row, r (row.key)}
					<div class="max-w-36 truncate pr-2 leading-5 text-ink-2" title={row.label}>
						{row.label}
					</div>
					{#each row.values as v, c (c)}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<div
							class="h-5 outline-offset-1 {dense ? '' : 'rounded-[2px]'} {v === null
								? 'border border-dashed border-line'
								: ''}"
							style:background={shade(v)}
							tabindex={c === row.values.length - 1 ? 0 : -1}
							role="img"
							aria-label="{row.label}, {columns[c]}: {v === null ? 'no data' : formatValue(v)}"
							onpointerenter={(e) => show(e, r, c)}
							onfocus={(e) => show(e, r, c)}
							onblur={() => (tip = null)}
						></div>
					{/each}
				{/each}
				<div></div>
				{#each columns as col, c (c)}
					{@const tick = axisTick(c)}
					<div
						class="figure overflow-visible pt-1 text-[11px] whitespace-nowrap text-ink-3"
						title={tick ? col : undefined}
					>
						{#if tick}<span class="border-l border-line-strong pl-1">{tick}</span>{/if}
					</div>
				{/each}
			</div>
			{#if tip}
				{@const v = rows[tip.row].values[tip.col]}
				<div
					class="pointer-events-none absolute z-10 -translate-y-full rounded-md border border-line bg-bg px-3 py-2 text-label whitespace-nowrap shadow-(--shadow-overlay) {tipAlign(
						tip.col
					)}"
					style:left="{tip.left}px"
					style:top="{tip.top - 6}px"
				>
					<p class="figure font-medium text-ink">{v === null ? 'No data' : formatValue(v)}</p>
					<p class="text-ink-3">{rows[tip.row].label} · {columns[tip.col]}</p>
				</div>
			{/if}
		</div>
	{/if}

	<div class={showTable ? '' : 'sr-only'}>
		<!-- Fixed layout: the columns share the width, so the table is never wider than the chart. -->
		<table class="table-ui table-dense table-fixed">
			<caption class="mb-2 text-left text-label text-ink-3 {showTable ? '' : 'sr-only'}">
				{label}, averaged per period
			</caption>
			<thead>
				<tr>
					<th scope="col" class="w-[28%]"><span class="sr-only">Row</span></th>
					{#each periods as p (p.from)}
						<th
							scope="col"
							class="truncate text-right"
							title={p.first === p.last ? p.first : `${p.first} – ${p.last}`}
						>
							{p.label}
						</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.key)}
					<tr>
						<th
							scope="row"
							class="truncate border-line font-sans text-label font-normal tracking-normal text-ink-2 normal-case"
							title={row.label}
						>
							{row.label}
						</th>
						{#each periods as p (p.from)}
							{@const v = mean(row.values, p.from, p.to)}
							<td class="figure text-right text-label">
								{v === null ? '–' : `${Math.round(v * 100)}%`}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</figure>
