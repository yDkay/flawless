#!/usr/bin/env node
// Generated from shared/scripts/replay.mjs by tools/sync.mjs. Edit the source, not this copy.
// The replay command: says, usually in seconds, whether a defect still happens, from its clip script, with the clip
// runner's --replay mode (no video). A fix session runs it first (REPRODUCED) and last (NOT REPRODUCED).
//
// A copy lives in the ticket folder's repros/, beside the scripts it replays, with the runner and the config
// loader it needs, so a plugin update never changes it in the middle of a fix:
//
//   <home>/tickets/<TICKET>/repros/replay        the command: one shell line that runs .replay/replay.mjs
//   <home>/tickets/<TICKET>/repros/.replay/      replay.mjs, clip-runner.mjs, qa-config.mjs, local-guard.cjs, installed.json
//
// Run the ticket folder's copy from inside the checkout under test, like every runner command:
//
//   "<ticket folder>/repros/replay" <defect>     replay repros/defect-<n>.mjs (<defect>: 3, defect-3, or a script path)
//   "<ticket folder>/repros/replay" group <N>    replay every defect of cause group N, as repros/groups.json lists them
//   "<ticket folder>/repros/replay"              list the defect scripts and the groups
//
// From a skill's scripts/ folder:
//
//   node replay.mjs install <ticket folder>   copy the command, the runner and the loader into its repros/
//   node replay.mjs refresh <ticket folder>   install again only when the folder's runner has an older verdict
//                                             logic than this copy's (never touches the defect scripts or groups.json)
//   node replay.mjs --selftest [--verbose]    install into a temp ticket folder and replay the demo page
//                                             (only a copy that ships clip-demo/: bug-video's)
//
// Flags after the defect or the group (--headed, --slow=<ms>, --size=WxH, --out=<dir>, --playwright=<dir>)
// go to the runner. Exit codes: the runner's (0 a verdict, 1 FAILED, 2 SCRIPT ERROR, 3 NOT RUN), the highest
// of a group's runs; 2 also for a groups.json that is not valid; 64 a usage error.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// QA_HOME as the loader resolves it, so the two never read a different folder (a bare ~, say).
import { homeInRepository, QA_HOME, ticketFolder } from './qa-config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = path.join(HERE, 'clip-runner.mjs');
const LOADER = path.join(HERE, 'qa-config.mjs');
const KIT_DIR = '.replay';
const REPROS = 'repros';
const KIT_FILES = ['replay.mjs', 'clip-runner.mjs', 'qa-config.mjs', 'local-guard.cjs'];
// The copy in a ticket folder sits in <ticket>/repros/.replay/; a skill's copy sits in <skill>/scripts/.
const TICKET_DIR = path.basename(HERE) === KIT_DIR && path.basename(path.dirname(HERE)) === REPROS ? path.dirname(path.dirname(HERE)) : null;

const argv = process.argv.slice(2);
const flags = argv.filter((a) => a.startsWith('--'));
const positional = argv.filter((a) => !a.startsWith('--'));
const flagValue = (name) => {
  const hit = flags.find((f) => f.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};
const expandHome = (p) => (p && p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
const real = (p) => { try { return realpathSync(p); } catch { return path.resolve(p); } };
const tail = (s) => String(s ?? '').trim().split('\n').slice(-4).join(' ').slice(-400);

const EXIT = { REPRODUCED: 0, 'NOT REPRODUCED': 0, VERIFIED: 0, FAILED: 1, 'SCRIPT ERROR': 2, 'NOT RUN': 3 };

// What a stop prints: the same RESULT and DETAIL lines as the runner, so a reader looks in one place.
function stop(result, detail, code = EXIT[result]) {
  console.log(`RESULT: ${result}`);
  console.log(`DETAIL: ${detail}`);
  return code;
}

function usage(note) {
  if (note) console.log(note);
  console.log(`usage, from inside the checkout under test:
  "<ticket folder>/repros/replay" <defect>       replay repros/defect-<n>.mjs (3, defect-3, or a script path)
  "<ticket folder>/repros/replay" group <N>      replay every defect of cause group N (repros/groups.json)
from a skill's scripts/ folder:
  node replay.mjs install <ticket folder>
  node replay.mjs refresh <ticket folder>
  node replay.mjs --selftest`);
  return 64;
}

// ---------------------------------------------------------------------------------------------------------
// The group file: <ticket folder>/repros/groups.json, written by the bugfix prompt writer beside the replay scripts.
//
//   { "sha": "<the set's sha>", "set": "<the set's name>", "groups": [ { "group": 1, "defects": [1, 3] }, { "group": 2, "defects": [2, 4], "noReplay": [4] } ] }
//
// The sha names the set of bugfix prompts: the part of its name after "bugfix-prompt-" (4f9c2e1-2).
// The set (optional, written with every new set) is the set's name, its file names without "-g<N>" and ".md"
// (bugfix-prompt-4f9c2e1-2, lite-bugfix-prompt-4f9c2e1-r2): it is only printed, so two sets at one sha are told
// apart. An older file names its set by "index", the index file an older version wrote, printed the same way.
// noReplay lists the defects of a group whose replay did not print REPRODUCED when the bugfix prompt was written
// (or was not run then, or took longer than a re-test waits for a group): a group lists them and never runs
// them, since a NOT REPRODUCED from them proves nothing. "replay <n>" still runs one by itself.

class GroupsError extends Error {}

function readGroups(file) {
  let j;
  try { j = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new GroupsError(`groups.json is not JSON: ${e.message}`); }
  const shape = 'groups.json is { "sha": "<sha>", "groups": [ { "group": 1, "defects": [1, 3], "noReplay": [3] } ] }';
  if (!j || typeof j !== 'object' || Array.isArray(j) || !Array.isArray(j.groups) || !j.groups.length) throw new GroupsError(shape);
  if (typeof j.sha !== 'string' || !j.sha) throw new GroupsError(`${shape}: "sha" names the run the groups come from`);
  const whole = (n) => Number.isInteger(n) && n >= 1;
  const seen = new Map();
  const groups = new Map();
  for (const [i, g] of j.groups.entries()) {
    if (!g || typeof g !== 'object' || !whole(g.group)) throw new GroupsError(`groups[${i}]: "group" is a whole number from 1`);
    if (groups.has(g.group)) throw new GroupsError(`group ${g.group} is listed twice`);
    if (!Array.isArray(g.defects) || !g.defects.length || !g.defects.every(whole)) throw new GroupsError(`group ${g.group}: "defects" is a list of defect numbers`);
    for (const d of g.defects) {
      if (seen.has(d)) throw new GroupsError(`defect ${d} is in group ${seen.get(d)} and group ${g.group}; a defect is in one group`);
      seen.set(d, g.group);
    }
    const noReplay = g.noReplay === undefined ? [] : g.noReplay;
    if (!Array.isArray(noReplay) || !noReplay.every((d) => g.defects.includes(d))) throw new GroupsError(`group ${g.group}: "noReplay" lists defects of this group only`);
    groups.set(g.group, { defects: g.defects, noReplay: new Set(noReplay) });
  }
  const name = [j.set, j.index].find((v) => typeof v === 'string' && v) || null;
  return { sha: j.sha, name, groups };
}

const groupsFile = () => path.join(TICKET_DIR, REPROS, 'groups.json');
// How a group's first line names its set: the set's name when groups.json has one, else the run's sha.
const setName = (file) => (file.name ? file.name : `run ${file.sha}`);
const defectScript = (n) => path.join(TICKET_DIR, REPROS, `defect-${n}.mjs`);

// ---------------------------------------------------------------------------------------------------------
// Running the replays.

// This checkout must belong to the ticket folder's project, so a defect never replays against another app.
function checkProject() {
  const r = spawnSync(process.execPath, [LOADER, 'where'], { encoding: 'utf8' });
  if (r.status !== 0) {
    return stop('NOT RUN', `no project config for this folder (the loader's where exit ${r.status}: ${tail(r.stderr || r.stdout)}). Run replay from inside the checkout under test.`);
  }
  let where;
  try { where = JSON.parse(r.stdout); } catch { return stop('NOT RUN', "the config loader's where printed something that is not JSON"); }
  const tickets = path.dirname(TICKET_DIR);
  const home = path.dirname(tickets);
  if (path.basename(tickets) === 'tickets' && where.home && real(where.home) !== real(home)) {
    return stop('NOT RUN', `this checkout belongs to project ${where.project} (${where.home}), but this ticket folder is in ${home}. Run replay from that project's checkout.`);
  }
  return 0;
}

// One replay: the runner's own lines pass through, and its RESULT line is kept for the summary.
function runReplay(script) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [RUNNER, script, '--replay', ...flags], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; process.stdout.write(d); });
    child.on('error', (e) => resolve({ result: 'NOT RUN', code: 3, detail: e.message }));
    child.on('close', (code) => {
      const m = out.match(/^RESULT: (.+)$/m);
      if (m) resolve({ result: m[1].trim(), code: code ?? 3 });
      else resolve({ result: 'SCRIPT ERROR', code: code || 2, detail: `the runner printed no RESULT line (exit ${code})` });
    });
  });
}

