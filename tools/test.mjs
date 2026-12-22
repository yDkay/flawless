#!/usr/bin/env node
// Run the plugin's own checks in order, and print one line per check: its name, then pass, fail or
// skipped (with why), its seconds, and for the ship check the largest file's size. Exit 1 when any check
// failed, 2 on a usage error.
//
//   node tools/test.mjs                  the quick group
//   node tools/test.mjs --browser        the quick group, then the browser group
//   node tools/test.mjs --only <name>    one check, from either group
//   node tools/test.mjs --list           print the checks and run nothing
//
// Every check runs from the repo root, with QA_CONFIG, QA_GROUND_LOG (which would let a check write into a
// run's ground-check.log) and every GIT_ variable unset, and with TMPDIR and QA_HOME pointing into one
// temp folder that this command removes at the end, so no check loads a real project's config or leaves a
// file behind. The browser group gets a QA_HOME of its own that holds only a link named .runtime to the
// Playwright install in the real QA home ($QA_HOME, else ~/qa).
//
// The leak checks need the private word list ($QA_LEAK_WORDS, else ~/qa/.leak-words). Without it they fail,
// as leak-check.mjs does, except when the environment variable CI is set and not empty: then they print as
// skipped. This file only checks that the list exists and never opens it, and of a failed leak check it
// prints the file and line of each hit, never the rule or the text it matched (a file's own name is printed
// as it is, and the leak check flags a name that holds a listed word). Wherever claude is not on the PATH, the
// checks that run it print as skipped. A check that runs over 30 minutes is stopped and fails.
//
// The self-tests are listed by hand below. The self-test-list check keeps the lists true: a source script
// (under shared/scripts/, or a skill's own file the manifest does not generate) that holds --self-test or
// --selftest and is in no list fails it, and so does a listed file that is gone or no longer holds its flag.
import { spawnSync } from 'node:child_process';
import { accessSync, closeSync, constants, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN, generatedCopies } from './manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Self-tests that need no browser, run on the sources: the copies carry none (sync leaves
// out the marked blocks, and proves the rest of each copy equals its source).
const SELF_TESTS = [
  { file: 'shared/scripts/attribute.mjs', flag: '--self-test' },
  { file: 'shared/scripts/base-ref.sh', flag: '--self-test' },
  { file: 'shared/scripts/base-sha.mjs', flag: '--self-test' },
  { file: 'shared/scripts/nearer-base.mjs', flag: '--self-test' },
  { file: 'shared/scripts/bug-ticket.mjs', flag: '--self-test' },
  { file: 'shared/scripts/change-history.sh', flag: '--self-test' },
  { file: 'shared/scripts/copy-file.sh', flag: '--self-test' },
  { file: 'shared/scripts/diff-size.sh', flag: '--self-test' },
  { file: 'shared/scripts/fetch-media.mjs', flag: '--self-test' },
  { file: 'shared/scripts/new-folder.sh', flag: '--self-test' },
  { file: 'shared/scripts/prune-traces.sh', flag: '--self-test' },
  { file: 'shared/scripts/qa-wait.sh', flag: '--self-test' },
  { file: 'shared/scripts/kept-helpers.mjs', flag: '--self-test' },
  { file: 'shared/scripts/page-script.mjs', flag: '--self-test' },
  { file: 'shared/scripts/qa-config.mjs', flag: '--selftest' },
  // The replay command's copy step and refresh on broken copies, no browser (the browser group runs the rest).
  { file: 'shared/scripts/replay.mjs', flag: '--selftest', args: ['--selftest', 'kit'] },
  { file: 'shared/scripts/returns.sh', flag: '--self-test' },
  { file: 'shared/scripts/stage-ledger.sh', flag: '--self-test' },
  { file: 'shared/scripts/tree-id.mjs', flag: '--self-test' },
  { file: 'shared/scripts/what-matters.mjs', flag: '--self-test' },
  // The git commands the re-tests run and hand over, taken from their text and run on scratch repos.
  { file: 'tools/tests/retest-git.mjs', flag: '--self-test' },
  // One scope for the migrations a branch adds, in setup, config.md, the heavy audit and lite-test.
  { file: 'tools/tests/migrate-scope.mjs', flag: '--self-test' },
  // A helper Flawless took back, refused by the builder, the clip runner and refresh wherever a saved copy holds it.
  { file: 'tools/tests/retired-helpers.mjs', flag: '--self-test' },
  // pw-wrapper.sh is copied into a run folder as `pw`, where every argument is the CLI's: tested from outside.
  { file: 'tools/tests/pw-wrapper.test.sh', flag: '--self-test' },
  { file: 'shared/scripts/run-folder.mjs', flag: '--self-test' },
  // setup's survey: the values a script or a Procfile line sets inline never reach the session.
  { file: 'shared/scripts/explore.mjs', flag: '--self-test' },
];

