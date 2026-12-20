/**
 * One-off backfill of the day archive from the v1 site's exports.
 *
 *   npm run backfill -- --daily sb.ndjson --d1 v1-d1.sql [--feeds dir] [--reconstruct] [--dry-run]
 *
 * Reads the exports, prints a report, writes day files to --out and, with
 * --upload, puts them in the ARCHIVE bucket. Run from the repository root
 * (npm run does). `--help` lists every flag. Pure logic: scripts/backfill/v1.ts (reading the
 * exports) and scripts/backfill/presence.ts (which days a listing was there).
 */
import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs, promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import {
	dayFileKey,
	daysBefore,
	type DayFile,
	foldIntoDay,
	utcDay
} from '../packages/core/src/history';
import type { Listing } from '../packages/core/src/listing';
import { partsOf, rebuildDays, type RebuildInput, withChanges } from './backfill/presence';
import {
	compare,
	type ComparisonSummary,
	cpuNamesOf,
	cpuStats,
	exactDays,
	feedRow,
	feedTime,
	mapRows,
	median,
	singleRowShare,
	type V1Mapped,
	type V1Row
} from './backfill/v1';

const execFileAsync = promisify(execFile);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NO_LIMIT = '9999-12-31';

const options = {
	daily: { type: 'string', multiple: true },
	feeds: { type: 'string' },
	d1: { type: 'string' },
	'names-from': { type: 'string' },
	'export-day': { type: 'string' },
	until: { type: 'string' },
	reconstruct: { type: 'boolean' },
	'max-error': { type: 'string', default: '0.05' },
	force: { type: 'boolean' },
	out: { type: 'string', default: '.wrangler/backfill' },
	'dry-run': { type: 'boolean' },
	upload: { type: 'string' },
	bucket: { type: 'string' },
	help: { type: 'boolean' }
} as const;

const USAGE = `Usage: npm run backfill -- [flags]

  --daily <sb.ndjson>       exact daily export (duckdb COPY ... FORMAT json); repeat for several.
                            Every row counts as seen that day: leave out days restored from D1
  --feeds <dir>             archived auction feeds, YYYYMMDD/sb-HHMMSS.json.gz
  --d1 <v1-d1.sql>          D1 dump of tables auctions and current_auctions
  --names-from <file>       snapshot or encoded history; its CPU names are preferred spellings
  --export-day YYYY-MM-DD   day the D1 dump was taken (default: day of its latest row)
  --until YYYY-MM-DD        write no day on or after this day
  --reconstruct             also write the days no export covers, rebuilt from D1 (needs --d1 and
                            --daily or --feeds)
  --max-error 0.05          refuse --reconstruct when the median error of the daily count, lowest or
                            median price exceeds this fraction in any weeks of exact days hidden from it
  --force                   write reconstructed days despite the error check
  --out <dir>               where day files go (default .wrangler/backfill)
  --dry-run                 report only; write and upload nothing
  --upload local|remote     put the written day files in the ARCHIVE bucket
  --bucket <name>           bucket (default: ARCHIVE's bucket_name in worker/wrangler.jsonc)
  --help

Inputs, exported from v1 at cutover, from the repository root:
  sb.ndjson   duckdb sb.duckdb -c "COPY (SELECT * FROM server) TO 'sb.ndjson' (FORMAT json)"
  v1-d1.sql   npx wrangler d1 export DB --remote --table auctions --table current_auctions \\
                --output v1-d1.sql

A source's first and last day may be partial, so they are rebuilt, with what was seen on them.
A refused --reconstruct writes nothing. Without --reconstruct, only the exact days are written.
--upload local puts files in the development archive (.wrangler/state), remote in production.

Exit codes: 0 ok, 1 refused or failed, 2 bad arguments.`;

function parseFlags() {
	return parseArgs({ options, allowPositionals: false }).values;
}

type Args = ReturnType<typeof parseFlags>;