function scriptFor(arg) {
  const n = /^(?:defect-)?(\d+)(?:\.mjs)?$/.exec(arg);
  if (n && !arg.includes('/')) return { label: `DEFECT ${Number(n[1])}`, file: defectScript(Number(n[1])) };
  if (/\.[cm]?js$/.test(arg)) {
    const file = path.resolve(expandHome(arg));
    return { label: `SCRIPT ${path.basename(file).replace(/\.[cm]?js$/, '')}`, file };
  }
  return null;
}

async function replayOne(arg) {
  const target = scriptFor(arg);
  if (!target) return usage(`not a defect: "${arg}". Give its number (3), its name (defect-3), or a script path.`);
  if (!existsSync(target.file)) {
    console.log(`${target.label}: NO SCRIPT (${target.file})`);
    return stop('NOT RUN', `no replay script at ${target.file}`);
  }
  const bad = checkProject();
  if (bad) return bad;
  console.log(`--- ${target.label.toLowerCase()}: ${target.file}`);
  const r = await runReplay(target.file);
  console.log(`${target.label}: ${r.result}`);
  return r.code;
}

async function replayGroup(arg) {
  if (!/^\d+$/.test(arg || '') || Number(arg) < 1) return usage(`"replay group" takes a group number: replay group 1`);
  const n = Number(arg);
  if (!existsSync(groupsFile())) return stop('NOT RUN', `no groups.json in ${path.dirname(groupsFile())}. The bugfix prompt writer makes it with the bugfix prompts.`);
  let file;
  try { file = readGroups(groupsFile()); } catch (e) {
    if (e instanceof GroupsError) return stop('SCRIPT ERROR', `${groupsFile()}: ${e.message}`);
    throw e;
  }
  const group = file.groups.get(n);
  if (!group) return usage(`no group ${n} in groups.json (${setName(file)}): it has group ${[...file.groups.keys()].join(', ')}`);
  const toRun = group.defects.filter((d) => !group.noReplay.has(d));
  if (toRun.length) {
    const bad = checkProject();
    if (bad) return bad;
  }
  const startedAt = Date.now();
  console.log(`[replay] group ${n} of ${file.groups.size} (groups.json, ${setName(file)}): defect${group.defects.length > 1 ? 's' : ''} ${group.defects.join(', ')}`);
  const lines = [];
  const counts = new Map();
  let code = 0;
  for (const d of group.defects) {
    let result;
    if (group.noReplay.has(d)) {
      result = 'NO REPLAY';
      lines.push(`DEFECT ${d}: NO REPLAY (groups.json lists it under noReplay; its bugfix prompt says why, and how to check it)`);
    } else if (!existsSync(defectScript(d))) {
      result = 'NO SCRIPT';
      code = Math.max(code, 3);
      lines.push(`DEFECT ${d}: NO SCRIPT (${defectScript(d)})`);
    } else {
      console.log(`--- defect ${d}: ${defectScript(d)}`);
      const r = await runReplay(defectScript(d));
      result = r.result;
      code = Math.max(code, r.code);
      lines.push(`DEFECT ${d}: ${r.result}`);
    }
    counts.set(result, (counts.get(result) || 0) + 1);
  }
  for (const l of lines) console.log(l);
  const summary = [...counts].map(([result, k]) => `${k} ${result}`).join(', ');
  console.log(`GROUP ${n}: ${summary} (${((Date.now() - startedAt) / 1000).toFixed(1)} s)`);
  return code;
}

