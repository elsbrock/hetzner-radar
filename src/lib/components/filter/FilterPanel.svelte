<script lang="ts">
	import {
		CPU_CORES_CEILING,
		CPU_THREADS_CEILING,
		HDD_MAX_DEVICES,
		HDD_PER_DISK_MAX,
		NVME_MAX_DEVICES,
		NVME_PER_DISK_MAX,
		SATA_MAX_DEVICES,
		SATA_PER_DISK_MAX,
		defaultFilter,
		matchesFilter,
		type Listing,
		type ServerFilter
	} from '@server-radar/core';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import Hint from '#lib/ui/Hint.svelte';
	import RangeSlider from '#lib/ui/RangeSlider.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import TreeSelect from '#lib/ui/TreeSelect.svelte';
	import {
		cpuModels,
		cpuTree,
		encodeCpus,
		encodeDatacenters,
		locationTree,
		selectedCpus,
		selectedDatacenters
	} from '#lib/filter-tree.ts';
	import { describeDrives } from '#lib/filter-summary.ts';
	import DiskFilter from './DiskFilter.svelte';
	import FilterSection from './FilterSection.svelte';
	import TriState from './TriState.svelte';

	/**
	 * Every ServerFilter field as a control. Option counts are facets: how many
	 * listings each choice would add under the rest of the filter.
	 */
	let { filter = $bindable(), listings }: { filter: ServerFilter; listings: Listing[] } = $props();

	const datacenters = $derived([...new Set(listings.map((l) => l.datacenter))]);
	const models = $derived(cpuModels(listings));

	function countBy(key: (l: Listing) => string, f: ServerFilter, ignore: object) {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- built and returned, never mutated after
		const counts = new Map<string, number>();
		for (const l of listings) {
			if (matchesFilter(f, l, ignore)) counts.set(key(l), (counts.get(key(l)) ?? 0) + 1);
		}
		return counts;
	}

	const locationNodes = $derived(
		locationTree(
			datacenters,
			countBy(
				(l) => l.datacenter,
				{ ...filter, locationGermany: true, locationFinland: true },
				{ ignoreDatacenters: true }
			)
		)
	);
	const cpuNodes = $derived(
		cpuTree(
			models,
			countBy((l) => l.cpu, { ...filter, cpuAMD: true, cpuIntel: true }, { ignoreCpuModels: true })
		)
	);
	const typeCounts = $derived(
		countBy((l) => l.server_type, { ...filter, showAuction: true, showStandard: true }, {})
	);

	const pickedDatacenters = $derived(selectedDatacenters(filter, datacenters));
	const pickedCpus = $derived(selectedCpus(filter, models));

	const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

	const drives = $derived({
		nvme: describeDrives(filter, 'nvme'),
		sata: describeDrives(filter, 'sata'),
		hdd: describeDrives(filter, 'hdd')
	});
	/** All/Any only means something once two drive types are narrowed. */
	const driveTypesNarrowed = $derived(Object.values(drives).filter((d) => d !== null).length);
	const narrowed = $derived({
		type:
			filter.showAuction !== defaultFilter.showAuction ||
			filter.showStandard !== defaultFilter.showStandard,
		location:
			!filter.locationGermany || !filter.locationFinland || filter.selectedDatacenters.length > 0,
		cpu:
			!filter.cpuAMD ||
			!filter.cpuIntel ||
			filter.selectedCpuModels.length > 0 ||
			filter.cpuCount > 1 ||
			!same(filter.cpuCores, defaultFilter.cpuCores) ||
			!same(filter.cpuThreads, defaultFilter.cpuThreads),
		memory:
			!same(filter.ramInternalSize, defaultFilter.ramInternalSize) || filter.extrasECC !== null,
		storage: (
			[
				'ssdNvmeCount',
				'ssdNvmeInternalSize',
				'ssdSataCount',
				'ssdSataInternalSize',
				'hddCount',
				'hddInternalSize'
			] as const
		).some((k) => !same(filter[k], defaultFilter[k])),
		extras: [filter.extrasINIC, filter.extrasGPU, filter.extrasHWR, filter.extrasRPS].some(
			(v) => v !== null
		)
	});

	function ramLabel(exp: number) {
		const gb = 2 ** exp;
		return gb >= 1024 ? `${gb / 1024} TB` : `${gb} GB`;
	}
</script>