// Self-tests that start a browser: only with --browser. The clip runner's replay form needs Playwright and
// Chromium, and no ffmpeg; <out> is a folder in the temp folder.
const BROWSER_SELF_TESTS = [
  { file: 'shared/scripts/clip-runner.mjs', flag: '--selftest', args: ['--selftest', '--replay', '--out=<out>'] },
  { file: 'shared/scripts/replay.mjs', flag: '--selftest', args: ['--selftest'] },
  // smoke and lite-test's ready scripts against a test app on 127.0.0.1: an error ready page fails.
  { file: 'tools/tests/smoke-status.mjs', flag: '--self-test', args: ['--self-test'] },
  // The notifications watcher setup ships: each text a notice shows is recorded, hidden text never.
  { file: 'tools/tests/watch-notices.mjs', flag: '--self-test', args: ['--self-test'] },
  // The clip runner's look at the ready page: a home route named session is the app up, the visitor's sign-in page a lost sign-in.
  { file: 'tools/tests/ready-probe.mjs', flag: '--self-test', args: ['--self-test'] },
  { file: 'shared/scripts/run-folder.mjs', flag: '--self-test', args: ['--self-test', '--browser'] },
  // The off-machine guard, the loader's and the CLI's, against a loopback stand-in for another host.
  { file: 'shared/scripts/local-guard.cjs', flag: '--self-test', args: ['--self-test'] },
];

// Files that name a self-test flag and have no self-test of their own.
const MENTIONS_ONLY = [
  'shared/scripts/clip-demo/bug-demo.mjs', // names the clip runner's --selftest bug
  'shared/scripts/clip-demo/pass-demo.mjs', // names the clip runner's --selftest pass
];

const FLAG = /--self-test|--selftest/;
const TIMEOUT_MS = 30 * 60 * 1000; // a hung check fails instead of holding the command forever
const rel = (f) => path.relative(root, f).split(path.sep).join('/');

// ---------------------------------------------------------------------------------------------------------
// The checks, in the order they run.

const node = (...args) => ({ cmd: process.execPath, args, show: `node ${args.join(' ')}` });

function selfTestCommand(t) {
  const args = t.args || [t.flag];
  return scriptCommand(t.file, args);
}

// A script run the way its first line says: Node for .mjs and .js (this same Node), else the interpreter
// its #! line names, so a #!/bin/sh script is tested under sh.
function scriptCommand(file, args) {
  if (/\.[cm]?js$/.test(file)) return { cmd: process.execPath, args: [file, ...args], show: `node ${file} ${args.join(' ')}` };
  // A shell script runs under the interpreter its first line names, so a #!/bin/sh script is tested as sh.
  const first = readFileSync(path.join(root, file), 'utf8').split('\n', 1)[0];
  let words = first.startsWith('#!') ? first.slice(2).trim().split(/\s+/) : ['sh'];
  if (path.basename(words[0]) === 'env') words = words.slice(1);
  return { cmd: words[0], args: [...words.slice(1), file, ...args], show: `${words.join(' ')} ${file} ${args.join(' ')}`.trim() };
}

