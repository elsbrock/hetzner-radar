/**
 * Synthesises local history: one day file per past day, built from the fixtures.
 * Deterministic: the same arguments always write the same files.
 */

import { DAY_FILE_VERSION, daysBefore, dayFileKey, HISTORY_EXTEND_MAX_DAYS, utcDay, type DayFile, type Listing } from '@server-radar/core';
import type { Env } from '../env';
import { normalizeAuction, normalizeStandard } from '../auctions/normalize';
import { extendAllHistory, rebuildHistory } from '../auctions/publish';
import { AUCTION_FIXTURES, AUCTION_TICK_MS, driftedPrice, hash, STANDARD_FIXTURES, withPrice } from './fixtures';

const DAY_MS = 86_400_000;

/** Enough for every history range to show locally. */
export const MAX_SEED_DAYS = 730;

/**
 * The day files for the `days` days before `today`, oldest first. Each day
 * keeps a deterministic subset of auctions, each at the price it had that day.
 */
export function buildSeedDays(days: number, today: string): DayFile[] {
	const files: DayFile[] = [];
	for (let back = days; back >= 1; back--) {
		const day = daysBefore(today, back);
		const startMs = Date.parse(`${day}T00:00:00Z`);
		const endAt = new Date(startMs + DAY_MS - 5 * 60_000);
		const tick = Math.floor((startMs + DAY_MS / 2) / AUCTION_TICK_MS);

		const auctions: Listing[] = AUCTION_FIXTURES.filter((s) => hash(s.Id, back) % 10 !== 0).map((s) =>
			normalizeAuction(withPrice(s, driftedPrice(s.Prices.monthly.EUR, s.Id, tick)), endAt),
		);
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
	// Starts over from the earliest seeded day, then catches up in steps.
	for (let i = 0; i < Math.ceil(days / HISTORY_EXTEND_MAX_DAYS) + 1; i++) {
		if ((await extendAllHistory(env.DATA, env.ARCHIVE, now)) === utcDay(now)) break;
	}
	return { days: files.length };
}
