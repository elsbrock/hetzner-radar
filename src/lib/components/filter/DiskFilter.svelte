<script lang="ts">
	import { DISK_UNIT_GB, diskSizeCeiling, type SizeMode } from '@server-radar/core';
	import RangeSlider from '$lib/ui/RangeSlider.svelte';
	import Segmented from '$lib/ui/Segmented.svelte';
	import { formatSize } from '$lib/format';

	/** Count and size range for one drive type (NVMe, SATA SSD or HDD). */
	let {
		label,
		count = $bindable(),
		size = $bindable(),
		mode = $bindable(),
		maxDevices,
		perDiskMax
	}: {
		label: string;
		count: [number, number];
		size: [number, number];
		mode: SizeMode;
		maxDevices: number;
		perDiskMax: number;
	} = $props();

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

<div class="grid gap-2">
	<div class="flex items-center justify-between gap-2">
		<span class="text-sm font-medium text-ink">{label}</span>
		<Segmented
			label="{label} size measured"
			size="sm"
			value={mode}
			options={[
				{ value: 'per-disk', label: 'Per drive' },
				{ value: 'total', label: 'Total' }
			]}
			onchange={setMode}
		/>
	</div>
	<RangeSlider
		label="{label} drives"
		bind:value={count}
		min={0}
		max={maxDevices}
		format={(v) => (v === 1 ? '1 drive' : `${v} drives`)}
	/>
	<RangeSlider
		label="{label} {mode === 'total' ? 'total size' : 'drive size'}"
		bind:value={size}
		min={0}
		max={ceiling}
		format={(v) => (v === 0 ? '0' : formatSize(v * DISK_UNIT_GB))}
	/>
</div>
