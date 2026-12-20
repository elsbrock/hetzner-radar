/**
 * Regenerates packages/core/data/cpu-specs.json from Geekbench data.
 *
 *   node scripts/update-cpu-specs.ts [--check] [--names-from <url|file>] [--geekbench <url|file>]
 *
 * The CPU names to match are core's hetzner-cpus.json, the table's own keys,
 * and with --names-from every CPU in a history dataset (/data/history.json).
 * Entries are per socket: core scales them for "2x" listings at lookup.
 * --check exits 1 when a name matches nothing (add it to MANUAL_OVERRIDES).
 * A new CPU also needs its launch quarter in core's cpu-launches.json, by hand.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

interface Spec {
	cores: number;
	threads: number;
	score: number | null;
	multicore_score: number | null;
	family: string;
}

const GEEKBENCH_URL =
	'https://raw.githubusercontent.com/r59q/geekbench-cpu-specs/refs/heads/master/cpu-list.v1.json';
const SPECS_FILE = fileURLToPath(new URL('../packages/core/data/cpu-specs.json', import.meta.url));
const NAMES_FILE = fileURLToPath(
	new URL('../packages/core/data/hetzner-cpus.json', import.meta.url)
);

/**
 * CPUs Geekbench's table lacks, from published Geekbench 6 results. The 7502 is
 * the 7502P for two sockets, so it has that one's scores; the others are typical
 * of single runs. A null score has no published result yet; cores are Intel's.
 */
const MANUAL_OVERRIDES: Record<string, Spec> = {
	'AMD EPYC 7502': { cores: 32, threads: 64, score: 1168, multicore_score: 10375, family: 'Zen 2' },
	'AMD Ryzen 7 PRO 8700GE': {
		cores: 8,
		threads: 16,
		score: 2700,
		multicore_score: 12500,
		family: 'Zen 4'
	},
	'Intel Xeon Gold 5412U': {
		cores: 24,
		threads: 48,
		score: 2200,
		multicore_score: 15000,
		family: 'Sapphire Rapids'
	},
	'Intel Core Ultra 7 265': {
		cores: 20,
		threads: 20,
		score: 2900,
		multicore_score: 17000,
		family: 'Arrow Lake'
	},
	'Intel Xeon Gold 6731P': {
		cores: 32,
		threads: 64,
		score: null,
		multicore_score: null,
		family: 'Granite Rapids'
	},
	'Intel Xeon 6741P': {
		cores: 48,
		threads: 96,
		score: null,
		multicore_score: null,
		family: 'Granite Rapids'
	},
	'Intel Xeon Gold 6787P': {
		cores: 86,
		threads: 172,
		score: null,
		multicore_score: null,
		family: 'Granite Rapids'
	}
};

/** Families for Geekbench entries that have none. */
const FAMILY_OVERRIDES: Record<string, string> = {
	'AMD EPYC 7502P': 'Zen 2',
	'AMD EPYC 9454P': 'Zen 4'
};

/** Same as core's normalizeCpuName: the table's key for a raw Hetzner name. */
function normalize(name: string): string {
	return name
		.replace(/^\d+x\s+/, '')
		.replace(/[®™]/g, '')
		.replace(/Prozessor\s/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

/** "E3-1270V3" is "E3-1270 v3" in Geekbench. */
const versionSpaced = (name: string) => name.replace(/([A-Za-z0-9])-(\d+)[Vv](\d)/g, '$1-$2 v$3');

async function readJson(source: string): Promise<unknown> {
	if (/^https?:\/\//.test(source)) {
		const res = await fetch(source, { signal: AbortSignal.timeout(30_000) });
		if (!res.ok) throw new Error(`${source}: HTTP ${res.status}`);
		return res.json();
	}
	return JSON.parse(await readFile(source, 'utf8'));
}

function option(flag: string): string | undefined {
	const i = process.argv.indexOf(flag);
	return i === -1 ? undefined : process.argv[i + 1];
}

const check = process.argv.includes('--check');
const geekbench = (await readJson(option('--geekbench') ?? GEEKBENCH_URL)) as Record<
	string,
	Partial<Spec>
>;
const byLower = new Map(Object.keys(geekbench).map((k) => [k.toLowerCase(), k]));
const lookup = (name: string) => {
	for (const candidate of [name, versionSpaced(name)]) {
		const key = geekbench[candidate] ? candidate : byLower.get(candidate.toLowerCase());
		if (key) return geekbench[key];
	}
	return undefined;
};

const existing = (await readJson(SPECS_FILE)) as Record<string, Spec>;
const names = new Set<string>([
	...Object.keys(MANUAL_OVERRIDES),
	...((await readJson(NAMES_FILE)) as string[]).map(normalize),
	...Object.keys(existing)
]);
const namesFrom = option('--names-from');
if (namesFrom) {
	const history = (await readJson(namesFrom)) as { listings?: { cpu: string }[] };
	for (const listing of history.listings ?? []) names.add(normalize(listing.cpu));
}

const specs: Record<string, Spec> = {};
const unmatched: string[] = [];
for (const name of [...names].sort()) {
	const manual = MANUAL_OVERRIDES[name];
	const found = manual ?? lookup(name);
	if (!found?.cores || !found.threads || (!manual && !(found.score && found.multicore_score))) {
		unmatched.push(name);
		continue;
	}
	specs[name] = {
		cores: found.cores,
		threads: found.threads,
		score: found.score ?? null,
		multicore_score: found.multicore_score ?? null,
		family: found.family || FAMILY_OVERRIDES[name] || ''
	};
}

console.log(`matched ${Object.keys(specs).length} CPUs`);
if (unmatched.length) {
	console.log(`unmatched (add to MANUAL_OVERRIDES):\n  ${unmatched.join('\n  ')}`);
	if (check) process.exit(1);
}

// Unmatched names keep their previous entry rather than disappearing.
for (const name of unmatched) if (existing[name]) specs[name] = existing[name];
// Code-point order, as the existing file (and Python's sorted) has it.
const sorted = Object.fromEntries(
	Object.entries(specs).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
);
await writeFile(SPECS_FILE, JSON.stringify(sorted, null, 2) + '\n');
console.log(`wrote ${Object.keys(sorted).length} entries to packages/core/data/cpu-specs.json`);
