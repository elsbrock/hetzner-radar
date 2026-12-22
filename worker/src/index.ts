/**
 * Engine entrypoint. Production exposes RPC only; every HTTP request is a 404
 * unless ENVIRONMENT=development, which enables the `/dev/*` routes.
 */

import { WorkerEntrypoint } from 'cloudflare:workers';
import {
	decodeHistory,
	HISTORY_KEY,
	HISTORY_MONTHS_KEY,
	monthsMeta,
	parseHistoryMonths,
	utcDay,
	type EngineRpc,
	type Snapshot,
	type BrowserSubscription,
	type TestChannel,
	type TestNotificationResult,
} from '@server-radar/core';
import type { HistoryQuery } from './cloud/history';
import { readSnapshot } from './auctions/publish';
import { MAX_SEED_DAYS, seedHistory } from './dev/seed';
import { isDevelopment, type Env } from './env';
import { pushTo } from './notify/dispatch';
import { renderTestPush } from './notify/render';
import { sendTest } from './notify/test';

export { AuctionImportDO } from './auctions/import-do';
export { CloudAvailabilityDO } from './cloud/availability-do';

const CLOUD_OBJECT = 'singleton-cloud-availability-v1';
const AUCTION_OBJECT = 'singleton-auction-import-v1';

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body, null, 2), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});
}

export default class Engine extends WorkerEntrypoint<Env> implements EngineRpc {
	private cloud() {
		return this.env.CLOUD_STATUS_DO.get(this.env.CLOUD_STATUS_DO.idFromName(CLOUD_OBJECT));
	}

	private auction() {
		return this.env.AUCTION_IMPORT_DO.get(this.env.AUCTION_IMPORT_DO.idFromName(AUCTION_OBJECT));
	}

	/**
	 * Cron watchdog. Both Durable Objects re-arm their own alarms, so this is a
	 * no-op while they run; it restarts a chain that was never started (first
	 * deploy, new account) or that broke.
	 */
	async scheduled(): Promise<void> {
		await Promise.all([this.auction().ensureScheduled(), this.cloud().ensureScheduled()]);
	}

	async getStatus() {
		return this.cloud().getStatus();
	}

	async getHistoricalAvailability(options: HistoryQuery) {
		return this.cloud().getHistoricalAvailability(options);
	}

	/** Settings' Test buttons: the channel's test message to a URL the app validated. */
	async sendTestNotification(channel: TestChannel, url: string) {
		return sendTest(channel, url);
	}

	async getPushKey(): Promise<string | null> {
		return (this.env.VAPID_PRIVATE_KEY && this.env.VAPID_PUBLIC_KEY) || null;
	}

	/** Settings' Test button for this browser. */
	async sendTestPush(browser: BrowserSubscription): Promise<TestNotificationResult> {
		const result = await pushTo(this.env, browser, renderTestPush());
		if (result.status === 'accepted') return { success: true };
		if (result.status === 'gone') return { success: false, gone: true };
		return { success: false, status: result.httpStatus, reason: result.reason };
	}

	async fetch(request: Request): Promise<Response> {
		if (!isDevelopment(this.env)) {
			return new Response('Not found', { status: 404 });
		}
		const url = new URL(request.url);
		try {
			return await this.devRoute(request.method, url);
		} catch (error) {
			console.error('[dev] request failed', error);
			return json({ error: error instanceof Error ? error.message : String(error) }, 500);
		}
	}

	private async devRoute(method: string, url: URL): Promise<Response> {
		if (method === 'POST' && url.pathname === '/dev/import') {
			const auction = this.auction();
			await auction.ensureScheduled();
			return json(await auction.importNow());
		}

		if (method === 'POST' && url.pathname === '/dev/seed') {
			const days = Number(url.searchParams.get('days') ?? '30');
			if (!Number.isInteger(days) || days < 1 || days > MAX_SEED_DAYS) {
				return json({ error: `days must be an integer from 1 to ${MAX_SEED_DAYS}` }, 400);
			}
			return json(await seedHistory(this.env, days, new Date()));
		}

		if (method === 'POST' && url.pathname === '/dev/cloud/tick') {
			return json(await this.cloud().tick());
		}

		if (method === 'GET' && url.pathname === '/dev/state') {
			return json(await this.devState());
		}

		return json({ error: 'not found' }, 404);
	}

	private async devState() {
		const snapshot: Snapshot | null = await readSnapshot(this.env.DATA);
		const history = decodeHistory(await this.env.DATA.get(HISTORY_KEY, 'json'));
		// How far the long history reaches, as the app sees it: null until built up to today.
		const months = parseHistoryMonths(await this.env.DATA.get(HISTORY_MONTHS_KEY, 'json'));
		const allHistory = monthsMeta(months, utcDay(new Date()));
		const importStatus = await this.auction().status();
		return {
			snapshot: snapshot ? { generated_at: snapshot.generated_at, listings: snapshot.listings.length } : null,
			history: history ? { days: history.days.length, listings: history.listings.length, generated_at: history.generated_at } : null,
			allHistory,
			import: {
				failures: importStatus.failures,
				historyBuiltAt: importStatus.historyBuiltAt,
				allHistoryThrough: importStatus.allHistoryThrough,
				lastImport: importStatus.lastImport,
				alarm: importStatus.alarm ? new Date(importStatus.alarm).toISOString() : null,
			},
		};
	}
}