function checkArgs(args: Args): string | null {
	if (!args.daily && !args.feeds && !args.d1) return 'give --daily, --feeds or --d1';
	if (args.reconstruct && !((args.daily || args.feeds) && args.d1))
		return '--reconstruct needs --d1, and --daily or --feeds';
	for (const flag of ['export-day', 'until'] as const) {
		const value = args[flag];
		if (value !== undefined && !DAY.test(value)) return `--${flag} must be YYYY-MM-DD`;
	}
	const max = Number(args['max-error']);
	if (!Number.isFinite(max) || max < 0) return '--max-error must be a number of 0 or more';
	if (args.upload !== undefined && args.upload !== 'local' && args.upload !== 'remote')
		return '--upload must be local or remote';
	return null;
}

function parseNdjson(text: string, path: string): V1Row[] {
	const lines = text.split('\n').filter((line) => line.trim() !== '');
	return lines.map((line, i) => {
		try {
			return JSON.parse(line) as V1Row;
		} catch {
			throw new Error(`${path}: line ${i + 1} is not JSON`);
		}
	});
}

/**
 * The ARCHIVE binding's bucket and jurisdiction, from the JSONC config (no parser: the object is
 * plain). A bucket in a jurisdiction is only found remotely when the jurisdiction is named.
 */
async function archiveBucket(): Promise<{ bucket?: string; jurisdiction?: string }> {
	const config = await readFile(resolve('worker/wrangler.jsonc'), 'utf8');
	const binding = config.match(/\{[^{}]*"binding":\s*"ARCHIVE"[^{}]*\}/)?.[0];
	return {
		bucket: binding?.match(/"bucket_name":\s*"([^"]+)"/)?.[1],
		jurisdiction: binding?.match(/"jurisdiction":\s*"([^"]+)"/)?.[1]
	};
}

function pct(fraction: number): string {
	return `${(fraction * 100).toFixed(2)}%`;
}

function printInput(
	name: string,
	rows: number,
	skipped: Record<string, number>,
	mapped: V1Mapped[]
) {
	const skippedTotal = Object.values(skipped).reduce((a, b) => a + b, 0);
	console.log(`\n${name}: ${rows} rows read, ${mapped.length} mapped, ${skippedTotal} skipped`);
	for (const [reason, n] of Object.entries(skipped).sort(([, a], [, b]) => b - a))
		console.log(`  skipped ${n} (${reason})`);
	console.log(
		`  ram_size given in MB and divided by 1024: ${mapped.filter((m) => m.ram_converted).length}`
	);
}

function printExactDays(days: DayFile[]) {
	if (days.length === 0) return console.log('exact days: none');
	const counts = days.map((d) => d.listings.length).sort((a, b) => a - b);
	const middle = median(counts);
	console.log(
		`exact days: ${days.length} (${days[0].day} .. ${days.at(-1)?.day}), listings per day min ${counts[0]} / median ${middle} / max ${counts.at(-1)}`
	);
}

function printD1(changes: Listing[], live: Set<number>, exportDay: string) {
	const rowIds = new Set(changes.map((c) => c.id));
	const share = singleRowShare(changes);
	const seen = changes.map((c) => c.seen).sort();
	console.log(
		`d1: ${changes.length} rows, ${share.ids} listings, first seen ${seen[0]}, last seen ${seen.at(-1)}; export day ${exportDay}`
	);
	console.log(
		`  live at export: ${live.size} (${[...live].filter((id) => rowIds.has(id)).length} with a row); listings with exactly one row: ${share.single} (${pct(share.share)})`
	);
}

/** Runs of exact days without a gap of a week. */
function periodsOf(days: DayFile[]): DayFile[][] {
	const periods: DayFile[][] = [];
	for (const file of days) {
		const last = periods.at(-1)?.at(-1);
		if (last && last.day >= daysBefore(file.day, 7)) periods.at(-1)!.push(file);
		else periods.push([file]);
	}
	return periods;
}

