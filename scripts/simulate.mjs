// Opt-in synthetic playtest runner: `npm run simulate -- [options]`.
// Loads src/simulation/experiment.ts through Vite's module runner (no extra
// dependencies), passes the raw public/config/*.json texts and writes the
// deterministic outputs to sim-results/ (git-ignored). Volatile metadata
// (runtime, Node version, time) goes to meta.json only.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const outIdx = argv.indexOf('--out');
const outDir = resolve(root, outIdx >= 0 ? argv[outIdx + 1] : 'sim-results');

const texts = {};
const cfgDir = join(root, 'public/config');
for (const f of readdirSync(cfgDir)) if (f.endsWith('.json')) texts[f.slice(0, -5)] = readFileSync(join(cfgDir, f), 'utf8');

const { module } = await runnerImport(join(root, 'src/simulation/experiment.ts'), { configFile: false, logLevel: 'error' });
const started = performance.now();
let result;
try {
  result = module.main(argv, texts);
} catch (e) {
  console.error(`simulate: ${e.message}`);
  process.exit(1);
}
const runtimeMs = Math.round(performance.now() - started);
mkdirSync(outDir, { recursive: true });
const hashes = {};
for (const [name, body] of Object.entries(result.files)) {
  writeFileSync(join(outDir, name), body);
  hashes[name] = createHash('sha256').update(body).digest('hex');
}
const meta = { generatedAt: new Date().toISOString(), node: process.version, platform: `${process.platform}-${process.arch}`, runtimeMs, argv, sha256: hashes };
writeFileSync(join(outDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
console.log(result.text);
console.log(`\nruntime ${runtimeMs} ms → ${outDir}`);
for (const [n, h] of Object.entries(hashes)) console.log(`sha256 ${n} ${h}`);
