import { beforeEach, describe, expect, it } from 'vitest';
import {
	buildHistory,
	daysBefore,
	encodeHistory,
	HISTORY_KEY,
	SNAPSHOT_KEY,
	SNAPSHOT_VERSION,
	utcDay,
	type DayFile,
	type Listing
} from '@server-radar/core';
import { resetDataCache } from '#lib/server/data.ts';
import { priceHistoryTool } from './price-history';

const today = utcDay(Date.now());

function listing(over: Partial<Listing> = {}): Listing {
	return {
		id: 1,
		server_type: 'auction',
		information: [],
		datacenter: 'FSN1-DC1',
		location: 'Germany',
		cpu: 'AMD Ryzen 5 3600',
		cpu_vendor: 'AMD',
		cpu_count: 1,
		cpu_cores: 6,
		cpu_threads: 12,
		ram_size: 64,
		is_ecc: false,
		nvme_drives: [512, 512],
		sata_drives: [],
		hdd_drives: [],
		with_inic: false,
		with_hwr: false,
		with_gpu: false,
		with_rps: false,
		price: 40,
		ipv4_price: 1.7,
		...over
	} as Listing;
}

/** One day file per day up to today, `age` counting back from it. */
function history(count: number, at: (age: number) => Listing[], over: Partial<DayFile> = {}) {
	const files = Array.from({ length: count }, (_, i) => {
		const day = daysBefore(today, count - 1 - i);
		return { version: 1, day, updated_at: day, listings: at(count - 1 - i), ...over } as DayFile;
	});
	return encodeHistory(buildHistory(files, new Date().toISOString()));
}

const snapshot = (listings: Listing[], at = Date.now()) => ({
	version: SNAPSHOT_VERSION,
	generated_at: new Date(at).toISOString(),
	listings
});

async function run(values: Record<string, unknown>, args: Record<string, unknown> = {}) {
	const env = { DATA: { get: async (key: string) => values[key] ?? null } };
	return (await priceHistoryTool.handler(args, {
		env: env as unknown as PlatformEnv,
		userId: null
	})) as {
		range: string;
		summary: Record<string, unknown>;
		notes: string[];
		series: Record<string, unknown>[];
	};
}

describe('price_history', () => {
	beforeEach(() => resetDataCache());

	it('summarises in the price basis of search_auctions: net, with IPv4', async () => {
		const result = await run(
			{
				[HISTORY_KEY]: history(60, (age) => [
					listing({ price: age === 5 ? 30 : age < 30 ? 40 : 50 })
				]),
				[SNAPSHOT_KEY]: snapshot([listing({ price: 38 }), listing({ id: 2, cpu_vendor: 'Intel' })])
			},
			{ cpu_vendor: 'AMD' }
		);
		expect(result.summary).toEqual({
			current_lowest: 39.7,
			listed_now: 1,
			// 29 days at 41.70 and one at 31.70, after 30 at 51.70.
			usual_lowest: 46.7,
			current_vs_usual_percent: -15,
			lowest: { price: 31.7, last_seen: daysBefore(today, 5) },
			change_30d_percent: -19.3,
			days_listed: 60,
			days_recorded: 60
		});
		expect(result.notes).toEqual([]);
		expect(result.series).toHaveLength(60);
		expect(result.series.at(-1)).toEqual({ day: today, lowest: 41.7, servers: 1 });
	});

	it('says so when nothing matched, and leaves fixed-price servers out', async () => {
		const standard = listing({ server_type: 'standard' });
		const result = await run({
			[HISTORY_KEY]: history(10, () => [standard]),
			[SNAPSHOT_KEY]: snapshot([standard])
		});
		expect(result.summary).toMatchObject({
			current_lowest: null,
			listed_now: 0,
			usual_lowest: null,
			lowest: null,
			days_listed: 0,
			days_recorded: 10
		});
		expect(result.series).toEqual([]);
		expect(result.notes[0]).toContain('No matching server');
	});

	it('names no usual price on too few days', async () => {
		const result = await run({
			[HISTORY_KEY]: history(20, (age) => (age < 6 ? [listing()] : [])),
			[SNAPSHOT_KEY]: snapshot([listing()])
		});
		expect(result.summary).toMatchObject({ usual_lowest: null, change_30d_percent: null });
		expect(result.notes[0]).toContain('only 6 days');
	});

	it('does not pass an old snapshot off as the current price', async () => {
		const old = snapshot([listing()], Date.now() - 6 * 3_600_000);
		const result = await run({
			[HISTORY_KEY]: history(10, () => [listing()]),
			[SNAPSHOT_KEY]: old
		});
		expect(result.summary).toMatchObject({ current_lowest: null, listed_now: null });
		expect(result.notes[0]).toContain('current price is unknown');
	});

	it('says when the range fell back and when days are estimates', async () => {
		const result = await run(
			{
				[HISTORY_KEY]: history(10, () => [listing()], { reconstructed: true }),
				[SNAPSHOT_KEY]: snapshot([listing()])
			},
			{ range: '1y' }
		);
		expect(result.range).toBe('90d');
		expect(result.notes[0]).toContain("'1y' is not available");
		expect(result.notes[1]).toContain('10 of the recorded days');
	});

	it('refuses parameters it would otherwise ignore, and bad values', async () => {
		const values = { [HISTORY_KEY]: history(10, () => [listing()]) };
		await expect(run(values, { cpu: 'epyc' })).rejects.toThrow('does not support: cpu');
		await expect(run(values, { range: '5y' })).rejects.toThrow('range must be');
		await expect(run(values, { min_cpu_cores: 'x' })).rejects.toThrow('wrong type');
	});

	it('fails rather than showing an empty history when there is none', async () => {
		await expect(run({})).rejects.toThrow('not available');
	});
});
