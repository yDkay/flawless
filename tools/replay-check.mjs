#!/usr/bin/env node
// Prove the half of bugfix-prompt the evals cannot reach: the replays. An eval run has no browser and no local
// network (docs/MAINTAINING.md, Evals), so this runs the skill for real on the demo app and reads what it left:
// a fresh clone of the tested branch, a throwaway QA folder holding one run's record, and the app served from the
// clone. Claude writes the set from the record. This script then checks the files and runs every replay itself:
// on the app as tested, twice without a restart, so a replay that trips over what it left behind fails its second
// pass, and after each fix, when the fixed group must stop reproducing and every other group must not.
//
//   node tools/replay-check.mjs --ticket <ticket folder> --demo <checkout> --fix <patch> --fix <patch> [--audience qa] [--budget <usd>] [--keep]
//   node tools/replay-check.mjs --reuse <kept folder> --fix <patch> --fix <patch> [--audience qa]
//
// --ticket   a real ticket folder of the demo, with a run's record, its run folder and its repros/groups.json
// --demo     the demo checkout to clone; never touched
// --fix      one patch per cause group, in group order, kept outside this repo with the demo's answer key
// --audience dev (the default), one bugfix prompt per group, or qa, the one file a tester hands over
// --budget   the most Claude may spend, in dollars (default 15)
// --keep     keep the throwaway folder; a failed check keeps it too
// --reuse    run the checks again on a kept folder, with no Claude and no cost
//
// Exit codes: 0 every check passed, 1 a check failed, 2 it could not run.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN } from './manifest.mjs';
import { parseArgs } from 'node:util';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = path.join(root, PLUGIN, 'skills', 'bugfix-prompt', 'scripts');
const { values: args } = parseArgs({
  options: {
    ticket: { type: 'string' },
    demo: { type: 'string' },
    fix: { type: 'string', multiple: true, default: [] },
    audience: { type: 'string', default: 'dev' },
    budget: { type: 'string', default: '15' },
    keep: { type: 'boolean', default: false },
    reuse: { type: 'string' },
  },
});

function stop(message) {
  console.error(`replay check: ${message}`);
  process.exit(2);
}

const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}

let app = null;
function stopApp() {
  if (!app) return;
  try { process.kill(-app.pid, 'SIGTERM'); } catch { /* it already exited */ }
  app = null;
}
process.on('exit', stopApp);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(2));

// The project's own health check, so the script asks what a run asks.
function healthy(paths) {
  const r = spawnSync('node', [path.join(SCRIPTS, 'qa-config.mjs'), 'health'], { cwd: paths.checkout, env: env(paths), encoding: 'utf8' });
  return r.status === 0;
}

function env(paths) {
  return { ...process.env, QA_HOME: paths.qaHome };
}

async function startApp(paths, start) {
  stopApp();
  await new Promise((done) => setTimeout(done, 500));
  app = spawn(start, { cwd: paths.checkout, shell: true, detached: true, stdio: 'ignore' });
  for (let i = 0; i < 60; i += 1) {
    if (healthy(paths)) return;
    await new Promise((done) => setTimeout(done, 500));
  }
  stop(`the app did not answer its health check after: ${start}`);
}

