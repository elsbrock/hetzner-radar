<script lang="ts">
	/**
	 * Rows × columns of cells shaded by a 0–1 share (one hue, light to dark):
	 * cloud availability per server type over time. A null cell has no data and
	 * stays empty. Every cell has its own tooltip and accessible label.
	 */
	let {
		rows,
		columns,
		label,
		ticks,
		formatValue = (v: number) => `${Math.round(v * 100)}%`
	}: {
		rows: { key: string; label: string; values: (number | null)[] }[];
		/** Column labels, same length as each row's values. */
		columns: string[];
		/**
		 * Axis labels, same length as `columns`, null where there is no tick: for
		 * labels at meaningful boundaries (midnight, every four hours). Without it
		 * every few columns are labelled with the column itself.
		 */
		ticks?: (string | null)[];
		label: string;
		formatValue?: (v: number) => string;
	} = $props();

	let tip: { row: number; col: number; left: number; top: number } | null = $state(null);
	let showTable = $state(false);
	const labelEvery = $derived(Math.max(1, Math.ceil(columns.length / 8)));

	function shade(v: number | null): string {
		if (v === null) return 'transparent';
		// 12% floor keeps a zero visibly "measured, nothing available" rather than blank.
		return `color-mix(in oklab, var(--series-1) ${Math.round(12 + v * 88)}%, var(--surface))`;
	}

	function show(event: PointerEvent | FocusEvent, row: number, col: number) {
		const cell = event.currentTarget as HTMLElement;
		const box = cell.offsetParent as HTMLElement | null;
		if (!box) return;
		tip = { row, col, left: cell.offsetLeft + cell.offsetWidth / 2, top: cell.offsetTop };
	}
</script>

<figure class="min-w-0">
	<div class="mb-2 flex items-center justify-between gap-2">
		<div class="flex items-center gap-2 text-label text-ink-3" aria-hidden="true">
			<span>0%</span>
			<span
				class="h-2 w-24 rounded-full"
				style:background="linear-gradient(to right, {shade(0)}, {shade(1)})"
			></span>
			<span>100%</span>
		</div>
		<button
			type="button"
			class="text-label text-ink-3 hover:text-ink"
			aria-pressed={showTable}
			onclick={() => (showTable = !showTable)}
		>
			{showTable ? 'Chart' : 'Table'}
		</button>
	</div>

	{#if !showTable}
		<div class="relative overflow-x-auto" aria-label={label} role="group">
			<div
				class="grid min-w-[32rem] gap-[2px] text-label"
				style:grid-template-columns="minmax(6rem, 10rem) repeat({columns.length}, minmax(0, 1fr))"
				onpointerleave={() => (tip = null)}
				role="presentation"
			>
				{#each rows as row, r (row.key)}
					<div class="truncate pr-2 leading-5 text-ink-2" title={row.label}>{row.label}</div>
					{#each row.values as v, c (c)}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
						<div
							class="h-5 rounded-[2px] outline-offset-1 {v === null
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
					{@const tick = ticks ? ticks[c] : c % labelEvery === 0 ? col : null}
					<div class="figure overflow-visible pt-1 text-[11px] whitespace-nowrap text-ink-3">
						{#if tick}<span class="border-l border-line-strong pl-1">{tick}</span>{/if}
					</div>
				{/each}
			</div>
			{#if tip}
				{@const v = rows[tip.row].values[tip.col]}
				<div
					class="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-line bg-bg px-3 py-2 text-label whitespace-nowrap shadow-(--shadow-overlay)"
					style:left="{tip.left}px"
					style:top="{tip.top - 6}px"
				>
					<p class="figure font-medium text-ink">{v === null ? 'No data' : formatValue(v)}</p>
					<p class="text-ink-3">{rows[tip.row].label} · {columns[tip.col]}</p>
				</div>
			{/if}
		</div>
	{/if}

	<div class={showTable ? 'max-h-80 overflow-auto' : 'sr-only'}>
		<table class="table-ui">
			<caption class="sr-only">{label}</caption>
			<thead>
				<tr>
					<th scope="col"></th>
					{#each columns as col, c (c)}<th scope="col" class="text-right">{col}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.key)}
					<tr>
						<th scope="row">{row.label}</th>
						{#each row.values as v, c (c)}
							<td class="figure text-right">{v === null ? '–' : formatValue(v)}</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</figure>
