<script lang="ts">
	import ViewToggle from './ViewToggle.svelte';
	import Legend from './Legend.svelte';
	import {
		areMonthTicks,
		linear,
		nearestIndex,
		labelledTicks,
		niceTicks,
		timeTicks,
		compactNumber
	} from './scale';
	import { formatDate, formatDay } from '#lib/format.ts';
	import { seriesColor, type LineSeries } from './types';

	/**
	 * Lines over time (or any numeric x). One y-axis, 2px lines, an end dot per
	 * series, a crosshair tooltip listing every series, and a table view.
	 */
	let {
		series,
		label,
		height = 240,
		xKind = 'time',
		formatX = (x: number) => (xKind === 'time' ? formatDay(x) : compactNumber(x)),
		formatY = compactNumber,
		includeZero = false,
		area = false,
		legend = true,
		estimated,
		empty = 'No data for this period.'
	}: {
		series: LineSeries[];
		/** Accessible name of the chart; also the table caption. */
		label: string;
		height?: number;
		xKind?: 'time' | 'number';
		formatX?: (x: number) => string;
		formatY?: (y: number) => string;
		includeZero?: boolean;
		/** A light wash under a single series. */
		area?: boolean;
		legend?: boolean;
		/** The x whose values are estimates: shaded, and said so in the tooltip and the table. */
		estimated?: ReadonlySet<number>;
		/** Shown in place of the chart when no series has a value. */
		empty?: string;
	} = $props();

	let width = $state(0);
	let active: number | null = $state(null);
	let showTable = $state(false);

	const xs = $derived(
		[...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort((a, b) => a - b)
	);
	const hasData = $derived(series.some((s) => s.points.some((p) => p.y !== null)));
	const byX = $derived(series.map((s) => new Map(s.points.map((p) => [p.x, p.y]))));

	const yTicks = $derived.by(() => {
		const ys = series
			.flatMap((s) => s.points.map((p) => p.y))
			.filter((y): y is number => y !== null);
		if (ys.length === 0) return [0, 1];
		const lo = includeZero ? Math.min(0, ...ys) : Math.min(...ys);
		return labelledTicks(lo, Math.max(...ys), formatY);
	});

	const margin = $derived({
		top: 10,
		right: 14,
		bottom: 26,
		left: Math.max(...yTicks.map((t) => formatY(t).length)) * 7 + 12
	});
	const plotW = $derived(Math.max(0, width - margin.left - margin.right));
	const plotH = $derived(height - margin.top - margin.bottom);

	const x = $derived(linear([xs[0] ?? 0, xs.at(-1) ?? 1], [margin.left, margin.left + plotW]));
	const y = $derived(linear([yTicks[0], yTicks.at(-1)!], [margin.top + plotH, margin.top]));

	const xTicks = $derived.by(() => {
		if (xs.length === 0) return [];
		const max = Math.max(2, Math.floor(plotW / 90));
		return xKind === 'time'
			? timeTicks(xs[0], xs.at(-1)!, max)
			: niceTicks(xs[0], xs.at(-1)!, max).filter((t) => t >= xs[0] && t <= xs.at(-1)!);
	});

	/** Month ticks read as "Mar 2026"; day ticks use `formatX`. */
	const formatTick = $derived(
		xKind === 'time' && areMonthTicks(xTicks)
			? (t: number) =>
					formatDate(t, {
						month: 'short',
						year: 'numeric',
						timeZone: 'UTC'
					})
			: formatX
	);

	/** The estimated stretches, each reaching halfway to its neighbours. */
	const bands = $derived.by(() => {
		const out: { from: number; to: number }[] = [];
		xs.forEach((v, i) => {
			if (!estimated?.has(v)) return;
			const from = i === 0 ? x(v) : (x(xs[i - 1]) + x(v)) / 2;
			const to = i === xs.length - 1 ? x(v) : (x(v) + x(xs[i + 1])) / 2;
			const last = out.at(-1);
			if (last && estimated.has(xs[i - 1])) last.to = to;
			else out.push({ from, to });
		});
		return out;
	});
	const ESTIMATE = 'estimate';

	function pathFor(points: LineSeries['points']): string {
		let d = '';
		let pen = false;
		for (const p of [...points].sort((a, b) => a.x - b.x)) {
			if (p.y === null) {
				pen = false;
				continue;
			}
			d += `${pen ? 'L' : 'M'}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`;
			pen = true;
		}
		return d;
	}

	function areaFor(points: LineSeries['points']): string {
		const valid = points.filter((p) => p.y !== null).sort((a, b) => a.x - b.x);
		if (valid.length < 2) return '';
		const base = margin.top + plotH;
		return `M${x(valid[0].x)},${base}${valid.map((p) => `L${x(p.x)},${y(p.y!)}`).join('')}L${x(valid.at(-1)!.x)},${base}Z`;
	}

	function lastPoint(points: LineSeries['points']) {
		return [...points].sort((a, b) => a.x - b.x).findLast((p) => p.y !== null);
	}

	function onPointer(event: PointerEvent) {
		const rect = (event.currentTarget as SVGElement).getBoundingClientRect();
		const px = event.clientX - rect.left;
		if (px < margin.left - 8 || px > margin.left + plotW + 8 || xs.length === 0) {
			active = null;
			return;
		}
		const value = xs[0] + ((px - margin.left) / (plotW || 1)) * (xs.at(-1)! - xs[0]);
		active = nearestIndex(xs, value);
	}

	function onKey(event: KeyboardEvent) {
		if (xs.length === 0) return;
		if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			event.preventDefault();
			const step = event.key === 'ArrowRight' ? 1 : -1;
			active = Math.min(xs.length - 1, Math.max(0, (active ?? (step > 0 ? -1 : xs.length)) + step));
		} else if (event.key === 'Escape') {
			active = null;
		}
	}

	const activeX = $derived(active === null ? null : xs[active]);
	const tooltipLeft = $derived(activeX === null ? 0 : x(activeX));
