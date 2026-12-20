<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';
	import { formatDay } from '#lib/format.ts';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Search from '@lucide/svelte/icons/search';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Badge from '#lib/ui/Badge.svelte';
	import Button from '#lib/ui/Button.svelte';
	import Callout from '#lib/ui/Callout.svelte';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import Dialog from '#lib/ui/Dialog.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Field from '#lib/ui/Field.svelte';
	import Hint from '#lib/ui/Hint.svelte';
	import IconButton from '#lib/ui/IconButton.svelte';
	import Input from '#lib/ui/Input.svelte';
	import OptionList from '#lib/ui/OptionList.svelte';
	import ConsoleHeader from '#lib/ui/ConsoleHeader.svelte';
	import Readout from '#lib/ui/Readout.svelte';
	import ReadoutBar from '#lib/ui/ReadoutBar.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import RangeSlider from '#lib/ui/RangeSlider.svelte';
	import Segmented from '#lib/ui/Segmented.svelte';
	import Select from '#lib/ui/Select.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import Spinner from '#lib/ui/Spinner.svelte';
	import Switch from '#lib/ui/Switch.svelte';
	import Tabs from '#lib/ui/Tabs.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import BarList from '#lib/charts/BarList.svelte';
	import ColumnChart from '#lib/charts/ColumnChart.svelte';
	import Heatmap from '#lib/charts/Heatmap.svelte';
	import LineChart from '#lib/charts/LineChart.svelte';
	import Sparkline from '#lib/charts/Sparkline.svelte';
	import { applyTheme } from '#lib/prefs.svelte.ts';

	type Theme = 'system' | 'light' | 'dark';
	let theme: Theme = $state('system');
	$effect(() => {
		applyTheme(theme);
	});

	let ram: [number, number] = $state([5, 8]);
	let ecc: 'any' | 'yes' | 'no' = $state('any');
	let showStandard = $state(false);
	let alerts = $state(true);
	let price = $state('49');
	let vat = $state('de');
	let tab = $state('auction');
	let dialogOpen = $state(false);
	let sheetOpen = $state(false);
	let cpus: string[] = $state(['AMD Ryzen 9 5950X']);

	const DAY = 86_400_000;
	const start = Date.UTC(2026, 8, 8);
	// Deterministic sample data for the showcase only.
	const wave = (i: number, base: number, amp: number) =>
		Math.round((base + Math.sin(i / 6) * amp - i * 0.08) * 100) / 100;
	const line = Array.from({ length: 90 }, (_, i) => i);
	const priceSeries = [
		{
			id: 'min',
			label: 'Lowest',
			slot: 1 as const,
			points: line.map((i) => ({ x: start + i * DAY, y: i === 40 ? null : wave(i, 38, 2.5) }))
		},
		{
			id: 'median',
			label: 'Median',
			slot: 2 as const,
			points: line.map((i) => ({ x: start + i * DAY, y: wave(i, 52, 3.5) }))
		}
	];
	const counts = line.slice(-30).map((i) => ({
		key: i,
		label: formatDay(start + i * DAY),
		value: 180 + Math.round(Math.sin(i / 3) * 40 + (i % 7) * 4)
	}));
	const locations = [
		{ key: 'FSN1', label: 'Falkenstein', value: 132 },
		{ key: 'HEL1', label: 'Helsinki', value: 71 },
		{ key: 'NBG1', label: 'Nuremberg', value: 24 }
	];
	const hours = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
	const heatRows = ['CX22', 'CPX31', 'CAX21', 'CCX33'].map((t, r) => ({
		key: t,
		label: t,
		values: hours.map((_, h) =>
			h === 3 && r === 2 ? null : Math.max(0, Math.min(1, ((h * 7 + r * 13) % 10) / 9))
		)
	}));

	const swatches = [
		['bg', 'Background'],
		['surface', 'Surface'],
		['surface-2', 'Surface 2'],
		['line', 'Line'],
		['line-strong', 'Line strong'],
		['ink', 'Ink'],
		['ink-2', 'Ink 2'],
		['ink-3', 'Ink 3'],
		['signal', 'Signal'],
		['signal-strong', 'Signal strong'],
		['accent', 'Accent (text)'],
		['accent-soft', 'Accent soft'],
		['good', 'Good'],
		['warn', 'Warn'],
		['danger', 'Danger'],
		['danger-fill', 'Danger fill'],
		['series-1', 'Series 1'],
		['series-2', 'Series 2'],
		['series-3', 'Series 3'],
		['series-4', 'Series 4']
	];