<div class="text-sm">
	<FilterSection title="Server type" active={narrowed.type}>
		<div>
			<Checkbox
				bind:checked={filter.showAuction}
				label="Auction"
				aside={typeCounts.get('auction') ?? 0}
			/>
			<Checkbox bind:checked={filter.showStandard} aside={typeCounts.get('standard') ?? 0}>
				Standard <span class="text-ink-3">(fixed price)</span>
			</Checkbox>
		</div>
	</FilterSection>

	<FilterSection title="Location" active={narrowed.location}>
		<TreeSelect
			label="Locations"
			nodes={locationNodes}
			selected={pickedDatacenters}
			onchange={(next) => Object.assign(filter, encodeDatacenters(next, datacenters))}
		/>
	</FilterSection>

	<FilterSection title="CPU" active={narrowed.cpu}>
		<TreeSelect
			label="CPU models"
			searchLabel="Search CPU models"
			nodes={cpuNodes}
			selected={pickedCpus}
			onchange={(next) => Object.assign(filter, encodeCpus(next, models))}
		/>
		<div class="flex items-center justify-between gap-3">
			<span class="text-sm text-ink">Sockets</span>
			<Segmented
				label="Sockets"
				size="sm"
				bind:value={filter.cpuCount}
				options={[
					{ value: 1, label: 'Any' },
					{ value: 2, label: '2 or more' }
				]}
			/>
		</div>
		<div>
			<p class="mb-1 text-label text-ink-2">Cores</p>
			<RangeSlider
				label="CPU cores"
				bind:value={filter.cpuCores}
				min={0}
				max={CPU_CORES_CEILING}
				format={(v) => (v >= CPU_CORES_CEILING ? 'any' : String(v))}
			/>
		</div>
		<div>
			<p class="mb-1 text-label text-ink-2">Threads</p>
			<RangeSlider
				label="CPU threads"
				bind:value={filter.cpuThreads}
				min={0}
				max={CPU_THREADS_CEILING}
				step={2}
				format={(v) => (v >= CPU_THREADS_CEILING ? 'any' : String(v))}
			/>
		</div>
	</FilterSection>

	<FilterSection title="Memory" active={narrowed.memory}>
		<RangeSlider
			label="RAM"
			bind:value={filter.ramInternalSize}
			min={4}
			max={10}
			format={ramLabel}
		/>
		<TriState
			bind:value={filter.extrasECC}
			label="ECC memory"
			hint="Error-correcting memory, common on Xeon and EPYC servers."
		/>
	</FilterSection>

	<FilterSection title="Storage" active={narrowed.storage}>
		<div>
			<DiskFilter
				label="NVMe SSD"
				bind:count={filter.ssdNvmeCount}
				bind:size={filter.ssdNvmeInternalSize}
				bind:mode={filter.ssdNvmeSizeMode}
				maxDevices={NVME_MAX_DEVICES}
				perDiskMax={NVME_PER_DISK_MAX}
				summary={drives.nvme}
			/>
			<DiskFilter
				label="SATA SSD"
				bind:count={filter.ssdSataCount}
				bind:size={filter.ssdSataInternalSize}
				bind:mode={filter.ssdSataSizeMode}
				maxDevices={SATA_MAX_DEVICES}
				perDiskMax={SATA_PER_DISK_MAX}
				summary={drives.sata}
			/>
			<DiskFilter
				label="HDD"
				bind:count={filter.hddCount}
				bind:size={filter.hddInternalSize}
				bind:mode={filter.hddSizeMode}
				maxDevices={HDD_MAX_DEVICES}
				perDiskMax={HDD_PER_DISK_MAX}
				summary={drives.hdd}
			/>
		</div>
		{#if driveTypesNarrowed >= 2}
			<div class="flex items-center justify-between gap-3">
				<span class="text-sm text-ink">
					Must match
					<Hint
						text="“All types” needs every drive type you narrowed to fit. “Any type” matches when one of them fits."
					/>
				</span>
				<Segmented
					label="Drive types must match"
					size="sm"
					bind:value={filter.diskMode}
					options={[
						{ value: 'and', label: 'All types' },
						{ value: 'or', label: 'Any type' }
					]}
				/>
			</div>
		{/if}
	</FilterSection>

	<FilterSection title="Extras" active={narrowed.extras} open={narrowed.extras}>
		<TriState
			bind:value={filter.extrasINIC}
			label="Intel NIC"
			hint="An Intel network card instead of the onboard one."
		/>
		<TriState bind:value={filter.extrasGPU} label="GPU" />
		<TriState
			bind:value={filter.extrasHWR}
			label="Hardware RAID"
			hint="A hardware RAID controller."
		/>
		<TriState bind:value={filter.extrasRPS} label="Redundant PSU" hint="A second power supply." />
	</FilterSection>
</div>
