/**
 * One-off backfill of the day archive from the v1 site's exports.
 *
 *   npm run backfill -- --daily sb.ndjson --d1 v1-d1.sql [--reconstruct] [--dry-run]
 *
 * Reads the exports, prints a report, writes day files to --out and, with
 * --upload, puts them in the ARCHIVE bucket. Run from the repository root
 * (npm run does). `--help` lists every flag. Pure logic: scripts/backfill/v1.ts.
 */
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs, promisify } from 'node:util';
import { dayFileKey, type DayFile, utcDay } from '../packages/core/src/history';
import type { Listing } from '../packages/core/src/listing';
import {
	type Comparison,
	compare,
	cpuNamesOf,
	cpuStats,
	exactDays,
	mapRows,
	median,
	mergeDays,
	reconstructDays,
	singleRowShare,
	type V1Mapped,
	type V1Row
} from './backfill/v1';

const execFileAsync = promisify(execFile);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Reconstruction runs over every day in the D1 dump, so it can be compared with the exact days. */
const NO_LIMIT = '9999-12-31';

const options = {
	daily: { type: 'string' },
	d1: { type: 'string' },
	'names-from': { type: 'string' },
	'export-day': { type: 'string' },
	until: { type: 'string' },
	reconstruct: { type: 'boolean' },
	'max-price-error': { type: 'string', default: '0.05' },
	force: { type: 'boolean' },
	out: { type: 'string', default: '.wrangler/backfill' },
	'dry-run': { type: 'boolean' },
	upload: { type: 'string' },
	bucket: { type: 'string' },
	help: { type: 'boolean' }
} as const;

const USAGE = `Usage: npm run backfill -- [flags]

  --daily <sb.ndjson>       exact daily export (duckdb COPY ... FORMAT json)
  --d1 <v1-d1.sql>          D1 dump of tables auctions and current_auctions
  --names-from <file>       snapshot or encoded history; its CPU names are preferred spellings
  --export-day YYYY-MM-DD   day the D1 dump was taken (default: day of its latest row)
  --until YYYY-MM-DD        write no day on or after this day
  --reconstruct             also write reconstructed days from D1 (needs --daily and --d1)
  --max-price-error 0.05    refuse --reconstruct when p90 price error exceeds this fraction
  --force                   write reconstructed days despite the error check
  --out <dir>               where day files go (default .wrangler/backfill)
  --dry-run                 report only; write and upload nothing
  --upload local|remote     put the written day files in the ARCHIVE bucket
  --bucket <name>           bucket (default: ARCHIVE's bucket_name in worker/wrangler.jsonc)
  --help

Inputs, exported once at cutover, from the repository root:
  sb.ndjson   duckdb sb.duckdb -c "COPY (SELECT * FROM server) TO 'sb.ndjson' (FORMAT json)"
  v1-d1.sql   npx wrangler d1 export DB --remote --table auctions --table current_auctions \\
                --output v1-d1.sql

A refused --reconstruct writes nothing. Without --reconstruct, only the exact days are written.
--upload local puts files in the development archive (.wrangler/state), remote in production.

Exit codes: 0 ok, 1 refused or failed, 2 bad arguments.`;

function parseFlags() {
	return parseArgs({ options, allowPositionals: false }).values;
}

type Args = ReturnType<typeof parseFlags>;

function checkArgs(args: Args): string | null {
	if (!args.daily && !args.d1) return 'give --daily, --d1 or both';
	if (args.reconstruct && !(args.daily && args.d1))
		return '--reconstruct needs both --daily and --d1';
	for (const flag of ['export-day', 'until'] as const) {
		const value = args[flag];
		if (value !== undefined && !DAY.test(value)) return `--${flag} must be YYYY-MM-DD`;
	}
	const max = Number(args['max-price-error']);
	if (!Number.isFinite(max) || max < 0) return '--max-price-error must be a number of 0 or more';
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

function printComparison(c: Comparison | null) {
	if (!c?.summary)
		return console.log('comparison: no day is in both the exact and the reconstructed days');
	const s = c.summary;
	console.log(`comparison over ${s.days} shared days (first and last exact day left out):`);
	console.log(`  count ratio (reconstructed / exact) median ${s.count_ratio_median.toFixed(3)}`);
	console.log(`  |min price error| median ${pct(s.min_error_median)}, p90 ${pct(s.min_error_p90)}`);
	console.log(
		`  |median price error| median ${pct(s.median_error_median)}, p90 ${pct(s.median_error_p90)}`
	);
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
function gate(c: Comparison | null, max: number): string | null {
	if (!c?.summary)
		return 'no day is in both the exact and the reconstructed days, so nothing to check';
	const s = c.summary;
	if (s.min_error_p90 > max)
		return `p90 min price error ${pct(s.min_error_p90)} exceeds ${pct(max)}`;
	if (s.median_error_p90 > max)
		return `p90 median price error ${pct(s.median_error_p90)} exceeds ${pct(max)}`;
	return null;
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

	let exact: DayFile[] = [];
	if (args.daily) {
		const rows = parseNdjson(await readFile(args.daily, 'utf8'), args.daily);
		const { mapped, skipped } = mapRows(rows, names);
		printInput('daily', rows.length, skipped, mapped);
		for (const m of mapped) allMapped.push(m); // a spread overflows the stack at D1 sizes
		exact = exactDays(
			mapped.map((m) => m.listing),
			now
		);
		printExactDays(exact);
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

	// Days from the D1 dump, all of them: the shared days check the method against exact data.
	const rebuilt =
		args.daily && args.d1 ? reconstructDays(changes, live, exportDay!, NO_LIMIT, now) : [];
	if (args.daily && args.d1) {
		const comparison = compare(exact, rebuilt);
		console.log();
		printComparison(comparison);
		if (args.reconstruct) {
			const verdict = gate(comparison, Number(args['max-price-error']));
			if (verdict && !args.force) {
				console.error(
					`\nrefusing to write reconstructed days: ${verdict} (--force writes them anyway)`
				);
				return 1;
			}
			if (verdict) console.warn(`\n--force: writing reconstructed days despite: ${verdict}`);
		}
	}

	const firstExact = exact[0]?.day ?? NO_LIMIT;
	const reconstructed = args.reconstruct ? rebuilt.filter((f) => f.day < firstExact) : [];
	// Days in both sources keep every server either saw (see mergeDays).
	const known = args.reconstruct ? mergeDays(exact, rebuilt, now) : exact;
	const toWrite = [...known, ...reconstructed]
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