const CHECKS = [
  { name: 'sync', group: 'quick', ...node('tools/sync.mjs', '--check') },
  // What ships: the copies parse without their cut blocks, export the same and hold no self-test, and no file nears 256 KiB.
  { name: 'ship', group: 'quick', note: /^largest file: .*$/m, ...node('--expose-internals', 'tools/ship-check.mjs') },
  { name: 'leak-all', group: 'quick', leak: true, ...node('tools/leak-check.mjs', '--all') },
  { name: 'leak-history', group: 'quick', leak: true, ...node('tools/leak-check.mjs', '--history') },
  { name: 'self-test-list', group: 'quick', show: 'the lists of self-tests in tools/test.mjs against the tree', fn: selfTestList },
  ...SELF_TESTS.map((t) => ({ name: `self-test:${path.basename(t.file)}`, group: 'quick', file: t.file, lazy: () => selfTestCommand(t), show: `${t.file} ${t.flag}` })),
  // state.sh has no self-test of its own: this calls it from outside.
  { name: 'state-test', group: 'quick', nodeEnv: true, file: 'tools/tests/state.test.sh', lazy: () => scriptCommand('tools/tests/state.test.sh', []) },
  { name: 'refs', group: 'quick', ...node('tools/check-refs.mjs') },
  { name: 'verdicts', group: 'quick', ...node('tools/verdict-check.mjs') },
  { name: 'routes', group: 'quick', ...node('tools/route-check.mjs') },
  { name: 'runtime-install', group: 'quick', show: "the Playwright install command in setup's SKILL.md and docs/TROUBLESHOOTING.md, its manifest seed run offline", fn: runtimeInstall },
  { name: 'validate', group: 'quick', claude: true, cmd: 'claude', args: ['plugin', 'validate', '--strict', '--profile', 'directory', PLUGIN], show: `claude plugin validate --strict --profile directory ${PLUGIN}` },
  { name: 'validate-marketplace', group: 'quick', claude: true, cmd: 'claude', args: ['plugin', 'validate', '--strict', '.claude-plugin/marketplace.json'], show: 'claude plugin validate --strict .claude-plugin/marketplace.json' },
  // Every eval case loads, at no cost: a --case filter that matches no case makes the eval load every case
  // file, print a line with a cross for each one that fails, and run none. It exits 1 even when all load, so
  // its words are read, and its outputs go to the temp folder, never to evals/results/. tools/eval.mjs gives the eval
  // a copy of the plugin folder with evals/ inside it, since the cases live outside the plugin folder.
  {
    name: 'evals-load', group: 'quick', claude: true, cmd: process.execPath,
    args: ['tools/eval.mjs', '--trust-plugin', '--no-scaffold', '--no-publish', '--case', 'zz-no-such-case-zz', '--output-dir', '<tmp>/eval-out', '--report', '<tmp>/eval-report.html'],
    show: 'node tools/eval.mjs --trust-plugin --no-scaffold --no-publish --case zz-no-such-case-zz (its outputs in the temp folder)',
    accept: (out) => (/No eval cases found matching --case/.test(out) && !/\u2717|failed to load/.test(out) ? null : 'a case file did not load, or the eval did not start'),
  },
  ...BROWSER_SELF_TESTS.map((t) => ({ name: `browser:${path.basename(t.file)}`, group: 'browser', browser: true, file: t.file, lazy: () => selfTestCommand(t), show: `node ${t.file} ${t.args.join(' ')}` })),
];