const GROUPS: [string, (l: Listing) => boolean][] = [
	['all', () => true],
	['Germany', (l) => l.location === 'Germany'],
	['Finland', (l) => l.location === 'Finland'],
	['Intel', (l) => l.cpu_vendor === 'Intel'],
	['AMD', (l) => l.cpu_vendor === 'AMD']
];

/**
 * Hides about four weeks of exact days at a time, rebuilds them from the price changes and the
 * other exact days, and compares. Days on which v1 wrote nothing cannot be rebuilt and are left out.
 */
function check(input: RebuildInput): { period: string; summary: ComparisonSummary }[] {
	const written = new Set(input.changes.map((l) => utcDay(l.seen)));
	const fits: { period: string; summary: ComparisonSummary }[] = [];
	for (const hidden of periodsOf(input.observed).flatMap(partsOf)) {
		const others = input.observed.filter((f) => !hidden.includes(f));
		if (others.length === 0) continue;
		const name = `${hidden[0].day} .. ${hidden.at(-1)!.day}`;
		console.log(`\ncheck on ${name}, hidden (median / p90 of the daily error):`);
		const exact = hidden.filter((f) => written.has(f.day));
		const rebuilt = rebuildDays({ ...input, observed: others, glimpsed: [] });
		const cells = GROUPS.map(([label, include]) => {
			const only = (days: DayFile[]) =>
				days.map((f) => ({ ...f, listings: f.listings.filter(include) }));
			const { summary } = compare(only(exact), only(rebuilt));
			if (!summary) return `${label} –`;
			if (label === 'all') {
				fits.push({ period: name, summary });
				console.log(
					`  lowest price ${pct(summary.min_error_median)} / ${pct(summary.min_error_p90)}, median price ${pct(summary.median_error_median)} / ${pct(summary.median_error_p90)}`
				);
			}
			return `${label} x${summary.count_ratio_median.toFixed(2)} ${pct(summary.count_error_median)} / ${pct(summary.count_error_p90)}`;
		});
		console.log(`  count: ${cells.join(', ')}`);
	}
	return fits;
}

function printCpu(mapped: V1Mapped[]) {
	const stats = cpuStats(mapped);
	console.log(`\nCPU names without a spec (top 20, listings):`);
	for (const { cpu, listings } of stats.withoutSpec.slice(0, 20))
		console.log(`  ${listings}  ${cpu}`);
	console.log(`CPU names canonicalised (top 20, listings):`);
	for (const { from, to, listings } of stats.canonicalised.slice(0, 20))
		console.log(`  ${listings}  ${from} -> ${to}`);
}

/** Why the reconstructed days may not be written, or null when they may. */
function gate(fits: ReturnType<typeof check>, max: number): string | null {
	if (fits.length === 0) return 'no exact day to check against';
	for (const { period, summary } of fits) {
		const errors = {
			count: summary.count_error_median,
			'lowest price': summary.min_error_median,
			'median price': summary.median_error_median
		};
		for (const [what, error] of Object.entries(errors))
			if (error > max) return `median ${what} error ${pct(error)} on ${period} exceeds ${pct(max)}`;
	}
	return null;
}

