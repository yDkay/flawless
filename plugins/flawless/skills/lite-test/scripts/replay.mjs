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
//   node replay.mjs refresh <ticket folder>   install again when the folder's copy is incomplete (REPAIRED), or its
//                                             runner has an older verdict logic than this copy's or it records no
//                                             sha256 of one of its files (REFRESHED); never touches the defect
//                                             scripts or groups.json, and names each one whose pasted helpers hold
//                                             one Flawless took back (RETIRED: its replay is a SCRIPT ERROR)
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


// ---------------------------------------------------------------------------------------------------------

let code;
if (flags.includes('--help')) code = usage();
else if (positional[0] === 'install') code = install(positional[1]);
else if (positional[0] === 'refresh') code = refresh(positional[1]);
else if (!TICKET_DIR) code = usage(`this is a skill's copy. Replay with the ticket folder's copy, "<ticket folder>/repros/replay"; put it there with: node "${path.join(HERE, 'replay.mjs')}" install <ticket folder>`);
else if (!positional.length) code = list();
else if (positional[0] === 'group') code = positional.length === 2 ? await replayGroup(positional[1]) : usage('"replay group" takes one group number: replay group 1');
else if (positional.length === 1) code = await replayOne(positional[0]);
else code = usage();
process.exitCode = code;
