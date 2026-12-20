<script lang="ts">
	import { formatDate, relativeTime } from '#lib/format.ts';
	import { formatReturns, formatSpan, type StockSummary } from '#lib/cloud-stock.ts';

	/**
	 * What one type's stock in one location did lately, above its history in
	 * the cloud page's sidebar. In the past tense: it says what happened, not
	 * what will.
	 */
	let { summary }: { summary: StockSummary } = $props();

	const DAY = 86_400_000;
	/** A stay shorter than this is worth an alert's head start. */
	const SHORT_STAY_MS = 60 * 60_000;
	/** In stock this much, its few short gaps say more than any usual length. */
	const MOSTLY = 0.95;
	/** A longest wait this many times the usual one is worth saying. */
	const LONG_WAIT = 2;

	const days = $derived(Math.max(1, Math.round((summary.to - summary.from) / DAY)));
	const always = $derived(summary.share >= 0.995 && summary.returns === 0);
	const never = $derived(summary.share === 0);
	const mostly = $derived(summary.share >= MOSTLY);
	const stay = $derived(mostly ? null : summary.stayMs);
	const wait = $derived(mostly ? null : summary.waitMs);
	const longest = $derived(
		wait !== null && summary.longestWaitMs !== null && summary.longestWaitMs >= wait * LONG_WAIT
			? summary.longestWaitMs
			: null
	);
	// For a type too rare for a usual stay or wait, when it was last there says more.
	const last = $derived(
		!summary.inStock && (stay === null || wait === null) ? summary.lastInStock : null
	);
	const percent = $derived(
		summary.share < 0.01
			? 'under 1%'
			: summary.share > 0.99
				? 'over 99%'
				: `${Math.round(summary.share * 100)}%`
	);
	const hour = (h: number) =>
		formatDate(new Date(2026, 0, 1, h), { hour: '2-digit', minute: '2-digit' });
	const pattern = $derived.by(() => {
		const { hours, weekends } = summary;
		if (hours) {
			const when = `between ${hour(hours.from)} and ${hour(hours.to)} your time`;
			return `It came back most often ${when}${weekends ? ', and more at weekends' : ''}.`;
		}
		return weekends ? 'It came back more often at weekends.' : null;
	});
	const short = $derived(stay !== null && stay < SHORT_STAY_MS);
</script>

<section aria-label="Stock over the last {days} days">
	<h3 class="text-label font-medium text-ink-2">Last {days} {days === 1 ? 'day' : 'days'}</h3>
	{#if always}
		<p class="mt-1 text-sm text-ink-2">In stock the whole time.</p>
	{:else if never}
		<p class="mt-1 text-sm text-ink-2">Never in stock.</p>
	{:else}
		<dl class="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
			<div>
				<dt class="text-label text-ink-3">In stock</dt>
				<dd class="figure text-ink">{percent}</dd>
			</div>
			<div>
				<dt class="text-label text-ink-3">Came back</dt>
				<dd class="figure text-ink">{formatReturns(summary.returns, days)}</dd>
			</div>
			{#if stay !== null}
				<div>
					<dt class="text-label text-ink-3">Usually stayed</dt>
					<dd class="figure text-ink">{formatSpan(stay)}</dd>
				</div>
			{/if}
			{#if wait !== null}
				<div>
					<dt class="text-label text-ink-3">Usually gone</dt>
					<dd class="figure text-ink">{formatSpan(wait)}</dd>
					{#if longest !== null}
						<dd class="text-label text-ink-3">up to {formatSpan(longest)}</dd>
					{/if}
				</div>
			{/if}
			{#if last !== null}
				<div>
					<dt class="text-label text-ink-3">Last in stock</dt>
					<dd class="figure text-ink">{relativeTime(last)}</dd>
				</div>
			{/if}
		</dl>
		{#if pattern || short}
			<p class="mt-3 text-sm text-ink-2">
				{pattern}
				{#if short}With stays this short, an alert is the surest way to catch it.{/if}
			</p>
		{/if}
	{/if}
</section>