// ---------------------------------------------------------------------------------------------------------

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().flatMap((e) => {
    const full = path.join(dir, e);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// Source scripts: every file under shared/scripts/, and each skill's own files that are not Markdown and
// that the manifest does not generate.
function sourceScripts() {
  const generated = generatedCopies(root);
  const shared = walk(path.join(root, 'shared', 'scripts')).map(rel);
  const own = walk(path.join(root, PLUGIN, 'skills')).map(rel).filter((f) => !generated.has(f) && !f.endsWith('.md'));
  return [...shared, ...own];
}

function selfTestList() {
  const problems = [];
  const listed = new Map();
  for (const t of [...SELF_TESTS, ...BROWSER_SELF_TESTS]) listed.set(t.file, t.flag);
  for (const f of MENTIONS_ONLY) listed.set(f, null);
  for (const [file, flag] of listed) {
    const full = path.join(root, file);
    if (!existsSync(full)) { problems.push(`${file} is listed in tools/test.mjs and does not exist`); continue; }
    const text = readFileSync(full, 'utf8');
    if (flag && !text.includes(flag)) problems.push(`${file} is listed in tools/test.mjs with ${flag}, which it no longer holds`);
    if (!flag && !FLAG.test(text)) problems.push(`${file} is listed in tools/test.mjs as naming a self-test flag, and names none`);
  }
  for (const file of sourceScripts()) {
    if (listed.has(file)) continue;
    if (FLAG.test(readFileSync(path.join(root, file), 'utf8'))) {
      problems.push(`${file} holds a self-test flag and is in no list of tools/test.mjs: add it to SELF_TESTS or BROWSER_SELF_TESTS, or to MENTIONS_ONLY when it has no self-test of its own`);
    }
  }
  return problems.length ? { status: 'fail', output: problems.join('\n') } : { status: 'pass' };
}

// The install command setup and the troubleshooting page print for ~/qa/.runtime. Both copies must be the
// same line, keep the pinned package and the Chromium install, and seed a package.json only when there is
// none: npm init refuses the folder name .runtime, and with no manifest npm installs into a parent folder's
// package.json. The part before npm install runs here, under a scratch HOME, with npm offline.
const INSTALL_FILES = [`${PLUGIN}/skills/setup/SKILL.md`, 'docs/TROUBLESHOOTING.md'];
function runtimeInstall(ctx) {
  const problems = [];
  const lines = INSTALL_FILES.map((f) => {
    const found = readFileSync(path.join(root, f), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l.includes('~/qa/.runtime') && l.includes('npm install'));
    if (found.length !== 1) problems.push(`${f} holds ${found.length} install commands for ~/qa/.runtime, not 1`);
    return found[0] || '';
  });
  if (problems.length) return { status: 'fail', output: problems.join('\n') };
  if (lines[0] !== lines[1]) return { status: 'fail', output: `the install commands differ:\n  ${INSTALL_FILES[0]}: ${lines[0]}\n  ${INSTALL_FILES[1]}: ${lines[1]}` };
  const cmd = lines[0];
  if (/npm init/.test(cmd)) problems.push('the command runs npm init, which refuses the folder name .runtime');
  if (!/ --save-exact @playwright\/test@\d+\.\d+\.\d+ /.test(cmd)) problems.push('the command does not install @playwright/test at an exact version with --save-exact');
  if (!/node node_modules\/@playwright\/test\/cli\.js install chromium/.test(cmd)) problems.push('the command does not install Chromium with the package it installed');
  const m = /^\( (.*) && npm install .* \)$/.exec(cmd);
  if (!m) problems.push('the command is not one ( ... ) line with npm install after its seed');
  if (problems.length) return { status: 'fail', output: `${problems.join('\n')}\n  ${cmd}` };
  if (!onPath('npm')) return { status: 'skipped', why: 'npm not on the PATH' };
  const seed = m[1];
  const home = path.join(ctx.tmp, 'install-home');
  const runtime = path.join(home, 'qa', '.runtime');
  mkdirSync(home);
  // A parent manifest, so a seed that left none would show as npm reading the parent's name.
  writeFileSync(path.join(home, 'package.json'), '{"name":"a-parent-folder","version":"1.0.0"}\n');
  const npmrc = path.join(ctx.tmp, 'install-npmrc');
  writeFileSync(npmrc, '');
  const env = { ...process.env, HOME: home, TMPDIR: ctx.tmpdir, npm_config_offline: 'true', npm_config_cache: path.join(ctx.tmp, 'install-npm-cache'), npm_config_userconfig: npmrc, npm_config_update_notifier: 'false' };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  const sh = (script, cwd) => spawnSync('/bin/sh', ['-c', script], { cwd, env, encoding: 'utf8', timeout: 60000 });
  let r = sh(seed, home);
  if (r.status !== 0) return { status: 'fail', output: `the seed exited ${r.status}: ${`${r.stdout}${r.stderr}`.trim()}\n  ${seed}` };
  r = spawnSync('npm', ['pkg', 'get', 'name'], { cwd: runtime, env, encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0 || r.stdout.trim() !== '"flawless-runtime"') problems.push(`npm pkg get name in a new .runtime gave ${JSON.stringify(r.stdout.trim())}, exit ${r.status} (wanted "flawless-runtime"): ${r.stderr.trim()}`);
  const kept = '{"name":"an-older-runtime","version":"1.0.0","dependencies":{"x":"1"}}\n';
  writeFileSync(path.join(runtime, 'package.json'), kept);
  r = sh(seed, home);
  if (r.status !== 0) problems.push(`the seed exited ${r.status} on a .runtime that has a package.json`);
  if (readFileSync(path.join(runtime, 'package.json'), 'utf8') !== kept) problems.push('the seed changed a package.json that was already there');
  return problems.length ? { status: 'fail', output: problems.join('\n') } : { status: 'pass' };
}

function onPath(cmd) {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const file = path.join(dir, cmd);
    try {
      accessSync(file, constants.X_OK);
      if (statSync(file).isFile()) return file;
    } catch { /* not here */ }
  }
  return null;
}

const expandHome = (p) => (p === '~' ? os.homedir() : p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);

// Of a leak check's output, only lines that cannot quote the word list: the result lines and, for each hit,
// the file and line. Anything else (an error message could quote a rule) is counted, not printed.
function leakSafe(text) {
  const out = [];
  let hidden = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const hit = /^(\s*)(.*?:\d+): "/.exec(line);
    if (hit) out.push(`${hit[1]}${hit[2]}`);
    else if (/^leak check (FAILED \(\d+\):|passed \(--[a-z]+\))$/.test(line.trim())) out.push(line);
    else if (/^leak check: word list not found at .*\. Refusing to pass without it\.$/.test(line.trim())) out.push(line);
    else hidden++;
  }
  if (hidden) out.push(`(${hidden} other line(s) not shown, since they may quote the word list: run tools/leak-check.mjs yourself to read them)`);
  return out.join('\n');
}

function makeContext() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'plugin-checks-'));
  const dirs = { tmp, tmpdir: path.join(tmp, 'tmp'), home: path.join(tmp, 'qa-home'), logs: path.join(tmp, 'logs'), out: path.join(tmp, 'clip-out') };
  for (const d of [dirs.tmpdir, dirs.home, dirs.logs, dirs.out]) mkdirSync(d);
  return dirs;
}