// Copies one run's record and run folder into a throwaway QA folder, with its paths moved there, and clones the branch.
function setUp() {
  if (!args.ticket || !args.demo) stop('give --ticket and --demo, or --reuse');
  const ticket = realpathSync(args.ticket);
  const home = path.dirname(path.dirname(ticket));
  const reports = path.join(ticket, 'reports');
  const records = readdirSync(reports).filter((f) => /^(lite-)?report-/.test(f)).sort((a, b) => statSync(path.join(reports, b)).mtimeMs - statSync(path.join(reports, a)).mtimeMs);
  if (!records.length) stop(`no run record in ${reports}`);
  const text = readFileSync(path.join(reports, records[0]), 'utf8');
  const runFolder = text.match(/^Run folder: (.+)$/m)?.[1];
  const branch = text.match(/\*\*Run on:\*\* `([^`]+)`/)?.[1];
  if (!runFolder || !branch) stop(`${records[0]} names no Run folder or no branch`);
  const groupsFile = path.join(ticket, 'repros', 'groups.json');
  if (!existsSync(groupsFile)) stop(`no ${groupsFile} to take the cause groups from`);
  const runtime = path.join(path.dirname(home), '.runtime');
  if (!existsSync(runtime)) stop(`no Playwright in ${runtime}: /flawless:setup installs one`);

  const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'flawless-replay-check-')));
  const paths = folders(base, path.basename(home), path.basename(ticket));
  mkdirSync(paths.reports, { recursive: true });
  const clone = spawnSync('git', ['clone', '--quiet', '--branch', branch, args.demo, paths.checkout], { encoding: 'utf8' });
  if (clone.status !== 0) stop(`git clone failed: ${clone.stderr}`);
  symlinkSync(runtime, path.join(paths.qaHome, '.runtime'));
  for (const f of readdirSync(home)) if (statSync(path.join(home, f)).isFile()) cpSync(path.join(home, f), path.join(paths.home, f));
  // The kept page helpers, so the replay scripts the skill writes can be built from them (page-script.mjs module).
  const kept = path.join(home, 'helpers', 'page');
  if (existsSync(kept)) cpSync(kept, path.join(paths.home, 'helpers', 'page'), { recursive: true });
  const config = path.join(paths.home, 'qa.config.mjs');
  writeFileSync(config, readFileSync(config, 'utf8').replace(/match:\s*\{[^}]*\}/, `match: { path: ${JSON.stringify(paths.checkout)} }`));
  const run = path.join(paths.ticket, path.relative(ticket, runFolder));
  cpSync(runFolder, run, { recursive: true });
  cpSync(path.join(reports, records[0]), path.join(paths.reports, records[0]));
  for (const f of [path.join(paths.reports, records[0]), ...walk(run)]) {
    const before = readFileSync(f);
    if (!before.includes(ticket)) continue;
    writeFileSync(f, before.toString('utf8').replaceAll(ticket, paths.ticket));
  }
  writeFileSync(paths.expected, readFileSync(groupsFile));
  return paths;
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.isFile() ? [path.join(dir, e.name)] : []));
}

function folders(base, project, ticket) {
  const qaHome = path.join(base, 'qa');
  const home = path.join(qaHome, project);
  const folder = path.join(home, 'tickets', ticket);
  return { base, qaHome, home, ticket: folder, reports: path.join(folder, 'reports'), checkout: path.join(base, 'checkout'), expected: path.join(base, 'expected-groups.json') };
}

function runSkill(paths) {
  const r = spawnSync('claude', [
    '-p', `/flawless:bugfix-prompt ${args.audience}`,
    '--plugin-dir', root,
    '--permission-mode', 'dontAsk',
    '--allowedTools', 'Read,Glob,Grep,Skill,Bash,Write,Edit',
    '--add-dir', paths.qaHome,
    '--strict-mcp-config',
    '--max-budget-usd', args.budget,
    '--output-format', 'json',
  ], { cwd: paths.checkout, env: env(paths), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  writeFileSync(path.join(paths.base, 'claude-result.json'), r.stdout ?? '');
  let out = null;
  try { out = JSON.parse(r.stdout); } catch { /* reported below */ }
  if (!out) stop(`claude printed no result (exit ${r.status}): ${String(r.stderr).slice(0, 400)}`);
  console.log(`Claude: ${out.num_turns} turns, ${Math.round(out.duration_ms / 60000)} min, $${out.total_cost_usd?.toFixed(2)}${out.is_error ? ', ended with an error' : ''}`);
}

function checkFiles(paths, expected) {
  const repros = path.join(paths.ticket, 'repros');
  const file = path.join(repros, 'groups.json');
  let groups = null;
  try { groups = JSON.parse(readFileSync(file, 'utf8')).groups; } catch { /* reported below */ }
  check('groups.json holds the cause groups', JSON.stringify(groups?.map((g) => g.defects)) === JSON.stringify(expected.map((g) => g.defects)), JSON.stringify(groups?.map((g) => g.defects)));
  const skipped = (groups ?? []).flatMap((g) => g.noReplay ?? []);
  check('every defect has a replay', Boolean(groups) && skipped.length === 0, skipped.length ? `no replay for ${skipped.join(', ')}` : '');
  check('the replay command is installed', existsSync(path.join(repros, 'replay')) && existsSync(path.join(repros, '.replay', 'clip-runner.mjs')));
  checkPasted(paths, repros);

  const folder = path.join(paths.ticket, 'bugfix-prompts');
  const prompts = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.md')).sort() : [];
  const handedOver = args.audience === 'qa';
  check(handedOver ? 'one file holds every group' : 'one bugfix prompt per group', prompts.length === (handedOver ? 1 : expected.length), prompts.join(', '));
  prompts.forEach((name, i) => {
    const f = path.join(folder, name);
    const writing = spawnSync('python3', [path.join(SCRIPTS, 'writing-check.py'), f], { encoding: 'utf8' });
    check(`${name} passes the writing check`, writing.status === 0, writing.status === 0 ? '' : writing.stdout.split('\n')[0]);
    const text = readFileSync(f, 'utf8');
    if (handedOver) {
      const local = text.match(/\/private\/|\/Users\/|\/home\/|\/var\/folders\/|~\/qa|repros\//)?.[0];
      check(`${name} names nothing on this machine`, !local, local ?? '');
    } else {
      check(`${name} carries its group's replay`, text.includes(`repros/replay" group ${i + 1}`) || text.includes(`repros/replay group ${i + 1}`));
    }
  });
}

