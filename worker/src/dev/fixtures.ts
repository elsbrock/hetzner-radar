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

/** One auction tick is one default import interval (5 minutes). */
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

/**
 * The price a listing has at `tick`. Every 12 ticks some listings drop by 1 to
 * 3 EUR, and they never fall below 80% of their base price.
 */
export function driftedPrice(base: number, id: number, tick: number): number {
	const steps = Math.floor((tick + (hash(id) % 12)) / 12);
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

/** The auction feed as Hetzner would serve it at `tick`. */
export function auctionFeedAt(tick: number): HetznerAuctionFeedServer[] {
	return AUCTION_FIXTURES.filter((s) => isListed(s.Id, tick)).map((s) => withPrice(s, driftedPrice(s.Prices.monthly.EUR, s.Id, tick)));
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
	};
}