function list() {
  usage();
  const repros = path.join(TICKET_DIR, REPROS);
  const defects = existsSync(repros)
    ? readdirSync(repros).map((f) => /^defect-(\d+)\.mjs$/.exec(f)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b)
    : [];
  console.log(`defect scripts in ${repros}: ${defects.length ? defects.join(', ') : 'none'}`);
  if (!existsSync(groupsFile())) { console.log('groups: none yet (no groups.json)'); return 0; }
  try {
    const file = readGroups(groupsFile());
    console.log(`groups (groups.json, ${setName(file)}):`);
    for (const [g, { defects: ds, noReplay }] of file.groups) {
      console.log(`  group ${g}: defect${ds.length > 1 ? 's' : ''} ${ds.join(', ')}${noReplay.size ? ` (no replay: ${[...noReplay].join(', ')})` : ''}`);
    }
    return 0;
  } catch (e) {
    if (e instanceof GroupsError) return stop('SCRIPT ERROR', `${groupsFile()}: ${e.message}`);
    throw e;
  }
}

// ---------------------------------------------------------------------------------------------------------
// The copy step.

const SHIM = `#!/bin/sh
# Replays this ticket's defects from their clip scripts, with no video. Run it from inside the checkout
# under test: "<this folder>/replay" <defect>, or "<this folder>/replay" group <N>.
# Written by replay.mjs install; the files it runs are in .replay/ beside it.
exec node "$(dirname "$0")/.replay/replay.mjs" "$@"
`;

// The plugin version, when this copy sits inside the plugin (skills/<skill>/scripts/). The source in
// shared/scripts/ sits outside the plugin folder, so it finds none.
function pluginVersion() {
  let dir = HERE;
  for (let i = 0; i < 4; i++) {
    dir = path.dirname(dir);
    const f = path.join(dir, '.claude-plugin', 'plugin.json');
    if (existsSync(f)) { try { return JSON.parse(readFileSync(f, 'utf8')).version || null; } catch { return null; } }
  }
  return null;
}

// The version of the verdict logic in a clip runner file (clip-runner.mjs, VERDICT_LOGIC). A runner from
// before the line was added is version 1.
function verdictLogic(runner) {
  let src;
  try { src = readFileSync(runner, 'utf8'); } catch { return null; }
  const m = /^const VERDICT_LOGIC = (\d+);/m.exec(src);
  return m ? Number(m[1]) : 1;
}

function install(target) {
  if (!target) return usage('install needs the ticket folder: node replay.mjs install <home>/tickets/<TICKET>');
  if (homeInRepository()) return stop('NOT RUN', `QA_HOME is ${QA_HOME}, inside this checkout's repository, which the loader refuses: unset QA_HOME or point it outside the repository.`);
  // Records stay in ~/qa/<project>/: the copy goes into a ticket folder there and nowhere else, by its real
  // path, so a ticket folder (or its repros/) that links into a checkout is refused too.
  const t = ticketFolder(target);
  if (!t.dir) return usage(t.why);
  const dir = t.dir;
  for (const p of [path.join(dir, REPROS), path.join(dir, REPROS, KIT_DIR), path.join(dir, REPROS, 'replay')]) {
    let link = false;
    try { link = lstatSync(p).isSymbolicLink(); } catch { /* not there yet */ }
    if (link) return usage(`not installed: ${p} is a link. The replay command goes into the ticket folder's own repros/.`);
  }
  const missing = KIT_FILES.filter((f) => !existsSync(path.join(HERE, f)));
  if (missing.length) return stop('NOT RUN', `this copy has no ${missing.join(', ')} beside it in ${HERE}`);
  const kit = path.join(dir, REPROS, KIT_DIR);
  mkdirSync(kit, { recursive: true });
  for (const f of KIT_FILES) {
    copyFileSync(path.join(HERE, f), path.join(kit, f));
    chmodSync(path.join(kit, f), statSync(path.join(HERE, f)).mode & 0o777);
  }
  writeFileSync(path.join(kit, 'installed.json'), `${JSON.stringify({ installed: new Date().toISOString(), from: HERE, version: pluginVersion(), verdictLogic: verdictLogic(RUNNER) }, null, 2)}\n`);
  const command = path.join(dir, REPROS, 'replay');
  writeFileSync(command, SHIM);
  chmodSync(command, 0o755);
  console.log(`INSTALLED: ${command}`);
  console.log(`USE: from inside the checkout under test, "${command}" <defect>, or "${command}" group <N>`);
  return 0;
}

// A ticket folder's copy stays as it was installed, so a plugin update never changes it in the middle of a
// fix. Its verdicts may then be older than the skill's: a re-test and a new set of bugfix prompts run this
// first, and it installs again only when the folder's runner judges by an older verdict logic. Only the four
// tool files and the command are written, never a defect script or groups.json. A folder with no copy is left
// alone.
function refresh(target) {
  if (!target) return usage('refresh needs the ticket folder: node replay.mjs refresh <home>/tickets/<TICKET>');
  const dir = path.resolve(expandHome(target));
  const runner = path.join(dir, REPROS, KIT_DIR, 'clip-runner.mjs');
  const mine = verdictLogic(RUNNER);
  if (mine === null) return stop('NOT RUN', `this copy has no clip-runner.mjs beside it in ${HERE}`);
  const theirs = verdictLogic(runner);
  if (theirs === null) {
    console.log(`NO KIT: ${path.join(dir, REPROS)} holds no replay command; nothing to refresh`);
    return 0;
  }
  if (theirs >= mine) {
    console.log(`CURRENT: ${path.join(dir, REPROS, 'replay')} (verdict logic ${theirs})`);
    return 0;
  }
  const code = install(target);
  if (code === 0) console.log(`REFRESHED: ${path.join(dir, REPROS, 'replay')} (verdict logic ${theirs} to ${mine}); the defect scripts and groups.json are unchanged`);
  return code;
}

