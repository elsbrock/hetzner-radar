/**
 * The MCP tool that says whether a price is good: how the cheapest matching
 * auction server's price moved. The same data as `/api/history`, in the price
 * basis of `search_auctions` and led by a summary, so that a model does not
 * have to work the figures out of the series itself.
 */

import {
	dailyPrices,
	HISTORY_RANGES,
	matchesFilter,
	monthlyPrice,
	type DailyPrice,
	type HistoryRange,
	type Listing,
	type PriceView
} from '@server-radar/core';
import { MIN_DAYS } from '#lib/price-context.ts';
import { getHistoryRange, getSnapshot } from '#lib/server/data.ts';
import { ToolError } from './error';
import { ALERT_QUERY_PROPERTIES, readServerFilter, type ToolDefinition } from './tools';

/** The basis of total_monthly_net: before VAT, with the IPv4 address. */
const VIEW: PriceView = { vatRate: 0, includeIpv4: true };
const DAY_MS = 86_400_000;

const cents = (n: number) => Math.round(n * 100) / 100;

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const mid = sorted.length >> 1;
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The median of the daily lows, or null on too few days to call it usual. */
function usualLow(days: DailyPrice[]): number | null {
	return days.length < MIN_DAYS ? null : cents(median(days.map((d) => d.min)));
}

const percent = (now: number | null, before: number | null) =>
	now === null || !before ? null : Math.round((now / before - 1) * 1000) / 10;

/** The usual low of the last 30 days against that of the 30 before them. */
function change30d(days: DailyPrice[], lastDay: string): number | null {
	const age = (d: DailyPrice) => (Date.parse(lastDay) - Date.parse(d.day)) / DAY_MS;
	return percent(
		usualLow(days.filter((d) => age(d) < 30)),
		usualLow(days.filter((d) => age(d) >= 30 && age(d) < 60))
	);
}

/** The Monday (UTC) of a day's week. */
function weekOf(day: string): string {
	const t = Date.parse(day);
	return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

function weekly(days: DailyPrice[]) {
	const weeks = new Map<string, number[]>();
	for (const d of days) {
		const week = weekOf(d.day);
		const lows = weeks.get(week);
		if (lows) lows.push(d.min);
		else weeks.set(week, [d.min]);
	}
	return [...weeks].map(([week, lows]) => ({
		week_starting: week,
		lowest: cents(Math.min(...lows)),
		days_listed: lows.length
	}));
}

const PROPERTIES: Record<string, unknown> = {
	...ALERT_QUERY_PROPERTIES,
	cpu_models: {
		type: 'array',
		items: { type: 'string' },
		description:
			'Exact CPU model names, as search_auctions returns them in `cpu`. Models that are not listed right now can still have history.'
	},
	range: {
		type: 'string',
		enum: [...HISTORY_RANGES],
		description:
			"How far back to look: '90d' (default, one entry per day), '1y' or 'all' (one entry per week)."
	}
};

export const priceHistoryTool: ToolDefinition = {
	name: 'price_history',
	description:
		'How the price of the cheapest matching auction server moved over time: use it to judge whether a price is good, or whether to wait. ' +
		'Takes the hardware parameters of search_auctions, except cpu (use cpu_models), min_cpu_multicore_score, the total drive counts and the price limits. ' +
		'To judge one listing, describe its hardware (cpu_models, RAM, drives); a loose query compares it with different machines. ' +
		'summary.usual_lowest is the median of the daily lowest prices, summary.current_lowest the cheapest match listed right now. ' +
		'Asking prices, not sales. All prices are EUR per month, NET of VAT and including the IPv4 address: the same basis as total_monthly_net in search_auctions.',
	inputSchema: { type: 'object', properties: PROPERTIES, additionalProperties: false },
	async handler(args, ctx) {
		// An ignored parameter would answer for other servers than were asked about.
		const unknown = Object.keys(args).filter(
			(key) => args[key] !== null && !Object.hasOwn(PROPERTIES, key)
		);
		if (unknown.length) {
			throw new ToolError(
				`price_history does not support: ${unknown.join(', ')}. For a CPU, pass exact names in cpu_models.`
			);
		}
		const requested = (args.range ?? '90d') as HistoryRange;
		if (!HISTORY_RANGES.includes(requested)) {
			throw new ToolError(`range must be one of ${HISTORY_RANGES.join(', ')}.`);
		}
		const filter = readServerFilter(args);
		const matches = (l: Listing) => matchesFilter(filter, l);

		const [read, { snapshot, state }] = await Promise.all([
			getHistoryRange(ctx.env.DATA, requested),
			getSnapshot(ctx.env.DATA)
		]);
		if (!read.generated_at) throw new ToolError('Price history is not available right now.');

		const days: DailyPrice[] = [];
		const recorded: string[] = [];
		let estimated = 0;
		for await (const part of read.parts()) {
			days.push(...dailyPrices(part, matches, VIEW));
			recorded.push(...part.days);
			estimated += part.reconstructed_days?.length ?? 0;
		}
		const lastDay = recorded.at(-1);
		if (!lastDay) throw new ToolError('Price history is not available right now.');

		// An old snapshot says nothing about now: null, rather than "none listed".
		const live = snapshot && state === 'fresh' ? snapshot.listings.filter(matches) : null;
		const current = live?.length
			? cents(Math.min(...live.map((l) => monthlyPrice(l, VIEW))))
			: null;
		const usual = usualLow(days);
		const low = days.length ? days.reduce((a, d) => (d.min <= a.min ? d : a)) : null;

		const notes: string[] = [];
		if (read.range !== requested) {
			notes.push(`The range '${requested}' is not available; this is '${read.range}'.`);
		}
		if (!days.length) {
			notes.push(
				'No matching server was listed in this period. cpu_models and datacenters match exactly: check the spelling, or loosen the query.'
			);
		} else if (usual === null) {
			notes.push(
				`Matching servers were listed on only ${days.length} days, too few to say what they usually cost.`
			);
		}
		if (!live) notes.push('Live listings are unavailable, so the current price is unknown.');
		if (estimated) {
			notes.push(
				`${estimated} of the recorded days, up to ${read.reconstructed_through}, are rebuilt from price changes; which servers were still listed on them is an estimate.`
			);
		}

		return {
			currency: 'EUR',
			vat_included: false,
			ipv4_included: true,
			range: read.range,
			first_day: recorded[0],
			last_day: lastDay,
			summary: {
				current_lowest: current,
				listed_now: live?.length ?? null,
				usual_lowest: usual,
				current_vs_usual_percent: percent(current, usual),
				lowest: low && { price: cents(low.min), last_seen: low.day },
				change_30d_percent: change30d(days, lastDay),
				days_listed: days.length,
				days_recorded: recorded.length
			},
			notes,
			// Days or weeks without a match are left out.
			series:
				read.range === '90d'
					? days.map((d) => ({ day: d.day, lowest: cents(d.min), servers: d.count }))
					: weekly(days)
		};
	}
};
