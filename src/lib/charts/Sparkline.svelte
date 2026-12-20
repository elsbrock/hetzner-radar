<script lang="ts">
	/**
	 * A price over time in a table row: a line, a dotted line at the usual
	 * price and a dot for the price now. Without a usual price (a count, say)
	 * there is no dotted line. No axis, so it shows only the shape;
	 * the figures stand beside it as text. A day without a value is skipped:
	 * the line joins the days either side.
	 */
	let {
		values,
		now,
		usual,
		good = false,
		label,
		width = 96,
		height = 28
	}: {
		/** One per day, the newest last; null where there was none. */
		values: (number | null)[];
		now: number;
		usual?: number;
		/** The price now is good news. */
		good?: boolean;
		label: string;
		width?: number;
		height?: number;
	} = $props();

	/** Room for the dot. */
	const PAD = 4;
	/** The least span drawn, as a share of the usual (or highest) value, so one that hardly moves looks calm. */
	const MIN_SPAN = 0.2;

	const points = $derived(values.flatMap((v, i) => (v === null ? [] : [{ i, v }])));
	const scale = $derived.by(() => {
		const all = [...points.map((p) => p.v), now, ...(usual === undefined ? [] : [usual])];
		const [low, high] = [Math.min(...all), Math.max(...all)];
		const span = Math.max(high - low, (usual ?? high) * MIN_SPAN, 1e-9);
		const bottom = (low + high - span) / 2;
		return (v: number) => height - PAD - ((v - bottom) / span) * (height - 2 * PAD);
	});
	const x = (i: number) => PAD + (i / Math.max(1, values.length - 1)) * (width - 2 * PAD);
	const at = (p: { i: number; v: number }) => `${x(p.i).toFixed(1)} ${scale(p.v).toFixed(1)}`;
	const line = $derived(points.map((p, n) => `${n ? 'L' : 'M'}${at(p)}`).join(''));
</script>

<svg {width} {height} viewBox="0 0 {width} {height}" role="img" aria-label={label} class="block">
	<title>{label}</title>
	{#if usual !== undefined}
		<line
			x1={PAD}
			x2={width - PAD}
			y1={scale(usual)}
			y2={scale(usual)}
			stroke="var(--line-strong)"
			stroke-dasharray="2 2"
		/>
	{/if}
	<path
		d={line}
		fill="none"
		stroke="var(--ink-3)"
		stroke-width="1.25"
		stroke-linecap="round"
		stroke-linejoin="round"
	/>
	<circle cx={width - PAD} cy={scale(now)} r="2.75" fill={good ? 'var(--good)' : 'var(--ink)'} />
</svg>