// ---------------------------------------------------------------------------------------------------------
// The self-test: a throwaway QA home, project config and checkout, the demo page served on 127.0.0.1, the
// copy step into a ticket folder, then the installed command for one defect, a group, and its refusals.

const DEFECT_2 = `// Replay self-test: a defect that does not happen on the demo page, so its replay says NOT REPRODUCED.
export default {
  kind: 'bug',
  title: 'Defect 2: a task without a comma is dropped',
  steps: ['Type a title without a comma', 'Click Save task'],
  expected: 'The task appears under Saved tasks',
  actual: 'Nothing happens: no task in the list',
  start: '/app.html',
  run: async ({ page, step, check, expect }) => {
    await step('Type a title without a comma', async () => {
      await page.getByLabel('Title').fill('Buy bread');
    });
    await step('Click Save task', async () => {
      await page.getByRole('button', { name: 'Save task' }).click();
    });
    await check('The task is listed under Saved tasks', async () => {
      await expect(page.getByRole('listitem').filter({ hasText: 'Buy bread' })).toBeVisible({ timeout: 2000 });
    });
  },
};
`;

// A defect whose check matches both headings of the demo page with a one-element matcher: a strict mode
// violation, so the replay says SCRIPT ERROR, never REPRODUCED.
const DEFECT_4 = DEFECT_2.replace('Replay self-test: a defect that does not happen on the demo page, so its replay says NOT REPRODUCED.', 'Replay self-test: a check whose locator matches two elements, so its replay says SCRIPT ERROR.')
  .replace('Defect 2: a task without a comma is dropped', 'Defect 4: the heading is missing')
  .replace("await expect(page.getByRole('listitem').filter({ hasText: 'Buy bread' })).toBeVisible({ timeout: 2000 });", "await expect(page.getByRole('heading')).toBeVisible({ timeout: 2000 });");

// Recheck R02 (verdict logic 3): a page the app answered with an error status. A defect "the Saved tasks
// heading shows when it should not", replayed on a start page that answered 500: the heading is missing
// because the app failed, so the replay says NOT RUN, never NOT REPRODUCED (fixed).
const DEFECT_5 = DEFECT_2.replace('Replay self-test: a defect that does not happen on the demo page, so its replay says NOT REPRODUCED.', 'Replay self-test: a start page that answered 500, so its replay says NOT RUN.')
  .replace('Defect 2: a task without a comma is dropped', 'Defect 5: the saved list shows too early')
  .replace("start: '/app.html',", "start: '/error.html',")
  .replace(/  run: async[\s\S]*\n  },\n/, "  run: async ({ page, check, expect }) => {\n    await check('The Saved tasks heading is not shown', async () => {\n      await expect(page.getByRole('heading', { name: 'Saved tasks' })).toBeHidden({ timeout: 1000 });\n    });\n  },\n");
// The same 500 page, when the error page is the defect: the script lists 500 in allowStatus and is judged.
const DEFECT_6 = DEFECT_2.replace('Replay self-test: a defect that does not happen on the demo page, so its replay says NOT REPRODUCED.', 'Replay self-test: an error page that is the defect, listed in allowStatus, so its replay says REPRODUCED.')
  .replace('Defect 2: a task without a comma is dropped', 'Defect 6: the page answers 500')
  .replace("start: '/app.html',", "start: '/error.html',\n  allowStatus: [500],")
  .replace(/  run: async[\s\S]*\n  },\n/, "  run: async ({ page, check, expect }) => {\n    await check('The New task form shows', async () => {\n      await expect(page.getByRole('heading', { name: 'New task' })).toBeVisible({ timeout: 1000 });\n    });\n  },\n");
// A step that opens a page the app fails on, mid-run: the check is not judged on it.
const DEFECT_7 = DEFECT_5.replace('a start page that answered 500', 'a page that answered 500 mid-run')
  .replace('Defect 5:', 'Defect 7:')
  .replace("start: '/error.html',", "start: '/app.html',")
  .replace("run: async ({ page, check, expect }) => {\n", "run: async ({ page, step, check, expect }) => {\n    await step('Open the report', async () => { await page.goto('/error.html'); });\n");
// Round 2: a defect that is the error page, in an old script with no allowStatus. While the app's ready page
// works, the 500 is the page's own and the check that fails on it stays REPRODUCED; while the app is down
// (the ready page fails too), it is NOT RUN.
const DEFECT_10 = DEFECT_6.replace('Replay self-test: an error page that is the defect, listed in allowStatus, so its replay says REPRODUCED.', 'Replay self-test: an error page that is the defect, with no allowStatus: REPRODUCED while the app is up, NOT RUN while it is down.')
  .replace('Defect 6:', 'Defect 10:')
  .replace('\n  allowStatus: [500],', '');
// A 404 the app chose (a removed record): a check that passes on it keeps its verdict, with a NOTE.
const DEFECT_11 = DEFECT_2.replace('Replay self-test: a defect that does not happen on the demo page, so its replay says NOT REPRODUCED.', 'Replay self-test: a check that passes on a 404 the app chose, so its replay says NOT REPRODUCED with a NOTE.')
  .replace('Defect 2: a task without a comma is dropped', 'Defect 11: a removed task still opens')
  .replace(/  run: async[\s\S]*\n  },\n/, "  run: async ({ page, step, check, expect }) => {\n    await step('Open the removed task', async () => { await page.goto('/removed.html'); });\n    await check('The page says the task is gone', async () => {\n      await expect(page.getByText('This task was removed')).toBeVisible({ timeout: 1000 });\n    });\n  },\n");

