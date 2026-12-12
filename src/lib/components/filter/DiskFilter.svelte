<script lang="ts">
	import { untrack } from 'svelte';
	import { DISK_UNIT_GB, diskSizeCeiling, type SizeMode } from '@server-radar/core';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import RangeSlider from '#lib/ui/RangeSlider.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import { formatSize } from '#lib/format.ts';

	/**
	 * Count and size range for one drive type (NVMe, SATA SSD or HDD), as one
	 * row that says what it is narrowed to and opens to its sliders. It opens
	 * by itself when the filter narrows it (a shared link, Back), and never
	 * closes under the visitor's hand.
	 */
	let {
		label,
		count = $bindable(),
		size = $bindable(),
		mode = $bindable(),
		maxDevices,
		perDiskMax,
		summary
	}: {
		label: string;
		count: [number, number];
		size: [number, number];
		mode: SizeMode;
		maxDevices: number;
		perDiskMax: number;
		/** What this type is narrowed to ("2 drives, ≥ 1 TB each"); null when it is not. */
		summary: string | null;
	} = $props();

	let open = $state(untrack(() => summary !== null));
	$effect(() => {
		if (summary !== null) open = true;
	});

	const ceiling = $derived(diskSizeCeiling(mode, perDiskMax, maxDevices));

	function setMode(next: SizeMode) {
		if (next === mode) return;
		// Keep the range meaningful when the scale changes.
		const nextCeiling = diskSizeCeiling(next, perDiskMax, maxDevices);
		size = [
			Math.min(size[0], nextCeiling),
			size[1] >= ceiling ? nextCeiling : Math.min(size[1], nextCeiling)
		];
		mode = next;
	}
</script>

<details class="group/disk" bind:open>
	<summary
		class="flex min-h-8 cursor-pointer list-none items-center gap-2 text-sm text-ink select-none [&::-webkit-details-marker]:hidden"
	>
		<ChevronRight
			class="size-3.5 shrink-0 text-ink-3 transition-transform group-open/disk:rotate-90"
			aria-hidden="true"
		/>
		<span class="shrink-0">{label}</span>
		<span class="ml-auto min-w-0 truncate text-label {summary ? 'text-ink' : 'text-ink-3'}">
			{summary ?? 'any'}
		</span>
	</summary>
	<div class="grid gap-2 pt-1 pb-3 pl-5.5">
		<p class="text-label text-ink-2">Drives</p>
		<RangeSlider
			label="{label} drives"
			bind:value={count}
			min={0}
			max={maxDevices}
			format={(v) => (v >= maxDevices ? 'any' : v === 1 ? '1 drive' : `${v} drives`)}
		/>
		<div class="mt-1 flex items-center justify-between gap-2">
			<p class="text-label text-ink-2">{mode === 'total' ? 'Total size' : 'Size of each drive'}</p>
			<Segmented
				label="{label} size measured"
				size="sm"
				value={mode}
				options={[
					{ value: 'per-disk', label: 'Each' },
					{ value: 'total', label: 'Total' }
				]}
				onchange={setMode}
			/>
		</div>
		<RangeSlider
			label="{label} {mode === 'total' ? 'total size' : 'drive size'}"
			bind:value={size}
			min={0}
			max={ceiling}
			format={(v) => (v >= ceiling ? 'any' : v === 0 ? '0' : formatSize(v * DISK_UNIT_GB))}
		/>
	</div>
</details>
