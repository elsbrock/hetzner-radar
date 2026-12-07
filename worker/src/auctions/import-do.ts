/**
 * AuctionImportDO: runs the import on an alarm and keeps the failure streak.
 *
 * Singleton `singleton-auction-import-v1`. The alarm re-arms in `finally`, so a
 * failed import still schedules the next one.
 */

import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { FAILURE_REPORT_THRESHOLD, reportImportFailures } from '../ops';
import { runImport, type ImportSummary } from './run-import';

const DEFAULT_INTERVAL_MS = 60_000;
const FIRST_RUN_DELAY_MS = 10_000;

export interface ImportResult {
	ok: boolean;
	at: string;
	summary?: ImportSummary;
	error?: string;
}

export class AuctionImportDO extends DurableObject<Env> {
	private intervalMs(): number {
		return Number(this.env.AUCTION_IMPORT_INTERVAL_MS) || DEFAULT_INTERVAL_MS;
	}

	/** Arms the alarm if none is set. Call once; the alarm then keeps itself armed. */
	async ensureScheduled(): Promise<void> {
		if ((await this.ctx.storage.getAlarm()) === null) {
			await this.ctx.storage.setAlarm(Date.now() + FIRST_RUN_DELAY_MS);
		}
	}

	async alarm(): Promise<void> {
		try {
			await this.importNow();
		} finally {
			await this.ctx.storage.setAlarm(Date.now() + this.intervalMs());
		}
	}

	/** Runs one import now and records the outcome. Failures are returned, not thrown. */
	async importNow(): Promise<ImportResult> {
		const now = new Date();
		const storage = this.ctx.storage;
		try {
			const lastBuild = (await storage.get<string>('historyBuiltAt')) ?? null;
			const lastThrough = (await storage.get<string>('allHistoryThrough')) ?? null;
			const { summary, historyBuiltAt, allHistoryThrough } = await runImport(this.env, now, lastBuild, lastThrough);
			await storage.put({ failures: 0, lastImport: { at: now.toISOString(), ok: true, summary } });
			if (historyBuiltAt) await storage.put('historyBuiltAt', historyBuiltAt);
			if (allHistoryThrough) await storage.put('allHistoryThrough', allHistoryThrough);
			console.log(`[AuctionImportDO] import ok: ${JSON.stringify(summary)}`);
			return { ok: true, at: now.toISOString(), summary };
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			const streak = ((await storage.get<number>('failures')) ?? 0) + 1;
			console.error(`[AuctionImportDO] import failed (${streak} in a row): ${message}`);
			await storage.put({ failures: streak, lastImport: { at: now.toISOString(), ok: false, error: message } });
			if (streak === FAILURE_REPORT_THRESHOLD) {
				await reportImportFailures(this.env, streak, message);
			}
			return { ok: false, at: now.toISOString(), error: message };
		}
	}

	async status() {
		const storage = this.ctx.storage;
		return {
			alarm: await storage.getAlarm(),
			failures: (await storage.get<number>('failures')) ?? 0,
			historyBuiltAt: (await storage.get<string>('historyBuiltAt')) ?? null,
			allHistoryThrough: (await storage.get<string>('allHistoryThrough')) ?? null,
			lastImport: (await storage.get<ImportResult>('lastImport')) ?? null,
		};
	}
}