function selftestPlaywright() {
  const flag = flagValue('playwright');
  if (flag) return expandHome(flag);
  const r = spawnSync(process.execPath, [LOADER, 'where'], { encoding: 'utf8' });
  if (r.status === 0) { try { const w = JSON.parse(r.stdout); if (w.playwright) return w.playwright; } catch { /* not JSON */ } }
  // Never a QA_HOME inside the repository: its .runtime is the repo's code, and the loader refuses it.
  const runtime = path.join(QA_HOME, '.runtime');
  return !homeInRepository() && existsSync(path.join(runtime, 'node_modules')) ? runtime : null;
}

function runAsync(cmd, args, { cwd, env }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => resolve({ code: -1, out: `${out}\n${e.message}` }));
    child.on('close', (code) => resolve({ code, out }));
  });
}

async function selftest() {
  const demo = path.join(HERE, 'clip-demo');
  if (!existsSync(path.join(demo, 'app.html')) || !existsSync(path.join(demo, 'bug-demo.mjs'))) {
    return stop('NOT RUN', "this copy ships no clip-demo/ folder; run the self-test from bug-video's copy");
  }
  const pw = selftestPlaywright();
  if (!pw) return stop('NOT RUN', `no Playwright found (--playwright=<dir>, the loader's, or ${QA_HOME}/.runtime)`);

  const tmp = real(mkdtempSync(path.join(os.tmpdir(), 'qa-replay-selftest-')));
  const page = readFileSync(path.join(demo, 'app.html'));
  // Round 2: appDown makes every page answer 503, as an app that is down; / is the ready page the runner
  // looks at when a page answered an error.
  let appDown = false;
  // Round 3, a project that signs in: /login sets the session cookie, /dash is the ready page (its signal
  // shows only signed in; it sets a cookie of its own and counts its visits, or answers 500 with dashDown),
  // /orders answers 401 signed out or with ?expired, /seen says whether the ready page's cookie reached the clip.
  let dashDown = false;
  let dashHits = 0;
  const cookieOf = (req, name) => (new RegExp(`(?:^|; )${name}=(\\w+)`).exec(req.headers.cookie || '') || [])[1] || null;
  const html = (res, code, body, headers = {}) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', ...headers }); res.end(`<!doctype html><html><body><main>${body}</main></body></html>`); };
  const server = http.createServer((req, res) => {
    const where = req.url.split('?')[0];
    if (appDown && where !== '/die') { res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body><h1>Service Unavailable</h1></body></html>'); return; }
    if (where === '/login') return html(res, 200, '<h1>Signed in</h1>', { 'set-cookie': `user=${new URL(req.url, 'http://x').searchParams.get('u')}; Path=/` });
    if (where === '/dash') {
      dashHits += 1;
      if (dashDown) return html(res, 500, '<h1>Internal Server Error</h1>');
      return html(res, 200, `<h1>Dashboard</h1>${cookieOf(req, 'user') ? '<div id="signed-in"></div>' : ''}`, { 'set-cookie': 'seen=1; Path=/' });
    }
    // A session the app no longer takes on this page (?expired), while the ready page still works.
    if (where === '/orders') return cookieOf(req, 'user') && !req.url.includes('expired') ? html(res, 200, '<h1>Orders</h1>') : html(res, 401, '<h1>Sign in</h1>');
    // Round 4: /die makes the app answer 503 from then on; /idb-login keeps the session in IndexedDB, and
    // /idb-home shows its signal only with it; /to-orders sends a signed-in user on to /orders.
    if (where === '/die') { appDown = true; return html(res, 200, '<h1>Bye</h1>'); }
    if (where === '/idb-login') return html(res, 200, "<h1>Signing in</h1><script>const r = indexedDB.open('auth', 1); r.onupgradeneeded = () => r.result.createObjectStore('t'); r.onsuccess = () => { const tx = r.result.transaction('t', 'readwrite'); tx.objectStore('t').put('token', 'k'); tx.oncomplete = () => { const d = document.createElement('div'); d.id = 'stored'; document.body.appendChild(d); }; };</script>");
    if (where === '/idb-home') return html(res, 200, "<h1>Home</h1><script>const r = indexedDB.open('auth', 1); r.onupgradeneeded = () => r.result.createObjectStore('t'); r.onsuccess = () => { const g = r.result.transaction('t').objectStore('t').get('k'); g.onsuccess = () => { if (g.result) { const d = document.createElement('div'); d.id = 'signed-in'; document.body.appendChild(d); } }; };</script>");
    if (where === '/to-orders') { res.writeHead(302, { location: '/orders' }); res.end(); return; }
    if (where === '/seen') return html(res, 200, `<h1>${cookieOf(req, 'seen') ? 'The dashboard was seen' : 'Not seen yet'}</h1>`);
    if (appDown) { res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body><h1>Service Unavailable</h1></body></html>'); return; }
    if (req.url.split('?')[0] === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page); return; }
    if (req.url.split('?')[0] === '/removed.html') { res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body><main><h1>Not found</h1><p>This task was removed</p></main></body></html>'); return; }
    if (req.url.split('?')[0] === '/app.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page); return; }
    // An app that failed (recheck R02): a generic error page, with no heading of the demo page on it.
    if (req.url.split('?')[0] === '/error.html') { res.writeHead(500, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body><main><h1>Internal Server Error</h1></main></body></html>'); return; }
    res.writeHead(404); res.end('not found');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  const qaHome = path.join(tmp, 'qa');
  const checkout = path.join(tmp, 'checkout');
  const home = path.join(qaHome, 'replay-selftest');
  const ticket = path.join(home, 'tickets', 'DEMO-1');
  mkdirSync(checkout, { recursive: true });
  mkdirSync(home, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: checkout });
  writeFileSync(path.join(home, 'qa.config.mjs'), `export default {
  project: 'replay-selftest',
  match: { path: ${JSON.stringify(checkout)} },
  app: { baseURL: 'http://127.0.0.1:${port}', start: 'nothing to start: the replay self-test serves the demo page' },
  login: null,
  browser: { playwright: ${JSON.stringify(pw)} },
};
`);
  const env = { ...process.env, QA_HOME: qaHome };
  delete env.QA_CONFIG;

  let good = true;
  const ok = (name) => console.log(`ok ${name}`);
  const fail = (name, why) => { good = false; console.log(`FAIL ${name}: ${why}`); };
  const expectRun = async (name, cmd, args, { cwd = checkout, code = 0, has = [] } = {}) => {
    const t0 = Date.now();
    const r = await runAsync(cmd, args, { cwd, env });
    const missing = has.filter((s) => !r.out.includes(s));
    if (r.code !== code || missing.length) {
      fail(name, `exit ${r.code} (wanted ${code})${missing.length ? `, missing ${missing.map((s) => JSON.stringify(s)).join(', ')}` : ''}\n${r.out.trim().split('\n').map((l) => `    ${l}`).join('\n')}`);
    } else ok(`${name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    if (flags.includes('--verbose')) console.log(r.out.trim().split('\n').map((l) => `    ${l}`).join('\n'));
  };

  try {
    await expectRun('install into a ticket folder', process.execPath, [path.join(HERE, 'replay.mjs'), 'install', ticket], { cwd: tmp, has: ['INSTALLED:'] });
    const repros = path.join(ticket, REPROS);
    const command = path.join(repros, 'replay');
    const same = KIT_FILES.every((f) => existsSync(path.join(repros, KIT_DIR, f)) && readFileSync(path.join(repros, KIT_DIR, f)).equals(readFileSync(path.join(HERE, f))));
    const top = readdirSync(ticket);
    if (!same) fail('the copies', `${repros}/${KIT_DIR} does not hold exact copies of ${KIT_FILES.join(', ')}`);
    else if (!existsSync(command) || !(statSync(command).mode & 0o100)) fail('the command', `${command} is missing or not executable`);
    else if (top.join() !== REPROS) fail('the folder', `the ticket folder's top holds ${top.join(', ')}; the copy step writes only into ${REPROS}/`);
    else ok('the copies match their sources, the command is executable, and both sit in repros/');

    copyFileSync(path.join(demo, 'bug-demo.mjs'), path.join(repros, 'defect-1.mjs'));
    writeFileSync(path.join(repros, 'defect-2.mjs'), DEFECT_2);
    writeFileSync(path.join(repros, 'defect-4.mjs'), DEFECT_4);
    writeFileSync(path.join(repros, 'groups.json'), `${JSON.stringify({ sha: 'selftest', set: 'bugfix-prompt-selftest', groups: [{ group: 1, defects: [1, 2] }, { group: 2, defects: [3], noReplay: [3] }, { group: 3, defects: [4] }] }, null, 2)}\n`);

    await expectRun('replay 1 reproduces', command, ['1'], { has: ['RESULT: REPRODUCED', 'TIME:', 'DEFECT 1: REPRODUCED'] });
    await expectRun('replay group 1 runs both defects', command, ['group', '1'], { has: ['(groups.json, bugfix-prompt-selftest)', 'DEFECT 1: REPRODUCED', 'DEFECT 2: NOT REPRODUCED', 'GROUP 1: 1 REPRODUCED, 1 NOT REPRODUCED'] });
    await expectRun('replay group 2 lists its defect without running it', command, ['group', '2'], { has: ['DEFECT 3: NO REPLAY', 'GROUP 2: 1 NO REPLAY'] });
    await expectRun('replay group 3: a locator that matches two elements is a script error', command, ['group', '3'], { code: 2, has: ['strict mode violation', 'DEFECT 4: SCRIPT ERROR', 'GROUP 3: 1 SCRIPT ERROR'] });
    await expectRun('replay with no argument lists the scripts and groups', command, [], { has: ['defect scripts in', ': 1, 2, 4', 'group 1: defects 1, 2'] });
    // Recheck R02: a page the app answered with an error status is NOT RUN unless the script's allowStatus lists it.
    {
      writeFileSync(path.join(repros, 'defect-5.mjs'), DEFECT_5);
      writeFileSync(path.join(repros, 'defect-6.mjs'), DEFECT_6);
      writeFileSync(path.join(repros, 'defect-7.mjs'), DEFECT_7);
      const groups = JSON.parse(readFileSync(path.join(repros, 'groups.json'), 'utf8'));
      groups.groups.push({ group: 4, defects: [5, 7] }, { group: 5, defects: [6] });
      writeFileSync(path.join(repros, 'groups.json'), `${JSON.stringify(groups, null, 2)}\n`);
      await expectRun('replay group 4: a page the app answered 500 on is NOT RUN, never NOT REPRODUCED', command, ['group', '4'], { code: 3, has: ['answered 500', 'DEFECT 5: NOT RUN', 'DEFECT 7: NOT RUN', 'GROUP 4: 2 NOT RUN'] });
      await expectRun('replay 6: an error page listed in the script\'s allowStatus is judged', command, ['6'], { has: ['RESULT: REPRODUCED', 'DEFECT 6: REPRODUCED'] });
      // Round 2: the ready page decides whether an error page is the app's own answer or the app being down.
      writeFileSync(path.join(repros, 'defect-10.mjs'), DEFECT_10);
      writeFileSync(path.join(repros, 'defect-11.mjs'), DEFECT_11);
      await expectRun('replay 10: a page\'s own 500, with the app up, keeps a failed check\'s REPRODUCED', command, ['10'], { has: ['RESULT: REPRODUCED', 'answered 500', 'DEFECT 10: REPRODUCED'] });
      await expectRun('replay 11: a check that passes on a 404 the app chose keeps NOT REPRODUCED, with a NOTE', command, ['11'], { has: ['RESULT: NOT REPRODUCED', 'NOTE: check "The page says the task is gone" passed on a page that /removed.html answered 404', 'DEFECT 11: NOT REPRODUCED'] });
      appDown = true;
      try {
        await expectRun('replay 10 while the app is down is NOT RUN', command, ['10'], { code: 3, has: ['RESULT: NOT RUN', 'the app or this account is down', 'DEFECT 10: NOT RUN'] });
      } finally { appDown = false; }
    }
    // refresh: a current copy is left alone; an older runner is replaced, and nothing else in repros/ changes.
    const replayJs = path.join(HERE, 'replay.mjs');
    await expectRun('refresh leaves a current copy', process.execPath, [replayJs, 'refresh', ticket], { cwd: tmp, has: ['CURRENT:'] });
    const kitRunner = path.join(repros, KIT_DIR, 'clip-runner.mjs');
    writeFileSync(kitRunner, readFileSync(kitRunner, 'utf8').replace(/^const VERDICT_LOGIC = \d+;$/m, '// (a runner from before the verdict logic had a version)'));
    const others = ['defect-1.mjs', 'defect-2.mjs', 'defect-4.mjs', 'groups.json'].map((f) => [f, readFileSync(path.join(repros, f))]);
    await expectRun('refresh installs again over an older runner', process.execPath, [replayJs, 'refresh', ticket], { cwd: tmp, has: ['REFRESHED:', 'verdict logic 1 to'] });
    if (!readFileSync(kitRunner).equals(readFileSync(RUNNER))) fail('refresh', 'the runner in the ticket folder is not the current one');
    else if (!others.every(([f, b]) => readFileSync(path.join(repros, f)).equals(b))) fail('refresh', 'a defect script or groups.json changed');
    else ok('refresh replaced the runner and left the defect scripts and groups.json as they were');
    await expectRun('refresh leaves a ticket folder with no copy', process.execPath, [replayJs, 'refresh', path.join(home, 'tickets', 'DEMO-2')], { cwd: tmp, has: ['NO KIT:'] });
    await expectRun('replay 9 has no script', command, ['9'], { code: 3, has: ['DEFECT 9: NO SCRIPT'] });
    await expectRun('replay group 7 is not a group', command, ['group', '7'], { code: 64, has: ['no group 7'] });
    await expectRun('replay outside the checkout is not run', command, ['1'], { cwd: tmp, code: 3, has: ['RESULT: NOT RUN', 'inside the checkout'] });
    await expectRun('install refuses a folder outside the QA home', process.execPath, [path.join(HERE, 'replay.mjs'), 'install', path.join(tmp, 'elsewhere')], { cwd: tmp, code: 64, has: ['not a ticket folder'] });
    const linked = path.join(home, 'tickets', 'DEMO-LINK');
    mkdirSync(path.join(checkout, 'notes'), { recursive: true });
    symlinkSync(path.join(checkout, 'notes'), linked);
    await expectRun('install refuses a ticket folder that links into a checkout', process.execPath, [path.join(HERE, 'replay.mjs'), 'install', linked], { cwd: tmp, code: 64, has: ['not a ticket folder', 'is a link'] });
    if (readdirSync(path.join(checkout, 'notes')).length) fail('the linked folder', `install wrote into ${path.join(checkout, 'notes')}`);
    writeFileSync(path.join(repros, 'groups.json'), JSON.stringify({ sha: 'selftest', groups: [{ group: 1, defects: [1] }, { group: 2, defects: [1] }] }));
    await expectRun('a defect in two groups is refused', command, ['group', '1'], { code: 2, has: ['RESULT: SCRIPT ERROR', 'defect 1 is in group 1 and group 2'] });
    // Round 3: what the runner asks when a page answered an error, in a project that signs in.
    {
      writeFileSync(path.join(home, 'qa.config.mjs'), `export default {
  project: 'replay-selftest',
  match: { path: ${JSON.stringify(checkout)} },
  app: { baseURL: 'http://127.0.0.1:${port}', start: 'nothing to start: the replay self-test serves the demo page', ready: { path: '/dash', waitFor: '#signed-in', goneText: null, timeoutMs: 3000, allowStatus: [] } },
  users: { default: 'alpha', list: [{ id: 'alpha' }] },
  async login({ page, baseURL, user }) { await page.goto(baseURL + '/login?u=' + user); },
  browser: { playwright: ${JSON.stringify(pw)} },
};
`);
      const clip = (name, kind, body, extra = '') => {
        const file = path.join(repros, `r3-${name}.mjs`);
        writeFileSync(file, `export default { kind: '${kind}', title: 'Round 3 ${name}', expected: 'As the check says', actual: 'Not so', start: '/app.html', slowMo: 0, stepPause: 0, settle: 0, tickHold: 0, ${extra}
  run: async ({ page, context, step, check, expect, loginAs }) => { ${body} } };\n`);
        return file;
      };
      const replayOf = (file) => [RUNNER, file, '--replay'];
      // A 401 in a signed-in clip: the sign-in did not hold, never the app's own answer.
      await expectRun('a signed-in check on a page that answered 401 is NOT RUN', process.execPath, replayOf(clip('lost-session', 'bug', "await step('Open the orders', async () => { await page.goto('/orders?expired=1'); }); await check('Orders show', async () => { await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible({ timeout: 500 }); });")), { code: 3, has: ['RESULT: NOT RUN', 'a signed-in clip never judges a page that asks it to sign in'] });
      // A signed-out clip has no account to open the ready page with: the health check says whether the app is up.
      await expectRun('a signed-out clip asks the health check, and a 404 the app chose keeps its verdict', process.execPath, replayOf(clip('signed-out', 'pass', "await step('Open the removed task', async () => { await page.goto('/removed.html'); }); await check('The page says the task is gone', async () => { await expect(page.getByText('This task was removed')).toBeVisible({ timeout: 500 }); });", 'user: false,')), { has: ['RESULT: VERIFIED', "running the config's health checks", 'NOTE: check "The page says the task is gone" passed on a page that /removed.html answered 404'] });
      // The ready page in a browser of its own, asked once: its cookie never reaches the clip.
      dashHits = 0;
      await expectRun('the ready page is opened once, in a browser of its own', process.execPath, replayOf(clip('probe-once', 'pass', "await step('Open the removed task', async () => { await page.goto('/removed.html'); }); await check('Gone, once', async () => { await expect(page.getByText('This task was removed')).toBeVisible({ timeout: 500 }); }); await step('Open it again', async () => { await page.goto('/removed.html?again'); }); await check('Gone, twice', async () => { await expect(page.getByText('This task was removed')).toBeVisible({ timeout: 500 }); }); await step('Open the seen page', async () => { await page.goto('/seen'); }); await check('The ready page left nothing behind', async () => { await expect(page.getByRole('heading', { name: 'Not seen yet' })).toBeVisible({ timeout: 500 }); });")), { has: ['RESULT: VERIFIED', '3 checks passed'] });
      if (dashHits !== 1) fail('the ready page is opened once', `the ready page was opened ${dashHits} times`);
      else ok('the ready page was opened once for two checks');
      // The ready page is the page under test: the health check tells its own 500 from the app being down.
      dashDown = true;
      try {
        await expectRun('a 500 on the ready page itself, with the app up, keeps a failed check\'s REPRODUCED', process.execPath, replayOf(clip('ready-is-tested', 'bug', "await check('The dashboard shows', async () => { await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible({ timeout: 500 }); });", "start: '/dash',")), { has: ['RESULT: REPRODUCED', '/dash answered 500'] });
      } finally { dashDown = false; }
      // Round 4.
      const signInConfig = ({ ready = "{ path: '/dash', waitFor: '#signed-in', goneText: null, timeoutMs: 3000, allowStatus: [] }", login = "await page.goto(baseURL + '/login?u=' + user);", app = '', browser = '' } = {}) => writeFileSync(path.join(home, 'qa.config.mjs'), `export default {
  project: 'replay-selftest',
  match: { path: ${JSON.stringify(checkout)} },
  app: { baseURL: 'http://127.0.0.1:${port}', start: 'nothing to start: the replay self-test serves the demo page', ready: ${ready}${app} },
  users: { default: 'alpha', list: [{ id: 'alpha' }] },
  async login({ page, baseURL, user }) { ${login} },
  browser: { playwright: ${JSON.stringify(pw)}${browser} },
};
`);
      const removed = "await step('Open the removed task', async () => { await page.goto('/removed.html'); }); await check('The page says the task is gone', async () => { await expect(page.getByText('This task was removed')).toBeVisible({ timeout: 500 }); });";
      // A session kept in IndexedDB (browser.saveIndexedDB): the ready page's browser gets it too.
      signInConfig({ ready: "{ path: '/idb-home', waitFor: '#signed-in', goneText: null, timeoutMs: 3000, allowStatus: [] }", login: "await page.goto(baseURL + '/idb-login'); await page.locator('#stored').waitFor({ state: 'attached' });", browser: ', saveIndexedDB: true' });
      await expectRun('a sign-in kept in IndexedDB reaches the ready page\'s browser', process.execPath, replayOf(clip('idb', 'pass', removed)), { has: ['RESULT: VERIFIED', 'NOTE: check "The page says the task is gone" passed on a page that /removed.html answered 404'] });
      // A ready page that sends a signed-in user elsewhere is named as such, not as a lost sign-in.
      signInConfig({ ready: "{ path: '/to-orders', waitFor: null, goneText: null, timeoutMs: 3000, allowStatus: [] }" });
      await expectRun('a ready page that sends the user elsewhere says so', process.execPath, replayOf(clip('ready-moves', 'pass', removed)), { code: 3, has: ['RESULT: NOT RUN', 'sent this user to /orders (set ready.path to the signed-in page)', 'could not tell whether the app is up'] });
      // A health check that reads the ready page itself: a server that still answers it is up.
      signInConfig({ app: `, healthChecks: [{ name: 'web', command: ${JSON.stringify(`"${process.execPath}" -e "fetch('http://127.0.0.1:${port}/dash').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"`)} }]` });
      dashDown = true;
      try {
        await expectRun('a health check that reads the failing ready page still finds the app up', process.execPath, replayOf(clip('health-on-ready', 'bug', "await check('The dashboard shows', async () => { await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible({ timeout: 500 }); });", "start: '/dash',")), { has: ['RESULT: REPRODUCED', '/dash answered 500', 'the server answers the ready page'] });
      } finally { dashDown = false; }
      signInConfig();
      // A popup read through count(): judged on the popup's page.
      await expectRun('a check that counts on a page the script opened is judged on that page', process.execPath, replayOf(clip('count-popup', 'bug', "let other; await step('Open the report beside it', async () => { other = await context.newPage(); await other.goto('/error.html'); }); await check('The report has no New task form', async () => { expect(await other.getByRole('heading', { name: 'New task' }).count()).toBe(0); });")), { code: 3, has: ['RESULT: NOT RUN', '/error.html answered 500'] });
      // An "up" answer is not kept past --probe-ttl: an app that dies after it is asked again.
      try {
        await expectRun('an app that dies after an earlier "up" is asked again', process.execPath, [...replayOf(clip('dies', 'bug', "await step('The app dies', async () => { await page.goto('/die'); await page.goto('/app.html'); }); await check('The New task form shows', async () => { await expect(page.getByRole('heading', { name: 'New task' })).toBeVisible({ timeout: 500 }); });", "start: '/removed.html',")), '--probe-ttl=0'], { code: 3, has: ['RESULT: NOT RUN', 'answered 503 too'] });
      } finally { appDown = false; }
    }
  } finally {
    server.close();
  }
  if (good) rmSync(tmp, { recursive: true, force: true });
  else console.log(`the self-test's files are kept in ${tmp}`);
  console.log(`SELFTEST: ${good ? 'ok' : 'FAILED'}`);
  return good ? 0 : 1;
}

// ---------------------------------------------------------------------------------------------------------

let code;
if (flags.includes('--help')) code = usage();
else if (flags.includes('--selftest')) code = await selftest();
else if (positional[0] === 'install') code = install(positional[1]);
else if (positional[0] === 'refresh') code = refresh(positional[1]);
else if (!TICKET_DIR) code = usage(`this is a skill's copy. Replay with the ticket folder's copy, "<ticket folder>/repros/replay"; put it there with: node "${path.join(HERE, 'replay.mjs')}" install <ticket folder>`);
else if (!positional.length) code = list();
else if (positional[0] === 'group') code = positional.length === 2 ? await replayGroup(positional[1]) : usage('"replay group" takes one group number: replay group 1');
else if (positional.length === 1) code = await replayOne(positional[0]);
else code = usage();
process.exitCode = code;