</script>

<figure class="min-w-0">
	{#if !hasData}
		<div
			class="grid place-items-center rounded-lg bg-surface px-4 text-center text-sm text-ink-3"
			style:height="{height}px"
		>
			<p>{empty}</p>
		</div>
	{:else}
		{#if legend || xs.length > 0}
			<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
				{#if legend && (series.length > 1 || bands.length > 0)}
					<Legend
						items={series.map((s) => ({ label: s.label, slot: s.slot, dash: s.dash }))}
						band={bands.length ? 'Estimated' : undefined}
					/>
				{:else}
					<span></span>
				{/if}
				<ViewToggle bind:table={showTable} />
			</div>
		{/if}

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
				{#if width > 0 && xs.length > 0}
					<svg
						{width}
						{height}
						class="block overflow-visible"
						onpointermove={onPointer}
						onpointerleave={() => (active = null)}
						aria-hidden="true"
					>
						{#each bands as band (band.from)}
							<rect
								x={band.from}
								y={margin.top}
								width={band.to - band.from}
								height={plotH}
								fill="var(--surface-2)"
							/>
						{/each}
						{#each yTicks as t (t)}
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
								class="figure fill-ink-3 text-[11px]"
							>
								{formatY(t)}
							</text>
						{/each}
						{#each xTicks as t (t)}
							<text
								x={x(t)}
								y={height - 6}
								text-anchor="middle"
								class="figure fill-ink-3 text-[11px]"
							>
								{formatTick(t)}
							</text>
						{/each}

						{#if area && series.length === 1}
							<path
								d={areaFor(series[0].points)}
								fill={seriesColor(series[0].slot)}
								opacity="0.1"
							/>
						{/if}
						{#each series as s (s.id)}
							<path
								d={pathFor(s.points)}
								fill="none"
								stroke={seriesColor(s.slot)}
								stroke-width="2"
								stroke-dasharray={s.dash ? '5 4' : undefined}
								stroke-linejoin="round"
								stroke-linecap={s.dash ? 'butt' : 'round'}
							/>
						{/each}

						{#if activeX !== null}
							<line
								x1={x(activeX)}
								x2={x(activeX)}
								y1={margin.top}
								y2={margin.top + plotH}
								stroke="var(--line-strong)"
								shape-rendering="crispEdges"
							/>
							{#each series as s, i (s.id)}
								{@const v = byX[i].get(activeX)}
								{#if v !== undefined && v !== null}
									<circle
										cx={x(activeX)}
										cy={y(v)}
										r="4"
										fill={seriesColor(s.slot)}
										stroke="var(--bg)"
										stroke-width="2"
									/>
								{/if}
							{/each}
						{:else}
							{#each series as s (s.id)}
								{@const end = lastPoint(s.points)}
								{#if end}
									<circle
										cx={x(end.x)}
										cy={y(end.y!)}
										r="4"
										fill={seriesColor(s.slot)}
										stroke="var(--bg)"
										stroke-width="2"
									/>
								{/if}
							{/each}
						{/if}
					</svg>

					{#if activeX !== null && active !== null}
						<div
							class="pointer-events-none absolute top-0 z-10 min-w-36 rounded-md border border-line bg-bg px-3 py-2 text-label shadow-(--shadow-overlay)"
							style:left="{tooltipLeft}px"
							style:transform={tooltipLeft > width / 2
								? 'translateX(calc(-100% - 12px))'
								: 'translateX(12px)'}
						>
							<p class="mb-1 whitespace-nowrap text-ink-3">
								{formatX(activeX)}{estimated?.has(activeX) ? ` · ${ESTIMATE}` : ''}
							</p>
							{#each series as s, i (s.id)}
								{@const v = byX[i].get(activeX)}
								<p class="flex items-center gap-2 whitespace-nowrap">
									<span
										class="h-0.5 w-3 shrink-0 rounded-full"
										style:background={seriesColor(s.slot)}
									></span>
									<span class="figure font-medium text-ink">
										{v === undefined || v === null ? '–' : formatY(v)}
									</span>
									{#if series.length > 1}<span class="text-ink-3">{s.label}</span>{/if}
								</p>
							{/each}
						</div>
					{/if}
				{/if}
			</div>
		{/if}

		<div class={showTable ? '' : 'sr-only'}>
			<table class="table-ui table-dense">
				<caption class="sr-only">{label}</caption>
				<thead>
					<tr>
						<th scope="col">{xKind === 'time' ? 'Date' : 'Value'}</th>
						{#each series as s (s.id)}<th scope="col" class="text-right">{s.label}</th>{/each}
					</tr>
				</thead>
				<tbody>
					{#each xs as xv (xv)}
						<tr>
							<td class="figure">
								{formatX(xv)}{#if estimated?.has(xv)}<span class="text-ink-3">
										{` · ${ESTIMATE}`}
									</span>{/if}
							</td>
							{#each series as s, j (s.id)}
								{@const v = byX[j].get(xv)}
								<td class="figure text-right">
									{v === undefined || v === null ? '–' : formatY(v)}
								</td>
							{/each}
						</tr>
					{:else}
						<tr><td colspan={series.length + 1} class="text-ink-3">No data.</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</figure>
