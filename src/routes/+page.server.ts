import { env } from 'cloudflare:workers';
import type { Listing } from '@server-radar/core';
import { statusState, summarise } from '#lib/cloud.ts';
import { getCloudStatus, getSnapshot } from '#lib/server/data.ts';
import type { PageServerLoad } from './$types';

/** How many servers the scope shows: the cheapest auction listing per CPU model. */
const CONTACTS = 16;
/** How many upcoming drops the board gets: more than it shows, so passed ones are replaced. */
const DROPS = 12;

type Count = { count: number };

async function count(db: PlatformEnv['DB'] | undefined, sql: string): Promise<number | null> {
	if (!db) return null;
	try {
		return (await db.prepare(sql).first<Count>())?.count ?? null;
	} catch (e) {
		console.error('landing count failed', e);
		return null;
	}
}

export const load: PageServerLoad = async ({ depends }) => {
	// The radar re-runs this every minute while the page is open.
	depends('app:listings');
	const now = Date.now();

	const [{ snapshot, state }, cloud, watching, delivered] = await Promise.all([
		getSnapshot(env?.DATA, now),
		getCloudStatus(env?.RADAR_WORKER, now),
		count(
			env?.DB,
			'SELECT (SELECT COUNT(*) FROM price_alert) + (SELECT COUNT(*) FROM cloud_availability_alert) AS count'
		),
		count(
			env?.DB,
			'SELECT (SELECT COUNT(*) FROM price_alert_history) + (SELECT COUNT(*) FROM cloud_alert_history) AS count'
		)
	]);

	const listings = snapshot?.listings ?? [];
	const auctions = listings.filter((l) => l.server_type === 'auction');

	// The cheapest listing of each CPU model, cheapest first.
	const byCpu = new Map<string, Listing>();
	for (const l of auctions.toSorted((a, b) => a.price - b.price || a.id - b.id)) {
		if (!byCpu.has(l.cpu)) byCpu.set(l.cpu, l);
	}
	const contacts = [...byCpu.values()].slice(0, CONTACTS);

	// Hetzner lowers an auction price on a timer until the server sells: the
	// soonest drops for the board, and every drop time for the count beside it.
	const dropAt = (l: Listing) => (l.next_reduce_at ? Date.parse(l.next_reduce_at) : NaN);
	const upcoming = auctions
		.filter((l) => dropAt(l) > now)
		.toSorted((a, b) => dropAt(a) - dropAt(b) || a.id - b.id);

	// The headline states cloud stock as a fact, so an old status counts as none.
	const stock = cloud && statusState(cloud.lastUpdated, now) === 'fresh' ? summarise(cloud) : null;

	return {
		generatedAt: snapshot?.generated_at ?? null,
		state,
		listed: listings.length,
		auctions: auctions.length,
		contacts,
		drops: upcoming.slice(0, DROPS),
		dropTimes: upcoming.map(dropAt),
		/** Null when the engine has no recent status. Without sold-out types the headline counts price drops. */
		cloud: stock?.types ? { types: stock.types, soldOut: stock.soldOut } : null,
		watching,
		delivered
	};
};