// A QA home for the browser group that holds only a link to the real Playwright install, when there is one.
const realRuntime = () => path.join(path.resolve(expandHome(process.env.QA_HOME || '~/qa')), '.runtime');
function browserHome(ctx) {
  const home = path.join(ctx.tmp, 'browser-home');
  if (!existsSync(home)) {
    mkdirSync(home);
    if (existsSync(realRuntime())) symlinkSync(realRuntime(), path.join(home, '.runtime'));
  }
  return home;
}

function runCheck(check, ctx) {
  if (check.fn) return check.fn(ctx);
  if (check.leak && process.env.CI) {
    const list = process.env.QA_LEAK_WORDS || path.join(os.homedir(), 'qa', '.leak-words');
    if (!existsSync(list)) return { status: 'skipped', why: 'no word list' };
  }
  if (check.claude && !onPath('claude')) return { status: 'skipped', why: 'claude not on the PATH' };
  if (check.file && !existsSync(path.join(root, check.file))) return { status: 'fail', output: `${check.file} does not exist` };
  const { cmd, args } = check.lazy ? check.lazy() : check;
  const env = { ...process.env, TMPDIR: ctx.tmpdir, QA_HOME: check.browser ? browserHome(ctx) : ctx.home };
  if (check.nodeEnv) env.NODE = process.execPath; // the state tests run Node with this same Node
  delete env.QA_CONFIG;
  delete env.QA_GROUND_LOG;
  delete env.QA_REPLAY_FAULT; // the replay copy step's self-test faults: never from the caller's shell
  delete env.QA_REPLAY_FAULT_TOKEN;
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  if (check.claude) { delete env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_AUTH_TOKEN; }
  const log = path.join(ctx.logs, `${check.name.replace(/[^\w.-]/g, '_')}.log`);
  const fd = openSync(log, 'w');
  let r;
  try {
    r = spawnSync(cmd, args.map((a) => a.replace('<out>', ctx.out).replace('<tmp>', ctx.tmp)), { cwd: root, env, stdio: ['ignore', fd, fd], timeout: TIMEOUT_MS });
  } finally {
    closeSync(fd);
  }
  let output = readFileSync(log, 'utf8');
  if (check.leak) output = leakSafe(output);
  if (check.browser && !existsSync(realRuntime())) output = `no Playwright install at ${realRuntime()} (/flawless:setup puts one there)\n${output}`;
  if (r.error) return { status: 'fail', output: `${output}\n${r.error.code === 'ETIMEDOUT' ? `timed out after ${TIMEOUT_MS / 60000} minutes` : `could not run ${cmd}: ${r.error.message}`}`.trim() };
  if (check.accept) {
    const why = check.accept(output, r.status);
    return why ? { status: 'fail', output: `${output.trim()}\n(${why})` } : { status: 'pass' };
  }
  if (r.status !== 0) return { status: 'fail', output: `${output.trim()}\n(exit ${r.status === null ? `by signal ${r.signal}` : r.status})` };
  return { status: 'pass', note: check.note && (check.note.exec(output) || [])[0] };
}

