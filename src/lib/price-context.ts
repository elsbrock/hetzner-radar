import {
	applyView,
	monthlyPrice,
	type History,
	type Listing,
	type PriceView
} from '@server-radar/core';
import { configKey } from './listings';

/**
 * What an auction machine usually costs, from the 90-day history: per day,
 * the cheapest net price any listing of that configuration had; then the
 * median of those days (the usual price) and their minimum (the low).
 */
export interface PriceContext {
	/** Median of the configuration's cheapest net price per day. */
	usual: number;
	/** Its cheapest net price in the period. */
	low: number;
	/** Days it was listed. */
	days: number;
	/** Its cheapest net price on each day of the period, oldest first; null where none was listed. */
	daily: (number | null)[];
}

/** Fewer days than this say too little about a usual price. */
export const MIN_DAYS = 7;
/**
 * Days a configuration must have been listed for its price to be drawn as a
 * line: a third of them. A line through a few scattered days would look
 * steadier than the price was.
 */
export const LINE_MIN_DAYS = 30;

/**
 * Price context per configuration key (`configKey`), auction machines only,
 * for the keys given or every key in the history. With `by`, per whatever
 * key it gives instead, such as the CPU model.
 */
export function priceContexts(
	history: History,
	keys?: Set<string>,
	by: (listing: Listing) => string = configKey
): Record<string, PriceContext> {
	const keyOf = history.listings.map((l) => {
		if (l.server_type !== 'auction') return null;
		const key = by(l);
		return !keys || keys.has(key) ? key : null;
	});
	const perKey = new Map<string, Map<number, number>>();
	const { listing, day, price } = history.points;
	for (let i = 0; i < listing.length; i++) {
		const key = keyOf[listing[i]];
		if (!key) continue;
		let days = perKey.get(key);
		if (!days) perKey.set(key, (days = new Map()));
		const prev = days.get(day[i]);
		if (prev === undefined || price[i] < prev) days.set(day[i], price[i]);
	}
	const out: Record<string, PriceContext> = {};
	for (const [key, days] of perKey) {
		if (days.size < MIN_DAYS) continue;
		const mins = [...days.values()].sort((a, b) => a - b);
		const mid = mins.length >> 1;
		out[key] = {
			usual: mins.length % 2 ? mins[mid] : (mins[mid - 1] + mins[mid]) / 2,
			low: mins[0],
			days: mins.length,
			daily: history.days.map((_, d) => days.get(d) ?? null)
		};
	}
	return out;
}

export interface PriceVerdict {
	/** Good news for a buyer, or a plain statement. */
	tone: 'good' | 'plain';
	/** Below usual and at the lowest of the 90 days. */
	atLow: boolean;
	text: string;
	/** The same price against the low instead: "43% above 90-day low". */
	lowText: string;
	/** The usual and low prices in the visitor's view. */
	usual: number;
	low: number;
}

/** How a listing's price compares with its machine's usual one, in the visitor's view. */
export function priceVerdict(
	listing: Listing,
	context: PriceContext | undefined,
	view: PriceView
): PriceVerdict | null {
	if (!context || listing.server_type !== 'auction') return null;
	const now = monthlyPrice(listing, view);
	const usual = applyView(context.usual, listing.ipv4_price, view);
	const low = applyView(context.low, listing.ipv4_price, view);
	const pct = Math.round((now / usual - 1) * 100);
	// A machine whose price never moves is always at its lowest, so a low counts only below usual.
	const atLow = pct < 0 && now <= low;
	const text = atLow
		? '90-day low'
		: pct < 0
			? `${-pct}% below usual`
			: pct > 0
				? `${pct}% above usual`
				: 'usual price';
	const over = Math.round((now / low - 1) * 100);
	const lowText =
		now <= low ? text : over > 0 ? `${over}% above 90-day low` : 'just above 90-day low';
	return { usual, low, atLow, tone: pct < 0 ? 'good' : 'plain', text, lowText };
}
