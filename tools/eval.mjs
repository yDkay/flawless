#!/usr/bin/env node
// Run the eval suite on the plugin: `claude plugin eval` with every argument passed through.
//
//   node tools/eval.mjs [claude plugin eval options]      e.g. --case 'lite-test/*' --trust-plugin
//
// The eval cases live in evals/ at the repo root, outside the plugin folder, so that people who install the
// plugin do not download them and the plugin folder stays under the plugin directory's 512 files.
// `claude plugin eval` reads cases only from inside the plugin folder it is given, so this script copies
// the plugin folder and evals/ (without evals/results/) into one folder of its own under the temp
// folder, and runs the eval there. A copy, not a link: what the eval loads is what would ship.
//
// Unless the arguments name --output-dir, the results go to evals/results/ in the repo, as they did when
// the plugin folder was the repo root. Exit code: the eval's own.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN } from './manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

// One fixed folder, so the eval's trust question is asked once for it, not on every run.
const view = path.join(os.tmpdir(), 'flawless-eval-view', path.basename(PLUGIN));
rmSync(path.dirname(view), { recursive: true, force: true });
mkdirSync(view, { recursive: true });
cpSync(path.join(root, PLUGIN), view, { recursive: true });
const evals = path.join(root, 'evals');
if (existsSync(evals)) {
  cpSync(evals, path.join(view, 'evals'), {
    recursive: true,
    filter: (src) => path.relative(evals, src).split(path.sep)[0] !== 'results',
  });
}

const out = args.includes('--output-dir') || args.some((a) => a.startsWith('--output-dir=')) ? [] : ['--output-dir', path.join(evals, 'results')];
const r = spawnSync('claude', ['plugin', 'eval', view, ...out, ...args], { stdio: 'inherit' });
if (r.error) {
  console.error(`eval: could not run claude: ${r.error.message}`);
  process.exit(1);
}
process.exit(r.status ?? 1);