// The replay scripts that hold helpers pasted by page-script.mjs module (its block's first line starts so).
// Each must be as the builder wrote it: a rebuild of a copy, from the run's lib/ or from the kept library alone
// (the writer may have built either way), changes nothing. A script with no block is named, not failed.
const PASTED = '// ---- helpers pasted by page-script.mjs';
function checkPasted(paths, repros) {
  const scripts = readdirSync(repros).filter((f) => /^defect-\d+\.mjs$/.test(f)).sort();
  const built = scripts.filter((f) => readFileSync(path.join(repros, f), 'utf8').split('\n').some((l) => l.startsWith(PASTED)));
  console.log(`INFO ${built.length} of ${scripts.length} replay scripts hold pasted helpers${built.length ? `: ${built.join(', ')}` : ''}`);
  const records = existsSync(paths.reports) ? readdirSync(paths.reports).filter((f) => /^(lite-)?report-/.test(f)) : [];
  const run = records.map((f) => readFileSync(path.join(paths.reports, f), 'utf8').match(/^Run folder: (.+)$/m)?.[1]).find(Boolean);
  const scratch = path.join(paths.base, 'rebuild');
  mkdirSync(scratch, { recursive: true });
  for (const f of built) {
    const text = readFileSync(path.join(repros, f), 'utf8');
    const same = [run, null].some((from) => {
      const copy = path.join(scratch, f);
      writeFileSync(copy, text);
      const r = spawnSync('node', [path.join(SCRIPTS, 'page-script.mjs'), 'module', copy, '--library', path.join(paths.home, 'helpers', 'page'), ...(from ? ['--run', from] : [])], { cwd: paths.checkout, env: env(paths), encoding: 'utf8' });
      return r.status === 0 && readFileSync(copy, 'utf8') === text;
    });
    check(`${f}: its pasted helpers are as the builder wrote them`, same);
  }
}

// What one group's replays print, by defect.
function replayGroup(paths, group) {
  const command = path.join(paths.ticket, 'repros', 'replay');
  const r = spawnSync(command, ['group', String(group)], { cwd: paths.checkout, env: env(paths), encoding: 'utf8', timeout: 600000 });
  return Object.fromEntries([...`${r.stdout}`.matchAll(/^DEFECT (\d+): (.+)$/gm)].map((m) => [m[1], m[2].trim()]));
}

function checkReplays(paths, expected, state, fixed) {
  for (const { group, defects } of expected) {
    const want = fixed.includes(group) ? 'NOT REPRODUCED' : 'REPRODUCED';
    const got = replayGroup(paths, group);
    for (const d of defects) check(`${state}: defect ${d}`, got[d] === want, got[d] === want ? want : `wanted ${want}, got ${got[d] ?? 'no verdict'}`);
  }
}

async function main() {
  const paths = args.reuse ? reused() : setUp();
  const expected = JSON.parse(readFileSync(paths.expected, 'utf8')).groups;
  if (args.fix.length !== expected.length) stop(`${expected.length} cause groups need ${expected.length} --fix patches`);
  const start = spawnSync('node', [path.join(SCRIPTS, 'qa-config.mjs'), 'get', 'app.start'], { cwd: paths.checkout, env: env(paths), encoding: 'utf8' }).stdout.trim().replace(/^"|"$/g, '');
  if (!start) stop('the config names no app.start');
  if (healthy(paths)) stop('something already answers on the app\'s port: stop it first');
  await startApp(paths, start);
  if (!args.reuse) runSkill(paths);

  checkFiles(paths, expected);
  await startApp(paths, start);
  checkReplays(paths, expected, 'the app as tested', []);
  checkReplays(paths, expected, 'second pass, same data', []);
  const fixed = [];
  for (const [i, patch] of args.fix.entries()) {
    const applied = spawnSync('git', ['apply', path.resolve(patch)], { cwd: paths.checkout, encoding: 'utf8' });
    if (applied.status !== 0) stop(`git apply ${patch} failed: ${applied.stderr}`);
    await startApp(paths, start);
    fixed.push(expected[i].group);
    checkReplays(paths, expected, `after fix ${i + 1}`, fixed);
  }
  stopApp();
  const failed = results.filter((ok) => !ok).length;
  console.log(`\n${results.length - failed} of ${results.length} checks passed`);
  if (failed || args.keep || args.reuse) console.log(`Kept: ${paths.base}`);
  else rmSync(paths.base, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}

// A kept folder, with the checkout put back to the tested commit, so its fixes apply again.
function reused() {
  const base = realpathSync(args.reuse);
  const qaHome = path.join(base, 'qa');
  const project = readdirSync(qaHome).find((f) => f !== '.runtime');
  const ticket = readdirSync(path.join(qaHome, project, 'tickets'))[0];
  const paths = folders(base, project, ticket);
  spawnSync('git', ['checkout', '--quiet', '.'], { cwd: paths.checkout });
  return paths;
}

main().catch((e) => stop(e.stack));
