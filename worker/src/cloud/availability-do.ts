/**
 * CloudAvailabilityDO: polls Hetzner Cloud availability on an alarm, records
 * state changes, and runs cloud alerts.
 *
 * Singleton `singleton-cloud-availability-v1`. Development reads the fixture
 * catalogue and keeps history in memory; production needs HETZNER_API_TOKEN.
 */

import { DurableObject } from 'cloudflare:workers';
import { cloudCatalogueAt } from '../dev/fixtures';
import { isDevelopment, type Env } from '../env';
import { alarmRun } from '../metrics';
import { deliverersFor } from '../notify/dispatch';
import { processCloudChanges } from './alerts';
import { analyticsEngineHistory, memoryHistory, type AvailabilityHistory, type HistoryQuery } from './history';
import {
	AVAILABILITY_ALGORITHM_VERSION,
	buildPrices,
	buildStatus,
	detectChanges,
	hetznerCatalogueSource,
	updateLastSeen,
	type AvailabilityChange,
	type AvailabilityMatrix,
	type CatalogueSource,
	type CloudPriceMatrix,
	type LastSeenMatrix,
	type ServerTypeInfo,
	type LocationInfo,
	type SupportMatrix,
} from './hetzner-cloud';

const DEFAULT_FETCH_INTERVAL_MS = 60_000;
const FIRST_RUN_DELAY_MS = 5_000;

export class CloudAvailabilityDO extends DurableObject<Env> {
	private readonly source: CatalogueSource;
	private readonly history: AvailabilityHistory;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		if (isDevelopment(env)) {
			this.source = { fetchCatalogue: async (now) => cloudCatalogueAt(now) };
			this.history = memoryHistory();
		} else {
			this.source = hetznerCatalogueSource(env.HETZNER_API_TOKEN);
			this.history = analyticsEngineHistory(env.ANALYTICS_ENGINE, {
				accountId: env.CF_ACCOUNT_ID,
				bearerToken: env.CF_BEARER_TOKEN,
			});
		}
	}

	private intervalMs(): number {
		return Number(this.env.FETCH_INTERVAL_MS) || DEFAULT_FETCH_INTERVAL_MS;
	}

	async alarm(): Promise<void> {
		const run = alarmRun(this.env, 'CloudAvailabilityDO');
		let failed = true;
		try {
			const changes = await this.poll(new Date());
			run.metrics.counter('radar_availability_changes_total', changes.length);
			failed = false;
		} catch (error) {
			console.error('[CloudAvailabilityDO] poll failed', error);
		} finally {
			this.ctx.waitUntil(run.done(failed));
			await this.ctx.storage.setAlarm(Date.now() + this.intervalMs());
		}
	}

	/** Arms the alarm and fetches once if nothing has been stored yet. */
	async ensureScheduled(): Promise<void> {
		if ((await this.ctx.storage.getAlarm()) === null) {
			await this.ctx.storage.setAlarm(Date.now() + FIRST_RUN_DELAY_MS);
		}
		if (!(await this.ctx.storage.get<string>('lastUpdated'))) {
			this.poll(new Date()).catch((error) => console.error('[CloudAvailabilityDO] initial poll failed', error));
		}
	}

	async getStatus() {
		await this.ensureScheduled();
		const storage = this.ctx.storage;
		const [serverTypes, locations, availability, supported, lastUpdated, lastSeenAvailable, prices] = await Promise.all([
			storage.get<ServerTypeInfo[]>('serverTypes'),
			storage.get<LocationInfo[]>('locations'),
			storage.get<AvailabilityMatrix>('availability'),
			storage.get<SupportMatrix>('supported'),
			storage.get<string>('lastUpdated'),
			storage.get<LastSeenMatrix>('lastSeenAvailable'),
			storage.get<CloudPriceMatrix>('prices'),
		]);
		return {
			serverTypes: serverTypes ?? [],
			locations: locations ?? [],
			availability: availability ?? {},
			supported: supported ?? {},
			lastUpdated: lastUpdated ?? null,
			lastSeenAvailable: lastSeenAvailable ?? {},
			prices: prices ?? {},
		};
	}

	async getHistoricalAvailability(options: HistoryQuery) {
		const data = await this.history.query(options);
		return { data, query: options, timestamp: new Date().toISOString() };
	}

	/** Polls now. Development uses this to drive availability changes on demand. */
	async tick(): Promise<{ status: 'ok'; changes: number; triggeredAt: string }> {
		const changes = await this.poll(new Date());
		return { status: 'ok', changes: changes.length, triggeredAt: new Date().toISOString() };
	}

	/** One poll: store the matrices, then record and alert on the changes. */
	private async poll(now: Date): Promise<AvailabilityChange[]> {
		const storage = this.ctx.storage;
		const catalogue = await this.source.fetchCatalogue(now);
		const built = buildStatus(catalogue);
		const prices = buildPrices(catalogue);

		const [previous, previousVersion, previousLastSeen] = await Promise.all([
			storage.get<AvailabilityMatrix>('availability'),
			storage.get<number>('availabilityAlgorithmVersion'),
			storage.get<LastSeenMatrix>('lastSeenAvailable'),
		]);

		const stamp = now.toISOString();
		await storage.put({
			serverTypes: built.serverTypes,
			locations: built.locations,
			availability: built.availability,
			supported: built.supported,
			lastUpdated: stamp,
			lastSeenAvailable: updateLastSeen(previousLastSeen ?? {}, built.availability, stamp),
			availabilityAlgorithmVersion: AVAILABILITY_ALGORITHM_VERSION,
			// Without new prices the last ones stay: they change a few times a year.
			...(prices && { prices }),
		});

		// Across an algorithm version change the stored matrix was built differently,
		// so diffing against it would report the migration as availability changes.
		if (!previous || previousVersion !== AVAILABILITY_ALGORITHM_VERSION) {
			return [];
		}
		const changesSince = (before: AvailabilityMatrix) =>
			detectChanges(before, built.availability, built.serverTypes, built.locations, now.getTime());
		const changes = changesSince(previous);

		try {
			if (changes.length > 0) this.history.record(changes, built.serverTypes);
		} catch (error) {
			console.error('[CloudAvailabilityDO] could not record history', error);
		}
		try {
			const summary = await processCloudChanges(this.env.DB, changes, changesSince({}), deliverersFor(this.env), this.env.MAIN_APP_URL);
			if (changes.length > 0 || summary.matched > 0)
				console.log(`[CloudAvailabilityDO] ${changes.length} changes; alerts matched ${summary.matched}, notified ${summary.notified}`);
		} catch (error) {
			console.error('[CloudAvailabilityDO] cloud alert processing failed', error);
		}
		return changes;
	}
}
