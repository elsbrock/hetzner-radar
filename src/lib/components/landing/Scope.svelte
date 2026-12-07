<script lang="ts">
	import { monthlyPrice, type Listing } from '@server-radar/core';
	import { prefs } from '$lib/prefs.svelte';
	import { datacenterName } from '$lib/format';
	import { encodeFilter, filterForListing } from '$lib/filter';

	/**
	 * The live radar: each blip is one of the cheapest servers listed right now.
	 * Distance from the centre is price (closer is cheaper), the sector is the
	 * location. The sweep lights blips up as it passes; under reduced motion it
	 * stands still. `active` is shared with the list beside it. With `onopen`
	 * a click opens the server; the link to its search stays for a new tab.
	 */
	let {
		contacts,
		active = $bindable(null),
		onopen
	}: {
		contacts: Listing[];
		active?: number | null;
		onopen?: (listing: Listing) => void;
	} = $props();

	function open(event: MouseEvent, listing: Listing) {
		if (!onopen || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
		event.preventDefault();
		onopen(listing);
	}

	const W = 620; // viewBox width: room for the sector labels left and right
	const H = 460;
	const CX = W / 2;
	const CY = 230;
	const R = 200; // disc
	const INNER = 42; // cheapest blip
	const OUTER = 180; // dearest blip
	const PERIOD = 6; // seconds per turn

	const SECTORS = [
		{ key: 'FSN', label: 'Falkenstein', from: 0 },
		{ key: 'NBG', label: 'Nuremberg', from: 120 },
		{ key: 'HEL', label: 'Helsinki', from: 240 }
	];

	function hash(n: number) {
		let h = n | 0;
		h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
		h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
		return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
	}

	/** SVG point for a clockwise angle from 12 o'clock. */
	function point(deg: number, r: number) {
		const rad = ((deg - 90) * Math.PI) / 180;
		return { x: CX + r * Math.cos(rad), y: CY + r * Math.sin(rad) };
	}

	const prices = $derived(contacts.map((l) => monthlyPrice(l, prefs.view)));
	const lo = $derived(Math.min(...prices));
	const hi = $derived(Math.max(...prices));
	const radius = (p: number) =>
		hi > lo ? INNER + ((p - lo) / (hi - lo)) * (OUTER - INNER) : INNER;

	const blips = $derived(
		contacts.map((l, i) => {
			const sector =
				SECTORS.find((s) => l.datacenter.toUpperCase().startsWith(s.key)) ?? SECTORS[0];
			const angle = sector.from + 12 + hash(l.id) * 96;
			return {
				listing: l,
				price: prices[i],
				angle,
				...point(angle, radius(prices[i])),
				href: `/analyze?filter=${encodeFilter(filterForListing(l))}`
			};
		})
	);

	/** Three rings, labelled with the price at their distance. */
	const rings = $derived(
		[1 / 3, 2 / 3, 1].map((f) => {
			const r = INNER + f * (OUTER - INNER);
			return { r, label: prefs.price(lo + f * (hi - lo), true) };
		})
	);

	// The trailing glow: thin slices fading out behind the leading line.
	const SLICES = 14;
	const SLICE = 4; // degrees
	function slice(i: number) {
		const a = point(-i * SLICE, R);
		const b = point(-(i + 1) * SLICE, R);
		return `M${CX} ${CY}L${a.x} ${a.y}A${R} ${R} 0 0 0 ${b.x} ${b.y}Z`;
	}

	const current = $derived(blips.find((b) => b.listing.id === active) ?? null);
</script>

<div class="relative mx-auto w-full max-w-[38rem]">
	<svg viewBox="0 0 {W} {H}" class="block h-auto w-full" role="group" aria-labelledby="scope-title">
		<title id="scope-title">
			The {contacts.length} cheapest server models in Hetzner’s auction right now, by price and location
		</title>
		<circle cx={CX} cy={CY} r={R} fill="var(--scope)" />
		<g fill="none" stroke="var(--scope-line)">
			{#each rings as ring (ring.r)}
				<circle
					cx={CX}
					cy={CY}
					r={ring.r}
					stroke-dasharray={ring.r === OUTER ? undefined : '2 5'}
				/>
			{/each}
			{#each SECTORS as s (s.key)}
				{@const edge = point(s.from, R)}
				<path d="M{CX} {CY}L{edge.x} {edge.y}" stroke-opacity="0.8" />
			{/each}
			<circle cx={CX} cy={CY} r={R - 0.5} stroke-opacity="0.9" />
		</g>
		<g class="ring-labels" aria-hidden="true">
			{#each rings as ring (ring.r)}
				<text x={CX + 5} y={CY - ring.r + 13}>{ring.label}</text>
			{/each}
		</g>
		<g class="sector-labels" aria-hidden="true">
			{#each SECTORS as s (s.key)}
				{@const mid = s.from + 60}
				{@const at = point(mid, R + 14)}
				<text
					x={at.x}
					y={at.y + (mid === 180 ? 12 : 4)}
					text-anchor={mid === 180 ? 'middle' : mid < 180 ? 'start' : 'end'}
				>
					{s.label}
				</text>
			{/each}
		</g>

		<g class="sweep" style:--period="{PERIOD}s" aria-hidden="true">
			{#each { length: SLICES }, i (i)}
				<path d={slice(i)} fill="var(--signal)" fill-opacity={0.22 * (1 - i / SLICES) ** 1.6} />
			{/each}
			<path
				d="M{CX} {CY}V{CY - R}"
				stroke="var(--signal)"
				stroke-width="1.5"
				stroke-linecap="round"
			/>
		</g>
		<circle cx={CX} cy={CY} r="3" fill="var(--signal)" aria-hidden="true" />

		<!-- Dearest first, so the cheapest blips sit on top where they overlap. -->
		{#each blips.toReversed() as b (b.listing.id)}
			<a
				href={b.href}
				class="blip"
				data-active={active === b.listing.id || undefined}
				style:--delay="{(b.angle / 360) * PERIOD - PERIOD}s"
				style:--period="{PERIOD}s"
				aria-label="{b.listing.cpu}, {b.listing.ram_size} GB, {datacenterName(
					b.listing.datacenter
				)}, {prefs.price(b.price)} per month"
				onpointerenter={() => (active = b.listing.id)}
				onpointerleave={() => (active = null)}
				onfocus={() => (active = b.listing.id)}
				onblur={() => (active = null)}
				onclick={(e) => open(e, b.listing)}
			>
				<circle cx={b.x} cy={b.y} r="10" fill="transparent" />
				<circle class="halo" cx={b.x} cy={b.y} r="9" fill="var(--signal)" />
				<circle class="dot" cx={b.x} cy={b.y} r="4.5" fill="var(--signal)" />
			</a>
		{/each}
	</svg>

	{#if current}
		<div
			class="pointer-events-none absolute z-10 w-max max-w-56 -translate-x-1/2 rounded-md border border-line bg-bg px-3 py-2 text-label shadow-lg"
			style:left="{(current.x / W) * 100}%"
			style:top="calc({(current.y / H) * 100}% + 1rem)"
			aria-hidden="true"
		>
			<p class="font-medium text-ink">{current.listing.cpu}</p>
			<p class="text-ink-2">
				{current.listing.ram_size} GB · {datacenterName(current.listing.datacenter)}
			</p>
			<p class="figure mt-0.5 font-medium text-accent">{prefs.price(current.price)}</p>
		</div>
	{/if}
</div>

<style>
	.ring-labels text {
		font-family: var(--font-mono);
		font-size: 12px;
		fill: var(--scope-label);
	}
	.sector-labels text {
		font-family: var(--font-mono);
		font-size: 13px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		fill: var(--ink-3);
	}
	/* The scope shrinks with the screen; keep its type readable. */
	@media (max-width: 40rem) {
		.ring-labels text {
			font-size: 16px;
		}
		.sector-labels text {
			font-size: 16px;
			letter-spacing: 0.04em;
		}
	}
	.sweep {
		transform-origin: 310px 230px;
		animation: turn var(--period) linear infinite;
	}
	.blip {
		cursor: pointer;
		outline: none;
	}
	.blip .halo {
		opacity: 0.12;
		transform-box: fill-box;
		transform-origin: center;
		animation: ping var(--period) linear var(--delay) infinite;
	}
	.blip .dot {
		opacity: 0.75;
		animation: lit var(--period) linear var(--delay) infinite;
	}
	.blip[data-active] .dot,
	.blip:focus-visible .dot {
		opacity: 1;
		animation: none;
	}
	.blip[data-active] .halo,
	.blip:focus-visible .halo {
		opacity: 0.45;
		animation: none;
	}
	.blip:focus-visible .halo {
		stroke: var(--signal);
		stroke-width: 2;
		fill-opacity: 0.2;
	}
	@keyframes turn {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes lit {
		0% {
			opacity: 1;
		}
		45%,
		100% {
			opacity: 0.6;
		}
	}
	@keyframes ping {
		0% {
			opacity: 0.55;
			transform: scale(0.6);
		}
		35% {
			opacity: 0;
			transform: scale(1.8);
		}
		100% {
			opacity: 0;
			transform: scale(1.8);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sweep,
		.blip .halo,
		.blip .dot {
			animation: none;
		}
	}
</style>
