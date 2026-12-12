<script lang="ts" module>
	export interface MapPoint {
		slug: string;
		name: string;
		/** Monthly price of the cheapest listing, in the visitor's price view. */
		price: number;
		score: number;
		listed: number;
		/** No cheaper model is faster. */
		best: boolean;
	}
</script>

<script lang="ts">
	import { compactNumber, linear, logScale, logTicks, niceTicks } from '#lib/charts/scale.ts';

	/**
	 * Every CPU model as a dot: its cheapest price across, its Geekbench score
	 * up. The orange steps join the fastest model at each price. Price is on a
	 * log scale, so the cheap models clustered at €40–120 spread out. Pointer
	 * only: the tables under it carry the same figures and links for keyboards
	 * and screen readers.
	 */
	let {
		points,
		formatPrice
	}: {
		points: MapPoint[];
		/** A euro amount in the visitor's currency; `whole` drops the cents. */
		formatPrice: (eur: number, whole?: boolean) => string;
	} = $props();

	let width = $state(0);
	let active: string | null = $state(null);
	/** The last pointer was a finger: a first tap shows the tooltip, a second opens the page. */
	let touch = $state(false);

	const height = $derived(width > 0 && width < 640 ? 320 : 380);
	const yTicks = $derived(niceTicks(0, Math.max(1, ...points.map((p) => p.score)), 4));
	const margin = $derived({
		top: 14,
		right: 16,
		bottom: 26,
		left: Math.max(...yTicks.map((t) => compactNumber(t).length)) * 7 + 12
	});
	const plotW = $derived(Math.max(0, width - margin.left - margin.right));
	const plotH = $derived(height - margin.top - margin.bottom);

	const domain = $derived.by((): [number, number] => {
		const prices = points.map((p) => p.price);
		return [Math.min(...prices) / 1.12, Math.max(...prices) * 1.12];
	});
	const x = $derived(logScale(domain, [margin.left, margin.left + plotW]));
	const y = $derived(linear([yTicks[0], yTicks.at(-1)!], [margin.top + plotH, margin.top]));
	const xTicks = $derived(
		logTicks(domain[0], domain[1], Math.min(8, Math.max(2, Math.floor(plotW / 75))))
	);

	const best = $derived(points.filter((p) => p.best).toSorted((a, b) => a.price - b.price));
	const others = $derived(points.filter((p) => !p.best));

	/** Across to the next model's price, then up to its score. */
	const steps = $derived(
		best
			.map((p, i) => (i === 0 ? `M${x(p.price)},${y(p.score)}` : `H${x(p.price)}V${y(p.score)}`))
			.join('')
	);

	const short = (name: string) => name.replace(/^(AMD|Intel) /, '');

	type Box = { x0: number; y0: number; x1: number; y1: number };
	const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

	/**
	 * Names for the orange models, each placed left of its dot (the empty side
	 * of the steps), else above, above right or below right. A place clear of
	 * every dot wins; failing that, one over grey dots only (the halo keeps it
	 * legible); failing that, the name is left to the tooltip.
	 */
	const labels = $derived.by(() => {
		if (plotW <= 0) return [];
		const boxOf = (p: MapPoint): Box => {
			const cx = x(p.price);
			const cy = y(p.score);
			return { x0: cx - 6, y0: cy - 6, x1: cx + 6, y1: cy + 6 };
		};
		const dots = points.map(boxOf);
		const orange = best.map(boxOf);
		const placed: Box[] = [];
		const out: { slug: string; text: string; x: number; y: number; anchor: string }[] = [];
		for (const p of best) {
			const text = short(p.name);
			const w = text.length * 6.8;
			const cx = x(p.price);
			const cy = y(p.score);
			const options = [
				{
					x: cx - 10,
					y: cy + 4,
					anchor: 'end',
					box: { x0: cx - 10 - w, y0: cy - 8, x1: cx - 10, y1: cy + 6 }
				},
				{
					x: cx,
					y: cy - 11,
					anchor: 'middle',
					box: { x0: cx - w / 2, y0: cy - 23, x1: cx + w / 2, y1: cy - 8 }
				},
				{
					x: cx + 10,
					y: cy - 8,
					anchor: 'start',
					box: { x0: cx + 10, y0: cy - 20, x1: cx + 10 + w, y1: cy - 5 }
				},
				{
					x: cx + 8,
					y: cy + 18,
					anchor: 'start',
					box: { x0: cx + 8, y0: cy + 6, x1: cx + 8 + w, y1: cy + 21 }
				}
			];
			const free = (o: (typeof options)[number], obstacles: Box[]) =>
				o.box.x0 >= margin.left &&
				o.box.x1 <= margin.left + plotW &&
				o.box.y0 >= 0 &&
				!placed.some((b) => overlaps(b, o.box)) &&
				!obstacles.some((d) => overlaps(d, o.box));
			const fits = options.find((o) => free(o, dots)) ?? options.find((o) => free(o, orange));
			if (!fits) continue;
			placed.push(fits.box);
			out.push({ slug: p.slug, text, x: fits.x, y: fits.y, anchor: fits.anchor });
		}
		return out;
	});

	const current = $derived(points.find((p) => p.slug === active) ?? null);

	let tipWidth = $state(180);
	let tipHeight = $state(130);
	/** The steps as straight segments, to keep the tooltip off them. */
	const segments = $derived(
		best.slice(1).flatMap((p, i) => {
			const [x0, y0] = [x(best[i].price), y(best[i].score)];
			const [x1, y1] = [x(p.price), y(p.score)];
			return [
				{ x0, x1, y0, y1: y0 },
				{ x0: x1, x1, y0: y1, y1: y0 }
			];
		})
	);

	/** How much of the steps a box at this spot would hide, in pixels of line. */
	function hidden(left: number, top: number): number {
		const [right, bottom] = [left + tipWidth, top + tipHeight];
		let length = 0;
		for (const s of segments) {
			const [xa, xb] = [Math.min(s.x0, s.x1), Math.max(s.x0, s.x1)];
			const [ya, yb] = [Math.min(s.y0, s.y1), Math.max(s.y0, s.y1)];
			if (xa > right || xb < left || ya > bottom || yb < top) continue;
			length += Math.min(xb, right) - Math.max(xa, left) + Math.min(yb, bottom) - Math.max(ya, top);
		}
		return length;
	}

	/**
	 * Where the tooltip goes: the corner beside the point that hides least of
	 * the steps, within the chart's width. The steps only rise to the right, so
	 * above-left of a step point is empty (a CPU there would be cheaper and
	 * faster) and below-right of any point they run at or above its level. Those
	 * are tried first; another corner wins only by hiding less, as when the chart
	 * is too narrow for them. Spilling over the legend or the axis is fine.
	 */
	const tip = $derived.by(() => {
		if (!current) return null;
		const cx = x(current.price);
		const cy = y(current.score);
		const gap = 12;
		const [toLeft, toRight] = [cx - gap - tipWidth, cx + gap];
		const [above, below] = [cy - gap - tipHeight, cy + gap];
		const corners = current.best
			? [
					[toLeft, above],
					[toRight, below],
					[toRight, above],
					[toLeft, below]
				]
			: [
					[toRight, below],
					[toLeft, below],
					[toRight, above],
					[toLeft, above]
				];
		let pick = { left: 0, top: 0, hides: Infinity };
		for (const [l, top] of corners) {
			const left = Math.min(Math.max(0, l), width - tipWidth);
			const hides = hidden(left, top);
			if (hides < pick.hides) pick = { left, top, hides };
		}
		return pick;
	});
	const perThousand = (p: MapPoint) => formatPrice((p.price / p.score) * 1000);
