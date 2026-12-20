/**
 * Synthesises local history: one day file per past day, built from the fixtures.
 * Deterministic: the same arguments always write the same files.
 */

import { DAY_FILE_VERSION, daysBefore, dayFileKey, monthsBetween, utcDay, type DayFile, type Listing } from '@server-radar/core';
import type { Env } from '../env';
import type { HetznerAuctionFeedServer } from '../auctions/feed';
import { normalizeAuction, normalizeStandard } from '../auctions/normalize';
import { extendMonthlyHistory, publishStatistics, rebuildHistory } from '../auctions/publish';
import { AUCTION_FIXTURES, AUCTION_TICK_MS, driftedPrice, hash, roundCents, STANDARD_FIXTURES, withPrice } from './fixtures';

const DAY_MS = 86_400_000;

/** Enough for every history range to show locally. */
export const MAX_SEED_DAYS = 730;

/** Fixture auctions may have been listed up to this many days before the seeded range. */
const OLDER_THAN_RANGE_DAYS = 120;
/**
 * The auction count is this multiple of the fixture count, swinging by
 * POPULATION_SWING over POPULATION_PERIOD_DAYS. Every fixture is listed on the
 * last day, so the extra servers are what leave.
 */
const POPULATION_SCALE = 1.3;
const POPULATION_SWING = 0.05;
const POPULATION_PERIOD_DAYS = 240;
/**
 * Over these last days the extra servers sell off, so the last seeded day
 * lists the fixtures alone, as the live development feed does.
 */
export const SETTLE_DAYS = 45;
/** Lifetimes of synthesised servers, in days. */
const MIN_LIFE_DAYS = 3;
const MAX_LIFE_DAYS = 60;
/** Market prices are this much higher per year before the last seeded day. */
const MARKET_DRIFT_PER_YEAR = 0.04;
/** Synthesised servers are fixture servers with their id moved by this step per copy. */
const CLONE_ID_STEP = 100_000_000;
/**
 * A copy is priced up to this fraction above or below its fixture, so cheaper
 * servers come and go and the lowest price moves as in the auction.
 */
const CLONE_PRICE_SPREAD = 0.15;

/** One auction server's stay in the seeded range. `start` and `end` are inclusive day offsets from the first day. */
interface Life {
	raw: HetznerAuctionFeedServer;
	start: number;
	end: number;
}

/**
 * The auction price on `day` for a server listed until `end`. The price drops
 * by a fixed step every few days, counting back from `end`, and the market
 * drifts underneath. The last day of a fixture's life is its fixture price.
 */
function priceOn(raw: HetznerAuctionFeedServer, day: number, end: number, last: number): number {
	const base = raw.Prices.monthly.EUR;
	const every = 4 + (hash(raw.Id, 4) % 10);
	const phase = hash(raw.Id, 5) % every;
	const step = base * (0.005 + (hash(raw.Id, 6) % 4) * 0.005);
	const stepsLeft = Math.floor((end - day + phase) / every);
	const market = 1 + (MARKET_DRIFT_PER_YEAR * (last - day)) / 365;
	return roundCents((base + stepsLeft * step) * market);
}

/**
 * Which servers are listed in the range. Every fixture is listed through the
 * last day, at the price given. Departed servers are clones of fixtures,
 * spawned whenever the count falls short of the target and dropped when it
 * runs over.
 */