</script>

<svelte:head>
	<title>Design system · Server Radar</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

{#snippet status()}
	<span>Development only</span>
	<span class="max-sm:hidden">docs/design-system.md</span>
{/snippet}

{#snippet actions()}
	<Segmented
		label="Theme"
		bind:value={theme}
		options={[
			{ value: 'system', label: 'System' },
			{ value: 'light', label: 'Light' },
			{ value: 'dark', label: 'Dark' }
		]}
	/>
{/snippet}

{#snippet readouts()}
	<Readout label="Listed" value="227" note="updated 3 min ago" />
	<Readout label="Lowest" value="€31.93" note="per month" tone="signal" />
	<Readout label="30-day change" value="−4.2%" note="cheaper" tone="good" />
	<Readout label="Sold out" value="3" note="server types" tone="warn" />
{/snippet}

<!-- This page opens the way every page of live data does: on a ConsoleHeader. -->
<ConsoleHeader
	title="Design system"
	lede="Tokens, primitives and charts used across Server Radar. A data page opens on a console like this one; everything below it is paper."
	{status}
	{actions}
/>

<div class="mx-auto max-w-7xl px-4 pt-6 pb-24 sm:px-6">
	<ReadoutBar class="mb-8">{@render readouts()}</ReadoutBar>
	<div class="grid gap-6">
		<Panel title="Colour tokens">
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
				{#each swatches as [token, name] (token)}
					<div>
						<div class="h-12 rounded-md border border-line" style:background="var(--{token})"></div>
						<p class="mt-1 text-label text-ink">{name}</p>
						<p class="figure text-[11px] text-ink-3">--{token}</p>
					</div>
				{/each}
			</div>
		</Panel>

		<Panel title="Type">
			<p class="text-display font-semibold">€38.40 / month</p>
			<p class="mt-2 text-title font-semibold">Find a dedicated server at the right price</p>
			<p class="mt-2 max-w-[62ch] text-ink-2">
				Body copy sits at 16px in IBM Plex Sans. Secondary text uses ink-2, metadata ink-3. Figures
				that line up in columns use the <span class="figure text-ink">.figure</span> class: IBM Plex
				Mono with tabular numbers, e.g. <span class="figure text-ink">1,284.00</span>.
			</p>
			<p class="mt-2 text-label text-ink-3">Label size, 13px — the smallest text on the site.</p>
			<p class="mt-2 max-w-[62ch] text-ink-2">
				On a console, counts, prices and countdowns at display size are
				<span class="console inline-block rounded-sm px-1.5 py-0.5 align-middle">
					<span class="readout text-2xl text-signal">04:12</span>
				</span>
				readouts: the Doto dot matrix, in <span class="figure text-ink">.readout</span> or the Readout
				component. Never on paper, never below display size.
			</p>
			<p class="mt-2 text-sm">
				An inline <a class="link" href="/design">text link</a> in a sentence.
			</p>
		</Panel>

		<div class="grid gap-6 lg:grid-cols-2">
			<Panel title="Buttons">
				<div class="flex flex-wrap items-center gap-2">
					<Button variant="primary"><Bell class="size-4" />Create alert</Button>
					<Button>Secondary</Button>
					<Button variant="ghost">Ghost</Button>
					<Button variant="danger">Delete</Button>
					<Button variant="primary" loading>Saving</Button>
					<Button disabled>Disabled</Button>
				</div>
				<div class="mt-3 flex flex-wrap items-center gap-2">
					<Button size="sm" variant="primary">Small</Button>
					<Button size="sm">Small</Button>
					<Button size="sm" href="https://www.hetzner.com" target="_blank" rel="noopener">
						Open at Hetzner <ExternalLink class="size-3.5" />
					</Button>
					<IconButton label="Search"><Search class="size-4" /></IconButton>
					<IconButton label="Light theme" size="sm"><Sun class="size-4" /></IconButton>
					<IconButton label="Dark theme" size="sm"><Moon class="size-4" /></IconButton>
					<IconButton label="System theme" size="sm"><Monitor class="size-4" /></IconButton>
				</div>
			</Panel>

			<Panel title="Badges & status">
				<div class="flex flex-wrap gap-2">
					<Badge>Auction</Badge>
					<Badge tone="accent">Price drop</Badge>
					<Badge tone="good">90-day low</Badge>
					<Badge tone="warn">Stale</Badge>
					<Badge tone="danger">Unavailable</Badge>
					<Badge tone="outline">ECC</Badge>
				</div>
				<div class="mt-4 flex items-center gap-3 text-sm text-ink-2">
					<Spinner /> Loading listings
				</div>
				<div class="mt-4 grid gap-2">
					<Skeleton class="h-4 w-2/3" />
					<Skeleton class="h-4 w-1/2" />
				</div>
			</Panel>
		</div>

		<div class="grid gap-6 lg:grid-cols-2">
			<Panel title="Form fields">
				<div class="grid gap-4">
					<Field label="Target price" hint="Monthly, in the price view of the alert.">
						{#snippet children({ id, describedby })}
							<Input
								{id}
								aria-describedby={describedby}
								bind:value={price}
								suffix="€"
								inputmode="decimal"
							/>
						{/snippet}
					</Field>
					<Field label="Email" error="Enter a valid email address.">
						{#snippet children({ id, describedby, invalid })}
							<Input
								{id}
								aria-describedby={describedby}
								{invalid}
								type="email"
								value="not-an-email"
							/>
						{/snippet}
					</Field>
					<Field label="VAT">
						{#snippet children({ id })}
							<Select
								{id}
								bind:value={vat}
								options={[
									{ value: 'none', label: 'No VAT (business)' },
									{ value: 'de', label: 'Germany · 19%' },
									{ value: 'fi', label: 'Finland · 25.5%' }
								]}
							/>
						{/snippet}
					</Field>
				</div>
			</Panel>

			<Panel title="Filter controls">
				<div class="grid gap-5">
					<div>
						<p class="mb-1 text-label font-medium">
							RAM <Hint text="Memory in GB. Hetzner sells RAM in powers of two." />
						</p>
						<RangeSlider
							label="RAM"
							bind:value={ram}
							min={4}
							max={10}
							format={(v) => `${2 ** v} GB`}
						/>
					</div>
					<div class="flex flex-wrap items-center justify-between gap-3">
						<span class="text-sm">ECC memory</span>
						<Segmented
							label="ECC memory"
							size="sm"
							bind:value={ecc}
							options={[
								{ value: 'any', label: 'Any' },
								{ value: 'yes', label: 'Yes' },
								{ value: 'no', label: 'No' }
							]}
						/>
					</div>
					<Checkbox bind:checked={showStandard} label="Include standard servers" aside={12} />
					<Switch
						bind:checked={alerts}
						label="Email alerts"
						description="Send an email when an alert fires."
					/>
					<OptionList
						label="CPU models"
						bind:selected={cpus}
						options={[
							'AMD EPYC 7502P',
							'AMD Ryzen 5 3600',
							'AMD Ryzen 7 3700X',
							'AMD Ryzen 9 3900',
							'AMD Ryzen 9 5950X',
							'Intel Core i7-6700',
							'Intel Core i7-7700',
							'Intel Core i9-9900K',
							'Intel Xeon E3-1275V6',
							'Intel Xeon W-2145'
						].map((value, i) => ({ value, count: 3 + ((i * 7) % 11) }))}
					/>
				</div>
			</Panel>
		</div>

		<Panel title="Feedback">
			<div class="grid gap-3">
				<Callout title="Data is 47 minutes old">
					The last import did not complete. Prices may have changed since.
				</Callout>
				<Callout tone="warn" title="Data is 47 minutes old">
					The last import did not complete. Prices may have changed since.
				</Callout>
				<Callout tone="success">Alert created. You'll get an email when it fires.</Callout>
				<Callout tone="danger" title="Could not load price history">
					Try again in a few minutes.
					{#snippet actions()}<Button size="sm">Retry</Button>{/snippet}
				</Callout>
				<div class="flex flex-wrap gap-2">
					<Button onclick={() => toast('Filter link copied.', 'success')}>Show toast</Button>
					<Button onclick={() => (dialogOpen = true)}>Open dialog</Button>
					<Button onclick={() => (sheetOpen = true)}>Open sheet</Button>
				</div>
			</div>
		</Panel>

		<EmptyState title="No servers match" icon={Search}>
			Widen the RAM range or include more locations.
			{#snippet actions()}<Button size="sm">Reset filter</Button>{/snippet}
		</EmptyState>

		<Panel title="Tabs & table" flush>
			<div class="px-4 pt-2">
				<Tabs
					label="Server type"
					bind:value={tab}
					tabs={[
						{ value: 'auction', label: 'Auction', count: 215 },
						{ value: 'standard', label: 'Standard', count: 12 }
					]}
				/>
			</div>
			<div class="overflow-x-auto">
				<table class="table-ui">
					<thead>
						<tr>
							<th>CPU</th>
							<th>RAM</th>
							<th>Storage</th>
							<th>Location</th>
							<th class="text-right">Price</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td>AMD Ryzen 9 5950X</td>
							<td class="figure">128 GB</td>
							<td class="figure">2 × 3.84 TB NVMe</td>
							<td>FSN1</td>
							<td class="figure text-right font-medium">€61.34</td>
						</tr>
						<tr>
							<td>Intel Core i7-6700</td>
							<td class="figure">64 GB</td>
							<td class="figure">2 × 512 GB NVMe</td>
							<td>HEL1</td>
							<td class="figure text-right font-medium">€31.93</td>
						</tr>
					</tbody>
				</table>
			</div>
		</Panel>

		<Panel title="Price history">
			<LineChart
				label="Lowest and median monthly price per day, last 90 days"
				series={priceSeries}
				formatY={(v) => `€${v.toFixed(0)}`}
			/>
		</Panel>

		<div class="grid gap-6 lg:grid-cols-2">
			<Panel title="Listings per day">
				<ColumnChart label="Listings per day, last 30 days" bars={counts} />
			</Panel>
			<Panel title="Listings by location">
				<BarList label="Listings by location" rows={locations} />
			</Panel>
		</div>

		<Panel title="Price line">
			<p class="mb-3 text-sm text-ink-2">
				Beside a price in a table row, with no axis: the price below usual, then above it.
			</p>
			<div class="flex gap-8">
				<Sparkline
					values={priceSeries[0].points.map((p) => p.y)}
					now={31}
					usual={35}
					good
					label="Sample price over 90 days"
				/>
				<Sparkline
					values={priceSeries[0].points.map((p) => p.y)}
					now={40}
					usual={35}
					label="Sample price over 90 days"
				/>
			</div>
		</Panel>

		<Panel title="Cloud availability">
			<Heatmap
				label="Share of locations with stock, per server type and hour"
				rows={heatRows}
				columns={hours}
			/>
		</Panel>
	</div>
</div>

<Dialog
	bind:open={dialogOpen}
	title="Create price alert"
	description="We'll email you once a matching server is at or below your target."
>
	<Field label="Target price">
		{#snippet children({ id })}<Input {id} bind:value={price} suffix="€" />{/snippet}
	</Field>
	{#snippet footer()}
		<Button onclick={() => (dialogOpen = false)}>Cancel</Button>
		<Button variant="primary" onclick={() => (dialogOpen = false)}>Create alert</Button>
	{/snippet}
</Dialog>

<Dialog
	bind:open={sheetOpen}
	variant="sheet"
	title="AMD Ryzen 9 5950X"
	description="Auction #2741904 · FSN1"
>
	<p class="text-sm text-ink-2">
		A sheet holds listing details on wide screens and slides up on phones.
	</p>
</Dialog>
