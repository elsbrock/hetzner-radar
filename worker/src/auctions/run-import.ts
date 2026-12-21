/**
 * One auction import: fetch, normalise, publish, rebuild history when due, alert.
 *
 * Lives outside the Durable Object so it can be tested without the runtime.
 */

import { hasPrice, utcDay, type Listing } from '@server-radar/core';
import type { Env } from '../env';
import { isDevelopment } from '../env';
import { deliverersFor, type Deliverers } from '../notify/dispatch';
import { AUCTION_TICK_MS, auctionFeedAt, STANDARD_FIXTURES } from '../dev/fixtures';
import { processAlerts, type AlertSummary } from './alerts';
import { fetchFeed, type HetznerAuctionFeedServer, type HetznerCatalogueProduct } from './feed';
import { normalizeAuction, normalizeStandard } from './normalize';
import { extendMonthlyHistory, foldDayFile, publishSnapshot, readSnapshot, rebuildHistory } from './publish';

export const HISTORY_REBUILD_MS = 60 * 60_000;

/** Rebuild at most hourly, and on the first import of each UTC day. */
export function historyRebuildDue(lastBuiltAt: string | null, now: Date): boolean {
	if (!lastBuiltAt) return true;
	const last = new Date(lastBuiltAt);
	return now.getTime() - last.getTime() > HISTORY_REBUILD_MS || utcDay(last) !== utcDay(now);
}

export interface ImportSummary {
	auctions: number;
	standard: number;
	/** True when the catalogue failed and last import's standard listings were kept. */
	standardCarried: boolean;
	historyRebuilt: boolean;
	alerts: AlertSummary;
}

export interface ImportOutcome {
	summary: ImportSummary;
	/** The history build time after this import; unchanged when no rebuild ran. */
	historyBuiltAt: string | null;
	/** Today once the long history's months are built, an earlier day while some are due; unchanged when it did not run. */
	allHistoryThrough: string | null;
	/** With the hourly rebuild, once the months are built up to today: time to store the statistics. */
	statisticsDue: boolean;
}

/** The long history's months are built with each rebuild, and on every import until caught up. */
export function allHistoryDue(rebuildDue: boolean, through: string | null, now: Date): boolean {
	return rebuildDue || through === null || through < utcDay(now);
}

/** Leaves out what has no price right now; it is back with the first import that has one. */
function priced(listings: Listing[]): Listing[] {
	const kept = listings.filter(hasPrice);
	if (kept.length < listings.length) {
		const dropped = listings.filter((l) => !hasPrice(l)).map((l) => `${l.server_type} ${l.id}`);
		console.warn(`[import] left out ${dropped.length} listings without a price: ${dropped.join(', ')}`);
	}
	return kept;
}

async function auctionListings(env: Env, now: Date): Promise<Listing[]> {
	const raw: HetznerAuctionFeedServer[] = isDevelopment(env)
		? auctionFeedAt(Math.floor(now.getTime() / AUCTION_TICK_MS))
		: await fetchFeed<HetznerAuctionFeedServer>(env.HETZNER_AUCTION_API_URL);
	const listings = priced(raw.map((server) => normalizeAuction(server, now)));
	if (listings.length === 0) {
		throw new Error('auction feed has no servers; refusing to publish an empty snapshot');
	}
	return listings;
}

/**
 * The catalogue is optional. If it fails, the standard listings from the last
 * snapshot are kept for this tick, so they do not vanish for one cycle.
 */
async function standardListings(env: Env, now: Date): Promise<{ listings: Listing[]; carried: boolean }> {
	if (isDevelopment(env)) {
		return { listings: STANDARD_FIXTURES.flatMap((p) => normalizeStandard(p, now)), carried: false };
	}
	try {
		const products = await fetchFeed<HetznerCatalogueProduct>(env.HETZNER_STANDARD_API_URL);
		return { listings: priced(products.flatMap((p) => normalizeStandard(p, now))), carried: false };
	} catch (error) {
		console.error('[import] standard catalogue failed; carrying over the previous standard listings', error);
		const previous = await readSnapshot(env.DATA);
		return { listings: previous?.listings.filter((l) => l.server_type === 'standard') ?? [], carried: true };
	}
}

export async function runImport(
	env: Env,
	now: Date,
	lastHistoryBuild: string | null,
	lastAllHistoryThrough: string | null = null,
	deliverers: Deliverers = deliverersFor(env),
): Promise<ImportOutcome> {
	const auctions = await auctionListings(env, now);
	const standard = await standardListings(env, now);
	const listings = [...auctions, ...standard.listings];

	await publishSnapshot(env.DATA, listings, now);
	await foldDayFile(env.ARCHIVE, listings, now);

	let historyBuiltAt = lastHistoryBuild;
	let historyRebuilt = false;
	const rebuildDue = historyRebuildDue(lastHistoryBuild, now);
	if (rebuildDue) {
		try {
			await rebuildHistory(env.DATA, env.ARCHIVE, now);
			historyBuiltAt = now.toISOString();
			historyRebuilt = true;
		} catch (error) {
			console.error('[import] history rebuild failed; will retry on the next import', error);
		}
	}

	let allHistoryThrough = lastAllHistoryThrough;
	if (allHistoryDue(rebuildDue, lastAllHistoryThrough, now)) {
		try {
			allHistoryThrough = await extendMonthlyHistory(env.DATA, env.ARCHIVE, now, rebuildDue);
		} catch (error) {
			console.error('[import] long history month failed; will retry on the next import', error);
		}
	}

	const alerts = await processAlerts(env, listings, deliverers);
	return {
		summary: {
			auctions: auctions.length,
			standard: standard.listings.length,
			standardCarried: standard.carried,
			historyRebuilt,
			alerts,
		},
		historyBuiltAt,
		allHistoryThrough,
		statisticsDue: rebuildDue && allHistoryThrough === utcDay(now),
	};
}