function seedLives(days: number, servers: HetznerAuctionFeedServer[]): Life[] {
	const last = days - 1;
	const fixtures: Life[] = servers.map((raw) => ({
		raw,
		start: -OLDER_THAN_RANGE_DAYS + (hash(raw.Id, 3) % (days + OLDER_THAN_RANGE_DAYS)),
		end: last,
	}));
	const lives: Life[] = [...fixtures];
	const byPrice = [...servers].sort((a, b) => a.Prices.monthly.EUR - b.Prices.monthly.EUR);

	const active: Life[] = [];
	const copies = new Map<number, number>();
	let spawned = 0;
	for (let day = 0; day <= last; day++) {
		const listedFixtures = fixtures.filter((l) => l.start <= day).length;
		const wave = Math.sin((2 * Math.PI * day) / POPULATION_PERIOD_DAYS);
		const extra = POPULATION_SCALE * (1 + POPULATION_SWING * wave) - 1;
		const settle = Math.min(1, (last - day) / SETTLE_DAYS);
		const target = Math.round(servers.length * (1 + extra * settle));
		const needed = Math.max(0, target - listedFixtures);

		for (let i = active.length - 1; i >= 0; i--) {
			if (active[i].end < day) active.splice(i, 1);
		}
		while (active.length > needed) active.shift()!.end = day - 1;
		while (active.length < needed) {
			// Squaring a uniform draw favours the cheap end, which turns over fastest.
			const u = (hash(spawned, 7) % 1000) / 1000;
			const base = byPrice[Math.floor(byPrice.length * u * u)];
			const copy = (copies.get(base.Id) ?? 0) + 1;
			copies.set(base.Id, copy);
			const life = MIN_LIFE_DAYS + (hash(spawned, 8) % (MAX_LIFE_DAYS - MIN_LIFE_DAYS + 1));
			const factor = 1 + CLONE_PRICE_SPREAD * ((hash(spawned, 9) % 21) / 10 - 1);
			const clone: Life = {
				raw: {
					...withPrice(base, roundCents(base.Prices.monthly.EUR * factor)),
					Id: base.Id + CLONE_ID_STEP * copy,
				},
				start: day,
				end: Math.min(day + life - 1, last),
			};
			spawned++;
			active.push(clone);
			lives.push(clone);
		}
	}
	return lives;
}

/**
 * The day files for the `days` days before `today`, oldest first. Each day
 * lists the servers whose stay covers it, each at the price it had that day.
 */
export function buildSeedDays(days: number, today: string): DayFile[] {
	// Fixtures end the range at the price the live feed gives them at the end of
	// yesterday, so the first import today carries on from the seeded history.
	const lastTick = Math.floor((Date.parse(`${today}T00:00:00Z`) - 5 * 60_000) / AUCTION_TICK_MS);
	const lives = seedLives(
		days,
		AUCTION_FIXTURES.map((raw) => withPrice(raw, driftedPrice(raw.Prices.monthly.EUR, raw.Id, lastTick))),
	);
	const files: DayFile[] = [];
	for (let back = days; back >= 1; back--) {
		const day = daysBefore(today, back);
		const startMs = Date.parse(`${day}T00:00:00Z`);
		const endAt = new Date(startMs + DAY_MS - 5 * 60_000);
		const index = days - back;

		const auctions: Listing[] = lives
			.filter((l) => l.start <= index && index <= l.end)
			.map((l) => normalizeAuction(withPrice(l.raw, priceOn(l.raw, index, l.end, days - 1)), endAt));
		const standard = STANDARD_FIXTURES.flatMap((p) => normalizeStandard(p, endAt));

		files.push({
			version: DAY_FILE_VERSION,
			day,
			updated_at: endAt.toISOString(),
			listings: [...auctions, ...standard],
		});
	}
	return files;
}

/** Writes the seeded day files to R2 and rebuilds both histories from them. Overwrites. */
export async function seedHistory(env: Pick<Env, 'DATA' | 'ARCHIVE'>, days: number, now: Date): Promise<{ days: number }> {
	const files = buildSeedDays(days, new Date(now.getTime()).toISOString().slice(0, 10));
	for (const file of files) {
		await env.ARCHIVE.put(dayFileKey(file.day), JSON.stringify(file), {
			httpMetadata: { contentType: 'application/json' },
		});
	}
	await rebuildHistory(env.DATA, env.ARCHIVE, now);
	// Starts over from the earliest seeded day, then builds a month per call.
	const months = monthsBetween(files[0]?.day ?? utcDay(now), utcDay(now)).length;
	for (let i = 0; i <= months; i++) {
		if ((await extendMonthlyHistory(env.DATA, env.ARCHIVE, now, i === 0)) === utcDay(now)) break;
	}
	await publishStatistics(env.DATA, now);
	return { days: files.length };
}
