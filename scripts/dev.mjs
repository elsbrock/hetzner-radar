#!/usr/bin/env node
/**
 * `npm run dev`: the whole stack locally, with no accounts or secrets.
 *
 *  1. Applies the D1 migrations to the local database.
 *  2. Starts the engine (worker/) in development mode. It never calls Hetzner
 *     there: the feeds come from fixtures, and cloud availability is simulated.
 *  3. On first run, imports once and seeds 400 days of history.
 *  4. Starts the app. Sign-in codes are printed to this terminal.
 *
 * App and engine share one state directory (.wrangler/state), so they see the
 * same D1, KV and R2. An engine that is already running is reused.
 *
 * Environment: PORT (app, default 5173), ENGINE_PORT (default 8787). Arguments
 * after `--` go to Vite: `npm run dev -- --host 0.0.0.0`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { newVapidKeys } from './vapid-keys.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appPort = process.env.PORT ?? '5173';
const enginePort = process.env.ENGINE_PORT ?? '8787';
const engineUrl = `http://127.0.0.1:${enginePort}`;
const state = join(root, '.wrangler', 'state');
const children = [];

const say = (message) => console.log(`\x1b[2m[dev]\x1b[0m ${message}`);

function stop(code = 0) {
	for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
	process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

/** Prefixes each line of a child's output, so engine and app logs stay apart. */
function prefixed(stream, label) {
	let rest = '';
	stream.on('data', (chunk) => {
		const lines = (rest + chunk).split('\n');
		rest = lines.pop();
		for (const line of lines) console.log(`\x1b[36m[${label}]\x1b[0m ${line}`);
	});
}

/** A key pair of this checkout's own for browser notifications, made on first use. */
function pushKeys() {
	const file = join(state, 'vapid.json');
	if (!existsSync(file)) {
		mkdirSync(state, { recursive: true });
		writeFileSync(file, JSON.stringify(newVapidKeys()));
	}
	return JSON.parse(readFileSync(file, 'utf8'));
}

async function engineState() {
	try {
		const res = await fetch(`${engineUrl}/dev/state`, { signal: AbortSignal.timeout(2000) });
		return res.ok ? await res.json() : null;
	} catch {
		return null;
	}
}

say('applying D1 migrations to the local database');
const migrate = spawnSync(
	'npx',
	['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state],
	{
		cwd: root,
		stdio: ['ignore', 'pipe', 'inherit'],
		env: { ...process.env, CI: '1' },
		encoding: 'utf8'
	}
);
if (migrate.status !== 0) {
	console.error(migrate.stdout);
	console.error(
		'[dev] the migrations failed. A local database from an older checkout can be reset by deleting .wrangler/state.'
	);
	stop(1);
}

let current = await engineState();
if (current) {
	say(`reusing the engine already running on :${enginePort}`);
} else {
	say(`starting the engine on :${enginePort}`);
	const push = pushKeys();
	const engine = spawn(
		'npx',
		[
			'wrangler',
			'dev',
			// Named outright: after an app build, Wrangler would otherwise find the
			// app's build redirect (.wrangler/deploy/config.json) one level up and refuse to start.
			'--config',
			'wrangler.jsonc',
			'--var',
			'ENVIRONMENT:development',
			'--var',
			`VAPID_PUBLIC_KEY:${push.publicKey}`,
			'--var',
			`VAPID_PRIVATE_KEY:${push.privateKey}`,
			'--persist-to',
			state,
			'--port',
			enginePort,
			'--ip',
			'127.0.0.1'
		],
		{ cwd: join(root, 'worker'), stdio: ['ignore', 'pipe', 'pipe'] }
	);
	children.push(engine);
	prefixed(engine.stdout, 'engine');
	prefixed(engine.stderr, 'engine');
	engine.on('exit', (code) => {
		say(`the engine exited (${code}); stopping`);
		stop(code ?? 1);
	});

	const deadline = Date.now() + 90_000;
	while (!(current = await engineState())) {
		if (Date.now() > deadline) {
			console.error('[dev] the engine did not come up within 90 s');
			stop(1);
		}
		await new Promise((r) => setTimeout(r, 500));
	}
}

if (!current.snapshot) {
	say('first run: importing the fixture feeds');
	await fetch(`${engineUrl}/dev/import`, { method: 'POST' });
}
if (!current.allHistory || current.allHistory.days < 365) {
	say('first run: seeding 400 days of history (takes a few seconds)');
	await fetch(`${engineUrl}/dev/seed?days=400`, { method: 'POST' });
}

say(`starting the app on http://localhost:${appPort}`);
// Anything after `npm run dev --` goes to Vite, e.g. `-- --host 0.0.0.0`.
const app = spawn(
	'npx',
	['vite', 'dev', '--port', appPort, '--strictPort', ...process.argv.slice(2)],
	{
		cwd: root,
		stdio: 'inherit'
	}
);
children.push(app);
app.on('exit', (code) => stop(code ?? 0));
