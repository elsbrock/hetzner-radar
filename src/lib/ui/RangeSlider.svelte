<script lang="ts">
	import { cn } from './cn';

	/**
	 * Two-thumb range slider built from two native range inputs, so keyboard,
	 * touch and screen readers work as they do for a single slider.
	 */
	let {
		value = $bindable(),
		min,
		max,
		step = 1,
		label,
		format = (v: number) => String(v),
		class: className = ''
	}: {
		value: [number, number];
		min: number;
		max: number;
		step?: number;
		/** Accessible name, e.g. "RAM". */
		label: string;
		/** Turns a slider value into readable text, e.g. 6 → "64 GB". */
		format?: (v: number) => string;
		class?: string;
	} = $props();

	const lo = $derived(Math.max(min, Math.min(value[0], max)));
	const hi = $derived(Math.max(min, Math.min(value[1], max)));
	const pct = (v: number) => ((v - min) / (max - min || 1)) * 100;

	// Moving one thumb leaves the other's stored value untouched, so a value
	// outside the slider's range (e.g. "no upper limit") survives.
	function setLo(v: number) {
		value = [Math.min(v, hi), value[1]];
	}
	function setHi(v: number) {
		value = [value[0], Math.max(v, lo)];
	}
</script>

<div class={cn('min-w-0', className)}>
	<div class="relative h-6">
		<div class="absolute top-1/2 h-1 w-full -translate-y-1/2 rounded-full bg-line"></div>
		<div
			class="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-signal"
			style:left="{pct(lo)}%"
			style:right="{100 - pct(hi)}%"
		></div>
		<input
			type="range"
			{min}
			{max}
			{step}
			value={lo}
			oninput={(e) => setLo(Number(e.currentTarget.value))}
			aria-label="{label} minimum"
			aria-valuetext={format(lo)}
			class="thumb absolute inset-0 w-full"
			style:z-index={lo >= max - step ? 3 : 2}
		/>
		<input
			type="range"
			{min}
			{max}
			{step}
			value={hi}
			oninput={(e) => setHi(Number(e.currentTarget.value))}
			aria-label="{label} maximum"
			aria-valuetext={format(hi)}
			class="thumb absolute inset-0 w-full"
			style:z-index={2}
		/>
	</div>
	<div class="figure mt-1 flex justify-between text-label text-ink-2">
		<span>{format(lo)}</span>
		<span>{format(hi)}</span>
	</div>
</div>

<style>
	.thumb {
		appearance: none;
		background: transparent;
		pointer-events: none;
		height: 1.5rem;
		margin: 0;
	}
	.thumb:focus-visible {
		outline: none;
	}
	.thumb::-webkit-slider-thumb {
		appearance: none;
		pointer-events: auto;
		width: 1.125rem;
		height: 1.125rem;
		border-radius: 999px;
		background: var(--bg);
		border: 2px solid var(--signal-strong);
		cursor: grab;
	}
	.thumb::-moz-range-thumb {
		pointer-events: auto;
		width: 0.875rem;
		height: 0.875rem;
		border-radius: 999px;
		background: var(--bg);
		border: 2px solid var(--signal-strong);
		cursor: grab;
	}
	.thumb:focus-visible::-webkit-slider-thumb {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.thumb:focus-visible::-moz-range-thumb {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.thumb::-webkit-slider-runnable-track {
		background: transparent;
	}
	.thumb::-moz-range-track {
		background: transparent;
	}
</style>
