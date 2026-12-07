import type { Listing } from '@server-radar/core';
import { getSnapshot } from '$lib/server/data';
import type { PageServerLoad } from './$types';

/** How many servers the scope shows: the cheapest auction listing per CPU model. */
const CONTACTS = 16;
/** How many upcoming drops the board gets: more than it shows, so passed ones are replaced. */
const DROPS = 12;

type Count = { count: number };

async function count(
	db: NonNullable<App.Platform['env']>['DB'] | undefined,
	sql: string
): Promise<number | null> {
	if (!db) return null;
	try {
		return (await db.prepare(sql).first<Count>())?.count ?? null;
	} catch (e) {
		console.error('landing count failed', e);
		return null;
	}
}

export const load: PageServerLoad = async ({ platform, depends }) => {
	// The radar re-runs this every minute while the page is open.
	depends('app:listings');
	const env = platform?.env;
	const now = Date.now();

	const [{ snapshot, state }, watching, delivered] = await Promise.all([
		getSnapshot(env?.DATA, now),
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

	const cpuModels = new Set(listings.map((l) => l.cpu)).size;
	const datacenters = new Set(listings.map((l) => l.datacenter)).size;

	return {
		generatedAt: snapshot?.generated_at ?? null,
		state,
		listed: listings.length,
		auctions: auctions.length,
		contacts,
		drops: upcoming.slice(0, DROPS),
		dropTimes: upcoming.map(dropAt),
		cpuModels,
		datacenters,
		watching,
		delivered
	};
};