</script>

<figure class="min-w-0">
	<div
		class="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-label text-ink-2"
	>
		<p class="eyebrow">Geekbench 5 multicore</p>
		<ul class="flex flex-wrap gap-x-4 gap-y-1">
			<li class="flex items-center gap-2">
				<svg width="18" height="10" aria-hidden="true" class="shrink-0">
					<path d="M1,8H9V2H17" fill="none" stroke="var(--series-1)" stroke-width="2" />
				</svg>
				Fastest at its price
			</li>
			<li class="flex items-center gap-2">
				<span class="size-2.5 rounded-full border-[1.5px] border-ink-3" aria-hidden="true"></span>
				Other CPUs
			</li>
		</ul>
	</div>

	<div class="relative" style:height="{height}px" bind:clientWidth={width}>
		{#if width > 0 && points.length > 0}
			<svg
				{width}
				{height}
				class="block overflow-visible"
				aria-hidden="true"
				onpointerleave={(e) => {
					if (e.pointerType !== 'touch') active = null;
				}}
				onclick={(e) => {
					if (!(e.target as Element).closest('a')) active = null;
				}}
			>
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
						{compactNumber(t)}
					</text>
				{/each}
				{#each xTicks as t (t)}
					<line
						x1={x(t)}
						x2={x(t)}
						y1={margin.top + plotH}
						y2={margin.top + plotH + 4}
						stroke="var(--line-strong)"
						shape-rendering="crispEdges"
					/>
					<text
						x={x(t)}
						y={height - 6}
						text-anchor={x(t) > width - 24 ? 'end' : 'middle'}
						class="figure fill-ink-3 text-[11px]"
					>
						{formatPrice(t, true)}
					</text>
				{/each}

				<path
					d={steps}
					fill="none"
					stroke="var(--series-1)"
					stroke-width="2"
					stroke-linejoin="round"
				/>

				{#each [...others, ...best] as p (p.slug)}
					<a
						href="/servers/cpu/{p.slug}"
						tabindex="-1"
						aria-label={p.name}
						onpointerenter={(e) => {
							if (e.pointerType !== 'touch') active = p.slug;
						}}
						onpointerdown={(e) => (touch = e.pointerType === 'touch')}
						onclick={(e) => {
							if (touch && active !== p.slug) {
								e.preventDefault();
								active = p.slug;
							}
						}}
						class="cursor-pointer outline-none"
					>
						<circle cx={x(p.price)} cy={y(p.score)} r="14" fill="transparent" />
						<circle
							cx={x(p.price)}
							cy={y(p.score)}
							r={active === p.slug ? 6.5 : p.best ? 5 : 4.5}
							fill={p.best ? 'var(--series-1)' : 'var(--bg)'}
							stroke={p.best ? 'var(--bg)' : active === p.slug ? 'var(--ink)' : 'var(--ink-3)'}
							stroke-width={p.best ? 2 : 1.5}
						/>
					</a>
				{/each}

				{#each labels as l (l.slug)}
					<text
						x={l.x}
						y={l.y}
						text-anchor={l.anchor}
						class="pointer-events-none fill-ink [stroke:var(--bg)] [stroke-width:4px] text-[12px] font-medium [paint-order:stroke]"
					>
						{l.text}
					</text>
				{/each}
			</svg>

			{#if current && tip}
				<div
					class="pointer-events-none absolute z-10 min-w-44 rounded-md border border-line bg-bg px-3 py-2 text-label shadow-(--shadow-overlay)"
					style:left="{tip.left}px"
					style:top="{tip.top}px"
					bind:offsetWidth={tipWidth}
					bind:offsetHeight={tipHeight}
				>
					<p class="font-medium whitespace-nowrap text-ink">{current.name}</p>
					<p class="mt-1 text-ink-2">
						<span class="figure text-ink">{current.score.toLocaleString('en-US')}</span> points
					</p>
					<p class="text-ink-2">
						from <span class="figure text-ink">{formatPrice(current.price)}</span> a month
					</p>
					<p class="text-ink-2">
						<span class="figure text-ink">{perThousand(current)}</span> per 1,000 points
					</p>
					<p class="text-ink-3">{current.listed} listed</p>
					{#if current.best}<p class="mt-1 text-accent">Fastest at its price</p>{/if}
					{#if touch}<p class="mt-1 text-ink-3">Tap again to open</p>{/if}
				</div>
			{/if}
		{/if}
	</div>
	<figcaption class="mt-2 text-right text-label text-ink-3">
		Cheapest monthly price, on a log scale
	</figcaption>
</figure>
