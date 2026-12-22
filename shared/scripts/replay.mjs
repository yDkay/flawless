#!/usr/bin/env node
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
//   node replay.mjs refresh <ticket folder>   install again when the folder's copy is incomplete (REPAIRED), or its
//                                             runner has an older verdict logic than this copy's or it records no
//                                             sha256 of one of its files (REFRESHED); never touches the defect
//                                             scripts or groups.json, and names each one whose pasted helpers hold
//                                             one Flawless took back (RETIRED: its replay is a SCRIPT ERROR)
// sync: leave out from here
//   node replay.mjs --selftest kit            the copy step and refresh on broken copies, no browser
//   node replay.mjs --selftest [--verbose]    install into a temp ticket folder and replay the demo page
//                                             (it serves the clip-demo/ folder beside this file)
// sync: leave out to here
//
// The copy step stages the new copy in repros/.replay.new-<pid>-<random>/, checks that it loads, and only
// then swaps it in for .replay/ (and the command for repros/replay), so a stop part way never leaves a mix:
// the old copy, or the new one, and when a stop falls between the two renames, the next copy step or refresh
// puts the old one back before it decides. It writes into no file that is already there, refuses a repros/,
// a command, a .replay/ or a file in it that is a link, and runs one at a time per ticket folder
// (repros/.replay.lock, waited for at most 45 s, whatever stands in its place). A file of the user's in the
// old .replay/ is never deleted: the old copy moves with it to <ticket>/superseded/<stamp>/repros/.replay/
// (KEPT: line). Whether a copy is complete is the loader's kitState: every file there, each as installed.json
// recorded it (sha256), the command executable, and the copy loads.
//
// Flags after the defect or the group (--headed, --slow=<ms>, --size=WxH, --out=<dir>, --playwright=<dir>)
// go to the runner. Exit codes: the runner's (0 a verdict, 1 FAILED, 2 SCRIPT ERROR, 3 NOT RUN), the highest
// of a group's runs; 2 also for a groups.json that is not valid; 64 a usage error.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { accessSync, chmodSync, constants, copyFileSync, utimesSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = path.join(HERE, 'clip-runner.mjs');
const LOADER = path.join(HERE, 'qa-config.mjs');
const KIT_DIR = '.replay';
const REPROS = 'repros';
// The copy in a ticket folder sits in <ticket>/repros/.replay/; a skill's copy sits in <skill>/scripts/.
const TICKET_DIR = path.basename(HERE) === KIT_DIR && path.basename(path.dirname(HERE)) === REPROS ? path.dirname(path.dirname(HERE)) : null;

// QA_HOME as the loader resolves it, so the two never read a different folder (a bare ~, say); and the kit
// check the loader shares with tidy. A ticket folder's copy whose loader does not load says so, and how to
// mend it, instead of a stack trace.
const NEEDS = ['homeInRepository', 'KIT_FILES', 'kitState', 'probeKit', 'QA_HOME', 'retiredInScript', 'ticketFolder'];
let loader;
try {
  loader = await import('./qa-config.mjs');
  const gone = NEEDS.filter((k) => !(k in loader));
  if (gone.length) throw new Error(`the config loader beside it is from another version: it has no ${gone.join(', ')}`);
} catch (e) {
  let from = null;
  try { from = JSON.parse(readFileSync(path.join(HERE, 'installed.json'), 'utf8')).from; } catch { /* none recorded */ }
  const skill = typeof from === 'string' && existsSync(path.join(from, 'replay.mjs')) ? from : "<a skill's scripts folder>";
  const why = String(e && e.message ? e.message : e).split('\n')[0];
  console.log('RESULT: NOT RUN');
  console.log(`DETAIL: ${TICKET_DIR ? `this ticket folder's replay command is incomplete (${why}); mend it with: node "${path.join(skill, 'replay.mjs')}" refresh "${TICKET_DIR}"` : `the config loader beside this copy does not load (${why})`}`);
  process.exit(3);
}
const { homeInRepository, KIT_FILES, kitState, probeKit, QA_HOME, retiredInScript, ticketFolder } = loader;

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
  node replay.mjs refresh <ticket folder>`);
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

// One replay: the runner's own lines pass through, and its result comes on a channel of its own (fd 3), so a line
// the script printed is never read as the verdict. holds: the users whose sign-in a replay of this command found to
// hold, so a group asks once per user.
const holds = new Set();
function runReplay(script) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [RUNNER, script, '--replay', ...flags], { stdio: ['ignore', 'pipe', 'inherit', 'pipe'], env: { ...process.env, FLAWLESS_RESULT_FD: '3', FLAWLESS_HOLDS: JSON.stringify([...holds]) } });
    let told = '';
    child.stdout.on('data', (d) => process.stdout.write(d));
    child.stdio[3].on('data', (d) => { told += d; });
    child.on('error', (e) => resolve({ result: 'NOT RUN', code: 3, detail: e.message }));
    child.on('close', (code) => {
      const lines = told.trim().split('\n');
      const result = lines.pop();
      for (const l of lines) if (l.startsWith('holds ')) holds.add(l.slice(6));
      if (Object.keys(EXIT).includes(result)) resolve({ result, code: code ?? 3 });
      else resolve({ result: 'SCRIPT ERROR', code: code || 2, detail: `the runner ended with no result (exit ${code})` });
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
if [ ! -f "$(dirname "$0")/.replay/replay.mjs" ]; then
  echo "RESULT: NOT RUN"
  from=$(sed -n 's/^  "from": "\\(.*\\)",$/\\1/p' "$(dirname "$0")/.replay/installed.json" 2>/dev/null)
  printf 'DETAIL: this ticket folder%ss replay command is incomplete (no .replay/replay.mjs beside it); mend it with: node "%s/replay.mjs" refresh "%s"\\n' "'" "\${from:-<a skill folder>/scripts}" "$(cd "$(dirname "$0")/.." && pwd)"
  exit 3
fi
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

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const isLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };
const lexists = (p) => { try { lstatSync(p); return true; } catch { return false; } };
const alive = (pid) => { if (pid === process.pid) return true; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// What a stopped copy step left in repros/: a staged copy, a retired one, or a staged command, named with the
// pid of the step that made it. Only those whose step is gone are removed, so two at once never meet.
const LEFTOVER = /^(?:\.replay\.(?:new|old)|\.replay-command\.new)-(\d+)-[0-9a-f]+$/;
// A copy step stopped between its two renames (.replay to .replay.old-*, then the staged copy to .replay)
// leaves no .replay: the retired copy, when there is exactly one whose step is gone, goes back first. Then
// the rest of what stopped steps left is removed. Run with the kit lock held.
function mendLeftovers(repros) {
  if (!existsSync(repros) || isLink(repros)) return;
  const kit = path.join(repros, KIT_DIR);
  const gone = readdirSync(repros).filter((n) => { const m = LEFTOVER.exec(n); return m && !alive(Number(m[1])); });
  const retired = gone.filter((n) => n.startsWith(`${KIT_DIR}.old-`));
  if (!lexists(kit) && retired.length === 1) renameSync(path.join(repros, retired[0]), kit);
  for (const n of gone) {
    const p = path.join(repros, n);
    if (!lexists(p)) continue;
    if (n.startsWith(`${KIT_DIR}.old-`)) { try { retireKit(repros, p); } catch (e) { console.log(`NOTE: the old copy stays in ${p}: ${e.code || e.message}`); } }
    else rmSync(p, { recursive: true, force: true });
  }
}

// A retired copy goes, unless it holds something that is not the kit's (a note, .DS_Store, a folder of the
// user's): then the whole copy moves to the ticket folder's superseded/<stamp>/repros/.replay/ (a place of its
// own, apart from where tidy retires a top-level .replay/), never deleted, and each such name is printed.
// When superseded/ is a link, leads out of the ticket folder, or cannot be written (a file, read-only), the
// copy goes to repros/replay-kit-<stamp>/ instead. The new copy is in place by then: a retire that fails
// never fails the copy step; the old copy then stays as it is, named, for the next one to retire.
const KIT_OWN = new Set([...KIT_FILES, 'installed.json']);
function retireKit(repros, dir) {
  const theirs = readdirSync(dir).filter((n) => !KIT_OWN.has(n)).sort();
  if (!theirs.length) { rmSync(dir, { recursive: true, force: true }); return; }
  const ticket = path.dirname(repros);
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  const superseded = path.join(ticket, 'superseded');
  const inside = (p) => { try { return realpathSync(p).startsWith(realpathSync(ticket) + path.sep); } catch { return false; } };
  const moveTo = (to) => { mkdirSync(path.dirname(to), { recursive: true }); renameSync(dir, to); return to; };
  let to = null;
  if (!isLink(superseded) && (!lexists(superseded) || inside(superseded))) {
    let at = path.join(superseded, stamp, REPROS, KIT_DIR);
    for (let n = 2; lexists(at); n++) at = path.join(superseded, `${stamp}-${n}`, REPROS, KIT_DIR);
    try { to = moveTo(at); } catch { /* not writable: repros/ below */ }
  }
  if (!to) {
    let at = path.join(repros, `replay-kit-${stamp}`);
    for (let n = 2; lexists(at); n++) at = path.join(repros, `replay-kit-${stamp}-${n}`);
    try { to = moveTo(at); } catch (e) {
      console.log(`KEPT: ${theirs.join(', ')} (not part of the replay command) stay in ${dir}: it could not be moved (${e.code || e.message})`);
      return;
    }
  }
  console.log(`KEPT: ${theirs.join(', ')} (not part of the replay command) moved with the old copy to ${to}`);
}

// One copy step or refresh at a time in a ticket folder: repros/.replay.lock, created with O_EXCL, holds the
// owner's pid, host and start. A lock whose pid is gone on this host, or older than 10 minutes, is stale and
// taken over. Waits up to 45 s, then gives up (the caller prints NOT RUN). Only a lock really taken away goes
// on at once: anything else in its place (a folder, a link to nowhere, a file it cannot read or remove) is
// waited for like a held one, and the line then names it and why; it is never deleted.
const KIT_LOCK = '.replay.lock';
// A lock is stale when its pid is gone on this host; when it is empty or unreadable as "<pid> <host> <ms>"
// and more than 5 s old (a kill between the open and the write); or when it is more than 10 minutes from now
// either way, by the file's time (a clock ahead on another machine of a synced folder).
function staleLock(owner, mtimeMs, maxMs) {
  const age = Math.abs(Date.now() - mtimeMs);
  const m = /^(\d+) (\S+) \d+$/.exec(owner.trim());
  if (!m) return age > 5000;
  if (m[2] === os.hostname() && !alive(Number(m[1]))) return true;
  return age > maxMs;
}
function withKitLock(repros, fn, waitMs = 45000) {
  const file = path.join(repros, KIT_LOCK);
  const me = `${process.pid} ${os.hostname()} ${Date.now()}`;
  // 45 s, so a refresh run as a plain Bash call (2 minutes by default) prints its NOT RUN line in time.
  const deadline = Date.now() + waitMs;
  for (;;) {
    try { writeFileSync(file, me, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    let owner = null;
    let why = '';
    try {
      owner = readFileSync(file, 'utf8');
      if (staleLock(owner, statSync(file).mtimeMs, 10 * 60000) && readFileSync(file, 'utf8') === owner) { rmSync(file); continue; }
    } catch (e) { if (lexists(file)) why = e.code || e.message; } // nothing there: released or taken meanwhile
    if (Date.now() > deadline) throw new Error(why ? `the lock ${file} cannot be ${owner === null ? 'read' : 'removed'} (${why}); when no other copy step runs, remove it` : `another copy step holds ${file} (${owner ?? 'just released'})`);
    pause(100);
  }
  try { return fn(); } finally { try { if (readFileSync(file, 'utf8') === me) rmSync(file, { force: true }); } catch { /* gone */ } }
}

// The self-test stops a copy step at one of these points (QA_REPLAY_FAULT), the way a kill would: copy:<file>
// after that file is staged, after-retire (between the two renames), after-swap, after-command.
// Only inside the self-test: it also sets QA_REPLAY_FAULT_TOKEN for its child, a value it wrote to
// <QA_HOME>/.replay-fault-token, so the variable alone, exported by hand, does nothing.
const faultOn = (() => {
  const want = process.env.QA_REPLAY_FAULT_TOKEN;
  if (!process.env.QA_REPLAY_FAULT || !want) return false;
  try { return readFileSync(path.join(QA_HOME, '.replay-fault-token'), 'utf8') === want; } catch { return false; }
})();
const fault = (at) => { if (faultOn && process.env.QA_REPLAY_FAULT === at) process.kill(process.pid, 'SIGKILL'); };

function install(target, { locked = false } = {}) {
  if (!target) return usage('install needs the ticket folder: node replay.mjs install <home>/tickets/<TICKET>');
  if (homeInRepository()) return stop('NOT RUN', `QA_HOME is ${QA_HOME}, inside this checkout's repository, which the loader refuses: unset QA_HOME or point it outside the repository.`);
  // Records stay in ~/qa/<project>/: the copy goes into a ticket folder there and nowhere else, by its real
  // path, so a ticket folder (or its repros/) that links into a checkout is refused too.
  const t = ticketFolder(target);
  if (!t.dir) return usage(t.why);
  const dir = t.dir;
  const repros = path.join(dir, REPROS);
  const kit = path.join(repros, KIT_DIR);
  const command = path.join(repros, 'replay');
  const links = [repros, kit, command].filter(isLink);
  if (!links.length && existsSync(kit) && statSync(kit).isDirectory()) {
    // A folder it cannot read is renamed away whole, so a link in it is never followed.
    try { links.push(...readdirSync(kit).map((n) => path.join(kit, n)).filter(isLink)); } catch { /* see above */ }
  }
  if (links.length) return usage(`not installed: ${links[0]} is a link. The replay command goes into the ticket folder's own repros/.`);
  const missing = KIT_FILES.filter((f) => !existsSync(path.join(HERE, f)));
  if (missing.length) return stop('NOT RUN', `this copy has no ${missing.join(', ')} beside it in ${HERE}`);
  if (!locked) {
    try { mkdirSync(repros, { recursive: true }); } catch (e) { return stop('NOT RUN', `the replay command was not installed in ${repros}: ${e.code || e.message}; what was there is left as it was`); }
    try { return withKitLock(repros, () => install(target, { locked: true })); } catch (e) { return stop('NOT RUN', `the replay command was not installed in ${repros}: ${e.message}; what was there is left as it was`); }
  }
  // Staged beside the live copy, checked, then swapped in: nothing is written into a file already there.
  const tag = `${process.pid}-${randomBytes(4).toString('hex')}`;
  const staged = path.join(repros, `${KIT_DIR}.new-${tag}`);
  const retired = path.join(repros, `${KIT_DIR}.old-${tag}`);
  const newCommand = path.join(repros, `.replay-command.new-${tag}`);
  let swapped = false;
  try {
    mendLeftovers(repros);
    mkdirSync(staged);
    const files = {};
    for (const f of KIT_FILES) {
      copyFileSync(path.join(HERE, f), path.join(staged, f), constants.COPYFILE_EXCL);
      chmodSync(path.join(staged, f), statSync(path.join(HERE, f)).mode & 0o777);
      files[f] = sha256(path.join(staged, f));
      fault(`copy:${f}`);
    }
    writeFileSync(newCommand, SHIM, { flag: 'wx', mode: 0o755 });
    chmodSync(newCommand, 0o755);
    // A file system that keeps no execute permission, or is mounted to run nothing: the command could never run.
    try { accessSync(newCommand, constants.X_OK); } catch { throw new Error('its file system does not let a file there be executed, so the command could not run'); }
    writeFileSync(path.join(staged, 'installed.json'), `${JSON.stringify({ installed: new Date().toISOString(), from: HERE, version: pluginVersion(), verdictLogic: verdictLogic(RUNNER), files, command: sha256(newCommand) }, null, 2)}\n`, { flag: 'wx' });
    const bad = probeKit(staged);
    if (bad) throw new Error(`the new copy does not load: ${bad}`);
    if (existsSync(kit)) renameSync(kit, retired);
    fault('after-retire');
    try { renameSync(staged, kit); } catch (e) { if (existsSync(retired)) renameSync(retired, kit); throw e; }
    swapped = true;
    fault('after-swap');
    renameSync(newCommand, command);
    fault('after-command');
  } catch (e) {
    rmSync(staged, { recursive: true, force: true });
    rmSync(newCommand, { force: true });
    return stop('NOT RUN', `the replay command was not ${swapped ? 'fully ' : ''}installed in ${repros}: ${String(e.message || e).split('\n')[0]}${swapped ? '; run the copy step again' : '; what was there is left as it was'}`);
  }
  if (lexists(retired)) { try { retireKit(repros, retired); } catch (e) { console.log(`NOTE: the old copy stays in ${retired}: ${e.code || e.message}`); } }
  console.log(`INSTALLED: ${command}`);
  console.log(`USE: from inside the checkout under test, "${command}" <defect>, or "${command}" group <N>`);
  return 0;
}