/** The archived feeds as exact days, one day read at a time: together they hold millions of rows. */
async function feedDays(
	dir: string,
	names: ReadonlySet<string>,
	updatedAt: string,
	onMapped: (mapped: V1Mapped[]) => void
): Promise<DayFile[]> {
	const days: DayFile[] = [];
	let feeds = 0;
	const unreadable: string[] = [];
	const skipped: Record<string, number> = {};
	for (const name of (await readdir(dir)).filter((n) => /^\d{8}$/.test(n)).sort()) {
		let file: DayFile | null = null;
		for (const feed of (await readdir(join(dir, name))).sort()) {
			const path = join(dir, name, feed);
			const seen = feedTime(path);
			if (!seen) continue;
			let raw: Record<string, unknown>[];
			try {
				const body = JSON.parse(gunzipSync(await readFile(path)).toString('utf8'));
				raw = Array.isArray(body) ? body : body.server;
			} catch {
				unreadable.push(`${name}/${feed}`);
				continue;
			}
			feeds++;
			const result = mapRows(
				raw.map((r) => feedRow(r, seen)),
				names
			);
			for (const [why, n] of Object.entries(result.skipped)) skipped[why] = (skipped[why] ?? 0) + n;
			file = foldIntoDay(
				file,
				utcDay(seen),
				result.mapped.map((m) => m.listing),
				updatedAt
			);
			if (feed.startsWith('sb-12')) onMapped(result.mapped);
		}
		if (file) days.push(file);
	}
	console.log(`\nfeeds: ${feeds} read, ${unreadable.length} unreadable ${unreadable.join(' ')}`);
	for (const [why, n] of Object.entries(skipped)) console.log(`  skipped ${n} (${why})`);
	return days;
}

async function upload(
	mode: 'local' | 'remote',
	bucket: string,
	jurisdiction: string | undefined,
	files: { day: string; path: string }[]
): Promise<number> {
	const where = jurisdiction ? `${bucket} (${jurisdiction})` : bucket;
	if (mode === 'remote') {
		console.log(
			`About to upload ${files.length} day files to bucket "${where}" (remote, production).`
		);
		const rl = createInterface({ input: process.stdin, output: process.stdout });
		const answer = await rl.question('Type "yes" to continue: ');
		rl.close();
		if (answer.trim() !== 'yes') {
			console.log('aborted');
			return 1;
		}
	}
	// Local storage knows buckets by name only.
	const flags =
		mode === 'remote'
			? ['--remote', ...(jurisdiction ? ['--jurisdiction', jurisdiction] : [])]
			: ['--local', '--persist-to', resolve('.wrangler/state')];
	for (const [i, file] of files.entries()) {
		const target = `${bucket}/${dayFileKey(file.day)}`;
		console.log(`[${i + 1}/${files.length}] ${target}`);
		try {
			await execFileAsync(
				'npx',
				[
					'wrangler',
					'r2',
					'object',
					'put',
					target,
					'--file',
					file.path,
					'--content-type',
					'application/json',
					...flags
				],
				{ cwd: resolve('worker'), maxBuffer: 16 * 1024 * 1024 }
			);
		} catch (err) {
			console.error(`upload failed at ${target}:\n${(err as { stderr?: string }).stderr ?? err}`);
			return 1;
		}
	}
	console.log(`uploaded ${files.length} day files to ${where} (${mode})`);
	return 0;
}

