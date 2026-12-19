/**
 * Development feeds. Built from the bundled fixtures, with deterministic drift:
 * the same tick always yields the same feed, so local runs are reproducible.
 */

import auctionFeed from '../../fixtures/auction-feed.json';
import standardFeed from '../../fixtures/standard-feed.json';
import cloudFixture from '../../fixtures/cloud.json';
import type { HetznerAuctionFeedServer, HetznerCatalogueProduct } from '../auctions/feed';
import { fnv1a32 } from '../auctions/normalize';
import type { CloudCatalogue } from '../cloud/hetzner-cloud';

export const AUCTION_FIXTURES = auctionFeed.server as unknown as HetznerAuctionFeedServer[];
export const STANDARD_FIXTURES = standardFeed.server as unknown as HetznerCatalogueProduct[];
export const CLOUD_FIXTURE = cloudFixture as unknown as CloudCatalogue;

/** The fixture feeds drift every 5 minutes, whatever the import interval. */
export const AUCTION_TICK_MS = 5 * 60_000;
/** One cloud tick is one default cloud poll interval (60 seconds). */
export const CLOUD_TICK_MS = 60_000;

/** Stable hash of small integers, for choosing which listings drift or vanish. */
export function hash(...parts: number[]): number {
	return fnv1a32(parts.join(':'));
}

export function roundCents(value: number): number {
	return Math.round(value * 100) / 100;
}

/** Ticks in one round of a listing's price walk: three days. */
const DRIFT_CYCLE_TICKS = 3 * 24 * 12;

/**
 * The price a listing has at `tick`. Every 12 ticks it drops by 1 to 3 EUR,
 * never below 80% of its base price, and each listing starts again from its
 * base on its own three-day round, as if listed anew. Counted from the epoch
 * alone, every price would long since sit on its floor.
 */
export function driftedPrice(base: number, id: number, tick: number): number {
	const round = (tick + (hash(id, 2) % DRIFT_CYCLE_TICKS)) % DRIFT_CYCLE_TICKS;
	const steps = Math.floor((round + (hash(id) % 12)) / 12);
	const drop = 1 + (hash(id, 1) % 3);
	const floor = roundCents(base * 0.8);
	return Math.max(floor, roundCents(base - steps * drop));
}

/** Most listings are present at any tick; each one flickers in and out at most every 30 minutes. */
export function isListed(id: number, tick: number): boolean {
	return hash(id, Math.floor(tick / 6)) % 10 !== 0;
}

/** A raw auction record with its monthly price replaced. Fixed-price auctions do not drift. */
export function withPrice(raw: HetznerAuctionFeedServer, price: number): HetznerAuctionFeedServer {
	if (raw.Prices.fixed) return raw;
	return { ...raw, Prices: { ...raw.Prices, monthly: { EUR: price } } };
}

/**
 * A raw auction record whose next price drop is due within the hour after
 * `tick`, as in a live feed. The captured timestamps would otherwise drift
 * further into the past or future the older the fixtures get.
 */
export function withReduceTimer(raw: HetznerAuctionFeedServer, tick: number): HetznerAuctionFeedServer {
	if (raw.Prices.fixed || !raw.Timer) return raw;
	const tickStart = Math.floor((tick * AUCTION_TICK_MS) / 1000);
	return { ...raw, Timer: { ...raw.Timer, ReduceNextTimestamp: tickStart + 60 + (hash(raw.Id, 2) % 3540) } };
}

/** The auction feed as Hetzner would serve it at `tick`. */
export function auctionFeedAt(tick: number): HetznerAuctionFeedServer[] {
	return AUCTION_FIXTURES.filter((s) => isListed(s.Id, tick)).map((s) =>
		withReduceTimer(withPrice(s, driftedPrice(s.Prices.monthly.EUR, s.Id, tick)), tick),
	);
}

/**
 * The cloud catalogue at `now`. Every few minutes one location of one type
 * flips, so change detection and alerts have something to see.
 */
export function cloudCatalogueAt(now: Date): CloudCatalogue {
	const slot = Math.floor(now.getTime() / CLOUD_TICK_MS / 4);
	return {
		server_types: CLOUD_FIXTURE.server_types.map((type) => ({
			...type,
			locations: type.locations.map((loc) => ({
				...loc,
				available: hash(type.id, loc.id, slot) % 5 !== 0,
			})),
		})),
		locations: CLOUD_FIXTURE.locations,
		pricing: CLOUD_FIXTURE.pricing,
	};
}