// A ticket folder's copy stays as it was installed, so a plugin update never changes it in the middle of a
// fix. Its verdicts may then be older than the skill's: a re-test and a new set of bugfix prompts run this
// first, and it installs again when the folder's runner judges by an older verdict logic (REFRESHED), or when
// the copy is incomplete (REPAIRED: a file missing, cut short, unreadable, not the one installed, a command
// that is not executable, or a copy that does not load; it has no verdicts to keep). Only the four tool files and the command are written, never a defect
// script or groups.json. A folder with no copy is left alone; a copy that is a link is refused, as install
// refuses it.
function refresh(target) {
  if (!target) return usage('refresh needs the ticket folder: node replay.mjs refresh <home>/tickets/<TICKET>');
  const dir = path.resolve(expandHome(target));
  const repros = path.join(dir, REPROS);
  if (verdictLogic(RUNNER) === null) return stop('NOT RUN', `this copy has no clip-runner.mjs beside it in ${HERE}`);
  // A ticket folder's own repros/ is mended (a copy step stopped part way) under the kit lock first.
  if (existsSync(repros) && !isLink(repros) && statSync(repros).isDirectory() && ticketFolder(target).dir) {
    try { return withKitLock(repros, () => { mendLeftovers(repros); return refreshLocked(target, repros); }); } catch (e) { return stop('NOT RUN', `${repros} was not refreshed: ${e.message}; what was there is left as it was`); }
  }
  return refreshLocked(target, repros);
}

function refreshLocked(target, repros) {
  const command = path.join(repros, 'replay');
  const mine = verdictLogic(RUNNER);
  const k = kitState(repros);
  if (k.state === 'none') {
    console.log(`NO KIT: ${repros} holds no replay command; nothing to refresh`);
    return 0;
  }
  if (k.state === 'linked') return usage(`not refreshed: ${k.why.join('; ')}. The replay command goes into the ticket folder's own repros/.`);
  if (k.state === 'complete' && k.verdictLogic >= mine) {
    console.log(`CURRENT: ${command} (verdict logic ${k.verdictLogic})`);
    return retiredScripts(repros);
  }
  const code = install(target, { locked: true });
  if (code !== 0) return code;
  if (k.state === 'partial') console.log(`REPAIRED: ${command} (${k.why.join('; ')}); the defect scripts and groups.json are unchanged`);
  else if (k.verdictLogic < mine) console.log(`REFRESHED: ${command} (verdict logic ${k.verdictLogic} to ${mine}); the defect scripts and groups.json are unchanged`);
  else console.log(`REFRESHED: ${command} (${k.why.join('; ')}; installed again with them); the defect scripts and groups.json are unchanged`);
  return retiredScripts(repros);
}

// One RETIRED line per script beside the command whose pasted helpers hold one Flawless took back. Returns 0.
function retiredScripts(repros) {
  for (const f of readdirSync(repros).filter((x) => x.endsWith('.mjs')).sort()) {
    const file = path.join(repros, f);
    if (!lstatSync(file).isFile()) continue;
    for (const x of retiredInScript(readFileSync(file, 'utf8'))) console.log(`RETIRED: ${f} holds ${x.name}, a helper Flawless took back (${x.why}): its replay is a SCRIPT ERROR until it is built again with page-script.mjs module, once the user has run /flawless:setup and said yes to Warm up again`);
  }
  return 0;
}

// sync: leave out from here
// ---------------------------------------------------------------------------------------------------------
// The kit self-test (--selftest kit, no browser): the copy step and refresh against ticket folders in a
// throwaway QA home, each copy broken a different way. A copy "loads" when its command lists the defects and
// its runner answers --help, which is what a replay needs.