async function main(): Promise<number> {
	let args: Args;
	try {
		args = parseFlags();
	} catch (err) {
		console.error(`${(err as Error).message}\n\n${USAGE}`);
		return 2;
	}
	if (args.help) {
		console.log(USAGE);
		return 0;
	}
	const problem = checkArgs(args);
	if (problem) {
		console.error(`${problem}\n\n${USAGE}`);
		return 2;
	}

	const now = new Date().toISOString();
	const names = new Set<string>(
		args['names-from'] ? cpuNamesOf(JSON.parse(await readFile(args['names-from'], 'utf8'))) : []
	);
	const allMapped: V1Mapped[] = [];

	// Each source's first and last day may be partial: what was seen on them is true, not complete.
	const exact: DayFile[] = [];
	const partial: DayFile[] = [];
	const addSource = (days: DayFile[]) => {
		printExactDays(days);
		exact.push(...days.slice(1, -1));
		partial.push(...days.filter((_, i) => i === 0 || i === days.length - 1));
	};
	for (const path of args.daily ?? []) {
		const rows = parseNdjson(await readFile(path, 'utf8'), path);
		const { mapped, skipped } = mapRows(rows, names);
		printInput(path, rows.length, skipped, mapped);
		for (const m of mapped) allMapped.push(m); // a spread overflows the stack at D1 sizes
		addSource(
			exactDays(
				mapped.map((m) => m.listing),
				now
			)
		);
	}
	if (args.feeds)
		addSource(await feedDays(args.feeds, names, now, (mapped) => allMapped.push(...mapped)));
	exact.sort((a, b) => a.day.localeCompare(b.day));
	const twice = exact.find((f, i) => f.day === exact[i - 1]?.day);
	if (twice) {
		console.error(`two sources cover ${twice.day}; export one of them without it`);
		return 1;
	}

	let changes: Listing[] = [];
	let live = new Set<number>();
	let exportDay = args['export-day'];
	if (args.d1) {
		const db = new DatabaseSync(':memory:');
		db.exec(await readFile(args.d1, 'utf8'));
		const rows = db.prepare('SELECT * FROM auctions').all() as V1Row[];
		live = new Set(
			(db.prepare('SELECT id FROM current_auctions').all() as { id: number }[]).map((r) =>
				Number(r.id)
			)
		);
		db.close();
		const { mapped, skipped } = mapRows(rows, names);
		printInput('d1', rows.length, skipped, mapped);
		for (const m of mapped) allMapped.push(m); // a spread overflows the stack at D1 sizes
		changes = mapped.map((m) => m.listing);
		if (!exportDay) {
			const latest = changes
				.map((c) => c.seen)
				.sort()
				.at(-1);
			if (!latest) {
				console.error('no usable D1 rows; pass --export-day');
				return 1;
			}
			exportDay = utcDay(latest);
		}
		printD1(changes, live, exportDay);
	}

	printCpu(allMapped);

	const known = withChanges(exact, changes, now);
	let rebuilt: DayFile[] = [];
	if (args.d1 && exact.length > 0) {
		const input: RebuildInput = {
			changes,
			observed: known,
			glimpsed: partial,
			liveIds: live,
			exportDay: exportDay!,
			before: args.until ?? NO_LIMIT,
			updatedAt: now
		};
		const fits = check(input);
		if (args.reconstruct) {
			const verdict = gate(fits, Number(args['max-error']));
			if (verdict && !args.force) {
				console.error(
					`\nrefusing to write reconstructed days: ${verdict} (--force writes them anyway)`
				);
				return 1;
			}
			if (verdict) console.warn(`\n--force: writing reconstructed days despite: ${verdict}`);
			rebuilt = rebuildDays(input);
		}
	}

	const toWrite = [...known, ...rebuilt]
		.filter((f) => !args.until || f.day < args.until)
		.sort((a, b) => a.day.localeCompare(b.day));
	const reconstructedOut = toWrite.filter((f) => f.reconstructed).length;
	console.log(
		`\nday files to write: ${toWrite.length} (exact ${toWrite.length - reconstructedOut}, reconstructed ${reconstructedOut})`
	);

	const out = resolve(args.out);
	const written = toWrite.map((file) => ({ day: file.day, path: join(out, dayFileKey(file.day)) }));
	if (args['dry-run']) {
		console.log(`dry run: nothing written${args.upload ? ' or uploaded' : ''}`);
		return 0;
	}
	for (const [i, file] of toWrite.entries()) {
		await mkdir(dirname(written[i].path), { recursive: true });
		await writeFile(written[i].path, JSON.stringify(file));
	}
	console.log(`wrote ${written.length} day files to ${out}`);

	if (args.upload === 'local' || args.upload === 'remote') {
		const archive = await archiveBucket();
		const bucket = args.bucket ?? archive.bucket;
		if (!bucket) throw new Error('no ARCHIVE bucket_name in worker/wrangler.jsonc; pass --bucket');
		return upload(args.upload, bucket, archive.jurisdiction, written);
	}
	return 0;
}

main().then(
	(code) => {
		process.exitCode = code;
	},
	(err: unknown) => {
		console.error(err instanceof Error ? err.message : err);
		process.exitCode = 1;
	}
);