// ---------------------------------------------------------------------------------------------------------

function usage(note) {
  if (note) console.error(note);
  console.error('usage: node tools/test.mjs [--browser] | --only <name> | --list');
  process.exit(2);
}

const argv = process.argv.slice(2);
let only = null;
let browser = false;
let list = false;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--browser') browser = true;
  else if (a === '--list') list = true;
  else if (a === '--only') { only = argv[++i]; if (!only) usage('--only needs a check name (see --list)'); }
  else if (a.startsWith('--only=')) only = a.slice(7);
  else usage(`unknown argument: ${a}`);
}

const width = Math.max(...CHECKS.map((c) => c.name.length)) + 2;
if (list) {
  for (const group of ['quick', 'browser']) {
    console.log(group === 'quick' ? 'quick group (run by default):' : 'browser group (added by --browser):');
    for (const c of CHECKS.filter((x) => x.group === group)) {
      let show = c.show;
      try { if (c.lazy) show = c.lazy().show; } catch { /* the self-test-list check names a file that is gone */ }
      console.log(`  ${c.name.padEnd(width)}${show}`);
    }
  }
  process.exit(0);
}

let chosen;
if (only) {
  chosen = CHECKS.filter((c) => c.name === only);
  if (!chosen.length) usage(`no check named "${only}"; the checks are:\n  ${CHECKS.map((c) => c.name).join('\n  ')}`);
} else {
  chosen = CHECKS.filter((c) => c.group === 'quick' || (browser && c.group === 'browser'));
}

const ctx = makeContext();
const cleanUp = () => { try { rmSync(ctx.tmp, { recursive: true, force: true }); } catch (e) { console.error(`could not remove the temp folder ${ctx.tmp}: ${e.message}`); } };
// A check runs with the event loop blocked, so a Ctrl-C stops that check, and the handler runs at the turn
// below, before the next check starts.
process.on('SIGINT', () => { console.log('stopped'); cleanUp(); process.exit(130); });
process.on('SIGTERM', () => { console.log('stopped'); cleanUp(); process.exit(143); });
const turn = () => new Promise((resolve) => setImmediate(resolve));

const tally = { pass: 0, fail: 0, skipped: 0 };
const failed = [];
const started = Date.now();
try {
  for (const check of chosen) {
    process.stdout.write(check.name.padEnd(width));
    const t0 = Date.now();
    let r;
    try {
      r = runCheck(check, ctx);
    } catch (e) {
      r = { status: 'fail', output: `the check itself broke: ${e.stack || e.message}` };
    }
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    tally[r.status]++;
    console.log(`${r.status === 'skipped' ? `skipped: ${r.why}` : r.status}  ${secs} s${r.note ? `  (${r.note})` : ''}`);
    if (r.status === 'fail') {
      failed.push(check.name);
      if (r.output) console.log(r.output.split('\n').map((l) => `    ${l}`).join('\n'));
    }
    await turn();
  }
} finally {
  cleanUp();
}
const total = ((Date.now() - started) / 1000).toFixed(1);
console.log(`${tally.pass} passed, ${tally.fail} failed, ${tally.skipped} skipped, ${total} s`);
if (failed.length) {
  console.log(`run one again with: node tools/test.mjs --only <name> (failed: ${failed.join(', ')})`);
  process.exitCode = 1;
}