async function selftestKit() {
  const tmp = real(mkdtempSync(path.join(os.tmpdir(), 'qa-replay-kit-')));
  const env = { ...process.env, QA_HOME: path.join(tmp, 'qa') };
  delete env.QA_CONFIG;
  delete env.QA_REPLAY_FAULT;
  delete env.QA_REPLAY_FAULT_TOKEN;
  // The token a child's fault needs (QA_REPLAY_FAULT_TOKEN, given only to the runs that kill themselves).
  const faultToken = randomBytes(8).toString('hex');
  mkdirSync(env.QA_HOME, { recursive: true });
  writeFileSync(path.join(env.QA_HOME, '.replay-fault-token'), faultToken);
  const me = path.join(HERE, 'replay.mjs');
  const run = (cmd, args, extra = {}) => { const r = spawnSync(cmd, args, { cwd: tmp, env: { ...env, ...extra }, encoding: 'utf8' }); return { code: r.status, signal: r.signal, out: `${r.stdout || ''}${r.stderr || ''}` }; };
  let good = true;
  const check = (name, ok, detail) => {
    if (ok) { console.log(`ok ${name}`); return; }
    good = false;
    console.log(`FAIL ${name}: ${String(detail).trim().split('\n').map((l) => `    ${l}`).join('\n')}`);
  };
  let n = 0;
  const fresh = () => { const t = path.join(tmp, 'qa', 'kit-selftest', 'tickets', `K-${++n}`); mkdirSync(t, { recursive: true }); const r = run(process.execPath, [me, 'install', t]); if (r.code !== 0) throw new Error(`install failed: ${r.out}`); return t; };
  const kitOf = (t) => path.join(t, REPROS, KIT_DIR);
  const loads = (t) => {
    const list = run('sh', [path.join(t, REPROS, 'replay')]);
    const runner = run(process.execPath, [path.join(kitOf(t), 'clip-runner.mjs'), '--help']);
    return list.code === 0 && list.out.includes('defect scripts in') && runner.code === 0;
  };
  // Every file of the copy with its sha256, and the top of repros/, so a case can see what changed.
  const sums = (t) => {
    const r = path.join(t, REPROS);
    const out = existsSync(r) ? readdirSync(r).sort().map((f) => `repros/${f}${lstatSync(path.join(r, f)).isFile() ? ` ${sha256(path.join(r, f))}` : ''}`) : [];
    if (existsSync(kitOf(t)) && !lstatSync(kitOf(t)).isSymbolicLink()) for (const f of readdirSync(kitOf(t)).sort()) out.push(`.replay/${f}${lstatSync(path.join(kitOf(t), f)).isFile() ? ` ${sha256(path.join(kitOf(t), f))}` : ' (link)'}`);
    return out.join('\n');
  };
  // A copy as 1.0.2 and the versions before this check left it: an installed.json that records no sha256.
  const unrecorded = (t) => {
    const f = path.join(kitOf(t), 'installed.json');
    const j = JSON.parse(readFileSync(f, 'utf8'));
    delete j.files; delete j.command;
    writeFileSync(f, `${JSON.stringify(j, null, 2)}\n`);
  };
  const refresh = (t) => run(process.execPath, [me, 'refresh', t]);
  const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
  try {
    let t = fresh();
    const rec = JSON.parse(readFileSync(path.join(kitOf(t), 'installed.json'), 'utf8'));
    check('install records each file and the command by sha256', KIT_FILES.every((f) => rec.files?.[f] === sha256(path.join(kitOf(t), f))) && rec.command === sha256(path.join(t, REPROS, 'replay')) && loads(t), JSON.stringify(rec));
    check('install leaves nothing staged beside the copy', readdirSync(path.join(t, REPROS)).sort().join() === '.replay,replay', readdirSync(path.join(t, REPROS)).join(', '));
    let before = sums(t);
    let r = refresh(t);
    check('a complete current copy: CURRENT, every byte as it was', r.code === 0 && /^CURRENT: /m.test(r.out) && sums(t) === before, r.out);

    for (const f of [...KIT_FILES, 'the command']) {
      t = fresh();
      rmSync(f === 'the command' ? path.join(t, REPROS, 'replay') : path.join(kitOf(t), f));
      r = refresh(t);
      check(`missing ${f}: REPAIRED, and the copy loads`, r.code === 0 && /^REPAIRED: /m.test(r.out) && !/^NO KIT/m.test(r.out) && loads(t), r.out);
    }
    for (const f of KIT_FILES) {
      t = fresh();
      const file = path.join(kitOf(t), f);
      const text = readFileSync(file, 'utf8');
      writeFileSync(file, text.slice(0, Math.floor(text.length / 2)));
      r = refresh(t);
      check(`${f} cut short: REPAIRED (not the copy installed), and the copy loads`, r.code === 0 && r.out.includes(`REPAIRED: `) && r.out.includes(`${f} is not the copy installed`) && loads(t), r.out);
    }
    // A copy that records no sha256 (every copy an earlier version installed), cut where it still parses: the
    // load check finds it (no usage, no guard exports), and refresh installs it again, the defect scripts
    // untouched.
    for (const [f, lines] of [['clip-runner.mjs', 20], ['local-guard.cjs', 27]]) {
      t = fresh(); unrecorded(t);
      const file = path.join(kitOf(t), f);
      writeFileSync(file, `${readFileSync(file, 'utf8').split('\n').slice(0, lines).join('\n')}\n`);
      writeFileSync(path.join(t, REPROS, 'defect-1.mjs'), '// mine\n');
      r = refresh(t);
      check(`an older copy with ${f} cut at a line: REPAIRED (does not load), the copy loads, the defect script as it was`, r.code === 0 && r.out.includes('REPAIRED: ') && r.out.includes(`${f} does not load`) && loads(t) && readFileSync(path.join(t, REPROS, 'defect-1.mjs'), 'utf8') === '// mine\n', r.out);
    }
    // The load check alone (a staged copy has no record to compare): a file cut where it still parses fails it.
    for (const [f, lines] of [['clip-runner.mjs', 20], ['local-guard.cjs', 27]]) {
      const probe = path.join(tmp, `probe-${f}`);
      mkdirSync(probe, { recursive: true });
      for (const k of KIT_FILES) copyFileSync(path.join(HERE, k), path.join(probe, k));
      check(`the load check passes a whole copy (${f})`, probeKit(probe) === null, probeKit(probe));
      writeFileSync(path.join(probe, f), `${readFileSync(path.join(probe, f), 'utf8').split('\n').slice(0, lines).join('\n')}\n`);
      const bad = probeKit(probe);
      check(`the load check fails a copy whose ${f} is cut at a line that still parses`, bad && bad.includes(f), bad);
    }
    t = fresh(); unrecorded(t);
    const loaderFile = path.join(kitOf(t), 'qa-config.mjs');
    writeFileSync(loaderFile, readFileSync(loaderFile, 'utf8').replace('export function ticketFolder(', 'function ticketFolder('));
    const broken = run('sh', [path.join(t, REPROS, 'replay'), '1']);
    check('a copy whose loader does not load says so, and how to mend it', broken.code === 3 && broken.out.includes('RESULT: NOT RUN') && broken.out.includes("this ticket folder's replay command is incomplete") && broken.out.includes(`refresh "${t}"`), broken.out);
    r = refresh(t);
    check('an older loader beside the current runner: REPAIRED, and the copy loads', r.code === 0 && r.out.includes('REPAIRED: ') && loads(t), r.out);
    t = fresh(); unrecorded(t);
    before = readFileSync(path.join(kitOf(t), 'installed.json'), 'utf8');
    r = refresh(t);
    check('a whole copy that records no sha256 is not trusted: REFRESHED, now with them', r.code === 0 && r.out.includes('REFRESHED: ') && r.out.includes('recorded no sha256') && JSON.parse(readFileSync(path.join(kitOf(t), 'installed.json'), 'utf8')).files && loads(t), `${before}\n${r.out}`);
    t = fresh();
    rmSync(path.join(kitOf(t), 'replay.mjs'));
    const noReplay = run('sh', [path.join(t, REPROS, 'replay'), '1']);
    check('a copy with no replay.mjs says NOT RUN and how to mend it, no stack trace', noReplay.code === 3 && noReplay.out.includes('RESULT: NOT RUN') && noReplay.out.includes(`node "${HERE}/replay.mjs" refresh "${t}"`) && !noReplay.out.includes('Error'), noReplay.out);
    t = fresh(); unrecorded(t);
    rmSync(path.join(kitOf(t), 'installed.json'));
    r = refresh(t);
    check('a working copy with no installed.json: installed again (no sha256 to check it by)', r.code === 0 && r.out.includes('REFRESHED: ') && loads(t) && JSON.parse(readFileSync(path.join(kitOf(t), 'installed.json'), 'utf8')).files, r.out);

    // A command nobody can run, a file nobody can read, and one sha256 missing of several: never CURRENT.
    const runs = (t) => { const x = run(path.join(t, REPROS, 'replay'), []); return x.code === 0 && x.out.includes('defect scripts in'); };
    for (const mode of isRoot ? [0o644] : [0o644, 0o600, 0o000]) {
      t = fresh();
      chmodSync(path.join(t, REPROS, 'replay'), mode);
      r = refresh(t);
      check(`the command with mode ${mode.toString(8).padStart(4, '0')}: REPAIRED, and it runs when called`, r.code === 0 && r.out.includes(`REPAIRED: `) && r.out.includes(`repros/replay ${mode ? 'is not executable' : 'cannot be read'}`) && runs(t), r.out);
    }
    if (!isRoot) for (const f of ['qa-config.mjs', 'installed.json', '']) {
      t = fresh();
      chmodSync(path.join(kitOf(t), f), 0);
      r = refresh(t);
      for (const n of readdirSync(path.join(t, REPROS))) if (n.startsWith('.replay.old-')) chmodSync(path.join(t, REPROS, n), 0o755);
      check(`${f || '.replay/ itself'} cannot be read: REPAIRED, and the copy loads`, r.code === 0 && r.out.includes('REPAIRED: ') && r.out.includes(`${f || '.replay/'} cannot be read`) && loads(t), r.out);
    }
    const forget = (t, change) => { const f = path.join(kitOf(t), 'installed.json'); const j = JSON.parse(readFileSync(f, 'utf8')); change(j); writeFileSync(f, JSON.stringify(j)); };
    for (const f of [...KIT_FILES, 'repros/replay']) {
      t = fresh();
      forget(t, (j) => { if (f === 'repros/replay') delete j.command; else delete j.files[f]; });
      r = refresh(t);
      check(`no sha256 recorded of ${f} alone: REFRESHED, named, now with it`, r.code === 0 && r.out.includes('REFRESHED: ') && r.out.includes(`(it recorded no sha256 of ${f}; installed again with them)`) && refresh(t).out.startsWith('CURRENT: '), r.out);
    }
    t = fresh();
    writeFileSync(path.join(kitOf(t), '.DS_Store'), 'finder\n');
    before = sums(t);
    r = refresh(t);
    check('a file of the user\'s, which has no sha256, leaves a whole kit CURRENT', r.out.startsWith('CURRENT: ') && sums(t) === before, r.out);

    // Files of the user's in .replay/ are never deleted: the old copy moves to superseded/ with them, named.
    t = fresh(); unrecorded(t);
    writeFileSync(path.join(kitOf(t), 'my-notes.txt'), 'mine\n');
    writeFileSync(path.join(kitOf(t), '.DS_Store'), 'finder\n');
    r = refresh(t);
    const sup = existsSync(path.join(t, 'superseded')) ? readdirSync(path.join(t, 'superseded')) : [];
    const keptAt = sup.length === 1 ? path.join(t, 'superseded', sup[0], REPROS, KIT_DIR) : '';
    check('files of the user\'s in .replay/ move with the old copy to superseded/, named, never deleted', r.code === 0 && r.out.includes('KEPT: .DS_Store, my-notes.txt') && keptAt && readFileSync(path.join(keptAt, 'my-notes.txt'), 'utf8') === 'mine\n' && existsSync(path.join(keptAt, '.DS_Store')) && loads(t) && !existsSync(path.join(kitOf(t), 'my-notes.txt')), `${r.out}\n${sup.join(', ')}`);
    t = fresh(); unrecorded(t);
    before = readdirSync(t).join();
    r = refresh(t);
    check('an old copy with nothing of the user\'s in it goes, no superseded/ made', r.code === 0 && !r.out.includes('KEPT:') && readdirSync(t).join() === before, r.out);
    // A superseded/ that cannot take it (a file here, or read-only): the old copy goes to repros/replay-kit-*,
    // named, and the refresh succeeds, now and the next time.
    t = fresh(); unrecorded(t);
    writeFileSync(path.join(kitOf(t), 'my-notes.txt'), 'mine\n');
    writeFileSync(path.join(t, 'superseded'), 'a file where the folder would go\n');
    r = refresh(t);
    const r2b = refresh(t);
    const kitDirs = readdirSync(path.join(t, REPROS)).filter((n) => n.startsWith('replay-kit-'));
    check('a superseded/ that is a file: the old copy goes to repros/replay-kit-*, named, and refresh succeeds twice', r.code === 0 && r.out.includes('REFRESHED: ') && r.out.includes(`KEPT: my-notes.txt`) && r.out.includes(`${REPROS}/replay-kit-`) && kitDirs.length === 1 && readFileSync(path.join(t, REPROS, kitDirs[0], 'my-notes.txt'), 'utf8') === 'mine\n' && r2b.code === 0 && r2b.out.includes('CURRENT: ') && loads(t), `${r.out}\n${r2b.out}`);

    // Locks a stopped step left: an empty one a few seconds old, and one dated an hour ahead from another
    // machine (a synced folder), are taken over at once; a fault set by hand, without the self-test's token,
    // does nothing.
    for (const [name, body, shift] of [['an empty lock 10 s old', '', -10], ['a lock from another host dated an hour ahead', '123 other-host.example 0', 3600]]) {
      t = fresh();
      const lock = path.join(t, REPROS, '.replay.lock');
      writeFileSync(lock, body);
      const at = Date.now() / 1000 + shift;
      utimesSync(lock, at, at);
      const t0 = Date.now();
      r = run(process.execPath, [me, 'install', t]);
      check(`${name} is stale: the copy step goes ahead at once`, r.code === 0 && Date.now() - t0 < 10000 && !existsSync(lock), r.out);
    }
    // What is no lock at all, or a stale one that cannot be removed, is waited for to the deadline with a pause,
    // named with why, and left there; a signal ends the wait.
    const odd = [['a folder', (l) => { mkdirSync(l); writeFileSync(path.join(l, 'mine.txt'), 'mine\n'); }, 'cannot be read (EISDIR)'], ['a link to nowhere', (l) => symlinkSync(path.join(tmp, 'nowhere'), l), 'cannot be read (ENOENT)']];
    if (!isRoot) odd.push(['a file it cannot read', (l) => { writeFileSync(l, 'x'); chmodSync(l, 0); }, 'cannot be read (EACCES)'], ['a stale lock in a read-only folder', (l) => { writeFileSync(l, `${spawnSync('true').pid} ${os.hostname()} 1`); chmodSync(path.dirname(l), 0o555); }, 'cannot be removed (EACCES)']);
    for (const [name, put, said] of odd) {
      t = fresh();
      const lock = path.join(t, REPROS, KIT_LOCK);
      put(lock);
      const t0 = Date.now();
      const cpu = process.cpuUsage();
      let threw = '';
      try { withKitLock(path.join(t, REPROS), () => { threw = 'it ran'; }, 600); } catch (e) { threw = e.message; }
      const spent = process.cpuUsage(cpu);
      chmodSync(path.join(t, REPROS), 0o755);
      check(`${name} in the lock's place: given up at the deadline, named, not busy, left there`, threw.includes(lock) && threw.includes(said) && Date.now() - t0 < 5000 && (spent.user + spent.system) / 1000 < 400 && lexists(lock), `${threw}; ${Date.now() - t0} ms, ${(spent.user + spent.system) / 1000} ms of CPU`);
    }
    t = fresh();
    mkdirSync(path.join(t, REPROS, KIT_LOCK));
    const waiting = spawn(process.execPath, [me, 'refresh', t], { cwd: tmp, env, stdio: 'ignore' });
    const ended = new Promise((done) => waiting.on('exit', (code, signal) => done(signal || code)));
    await new Promise((done) => setTimeout(done, 1500));
    waiting.kill('SIGTERM');
    const how = await Promise.race([ended, new Promise((done) => { setTimeout(() => done('still running'), 5000).unref(); })]);
    waiting.kill('SIGKILL');
    check('SIGTERM ends a refresh that waits for the lock', how === 'SIGTERM', how);
    t = fresh(); unrecorded(t);
    r = run(process.execPath, [me, 'refresh', t], { QA_REPLAY_FAULT: 'after-retire' });
    check('QA_REPLAY_FAULT without the self-test\'s token does nothing', r.code === 0 && r.out.includes('REFRESHED: ') && loads(t), `${r.code} ${r.signal}: ${r.out}`);

    // A copy step stopped part way, at each point (the kill a self-test fault stands for): the command still
    // runs the old copy, the new one, or says NOT RUN; the next refresh leaves a complete copy, the defect
    // scripts and groups.json as they were, and nothing else in repros/.
    for (const at of ['copy:replay.mjs', 'copy:local-guard.cjs', 'after-retire', 'after-swap', 'after-command']) {
      t = fresh(); unrecorded(t);
      writeFileSync(path.join(t, REPROS, 'defect-1.mjs'), '// mine\n');
      writeFileSync(path.join(t, REPROS, 'groups.json'), '{"sha":"s","groups":[{"group":1,"defects":[1]}]}\n');
      const oldRunner = sha256(path.join(kitOf(t), 'clip-runner.mjs'));
      const killed = run(process.execPath, [me, 'refresh', t], { QA_REPLAY_FAULT: at, QA_REPLAY_FAULT_TOKEN: faultToken });
      const mid = run('sh', [path.join(t, REPROS, 'replay')]);
      const midOk = at === 'after-retire' ? mid.code === 3 && mid.out.includes('RESULT: NOT RUN') : loads(t);
      r = refresh(t);
      const left = readdirSync(path.join(t, REPROS)).sort().join();
      const st = kitState(path.join(t, REPROS));
      check(`a copy step killed at ${at}: the command ${at === 'after-retire' ? 'says NOT RUN' : 'still runs'}, and the next refresh leaves a complete copy and nothing else`,
        killed.signal === 'SIGKILL' && midOk && r.code === 0 && st.state === 'complete' && left === '.replay,defect-1.mjs,groups.json,replay'
          && readFileSync(path.join(t, REPROS, 'defect-1.mjs'), 'utf8') === '// mine\n' && (at !== 'after-retire' || !r.out.includes('no .replay/ folder')),
        `killed by ${killed.signal}; mid ${mid.code}: ${mid.out.trim().split('\n')[0]}; refresh ${r.code}: ${r.out.trim()}; left ${left}; ${st.state} ${st.why.join('; ')}; old runner ${oldRunner.slice(0, 8)}`);
    }

    // Copy steps at once in one ticket folder: one at a time, none says NOT RUN, and one complete copy is left.
    t = fresh();
    const many = await Promise.all([1, 2, 3, 4].map(() => new Promise((done) => {
      const c = spawn(process.execPath, [me, 'install', t], { cwd: tmp, env, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
      c.on('close', (code) => done({ code, out }));
    })));
    check('four copy steps at once: each INSTALLED, one complete copy, nothing left beside it', many.every((m) => m.code === 0 && m.out.includes('INSTALLED: ')) && kitState(path.join(t, REPROS)).state === 'complete' && readdirSync(path.join(t, REPROS)).sort().join() === '.replay,replay', many.map((m) => `${m.code}: ${m.out.trim()}`).join('\n'));

    // Links: refused, and nothing written through them.
    t = fresh();
    const away = path.join(tmp, 'elsewhere', 'kit');
    mkdirSync(path.dirname(away), { recursive: true });
    renameSync(kitOf(t), away);
    symlinkSync(away, kitOf(t));
    r = refresh(t);
    check('a linked .replay/: refresh refuses it (exit 64)', r.code === 64 && r.out.includes('is a link'), r.out);
    t = fresh();
    const outside = path.join(tmp, 'outside.txt');
    writeFileSync(outside, 'not the plugin\'s\n');
    unlinkSync(path.join(kitOf(t), 'installed.json'));
    symlinkSync(outside, path.join(kitOf(t), 'installed.json'));
    r = run(process.execPath, [me, 'install', t]);
    const r2 = refresh(t);
    check('a linked file in .replay/: install and refresh refuse it, and write nothing through it', r.code === 64 && r2.code === 64 && readFileSync(outside, 'utf8') === 'not the plugin\'s\n', `${r.out}\n${r2.out}`);

    // A copy step that stops part way (a repros/ that cannot be written) leaves the old copy as it was.
    if (!isRoot) {
      t = fresh(); unrecorded(t);
      const runner = path.join(kitOf(t), 'clip-runner.mjs');
      writeFileSync(runner, readFileSync(runner, 'utf8').replace(/^const VERDICT_LOGIC = \d+;$/m, 'const VERDICT_LOGIC = 1;'));
      before = sums(t);
      chmodSync(path.join(t, REPROS), 0o555);
      r = refresh(t);
      chmodSync(path.join(t, REPROS), 0o755);
      check('a refresh that cannot write: NOT RUN (exit 3), the old copy as it was and still loading', r.code === 3 && r.out.includes('RESULT: NOT RUN') && sums(t) === before && loads(t), r.out);
      r = refresh(t);
      check('...and the next refresh replaces it (REFRESHED)', r.code === 0 && r.out.includes('REFRESHED: ') && r.out.includes('verdict logic 1 to') && loads(t), r.out);
    } else console.log('skip a refresh that cannot write: running as root');
    t = fresh();
    const gone = spawnSync('true').pid;
    mkdirSync(path.join(t, REPROS, `${KIT_DIR}.new-${gone}-abcd1234`));
    writeFileSync(path.join(t, REPROS, `${KIT_DIR}.new-${gone}-abcd1234`, 'replay.mjs'), '// half a copy\n');
    rmSync(kitOf(t), { recursive: true });
    r = refresh(t);
    check('a stopped copy step: its staged copy is dropped and the copy is repaired', r.code === 0 && r.out.includes('REPAIRED: ') && !existsSync(path.join(t, REPROS, `${KIT_DIR}.new-${gone}-abcd1234`)) && loads(t), r.out);
  } catch (e) {
    check('the kit self-test', false, e.stack || e);
  }
  if (good) rmSync(tmp, { recursive: true, force: true });
  else console.log(`the self-test's files are kept in ${tmp}`);
  console.log(`SELFTEST: ${good ? 'ok' : 'FAILED'}`);
  return good ? 0 : 1;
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

// limit: ms after which a command that does not end is stopped, for the self-test.
function runAsync(cmd, args, { cwd, env, limit }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], ...(limit ? { timeout: limit } : {}) });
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
    return stop('NOT RUN', 'there is no clip-demo/ folder beside this file: run the source in shared/scripts/');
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
  const warm = new Set();
  // A project with one session per user: /enter signs in and drops the user's earlier session (a user named lost...
  // gets one the app never knew, and once... can enter one time only; lost_cut is turned away the second time), /room shows Delete, /spot asks for a sign-in at
  // its own address, /invite sends everyone to sign in, /staff fails for a user named viewer.
  const sessions = {};
  const enters = {};
  // What an editor page saved as it was left, and as whom (its cookie's user): [user, text].
  const saved = [];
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
    // A page whose frame fails, and one that fails until it is warm.
    if (req.url === '/framed') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body><h1>Reports</h1><iframe src="/error.html"></iframe></body></html>'); return; }
    // A ready page with a widget that never answers, such a widget on a page under test, and a hash router that boots signed in
    // or sends the user to its sign-in route; only its home holds the ready signal.
    if (where === '/widget') { req.socket.destroy(); return; }
    if (where === '/widgets') return html(res, 200, `<h1>Dashboard</h1><iframe src="/widget"></iframe>${cookieOf(req, 'user') ? '<div id="signed-in"></div>' : ''}`);
    if (where === '/spa') return html(res, 200, `<h1>Loading</h1><script>if (${!cookieOf(req, 'user') || cookieOf(req, 'user') === 'lost'}) location.replace('#/login'); document.querySelector('h1').textContent = location.hash.slice(2); if (location.hash === '#/home') document.querySelector('h1').id = 'signed-in';</script>`);
    // A ready page that shows its signal and a moment later moves on to the page its query names, and a hash router that
    // shows its sign-in route while it asks who the user is.
    if (where === '/soon') return html(res, 200, "<h1>Dashboard</h1><script>setTimeout(() => location.replace(location.search.slice(1)), 200)</script>");
    if (where === '/whoami') { setTimeout(() => { res.writeHead(204); res.end(); }, 2500); return; }
    if (where === '/restores') return html(res, 200, "<h1>Sign in</h1><script>location.replace('#/login'); fetch('/whoami').then(() => { location.replace('#/home'); document.querySelector('h1').textContent = 'Home'; })</script>");
    if (where === '/list.csv') { res.writeHead(200, { 'content-type': 'text/csv', 'content-disposition': 'attachment' }); res.end('a,b'); return; }
    if (where === '/warms') { const is = warm.has(req.url); warm.add(req.url); return html(res, is ? 200 : 500, `<h1>${is ? 'Warm' : 'Not yet'}</h1>`); }
    const [, who, token] = /(?:^|; )sess=(\w+)\.(\d+)/.exec(req.headers.cookie || '') || [];
    const to = (location, headers = {}) => { res.writeHead(302, { location, ...headers }); res.end(); };
    const form = '<h1>Sign in</h1><input name="email"><input type="password" name="password"><button>Sign in</button>';
    const room = '<h1>Room</h1><button>Delete</button><a href="/leave">Sign out</a>';
    const inside = who && sessions[who] === token;
    if (where === '/enter') {
      const u = new URL(req.url, 'http://x').searchParams.get('u');
      enters[u] = (enters[u] || 0) + 1;
      if ((u.startsWith('once') && enters[u] > 1) || (u === 'lost_cut' && enters[u] === 2)) return html(res, 410, '<h1>This link was used</h1>');
      if (!u.startsWith('lost')) sessions[u] = String(enters[u]);
      return html(res, 200, '<h1>Welcome</h1>', { 'set-cookie': `sess=${u}.${enters[u]}; Path=/` });
    }
    if (where === '/sign_in') return html(res, 200, form);
    if (where === '/room') return inside ? html(res, 200, room) : to('/sign_in');
    if (where === '/spot') return html(res, 200, inside ? room : form);
    if (where === '/invite') return to('/sign_in');
    // What a lost session gets with no sign-in page in sight: a public page without the button, an empty answer, a page
    // that moves on a moment later, a sign-in page that does not read like one.
    if (where === '/shelf') return html(res, 200, inside ? room : '<h1>Shelf</h1>');
    if (where === '/rows') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(inside ? '[1]' : '[]'); return; }
    if (where === '/later') return html(res, 200, inside ? room : '<h1>Checking</h1><script>setTimeout(() => location.replace("/sign_in"), 900)</script>');
    if (where === '/sala') return inside ? html(res, 200, room) : to('/entrar');
    if (where === '/entrar') return html(res, 200, '<h1>Entrar</h1><input name="email"><button>Continuar</button>');
    if (where === '/leave') return to('/sign_in', { 'set-cookie': 'sess=; Path=/; Max-Age=0' });
    // What a tab can keep of the user it was opened for: its document, its session storage, its name, its caches, the store it
    // writes back and the request it sends as it goes, whose late answer renews the session it was sent with. (?as= names the user
    // where the cookie does not reach; ?slow answers late.)
    if (where === '/seat-bye') { setTimeout(() => { res.writeHead(204, who ? { 'set-cookie': `sess=${who}.${token}; Path=/` } : {}); res.end(); }, 250); return; }
    if (where === '/seat') {
      if (req.url.endsWith('?slow')) { setTimeout(() => html(res, 200, '<h1>Late</h1>'), 350); return; }
      return html(res, 200, `<h1></h1><script>
        const me = ${JSON.stringify((/[?&]as=(\w+)/.exec(req.url) || [])[1] || who || 'nobody')};
        const tab = sessionStorage.getItem('seat') || me; sessionStorage.setItem('seat', tab);
        const name = window.name || me; window.name = name;
        const store = localStorage.getItem('seat') || me; addEventListener('pagehide', () => { localStorage.setItem('seat', store); navigator.sendBeacon('/seat-bye'); });
        (async () => {
          const cache = await caches.open('seat'); const hit = await cache.match('/me'); if (!hit) await cache.put('/me', new Response(me));
          document.querySelector('h1').textContent = [me, tab, name, store, hit ? await hit.text() : me].join(' ');
        })();
      </script>`);
    }
    // An editor that saves its draft as it is left, as autosaving editors do (a beacon on pagehide, a keepalive fetch on
    // visibilitychange), to a save whose late answer renews the session it was sent with (later still with ?sw, where a
    // service worker passes every request on, as MSW and Workbox do, and its Save button sends the same save, answered sooner),
    // and, without ?sw, a plain fetch on beforeunload, which the leave cuts, to /draft-slow; /who names the cookie's user; /asks asks before
    // it is left once Change is clicked, and Alert shows an alert.
    if (where === '/draft-save') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => { saved.push([inside ? who : 'nobody', body]); setTimeout(() => { res.writeHead(204, inside ? { 'set-cookie': `sess=${who}.${token}; Path=/` } : {}); res.end(); }, body.startsWith('button') ? 400 : req.url.endsWith('?late') ? 1200 : 250); });
      return;
    }
    if (where === '/draft-slow') { setTimeout(() => { res.writeHead(204); res.end(); }, 4000); return; }
    if (where === '/sw.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end("addEventListener('install', () => skipWaiting()); addEventListener('activate', (e) => e.waitUntil(clients.claim())); addEventListener('fetch', (e) => e.respondWith(fetch(e.request)));"); return; }
    if (where === '/draft') return html(res, 200, `<h1>Draft</h1><p id="sw"></p><textarea aria-label="Draft"></textarea><button>Save</button><script>
        const t = document.querySelector('textarea');
        const to = location.search === '?sw' ? '/draft-save?late' : '/draft-save';
        document.querySelector('button').onclick = () => fetch(to, { method: 'POST', body: 'button ' + t.value });
        if (location.search === '?sw') navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(() => {
          const shown = () => { document.getElementById('sw').textContent = navigator.serviceWorker.controller ? 'controlled' : ''; };
          if (navigator.serviceWorker.controller) shown(); else navigator.serviceWorker.addEventListener('controllerchange', shown);
        });
        addEventListener('beforeunload', () => { if (t.value && !location.search) fetch('/draft-slow', { method: 'POST', body: t.value }).catch(() => {}); });
        addEventListener('pagehide', () => { if (t.value) navigator.sendBeacon(to, 'beacon ' + t.value); });
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && t.value) fetch(to, { method: 'POST', body: 'keepalive ' + t.value, keepalive: true }); });
      </script>`);
    if (where === '/who') return html(res, 200, `<h1>${inside ? who : 'nobody'}</h1>`);
    if (where === '/asks') return html(res, 200, '<h1>Asks</h1><button onclick="onbeforeunload = (e) => { e.preventDefault(); e.returnValue = 1; }">Change</button><button onclick="setTimeout(() => alert(1), 100)">Alert</button>');
    if (where === '/rewrites') return html(res, 500, '<h1>Internal Server Error</h1><script>history.replaceState(null, "", "/app.html")</script>');
    if (where === '/staff') return who === 'viewer' ? html(res, 500, '<h1>Internal Server Error</h1>') : html(res, 200, room);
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
  const expectRun = async (name, cmd, args, { cwd = checkout, code = 0, has = [], not = [], limit } = {}) => {
    const t0 = Date.now();
    const r = await runAsync(cmd, args, { cwd, env, limit });
    const missing = has.filter((s) => !r.out.includes(s));
    const extra = not.filter((s) => r.out.includes(s));
    if (r.code !== code || missing.length || extra.length) {
      fail(name, `exit ${r.code} (wanted ${code})${extra.length ? `, printed ${extra.map((s) => JSON.stringify(s)).join(', ')}` : ''}${missing.length ? `, missing ${missing.map((s) => JSON.stringify(s)).join(', ')}` : ''}\n${r.out.trim().split('\n').map((l) => `    ${l}`).join('\n')}`);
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
    // A replay that reproduces keeps the page its check judged, so a re-test can see what the check read; one that does not, none.
    const keptPage = (n) => ['png', 'aria.txt'].map((x) => path.join(repros, 'out', `defect-${n}.replay-reproduced.${x}`));
    if (keptPage(1).every(existsSync) && /^URL: /.test(readFileSync(keptPage(1)[1], 'utf8')) && !keptPage(2).some(existsSync)) ok('a replay that reproduces keeps the page its check judged (.replay-reproduced.png and .aria.txt), one that does not keeps none');
    else fail('a replay that reproduces keeps the page its check judged', `defect 1: ${keptPage(1).map(existsSync).join()}, defect 2: ${keptPage(2).map(existsSync).join()}`);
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
    // As 1.0.2 and before installed it: an installed.json that records no sha256 of the files.
    const kitRecord = path.join(repros, KIT_DIR, 'installed.json');
    writeFileSync(kitRecord, JSON.stringify({ installed: '2026-12-01T00:00:00.000Z', version: '1.0.2', verdictLogic: 1 }));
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
  run: async ({ page, context, baseURL, step, check, expect, loginAs }) => { ${body} } };\n`);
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
      // Once for the two checks, then by the user and the visitor of the question a good result ends with.
      if (dashHits !== 3) fail('the ready page is opened once for two checks', `the ready page was opened ${dashHits} times, not 3`);
      else ok('the ready page was opened once for two checks');
      // The ready page is the page under test: the health check tells its own 500 from the app being down.
      dashDown = true;
      try {
        await expectRun('a 500 on the ready page itself, with the app up, keeps a failed check\'s REPRODUCED', process.execPath, replayOf(clip('ready-is-tested', 'bug', "await check('The dashboard shows', async () => { await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible({ timeout: 500 }); });", "start: '/dash',")), { has: ['RESULT: REPRODUCED', '/dash answered 500'] });
      } finally { dashDown = false; }
      // Round 4.
      const signInConfig = ({ ready = "{ path: '/dash', waitFor: '#signed-in', goneText: null, timeoutMs: 3000, allowStatus: [] }", login = "await page.goto(baseURL + '/login?u=' + user);", app = '', browser = '', users = ['alpha'] } = {}) => writeFileSync(path.join(home, 'qa.config.mjs'), `export default {
  project: 'replay-selftest',
  match: { path: ${JSON.stringify(checkout)} },
  app: { baseURL: 'http://127.0.0.1:${port}', start: 'nothing to start: the replay self-test serves the demo page', ready: ${ready}${app} },
  users: { default: ${JSON.stringify(users[0])}, list: ${JSON.stringify(users.map((u) => (typeof u === 'string' ? { id: u } : u)))} },
  async login({ page, baseURL, user }) { ${login} },
  browser: { playwright: ${JSON.stringify(pw)}${browser} },
};
`);
      // Five replays at once, each its own runner: one that ends makes room for the next.
      const together = async (cases) => {
        const queue = [...cases];
        await Promise.all([1, 2, 3, 4, 5].map(async () => { while (queue.length) { const [name, file, want] = queue.shift(); await expectRun(name, process.execPath, replayOf(file), want); } }));
      };
      const removed = "await step('Open the removed task', async () => { await page.goto('/removed.html'); }); await check('The page says the task is gone', async () => { await expect(page.getByText('This task was removed')).toBeVisible({ timeout: 500 }); });";
      // A session kept in IndexedDB (browser.saveIndexedDB): the ready page's browser gets it too.
      signInConfig({ ready: "{ path: '/idb-home', waitFor: '#signed-in', goneText: null, timeoutMs: 3000, allowStatus: [] }", login: "await page.goto(baseURL + '/idb-login'); await page.locator('#stored').waitFor({ state: 'attached' });", browser: ', saveIndexedDB: true' });
      await together([
        ['a sign-in kept in IndexedDB reaches the ready page\'s browser', clip('idb', 'pass', removed), { has: ['RESULT: VERIFIED', 'NOTE: check "The page says the task is gone" passed on a page that /removed.html answered 404'] }],
        ['loginAs() ends on a page that holds its IndexedDB open', clip('idb-switch', 'pass', "await step('Sign in again', async () => { await loginAs('alpha'); }); await check('Home shows', async () => { await expect(page.locator('#signed-in')).toBeAttached({ timeout: 2000 }); });", "users: ['alpha'], start: '/idb-home',"), { has: ['RESULT: VERIFIED'], limit: 60000 }],
      ]);
      // The look at the ready page, each case with a user whose own ready page it is. A page that fails, /error.html, is judged
      // when the ready page works.
      const crashed = "await check('The report shows', async () => { await expect(page.getByRole('heading', { name: 'Report' })).toBeVisible({ timeout: 300 }); });";
      const failing = "start: '/error.html', ready: false,";
      const down = (...has) => ({ code: 3, has: ['RESULT: NOT RUN', ...has] });
      const up = (...has) => ({ has: ['RESULT: REPRODUCED', ...has] });
      const looks = [
        ['a ready page that sends the user elsewhere says so', 'orders', '/to-orders', null, 'pass', removed, '', down('sent this user to /orders (set ready.path to the signed-in page)', 'could not tell whether the app is up')],
        ['a widget of the ready page that never answers does not make the app look down', 'widget', '/widgets', '#signed-in', 'bug', crashed, failing, up('/error.html answered 500')],
        ['a check inside a frame that never answered says so', 'frame', '/widgets', '#signed-in', 'pass', "await check('No Pay', async () => { await expect(page.frameLocator('iframe').getByRole('button', { name: 'Pay' })).toHaveCount(0, { timeout: 300 }); });", "start: '/widgets',", { has: ['RESULT: VERIFIED', 'NOTE: check "No Pay" looked inside a frame, and a frame of that page /widget did not load'] }],
        // A hash router: another route is another page than the ready one, and a move to its sign-in route is a lost sign-in.
        ['another route of a hash router is judged, not waited on as the ready page', 'route', '/spa#/home', '#signed-in', 'bug', crashed, "start: '/spa#/settings',", up('the ready signal did not show on the start page')],
        ['another route of a ready page that never gets ready itself is NOT RUN', 'shell', '/spa', '#signed-in', 'bug', crashed, "start: '/spa#/settings',", down('the start page /spa#/settings was not ready', 'the ready page /spa never showed "#signed-in"')],
        ['the hash router\'s ready route itself never getting ready is NOT RUN', 'old', '/spa#/old', '#signed-in', 'bug', crashed, "start: '/spa#/old',", down('the start page /spa#/old is the config\'s ready page')],
        ['a ready page that moves to the sign-in route of a hash router is a lost sign-in', 'lost', '/spa#/home', 'h1', 'bug', crashed, failing, down('sent this user to the sign-in page /spa#/login')],
        ['one that shows its sign-in route while it restores the session, 2.5 s long, is up', 'restores', '/restores#/home', 'h1', 'bug', crashed, failing, up()],
        // A ready page that moves on a moment after it got ready.
        ['a move to the sign-in page a moment later is a lost sign-in', 'leaves', '/soon?/sign_in', 'h1', 'bug', crashed, failing, down('sent this user to the sign-in page /sign_in')],
        ['a move to an error page a moment later is down', 'breaks', '/soon?/error.html', 'h1', 'bug', crashed, failing, down('the ready page /soon?/error.html answered 500 too')],
        ['a move to any other page a moment later is up', 'moves', '/soon?/app.html', 'h1', 'bug', crashed, failing, up()],
      ];
      // Short only where the signal never shows: the config's timeout bounds every wait of the look.
      signInConfig({ users: ['alpha', ...looks.map(([, id, at, waitFor]) => ({ id, ready: { path: at, waitFor, timeoutMs: waitFor === 'h1' ? 8000 : 1500 } }))] });
      await together(looks.map(([name, id, , , kind, body, extra, want]) => [name, clip(`look-${id}`, kind, body, `user: '${id}', ${extra}`), want]));
      // A health check that reads the ready page itself: a server that still answers it is up.
      signInConfig({ app: `, healthChecks: [{ name: 'web', command: ${JSON.stringify(`"${process.execPath}" -e "fetch('http://127.0.0.1:${port}/dash').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"`)} }]` });
      dashDown = true;
      try {
        await expectRun('a health check that reads the failing ready page still finds the app up', process.execPath, replayOf(clip('health-on-ready', 'bug', "await check('The dashboard shows', async () => { await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible({ timeout: 500 }); });", "start: '/dash',")), { has: ['RESULT: REPRODUCED', '/dash answered 500', 'the server answers the ready page'] });
      } finally { dashDown = false; }
      signInConfig();
      // A popup read through count(): judged on the popup's page.
      await expectRun('a check that counts on a page the script opened is judged on that page', process.execPath, replayOf(clip('count-popup', 'bug', "let other; await step('Open the report beside it', async () => { other = await context.newPage(); await other.goto('/error.html'); }); await check('The report has no New task form', async () => { expect(await other.getByRole('heading', { name: 'New task' }).count()).toBe(0); });")), { code: 3, has: ['RESULT: NOT RUN', '/error.html answered 500'] });
      // A check is judged on what it read, as it was then: a tab closed since, a count() beside a healthy locator, a
      // value a step read, and an unlisted error beside a listed one all count; a tab it never looked at does not, nor
      // does a failed page it waited out.
      const tab = "const other = await context.newPage(); await other.goto(baseURL + '/error.html');";
      const save = "other.getByRole('button', { name: 'Save' })";
      const popup = (name, at) => `const [${name}] = await Promise.all([context.waitForEvent('page'), page.evaluate((u) => { window.open(u); }, '${at}')]); await ${name}.waitForLoadState();`;
      const form = "await expect(page.getByRole('heading', { name: 'New task' })).toBeVisible({ timeout: 500 });";
      const notRun = { code: 3, has: ['RESULT: NOT RUN', '/error.html answered 500'] };
      const reads = [
        ['a check on a tab it closed is judged on that tab', `await check('No Save', async () => { ${tab} await expect(${save}).toBeHidden({ timeout: 500 }); await other.close(); });`, notRun],
        ['a count() on a failed tab beside a healthy locator is judged on that tab', `${tab} await step('Look'); await check('No Save', async () => { ${form} expect(await ${save}.count()).toBe(0); });`, notRun],
        ['a page the check left is judged as it was when the check read it', "await check('No Save', async () => { await page.goto('/error.html'); await expect(page.getByRole('button', { name: 'Save' })).toBeHidden({ timeout: 500 }); await page.goto('/app.html'); });", notRun],
        ['a value a step read on a failed tab it closed is judged on that tab', `let n; await step('Count', async () => { ${tab} n = await ${save}.count(); await other.close(); }); await check('No Save', async () => { expect(n).toBe(0); });`, notRun],
        ['a value a step read on a failed tab counts beside a healthy read in the check', `let n; await step('Count', async () => { ${tab} n = await ${save}.count(); }); await check('No Save', async () => { expect(n).toBe(0); expect(await page.getByRole('heading', { name: 'New task' }).count()).toBe(1); });`, notRun],
        ['a listed status never excuses another page\'s', `${tab} const third = await context.newPage(); await third.goto(baseURL + '/orders?expired=1'); await step('Look'); await check('No Save', async () => { await expect(${save}).toBeHidden({ timeout: 500 }); await expect(third.getByRole('button', { name: 'Save' })).toBeHidden({ timeout: 500 }); });`, { code: 3, has: ['RESULT: NOT RUN', 'answered 401'] }, 'allowStatus: [500],'],
        ['a failed tab the check never looked at does not void it', `await step('Open the report beside it', async () => { ${tab} }); await check('The form shows', async () => { ${form} expect(await page.getByRole('heading', { name: 'New task' }).count()).toBe(1); });`, { has: ['RESULT: VERIFIED'] }],
        ['a value worked out before the check keeps its verdict, with a NOTE', `let n; await step('Count', async () => { ${tab} n = await ${save}.count(); }); await check('Five', async () => { expect(n + 5).toBe(5); });`, { has: ['RESULT: VERIFIED', 'cannot tell whether it came from there'] }],
        ['a toPass that retried past a failed page is judged on its last try', "await check('It warms up', async () => { await expect(async () => { await page.goto('/warms?try'); expect(await page.getByRole('heading').textContent()).toBe('Warm'); }).toPass({ timeout: 5000 }); });", { has: ['RESULT: VERIFIED'] }],
        ['a failed page the check reloaded by hand does not void it', "await check('It warms up', async () => { await page.goto('/warms?hand'); if (await page.getByText('Not yet').isVisible()) await page.reload(); await expect(page.getByRole('heading')).toHaveText('Warm', { timeout: 500 }); });", { has: ['RESULT: VERIFIED'] }],
        ['a true the check worked out from its own reads is not taken for a step\'s, with a NOTE', `await step('Look', async () => { ${tab} console.log(await other.getByRole('heading').isVisible()); }); await check('The app is open', async () => { expect(page.url().includes('/app')).toBe(true); });`, { has: ['RESULT: VERIFIED', 'cannot tell whether it came from there'] }],
        ['the status of a page the check opened itself is judged on that page', "await check('It answers', async () => { const other = await context.newPage(); const r = await other.goto(baseURL + '/error.html'); expect(r.status()).toBe(500); });", notRun],
        // A tab the app opens is judged on its own answer: a fragment, an address it rewrote and another tab at the same
        // address change nothing.
        ...[['with a fragment', '/error.html#refunds', '/error.html'], ['that rewrote its address', '/rewrites', '/rewrites']].map(([what, at, named]) => [`a failed tab the app opened ${what} is judged on its own answer`, `${popup('other', at)} await check('No Save', async () => { await expect(${save}).toBeHidden({ timeout: 500 }); });`, { code: 3, has: ['RESULT: NOT RUN', `${named} answered 500`] }]),
        ['of two tabs at one address, the failed one is judged on its own answer', `${popup('other', '/warms?first')} ${popup('second', '/warms?first')} await check('No Save', async () => { await expect(${save}).toBeHidden({ timeout: 500 }); });`, { code: 3, has: ['RESULT: NOT RUN', '/warms?first answered 500'] }],
        ['of two tabs at one address, the healthy one is judged on its own answer', `${popup('second', '/warms?second')} ${popup('other', '/warms?second')} await check('It is warm', async () => { await expect(other.getByRole('heading')).toHaveText('Warm', { timeout: 500 }); });`, { has: ['RESULT: VERIFIED'], not: ['NOTE:'] }],
        ['a check inside a frame that answered an error says so', "await step('Open the reports', async () => { await page.goto('/framed'); }); await check('No Save', async () => { await expect(page.frameLocator('iframe').getByRole('button', { name: 'Save' })).toBeHidden({ timeout: 500 }); });", { has: ['RESULT: VERIFIED', 'NOTE: check "No Save" looked inside a frame, and a frame of that page /error.html answered 500'] }],
      ];
      // ready: false, since their start page never shows the config's ready signal.
      await together(reads.map(([name, body, want, extra = ''], i) => [name, clip(`read-${i}`, 'pass', body, `ready: false, ${extra}`), want]));
      // A clip that met a sign-in page as a user: whether that user's sign-in holds is asked once it has ended, with a
      // sign-in of its own. A page that sends a signed-in user there is judged, a lost session is not.
      const del = "page.getByRole('button', { name: 'Delete' })";
      const noDelete = `await check('No Delete', async () => { await expect(${del}).toBeHidden({ timeout: 300 }); });`;
      const asks = [
        ['a check on the sign-in page of a lost session is NOT RUN', 'lost1', 'pass', noDelete, { code: 3, has: ['RESULT: NOT RUN', 'the sign-in of lost1 did not hold: a fresh sign-in gets, at /room, the same sign-in page as a signed-out visitor (/sign_in)'] }],
        ['a value a step read on a form shown in place is NOT RUN on a lost session', 'lost2', 'bug', `let n; await step('Count', async () => { await page.goto('/spot'); n = await ${del}.count(); await page.goto('/app.html'); }); await check('No Delete', async () => { expect(n).toBe(0); });`, { code: 3, has: ['RESULT: NOT RUN', 'the sign-in of lost2 did not hold'] }, "start: '/app.html', ready: false,"],
        ['a step that found no button on the sign-in page of a lost session is NOT RUN', 'lost3', 'pass', `await step('Delete', async () => { await ${del}.click({ timeout: 300 }); }); ${noDelete}`, { code: 3, has: ['RESULT: NOT RUN', 'the sign-in of lost3 did not hold'] }],
        ['a sign-out clip is judged', 'out1', 'pass', "await step('Sign out', async () => { await page.getByRole('link', { name: 'Sign out' }).click(); }); await check('It asks to sign in', async () => { await expect(page.getByRole('heading')).toHaveText('Sign in', { timeout: 500 }); });", { has: ['RESULT: VERIFIED', 'to see whether the sign-in holds'], not: ['NOTE:'] }],
        ['a page that sends a signed-in user to sign in is the defect', 'held1', 'bug', "await step('Open the invitation', async () => { await page.goto('/invite'); }); await check('It opens', async () => { await expect(page.getByRole('heading')).toHaveText('Invitation', { timeout: 300 }); });", { has: ['RESULT: REPRODUCED'], not: ['NOTE:'] }],
        ['the second sign-in never ends the clip\'s own session', 'held2', 'pass', `await step('Open the invitation', async () => { await page.goto('/invite'); }); ${noDelete} await step('Back', async () => { await page.goto('/room'); }); await check('Delete shows', async () => { await expect(${del}).toBeVisible({ timeout: 300 }); });`, { has: ['RESULT: VERIFIED', '2 checks passed'], not: ['NOTE:'] }],
        ['a sign-in that works once leaves the verdict, with a NOTE', 'once1', 'bug', `await step('Open the invitation', async () => { await page.goto('/invite'); }); ${noDelete}`, { has: ['RESULT: NOT REPRODUCED', 'cannot tell whether the sign-in holds (a second sign-in failed'] }],
        ['a good result asks also where no sign-in page was met', 'held3', 'pass', `await check('Delete shows', async () => { await expect(${del}).toBeVisible({ timeout: 500 }); });`, { has: ['RESULT: VERIFIED', 'signing in once more'], not: ['NOTE:'] }],
        ['a reproduction that met no sign-in page does not ask', 'held4', 'bug', noDelete, { has: ['RESULT: REPRODUCED'], not: ['once more'] }],
        ['a good result that cannot be told, with no sign-in page met, says nothing of it', 'once2', 'pass', `await check('Delete shows', async () => { await expect(${del}).toBeVisible({ timeout: 500 }); });`, { has: ['RESULT: VERIFIED', 'signing in once more'], not: ['NOTE:', 'could not tell'] }],
        ['a ready page that is the same for everyone gets a plain line that says what to set', 'open1', 'pass', `await check('Delete shows', async () => { await expect(${del}).toBeVisible({ timeout: 500 }); });`, { has: ['RESULT: VERIFIED', '[clip] could not tell whether the sign-in of open1 held: the ready page /app.html is the same for a signed-out visitor. Set ready.path'], not: ['NOTE:'] }, 'ready: false,'],
        ...[['a public page', '/shelf', noDelete], ['a page that moves on after the script', '/later', noDelete], ['a sign-in page that does not read like one', '/sala', noDelete], ['an answer of the API', '/shelf', "await check('No rows', async () => { expect(await (await page.request.get('/rows')).json()).toEqual([]); });"]]
          .map(([what, at, body], i) => [`good news from ${what} on a lost session is NOT RUN`, `lost${i + 4}`, i % 2 ? 'pass' : 'bug', body, { code: 3, has: ['RESULT: NOT RUN', `the sign-in of lost${i + 4} did not hold`], not: ['NOTE:'] }, `start: '${at}',`]),
        // loginAs(): the earlier user's pages go as that user, so what they save as they go is never the next user's, and the
        // late answer that renews the earlier session lands before the switch, so the next user stays signed in.
        ['loginAs() lets the earlier user\'s pages save as that user, never as the next one', 'saver1', 'pass', `const beside = await context.newPage();
          await step('Write drafts', async () => { await page.goto('/draft'); await page.getByLabel('Draft').fill('note of saver1'); await beside.goto('/draft'); await beside.getByLabel('Draft').fill('tab note of saver1'); });
          for (const [user, at] of [['saver2', '/who'], [false, '/who']]) {
            await step('Switch', async () => { await loginAs(user, at); });
            await step('A moment later, reloaded', async () => { await page.waitForTimeout(500); await page.reload(); });
            await check('It is a page of ' + (user || 'nobody'), async () => { await expect(page.getByRole('heading')).toHaveText(user || 'nobody', { timeout: 500 }); });
            if (user) await step('Back to the editor', async () => { await page.goto('/draft'); await page.getByLabel('Draft').fill('note of ' + user); });
          }`, { has: ['RESULT: VERIFIED', '2 checks passed', 'closing 1 other tab'], not: ['NOTE:'] }, "users: ['saver2'], ready: false,"],
        ['...and waits for what a service worker sends for it, so its late answer never signs the earlier user in again', 'saver3', 'pass', `await step('Write a draft under a service worker', async () => { await page.goto('/draft?sw'); await expect(page.locator('#sw')).toHaveText('controlled', { timeout: 5000 }); await page.getByLabel('Draft').fill('note of saver3'); for (const n of [1, 2]) await page.getByRole('button', { name: 'Save' }).click(); });
          await step('Switch', async () => { await loginAs('saver4', '/who'); });
          await step('A moment later, reloaded', async () => { await page.waitForTimeout(1500); await page.reload(); });
          await check('It is a page of saver4', async () => { await expect(page.getByRole('heading')).toHaveText('saver4', { timeout: 500 }); });`, { has: ['RESULT: VERIFIED'], not: ['NOTE:'] }, "users: ['saver4'], ready: false,"],
        // A page that asks before it is left, and a script that listens for dialogs and never answers: the switch ends, as
        // the script's to fix. An alert it leaves open does not stop the switch.
        ['a question before the page is left that the script never answers is a SCRIPT ERROR, not a wait for ever', 'asker1', 'pass', "page.on('dialog', () => {}); await step('Change it', async () => { await page.goto('/asks'); await page.getByRole('button', { name: 'Change' }).click(); }); await step('Switch', async () => { await loginAs('asker2', '/who'); });", { code: 2, has: ['RESULT: SCRIPT ERROR', "it asked before it was left, and the script's dialog handler did not answer in 10 s"], limit: 60000 }, "users: ['asker2'], ready: false,"],
        ['an alert the script leaves open does not stop loginAs()', 'asker3', 'pass', "page.on('dialog', () => {}); await step('Alert', async () => { await page.goto('/asks'); await page.getByRole('button', { name: 'Alert' }).click(); await page.waitForTimeout(400); }); await step('Switch', async () => { await loginAs('asker4', '/who'); }); await check('It is a page of asker4', async () => { await expect(page.getByRole('heading')).toHaveText('asker4', { timeout: 500 }); });", { has: ['RESULT: VERIFIED'], limit: 60000 }, "users: ['asker4'], ready: false,"],
        // A script saved before the config dropped its user never signs in as that user, nor as any.
        ['a script that names a user the config no longer lists is refused before any sign-in', 'gone1', 'pass', noDelete, { code: 2, has: ['RESULT: SCRIPT ERROR', "gone1 is not a test user of this project's config", 'nothing was signed in'] }],
        ['...and so is one that switches to such a user', 'gone3', 'pass', `await step('Switch', async () => { await loginAs('gone2'); }); ${noDelete}`, { code: 2, has: ['RESULT: SCRIPT ERROR', "gone2 is not a test user of this project's config"] }, "users: ['gone2'],"],
        // loginAs(): the next user's page is a new document in an empty tab, on every origin, also where the two addresses
        // differ only after their #; no tab of the earlier user stays, not even one still waiting for its first answer.
        ['loginAs() leaves nothing of the earlier user', 'seat1', 'pass', `const beside = await context.newPage(); const other = baseURL.replace('127.0.0.1', 'localhost') + '/seat';
          const shows = (is) => expect(page.getByRole('heading')).toHaveText([is, is, is, is, is].join(' '), { timeout: 500 });
          const errs = []; page.on('pageerror', (e) => errs.push(e.message)); await context.addInitScript(() => { localStorage.getItem('flag'); });
          await step('Look around', async () => { await beside.goto('/seat'); await page.goto(other + '?as=seat1'); await page.goto('/seat#/a'); await shows('seat1'); });
          for (const [user, at] of [['seat2', '/seat#/a'], ['seat1', '/seat#/b'], [false, '/seat#/b']]) {
            const is = user || 'nobody';
            await step('Switch', async () => { await page.evaluate(() => { window.open('/seat?slow'); }); await loginAs(user, at); });
            await check('It is a page of ' + is, async () => { expect(beside.isClosed()).toBe(true); await shows(is); expect(await page.evaluate(() => history.length)).toBe(1); });
            await step('A moment later, and the reload answered', async () => { await page.waitForTimeout(500); await page.reload(); await page.waitForTimeout(400); });
            await check('It stays one', async () => { expect(context.pages().length).toBe(1); await shows(is); });
          }
          await check('No page error', async () => { expect(errs).toEqual([]); });
          await step('The other address', async () => { await page.goto(other); });
          await check('It kept nothing either', async () => { await shows('nobody'); });
          await step('Switch to a route of the root page', async () => { await loginAs('seat2', '/#/list'); });
          await check('It loaded', async () => { await expect(page.getByRole('heading', { name: 'New task' })).toBeVisible({ timeout: 500 }); });`, { has: ['RESULT: VERIFIED', '9 checks passed', 'closing 1 other tab'] }, "users: ['seat2'], ready: false,"],
        ['a step whose loginAs() start page never opens is the script\'s to fix', 'start4', 'pass', `await step('They download the list', async () => { await loginAs('start5', '/list.csv'); }); ${noDelete}`, { code: 2, has: ['RESULT: SCRIPT ERROR', 'DETAIL: page.goto: Download is starting'] }, "users: ['start5'],"],
        ['an expect() on a tab loginAs() closed is no verdict', 'closed1', 'bug', `const beside = await context.newPage(); await step('Look around', async () => { await beside.goto('/seat'); }); await step('Switch', async () => { await loginAs('closed2', '/room'); }); await check('No Delete', async () => { await expect(beside.getByRole('button', { name: 'Delete' })).toBeHidden({ timeout: 500 }); });`, { code: 2, has: ['RESULT: SCRIPT ERROR', 'read a closed tab: loginAs() closes every tab opened before it'] }, "users: ['closed2'],"],
        ['a loginAs() whose start page never opens leaves nothing to judge', 'start2', 'pass', `await step('They download the list', async () => { await Promise.all([page.waitForEvent('download'), loginAs('start3', '/list.csv').catch(() => {})]); }); ${noDelete}`, { code: 3, has: ['RESULT: NOT RUN', 'loginAs() never got its start page (page.goto: Download is starting', 'Give loginAs() a page that opens'], not: ['Start the app again'] }, "users: ['start3'],"],
        ['the start page loads anew when setup left the page on it', 'start1', 'pass', "await check('It is warm', async () => { await expect(page.getByRole('heading')).toHaveText('Warm', { timeout: 500 }); });", { has: ['RESULT: VERIFIED'] }, "setup: async ({ page }) => { await page.goto('/warms?setup#/new'); }, start: '/warms?setup#/list', ready: false,"],
        ['the failed page of one user is not made good by another\'s at the same address', 'viewer', 'bug', `let v; let a; await step('The viewer', async () => { await page.goto('/staff'); v = await ${del}.count(); }); await step('The admin', async () => { await loginAs('admin', '/staff'); a = await ${del}.count(); }); await check('Only the admin gets Delete', async () => { expect(v).toBe(0); expect(a).toBe(1); });`, { code: 3, has: ['RESULT: NOT RUN', '/staff answered 500'] }, "users: ['admin'],"],
      ];
      signInConfig({ ready: "{ path: '/room', waitFor: 'h1', goneText: null, timeoutMs: 3000, allowStatus: [] }", login: "const r = await page.goto(baseURL + '/enter?u=' + user); if (!r.ok()) throw new Error('the link was used');", users: ['admin', 'seat2', 'closed2', 'start3', 'start5', 'held5', 'lost_cut', 'saver2', 'saver4', 'asker2', 'asker4', { id: 'open1', ready: { path: '/app.html', waitFor: 'h2' } }, ...asks.map((a) => a[1]).filter((u) => u !== 'open1' && u !== 'gone1')] });
      await together(asks.map(([name, user, kind, body, want, extra = '']) => [name, clip(`asks-${user}`, kind, body, `user: '${user}', start: '/room', ${extra}`), want]));
      const texts = new Set(saved.map(([, b]) => b.replace(/^\w+ /, '')));
      if (!saved.every(([user, b]) => b.endsWith(` of ${user}`)) || texts.size !== 4) fail('what a page saves as it is left is its own user\'s', JSON.stringify(saved));
      else ok('what a page saves as it is left is its own user\'s, from a second tab and through a service worker too, and as the clip signs out');
      if (enters.gone1 || enters.gone2 || enters.gone3) fail('a user the config no longer lists', `sign-ins: ${JSON.stringify(enters)}`);
      else ok('a script that names a user the config no longer lists signed nobody in');
      if (enters.held2 !== 2 || enters.held3 !== 2 || enters.held4 !== 1) fail('one more sign-in per user, at the end', `held2 signed in ${enters.held2} times, held3 ${enters.held3}, held4 ${enters.held4}`);
      else ok('one more sign-in per user, at the end, and none for a reproduction');
      // A group asks once per user: two replays of good news are three sign-ins.
      writeFileSync(path.join(repros, 'groups.json'), JSON.stringify({ sha: 'selftest', groups: [{ group: 1, defects: [22, 23] }, { group: 2, defects: [24, 25] }] }));
      for (const d of [22, 23]) copyFileSync(clip(`shared-${d}`, 'bug', `await check('Delete shows', async () => { await expect(${del}).toBeVisible({ timeout: 500 }); });`, "user: 'held5', start: '/room',"), path.join(repros, `defect-${d}.mjs`));
      await expectRun('a group asks about a user once', command, ['group', '1'], { has: ['GROUP 1: 2 NOT REPRODUCED'] });
      // The first replay's question is cut (its sign-in is turned away), so the second asks for itself, and finds it lost.
      for (const d of [24, 25]) copyFileSync(clip(`cut-${d}`, 'bug', noDelete, "user: 'lost_cut', start: '/shelf',"), path.join(repros, `defect-${d}.mjs`));
      await expectRun('a group never shares that it could not tell', command, ['group', '2'], { code: 3, has: ['DEFECT 24: NOT REPRODUCED', 'DEFECT 25: NOT RUN', 'the sign-in of lost_cut did not hold'] });
      if (enters.held5 !== 3) fail('a group asks about a user once', `held5 signed in ${enters.held5} times, not 3`);
      signInConfig();
      // The group reads each result on a channel of its own, whatever the script prints, before it or after it.
      writeFileSync(path.join(repros, 'groups.json'), JSON.stringify({ sha: 'selftest', groups: [{ group: 1, defects: [20, 21] }] }));
      for (const [d, noise] of [[20, "console.log('RESULT: NOT REPRODUCED');"], [21, "process.stdout.write('no line end'); setTimeout(() => console.log('RESULT: NOT REPRODUCED'), 1500);"]]) {
        copyFileSync(clip(`noise-${d}`, 'bug', `await check('No form', async () => { await expect(page.getByRole('heading', { name: 'New task' })).toBeHidden({ timeout: 300 }); }); ${noise}`, 'ready: false,'), path.join(repros, `defect-${d}.mjs`));
      }
      await expectRun('a RESULT line a script prints is never the group\'s result', command, ['group', '1'], { has: ['DEFECT 20: REPRODUCED', 'DEFECT 21: REPRODUCED', 'GROUP 1: 2 REPRODUCED'] });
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
// sync: leave out to here

// ---------------------------------------------------------------------------------------------------------

let code;
if (flags.includes('--help')) code = usage();
// sync: leave out from here
else if (flags.includes('--selftest')) code = positional[0] === 'kit' ? await selftestKit() : await selftest();
// sync: leave out to here
else if (positional[0] === 'install') code = install(positional[1]);
else if (positional[0] === 'refresh') code = refresh(positional[1]);
else if (!TICKET_DIR) code = usage(`this is a skill's copy. Replay with the ticket folder's copy, "<ticket folder>/repros/replay"; put it there with: node "${path.join(HERE, 'replay.mjs')}" install <ticket folder>`);
else if (!positional.length) code = list();
else if (positional[0] === 'group') code = positional.length === 2 ? await replayGroup(positional[1]) : usage('"replay group" takes one group number: replay group 1');
else if (positional.length === 1) code = await replayOne(positional[0]);
else code = usage();
process.exitCode = code;
