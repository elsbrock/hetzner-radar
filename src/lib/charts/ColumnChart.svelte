<script lang="ts">
	import { compactNumber, linear, niceTicks } from './scale';
	import { seriesColor, type SeriesSlot } from './types';

	/**
	 * One series of columns from a shared baseline: counts per day, listings per
	 * bucket. Columns are at most 24px wide with a rounded data end; each column
	 * is its own hover target.
	 */
	let {
		bars,
		label,
		height = 200,
		slot = 1,
		formatY = compactNumber
	}: {
		bars: { key: string | number; label: string; value: number }[];
		label: string;
		height?: number;
		slot?: SeriesSlot;
		formatY?: (v: number) => string;
	} = $props();

	let width = $state(0);
	let active: number | null = $state(null);
	let showTable = $state(false);

	const ticks = $derived(niceTicks(0, Math.max(1, ...bars.map((b) => b.value)), 4));
	const margin = $derived({
		top: 10,
		right: 4,
		bottom: 26,
		left: Math.max(...ticks.map((t) => formatY(t).length)) * 7 + 12
	});
	const plotW = $derived(Math.max(0, width - margin.left - margin.right));
	const plotH = $derived(height - margin.top - margin.bottom);
	const y = $derived(linear([0, ticks.at(-1)!], [margin.top + plotH, margin.top]));
	const band = $derived(bars.length ? plotW / bars.length : 0);
	const barW = $derived(Math.max(1, Math.min(24, band - 2)));
	const labelEvery = $derived(
		Math.max(1, Math.ceil(bars.length / Math.max(1, Math.floor(plotW / 64))))
	);

	/** Rounded top corners, square at the baseline. */
	function column(cx: number, value: number): string {
		const top = y(value);
		const base = margin.top + plotH;
		const h = base - top;
		if (h <= 0) return '';
		const r = Math.min(4, barW / 2, h);
		const l = cx - barW / 2;
		const rr = l + barW;
		return `M${l},${base}V${top + r}Q${l},${top} ${l + r},${top}H${rr - r}Q${rr},${top} ${rr},${top + r}V${base}Z`;
	}

	function onKey(event: KeyboardEvent) {
		if (!bars.length) return;
		if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			event.preventDefault();
			const step = event.key === 'ArrowRight' ? 1 : -1;
			active = Math.min(
				bars.length - 1,
				Math.max(0, (active ?? (step > 0 ? -1 : bars.length)) + step)
			);
		} else if (event.key === 'Escape') {
			active = null;
		}
	}

	const tipLeft = $derived(active === null ? 0 : margin.left + band * (active + 0.5));
</script>

<figure class="min-w-0">
	<div class="mb-2 flex justify-end">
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
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div
			class="relative outline-offset-4"
			style:height="{height}px"
			bind:clientWidth={width}
			role="img"
			aria-label="{label}. Use the arrow keys to read values, or switch to the table."
			tabindex="0"
			onkeydown={onKey}
			onblur={() => (active = null)}
		>
			{#if width > 0}
				<svg
					{width}
					{height}
					class="block"
					aria-hidden="true"
					onpointerleave={() => (active = null)}
				>
					{#each ticks as t (t)}
						<line
							x1={margin.left}
							x2={margin.left + plotW}
							y1={y(t)}
							y2={y(t)}
							stroke="var(--line)"
							shape-rendering="crispEdges"
						/>
						<text
							x={margin.left - 8}
							y={y(t)}
							dy="0.32em"
							text-anchor="end"
							class="figure fill-ink-3 text-[11px]">{formatY(t)}</text
						>
					{/each}
					{#each bars as bar, i (bar.key)}
						{@const cx = margin.left + band * (i + 0.5)}
						<path
							d={column(cx, bar.value)}
							fill={seriesColor(slot)}
							opacity={active === null || active === i ? 1 : 0.55}
						/>
						<!-- Hit target: the whole band, full height. -->
						<rect
							x={margin.left + band * i}
							y={margin.top}
							width={band}
							height={plotH}
							fill="transparent"
							role="presentation"
							onpointerenter={() => (active = i)}
						/>
						{#if i % labelEvery === 0}
							<text x={cx} y={height - 6} text-anchor="middle" class="figure fill-ink-3 text-[11px]"
								>{bar.label}</text
							>
						{/if}
					{/each}
				</svg>
				{#if active !== null}
					<div
						class="pointer-events-none absolute top-0 z-10 rounded-md border border-line bg-bg px-3 py-2 text-label whitespace-nowrap shadow-(--shadow-overlay)"
						style:left="{tipLeft}px"
						style:transform={tipLeft > width / 2
							? 'translateX(calc(-100% - 12px))'
							: 'translateX(12px)'}
					>
						<p class="text-ink-3">{bars[active].label}</p>
						<p class="figure font-medium text-ink">{formatY(bars[active].value)}</p>
					</div>
				{/if}
			{/if}
		</div>
	{/if}

	<div class={showTable ? 'max-h-80 overflow-auto' : 'sr-only'}>
		<table class="table-ui">
			<caption class="sr-only">{label}</caption>
			<tbody>
				{#each bars as bar (bar.key)}
					<tr>
						<td>{bar.label}</td>
						<td class="figure text-right">{formatY(bar.value)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</figure>
