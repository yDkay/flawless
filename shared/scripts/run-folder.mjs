#!/usr/bin/env node
// run-folder.mjs: prepare a `lite-test` run folder (or a retest's round folder) for its browsers.
//
//   node <skill>/scripts/run-folder.mjs <run folder>
//
// Run it from inside the checkout under test: it reads the project config through the loader
// next to it (qa-config.mjs where, and get for the whole resolved config). It makes the
// folders agents/, traces/, .auth/ (the storage states) and .playwright/, and writes:
//
//   .playwright/cli.config.json   always: the off-machine guard (local-guard.cjs, copied beside it,
//               as initPage: a page headed off this machine, directly or through a redirect, is
//               stopped before its request is sent, with net::ERR_BLOCKED_BY_CLIENT, and one
//               found there anyway is replaced with a "Blocked" page), the config's
//               browser.contextOptions and its page helpers (browser.helpers, as initScript); the
//               Playwright CLI reads it from the folder it runs in, and the folder also makes this
//               run folder the CLI's own workspace, so a browser name reaches only the browsers
//               opened from here
//   pw          the browser wrapper (a copy of the shared pw-wrapper.sh, its command in
//               .playwright/pw.env): the config's Playwright CLI, run from this folder so its
//               files land here, killed after PW_TIMEOUT seconds (300 when unset), exit 142
//   handles.tsv each seeded user's handle (handleTable, below), one line per user: handle, a tab,
//               the user id. A browser is lite-<TICKET>-<label>-<handle>.
//   signin.sh   signin.sh <browser> <user id> [--reuse | --ready]: signs in as that seeded user
//               through the loader (a fresh storage state in .auth/), opens the browser, loads the
//               state, opens the user's ready page and waits for the ready signal; prints the page
//               URL, the login evidence. --reuse reopens a browser with the state saved earlier;
//               --ready only opens the ready page again in a browser already open. HEADED=1 opens
//               a visible browser. Exit 2 when the sign-in or the ready page fails, 1 when no
//               browser can start, 142 when a step timed out; any other exit is the CLI's own.
//               It ties every browser to one user: the browser name must be
//               lite-<TICKET>-<label>-<handle> exactly (<TICKET> from the run folder's place,
//               <home>/tickets/<TICKET>/...; a run folder outside a ticket folder is refused, exit
//               2), the state is .auth/<browser>.<key>.json (key: the start of the user id's
//               sha256), and .auth/<browser>.open holds the key of the user it was opened as. Exit 2
//               for a user not in the table, a browser named for another user, a --reuse whose
//               state is another user's or names no user (a folder from an older version), and a
//               sign-in into a browser that is open as another user. An app with no sign-in
//               (login: null) has one visitor: any user id, handle \`visitor\`. A sign-in with no
//               users listed has one user, the loader's default: any user id, handle \`user\`, the
//               key that of users.default as the folder was prepared (a state saved for another
//               default is another user's); with no users.default the login function picks the
//               user, so --reuse is refused (exit 2) and every sign-in is fresh.
//   ready.js, ready-u<i>.js       run-code scripts: open the ready page (app.ready, or the
//               users.list entry's own ready), wait for the ready signal, then up to 1.5 s more for an app
//               that moves on a moment later (10 s while it shows another address)
//   dbq         only when the config sets data.dbRead: dbq <file of SQL> [<bind params>] runs
//               one read-only query through that prefix, from the repo root, the SQL read from
//               the file and any bind parameters passed through, so no subagent decodes and
//               quotes the prefix itself; removed when the config has no data.dbRead
//
// Prints `pw: <the CLI's first help line>`, then the handles, and exits 0 when that line starts with
// `playwright-cli`, 1 when it does not (or no CLI is configured), 2 when the run folder is not inside a
// ticket folder, 3 when the checkout has no QA config.
//
// sync: leave out from here
//   node run-folder.mjs --self-test [--browser]   the handle table and signin.sh's refusals, with a stub
//               CLI; --browser adds real sign-ins on a loopback app (needs Playwright in $QA_HOME/.runtime)
// sync: leave out to here
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync, mkdtempSync, chmodSync, copyFileSync, existsSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hrefOf, READY_RULE } from './qa-config.mjs';

// Each seeded user's handle, from the config's users.list in order (then users.default, when the list
// does not hold it): the id up to any @, lower case, every run of characters other than letters and
// digits turned into -, no - at either end (`user` when nothing is left). When an earlier user already
// has that handle, the user adds its list position, again until no earlier user has it (north, north-2,
// then north-2-3 for a third user north-2@...). So the handles are unique by construction, the same in
// every run folder of the same config, and never left to the model. `key` ties a saved state to the user.
function handleTable(list, dflt) {
  const ids = [];
  for (const u of Array.isArray(list) ? list : []) if (u && typeof u.id === 'string' && u.id && !ids.includes(u.id)) ids.push(u.id);
  if (typeof dflt === 'string' && dflt && !ids.includes(dflt)) ids.push(dflt);
  const taken = new Set();
  const rows = ids.map((id, i) => {
    let handle = id.split('@')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'user';
    while (taken.has(handle)) handle = `${handle}-${i + 1}`;
    taken.add(handle);
    return { id, handle, key: createHash('sha256').update(id).digest('hex').slice(0, 12) };
  });
  if (new Set(rows.map((r) => r.handle)).size !== rows.length) throw new Error('run-folder: two users got the same handle');
  return rows;
}

// sync: leave out from here
if (process.argv[2] === '--self-test') process.exit(await selfTest(process.argv.includes('--browser')));
// sync: leave out to here

const here = path.dirname(fileURLToPath(import.meta.url));
const loader = path.join(here, 'qa-config.mjs');
const out = process.argv[2];
if (!out) {
  console.error('usage: node run-folder.mjs <run folder>');
  process.exit(2);
}
const R = path.resolve(out);
// The ticket, from the run folder's place under <home>/tickets/<TICKET>/ (at any depth): browser names
// carry it, and signin.sh checks them against it. A folder outside a ticket folder is refused.
const ticket = (() => {
  const parts = R.split(path.sep);
  const i = parts.lastIndexOf('tickets');
  return i >= 0 && i + 2 < parts.length && parts[i + 1] ? parts[i + 1] : null;
})();
if (!ticket) {
  console.error(`run-folder: ${R} is not inside a ticket folder (<home>/tickets/<TICKET>/runs/<folder>)`);
  process.exit(2);
}

function cfg(...args) {
  try {
    return execFileSync(process.execPath, [loader, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    if (e.status === 3) {
      console.error('run-folder: no QA config for this checkout: run /flawless:setup first');
      process.exit(3);
    }
    console.error(`run-folder: qa-config.mjs ${args.join(' ')} failed (exit ${e.status}): ${String(e.stderr || e.stdout || '').trim()}`);
    process.exit(1);
  }
}
const json = (text) => {
  const t = String(text).trim();
  return t === '' || t === 'undefined' ? null : JSON.parse(t);
};
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});

// Two loader calls: each one imports every home config under ~/qa and asks git, so the whole
// resolved config comes in one get.
const where = json(cfg('where'));
const config = plain(json(cfg('get')));
const app = plain(config.app);
const users = plain(config.users);
const contextOptions = plain(plain(config.browser).contextOptions);
const dbRead = plain(config.data).dbRead ?? null;
const root = where.repoRoot;
const base = String(app.baseURL || '').replace(/\/+$/, '');
if (!base) {
  console.error('run-folder: the config has no app.baseURL');
  process.exit(1);
}
if (!where.cli) {
  console.error('run-folder: the config names no Playwright CLI: run /flawless:setup, or set browser.cli');
  process.exit(1);
}

for (const d of ['agents', 'traces', '.auth', '.playwright']) mkdirSync(path.join(R, d), { recursive: true });

// The page helpers and the context options reach the CLI's browsers through its config file,
// the same two things the loader gives its own browsers.
const helperPaths = [];
for (const h of where.helpers || []) {
  if (existsSync(h)) helperPaths.push(h);
  else console.error(`run-folder: page helper not found, left out: ${h}`);
}
const cliConfig = path.join(R, '.playwright', 'cli.config.json');
// The loader's localhost rule for the CLI's browsers too, the same file make-pw.sh gives the heavy-test skill's.
const guard = path.join(R, '.playwright', 'local-guard.cjs');
copyFileSync(path.join(here, 'local-guard.cjs'), guard);
const browserCfg = { initPage: [guard] };
if (Object.keys(contextOptions).length) browserCfg.contextOptions = contextOptions;
if (helperPaths.length) browserCfg.initScript = helperPaths;
// Always written, as make-pw.sh does, so a rerun on the same folder never keeps an older run's options.
writeFileSync(cliConfig, JSON.stringify({ browser: browserCfg }, null, 2) + '\n');

// The browser wrapper: the shared pw-wrapper.sh next to this script (the heavy-test skill's run folders get the
// same file). It reads the CLI command, as the loader prints it (it may be several words, and the
// loader quotes a path that holds spaces), and the timeout advice from .playwright/pw.env.
writeFileSync(path.join(R, '.playwright', 'pw.env'), `CLI=${q(where.cli)}\nTIMEOUT_HELP=${q("follow the pw TIMEOUT row of stack.md's Known failures before the next command")}\n`);
copyFileSync(path.join(here, 'pw-wrapper.sh'), path.join(R, 'pw'));
chmodSync(path.join(R, 'pw'), 0o755);

// The database read wrapper, only when the config has a read-only query prefix. The prefix goes
// in as the loader prints it (a shell command prefix, as the config writes it); the SQL is read
// from a file before the cd, so a relative path still resolves, and bind parameters pass through.
const dbqPath = path.join(R, 'dbq');
const hasDbRead = typeof dbRead === 'string' && dbRead.trim() !== '';
if (hasDbRead) {
  writeFileSync(dbqPath, `#!/bin/sh
# One read-only SQL query on the local database, through the project config's data.dbRead prefix.
#   dbq <file of SQL> [<bind params>]
# Write the query to a file with a heredoc first. Never an INSERT, UPDATE, or DELETE.
f=\${1:?file of SQL}; shift
[ -f "$f" ] || { echo "dbq: no such file: $f" >&2; exit 2; }
sql=$(cat "$f") || exit 2
cd ${q(root)} || exit 1
${dbRead.trim()} "$sql" "$@"
`);
  chmodSync(dbqPath, 0o755);
} else if (existsSync(dbqPath)) {
  rmSync(dbqPath, { force: true });
}

// The ready page: app.ready, or a users.list entry's own ready (its keys replace app.ready's).
// It waits the way the loader's smoke check does: one deadline for the whole page, `commit`
// when there is a signal to wait for, the selector attached, the text gone from the body, and a
// ready page that answers 400 or more, at once or after the page moved on by itself, is a failure (so
// signin.sh exits 2), unless ready.allowStatus names that status.
// Where the page landed is judged by the loader's own rule (READY_RULE, the text of its functions: the CLI's run-code has no
// import and no URL), so the base and the ready path are spelled here as the browser spells them.
if (!URL.canParse(base)) { console.error(`run-folder: app.baseURL is not a URL: ${base}`); process.exit(1); }
function readyScript(r) {
  const spec = {
    path: r.path || '/',
    waitFor: r.waitFor || null,
    goneText: r.goneText || null,
    timeoutMs: Number(r.timeoutMs) > 0 ? Number(r.timeoutMs) : 120000,
    allowStatus: Array.isArray(r.allowStatus) ? r.allowStatus : [],
  };
  return `async page => {
  ${READY_RULE.replace(/\n/g, '\n  ')}
  const base = ${JSON.stringify(base)};
  const r = ${JSON.stringify(spec)};
  const t0 = Date.now();
  const left = () => Math.max(1000, r.timeoutMs - (Date.now() - t0));
  // An error page can carry the ready signal, so a 4xx or 5xx is a failed ready page. The last answer of a
  // main-frame navigation counts too, as in smoke: a page can move on by itself (a reload, location.replace)
  // to an error page. It is read whether the signal came or not, so the error names the status.
  let last = null;
  const onAnswer = (a) => { try { if (a.request().isNavigationRequest() && a.frame() === page.mainFrame()) last = a; } catch { /* a frame that is gone */ } };
  const failed = (a) => { if (a && a.status() >= 400 && !r.allowStatus.includes(a.status())) throw new Error('the ready page answered ' + a.status() + ' at ' + a.url()); };
  const at = () => landing(page.url(), ${JSON.stringify(hrefOf(base + spec.path))}, ${JSON.stringify(hrefOf(base))}, ${config.login !== null});
  let there = 'away';
  page.on('response', onAnswer);
  try {
    let missed = null;
    try {${spec.path.includes('#') ? `
      // From another address of the same page, a goto that ends in #/route or #part loads nothing: a browser that has the
      // app open (--ready) would keep the page it has.
      await page.goto('about:blank');` : ''}
      failed(await page.goto(base + r.path, { waitUntil: r.waitFor || r.goneText ? 'commit' : 'domcontentloaded', timeout: r.timeoutMs }));
      if (r.waitFor) await page.locator(r.waitFor).first().waitFor({ state: 'attached', timeout: left() });
      if (r.goneText) await page.waitForFunction(t => document.readyState !== 'loading' && !!document.body && !document.body.innerText.includes(t), r.goneText, { timeout: left() });
      const first = at();
      // An app that checks the session in the browser moves on a moment after it loads: to its sign-in page or an error page, or
      // from its sign-in page, shown meanwhile, to the ready one, which may take a cold dev server seconds.
      await page.waitForLoadState('networkidle', { timeout: Math.min(left(), first === 'on' ? 1500 : 10000) }).catch(() => {});
      there = first === 'on' && at() !== 'signin' ? 'on' : at();
    } catch (e) { missed = e; }
    failed(last);
    if (missed) throw missed;
  } finally { page.off('response', onAnswer); }
  return JSON.stringify({ url: page.url(), onReadyPath: there === 'on' });
}
`;
}
// The Playwright CLI's own time limit for a ready script: its timeout plus 30 s, kept so the
// whole sign-in stays under the Bash tool's 600-second ceiling (see signin.sh).
const readySecs = (r) => Math.min(300, Math.ceil((Number(r.timeoutMs) > 0 ? Number(r.timeoutMs) : 120000) / 1000) + 30);
const appReady = plain(app.ready);
writeFileSync(path.join(R, 'ready.js'), readyScript(appReady));
const readyCases = [];
(Array.isArray(users.list) ? users.list : []).forEach((u, i) => {
  if (!u || typeof u.id !== 'string' || !u.ready || typeof u.ready !== 'object') return;
  const merged = { ...appReady, ...u.ready };
  writeFileSync(path.join(R, `ready-u${i}.js`), readyScript(merged));
  readyCases.push(`  ${q(u.id)}) RJ=ready-u${i}.js; RT=${readySecs(merged)} ;;`);
});

// The handle table, for the dispatches (handles.tsv) and for signin.sh's own checks. An app with no
// sign-in (login: null) has one identity, the signed-out visitor: every user id is it, with the handle
// \`visitor\` and a fixed key, since every browser holds the same empty state.
// A config whose login is a function but that lists no users has one identity too, the loader's default
// user: the handle \`user\`, and every id signs in as it, never as the id given.
const noSignIn = config.login === null;
const oneUser = !noSignIn && !(Array.isArray(users.list) && users.list.some((u) => u && typeof u.id === 'string' && u.id));
const handles = noSignIn || oneUser ? [] : handleTable(users.list, users.default);
// The one user's key: the configured default's, so a state saved while users.default named another user is
// never reopened as this one; signin.sh then signs in as that id by name. With no default the login function
// picks the user itself, which no config value names, so a saved state cannot be tied to one: no --reuse.
const oneDefault = oneUser && typeof users.default === 'string' && users.default ? users.default : null;
const oneKey = oneDefault ? createHash('sha256').update(oneDefault).digest('hex').slice(0, 12) : null;
const single = noSignIn ? 'visitor\t(any id: the app has no sign-in)\n' : oneUser ? "user\t(any id: users.list is empty, so every browser is the loader's default user)\n" : '';
writeFileSync(path.join(R, 'handles.tsv'), `# handle\tuser id (written by run-folder.mjs from users.list; a browser is lite-<TICKET>-<label>-<handle>)\n${single || handles.map((h) => `${h.handle}\t${h.id}\n`).join('')}`);
const identityCases = handles.map((h) => `  ${q(h.id)}) H=${h.handle}; K=${h.key} ;;`);
const otherUser = noSignIn
  ? '  *) H=visitor; K=nosignin ;;'
  : oneUser
    ? (oneDefault ? `  *) H=user; K=${oneKey}; DEFAULT_USER=${q(oneDefault)}; ONE=1 ;;` : '  *) H=user; K=login; LOADER_PICKS=1; ONE=1 ;;')
    : `  *) echo "signin: $U is not a seeded user of this project's config (users.list); the handles are in $R/handles.tsv" >&2; exit 2 ;;`;
// The browser's exact name: lite-<TICKET>-<label>-<handle>, the label a letter and a number (c1, r2, t1).
const ere = (t) => t.replace(/[.[\]()*+?{}|^$\\]/g, '\\$&');
const namePrefix = `lite-${ere(ticket)}-[a-z][0-9]+-`;
const nameShown = `lite-${ticket}-<label>-`;

// The sign-in script. Each step is bounded, so the whole call stays under the Bash tool's
// 600-second ceiling: the loader's sign-in 150 s, opening the browser and loading the state 60 s
// each, the ready page its own timeout plus 30 s (at most 300 s).
writeFileSync(path.join(R, 'signin.sh'), `#!/bin/sh
# Sign a run browser in as a seeded test user, through the project config's loader.
#   signin.sh <browser name> <user id>            a fresh sign-in (storage state in .auth/)
#   signin.sh <browser name> <user id> --reuse    reopen a browser with the state saved earlier
#   signin.sh <browser name> <user id> --ready    open the user's ready page again (browser open)
# Prints the ready page's URL, the login evidence. HEADED=1 opens a visible browser.
# Exit 2 when the sign-in or the ready page fails, 1 when no browser can start (the message
# names the install step), 142 when a step timed out; any other exit is the CLI's own.
cd "$(dirname "$0")" || exit 1
R=$(pwd)
B=\${1:?browser name}; U=\${2:?user id}; M=\${3:-}
# Who the browser is for: the handle run-folder.mjs gave the user (handles.tsv), and the key that ties
# its saved state and its open marker to that user.
DEFAULT_USER=; LOADER_PICKS=; ONE=
case "$U" in
${identityCases.join('\n')}
${otherUser}
esac
# Who the refusals name: the id given, or in one-user mode (which ignores it) the folder's one user.
WHO=$U; [ -n "$ONE" ] && WHO="the user this folder signs in as"
printf '%s\\n' "$B" | grep -Eqx ${q(namePrefix)}"$H" || { echo "signin: browser $B is not named for $U: its name is ${nameShown}$H (handles.tsv)" >&2; exit 2; }
S=".auth/$B.$K.json"
case "$U" in
${readyCases.join('\n')}
  *) RJ=ready.js; RT=${readySecs(appReady)} ;;
esac
bounded() {
  perl -e '
    my $t = shift; my $pid = fork() // die "fork failed: $!\\n";
    if (!$pid) { exec @ARGV or die "cannot start: $!\\n" }
    $SIG{ALRM} = sub { kill "KILL", $pid; waitpid $pid, 0; exit 142 };
    alarm $t; waitpid $pid, 0; exit($? & 127 ? 128 + ($? & 127) : $? >> 8);
  ' "$@"
}
step() {
  o=$("$@" 2>&1); s=$?
  if [ "$s" -ne 0 ]; then printf '%s\\n' "$o" | tail -n 15 >&2; exit "$s"; fi
}
ready() {
  o=$(PW_TIMEOUT=$RT ./pw -s="$B" --raw run-code --filename "$RJ" 2>&1); s=$?
  printf '%s\\n' "$o" | tail -n 15
  if [ "$s" -ne 0 ]; then echo "signin: the ready page did not load for $U (exit $s)" >&2; [ "$s" -eq 142 ] && exit 142; exit 2; fi
  case "$o" in *onReadyPath*true*) ;; *) echo "signin: $U did not land on the ready page (a sign-in page or a redirect; the url above is where it ended). When that url is the page a signed-in $U always lands on, the config's ready.path is the fault: the loader's smoke check names it" >&2; exit 2;; esac
}
# The browser's open marker names the user it was opened as. A browser open as another user is never
# signed in again or reused: it is closed first.
is_open() {
  PW_TIMEOUT=30 ./pw list 2>/dev/null | awk -v b="- $B:" '$0 == b { f = 1; next } f && /^- / { f = 0 } f && /status: open/ { o = 1 } END { exit !o }'
}
if [ -f ".auth/$B.open" ] && [ "$(cat ".auth/$B.open")" != "$K" ] && { [ "$M" = "--ready" ] || is_open; }; then
  echo "signin: browser $B is open as another user, not $WHO: close it first (<pw> -s=$B close), then sign in again" >&2; exit 2
fi
if [ "$M" = "--ready" ]; then
  [ -f ".auth/$B.open" ] || { echo "signin: no record of who $B is signed in as; sign in without --ready" >&2; exit 2; }
  ready; exit 0
fi
if [ "$M" = "--reuse" ] && [ -n "\${LOADER_PICKS:-}" ]; then
  echo "signin: the config names no default user, so the login function picks who signs in and a saved state cannot be tied to that user; sign in without --reuse" >&2; exit 2
fi
if [ "$M" = "--reuse" ] && [ ! -f "$S" ]; then
  other=; for f in ".auth/$B".*.json; do [ -f "$f" ] && other=1; done
  if [ -n "$other" ]; then echo "signin: the state saved for $B is another user's, not that of $WHO; sign in without --reuse" >&2
  elif [ -f ".auth/$B.json" ]; then echo "signin: the state saved for $B names no user (a run folder from an older version); sign in without --reuse" >&2
  else echo "signin: no saved state for $U in $B; sign in without --reuse" >&2; fi
  exit 2
fi
if [ "$M" != "--reuse" ]; then
  if [ -n "\${LOADER_PICKS:-}" ]; then
    o=$(cd ${q(root)} && bounded 150 node ${q(loader)} login --state "$R/$S" 2>&1)
  elif [ -n "\${DEFAULT_USER:-}" ]; then
    o=$(cd ${q(root)} && bounded 150 node ${q(loader)} login "$DEFAULT_USER" --state "$R/$S" 2>&1)
  else
    o=$(cd ${q(root)} && bounded 150 node ${q(loader)} login "$U" --state "$R/$S" 2>&1)
  fi
  s=$?
  if [ "$s" -ne 0 ]; then
    printf '%s\\n' "$o" | tail -n 15 >&2
    case $s in 1) echo "signin: no browser could start for the sign-in" >&2; exit 1;; 142) echo "signin: the sign-in timed out after 150 s" >&2; exit 142;; esac
    echo "signin: sign-in failed for $U (exit $s)" >&2; exit 2
  fi
fi
[ -f "$R/$S" ] || { echo "signin: no saved state for $U in $B; sign in without --reuse" >&2; exit 2; }
h=; [ "\${HEADED:-}" = 1 ] && h=--headed
rm -f ".auth/$B.open"
# With no address: a page of the app opened before the state is loaded would stay the visitor's.
step env PW_TIMEOUT=60 ./pw -s="$B" open --browser=chromium $h
step env PW_TIMEOUT=60 ./pw -s="$B" state-load "$S"
printf '%s\\n' "$K" > ".auth/$B.open"
ready
`);
chmodSync(path.join(R, 'signin.sh'), 0o755);

let first = '';
try {
  first = execFileSync('sh', [path.join(R, 'pw'), '--help'], { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }).split('\n')[0];
} catch (e) {
  first = String(e.stdout || e.stderr || e.message).split('\n')[0];
}
console.log(`pw: ${first}`);
console.log(`folder: ${R} (pw, signin.sh, handles.tsv, ready.js${readyCases.length ? ` and ${readyCases.length} per-user ready script(s)` : ''}${hasDbRead ? ', dbq' : ''}; ${helperPaths.length} page helper(s))`);
console.log(`handles: ${noSignIn ? 'visitor (the app has no sign-in: every browser is the signed-out visitor)' : oneUser ? "user (users.list is empty: every browser is the loader's default user)" : handles.length ? handles.map((h) => `${h.handle} = ${h.id}`).join(', ') : 'none (no users.list)'}`);
process.exit(first.startsWith('playwright-cli') ? 0 : 1);

// sync: leave out from here
// ---------------------------------------------------------------------------------------------------------
// The self-test. It defines nothing it shares with the code above at run time but handleTable, since it runs
// before the folder code. The quick part needs no browser: a throwaway QA home, project config and checkout,
// a stand-in Playwright package, and a stub CLI that logs its commands; it prepares a run folder and drives
// signin.sh into each refusal, and through one --reuse that passes. --browser adds real sign-ins of two
// users whose ids share the part before @, on a loopback app, with the Playwright of $QA_HOME/.runtime.
async function selfTest(withBrowser) {
  const me = fileURLToPath(import.meta.url);
  let good = true;
  const say = (ok, name, why = '') => { if (!ok) good = false; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${why}`}`); };

  const table = handleTable([{ id: 'north@one.test' }, { id: 'north@two.test' }, { id: 'North-2@three.test' }, { id: 'Viewer.Two@x.test' }, { id: '@x.test' }, { id: '2-3@y.test' }, { id: 'north@two.test' }], 'owner@x.test');
  const got = table.map((r) => r.handle).join(' ');
  say(got === 'north north-2 north-2-3 viewer-two user 2-3 owner', 'the handles are slugs, and an earlier user keeps a shared one', got);
  say(handleTable([{ id: 'north@one.test' }, { id: 'north@two.test' }]).map((r) => `${r.handle}:${r.key}`).join() === handleTable([{ id: 'north@one.test' }, { id: 'north@two.test' }]).map((r) => `${r.handle}:${r.key}`).join(), 'the table is the same on every run');

  const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'qa-run-folder-selftest-')));
  const qa = path.join(tmp, 'qa');
  const home = path.join(qa, 'rf-selftest');
  const checkout = path.join(tmp, 'checkout');
  const fake = path.join(tmp, 'fakepw', 'node_modules', 'playwright');
  for (const d of [home, checkout, fake]) mkdirSync(d, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: checkout });
  writeFileSync(path.join(fake, 'package.json'), JSON.stringify({ name: 'playwright', version: '1.64.0' }));
  const stub = path.join(tmp, 'stub-cli.sh');
  writeFileSync(stub, `#!/bin/sh
echo "$*" >> "$STUB_LOG"
case " $* " in
  *" --help "*) echo "playwright-cli (stub)" ;;
  *" list "*) [ -f "$STUB_LIST" ] && cat "$STUB_LIST" ;;
  *" run-code "*) echo '{"url":"http://127.0.0.1:9/","onReadyPath":true}' ;;
esac
exit 0
`);
  chmodSync(stub, 0o755);
  // c1.north gets the handle c1-north: a dispatch label (c1) and north's handle, as one name.
  const users = ['north@one.test', 'north@two.test', 'c1.north@x.test'];
  const config = (extra) => `export default {
  project: 'rf-selftest',
  match: { path: ${JSON.stringify(checkout)} },
  ${extra}
  users: { default: ${JSON.stringify(users[0])}, list: ${JSON.stringify(users.map((id) => ({ id, role: 'member', note: 'run-folder self-test' })))} },
};
`;
  writeFileSync(path.join(home, 'qa.config.mjs'), config(`app: { baseURL: 'http://127.0.0.1:9', start: 'nothing: the self-test uses a stub CLI', ready: { path: '/' } },
  login: async () => {},
  browser: { playwright: ${JSON.stringify(path.dirname(path.dirname(fake)))}, cli: ${JSON.stringify(stub)} },`));
  const log = path.join(tmp, 'stub.log');
  const list = path.join(tmp, 'stub.list');
  const env = { ...process.env, QA_HOME: qa, STUB_LOG: log, STUB_LIST: list };
  delete env.QA_CONFIG;
  const run = path.join(home, 'tickets', 'T-1', 'runs', 'lite-abc1234');
  const keyOf = Object.fromEntries(handleTable(users.map((id) => ({ id }))).map((r) => [r.id, r.key]));
  try {
    const prep = spawnSync(process.execPath, [me, run], { cwd: checkout, env, encoding: 'utf8' });
    say(prep.status === 0 && prep.stdout.includes('handles: north = north@one.test, north-2 = north@two.test, c1-north = c1.north@x.test'), 'run-folder.mjs prints the handles', `exit ${prep.status}: ${prep.stdout}${prep.stderr}`);
    const tsv = existsSync(path.join(run, 'handles.tsv')) ? readFileSync(path.join(run, 'handles.tsv'), 'utf8') : '';
    say(tsv.split('\n').filter((l) => l && !l.startsWith('#')).join('|') === 'north\tnorth@one.test|north-2\tnorth@two.test|c1-north\tc1.north@x.test', 'handles.tsv holds the table', JSON.stringify(tsv));

    const auth = (f) => path.join(run, '.auth', f);
    // signin.sh with these arguments: its exit, a phrase of its output, and the commands it sent the CLI.
    // A refusal (exit 2) must come before any browser opens or loads a state.
    const signin = (args, want, has, name, dir = run) => {
      writeFileSync(log, '');
      const r = spawnSync('sh', [path.join(dir, 'signin.sh'), ...args], { cwd: tmp, env, encoding: 'utf8' });
      const out = `${r.stdout}${r.stderr}`;
      const cmds = readFileSync(log, 'utf8');
      const opened = / open | state-load /.test(` ${cmds} `);
      say(r.status === want && out.includes(has) && (want !== 2 || !opened), name, `exit ${r.status} (wanted ${want}): ${out.trim().split('\n').slice(-3).join(' / ')}${want === 2 && opened ? ` / the CLI got: ${cmds.trim()}` : ''}`);
      return cmds;
    };
    const A = 'lite-T-1-c1-north';
    signin([A, 'nobody@x.test', '--reuse'], 2, 'is not a seeded user', 'a user not in users.list is refused, and no browser opens');
    signin([A, 'north@two.test', '--reuse'], 2, 'is not named for north@two.test', "a browser named for another user's handle is refused");
    signin([A, 'c1.north@x.test', '--reuse'], 2, 'its name is lite-T-1-<label>-c1-north', "north's chain 1 browser is not c1.north's, though its name ends with -c1-north");
    signin(['lite-T-1-c1-c1-north', 'north@one.test', '--reuse'], 2, 'is not named for north@one.test', "c1.north's chain 1 browser is not north's, though its name ends with -north");
    signin(['lite-T-9-c1-north', 'north@one.test', '--reuse'], 2, 'is not named for north@one.test', "a browser of another ticket's name is refused");
    writeFileSync(auth(`${A}.${keyOf['north@two.test']}.json`), '{}');
    signin([A, 'north@one.test', '--reuse'], 2, "is another user's", "--reuse of another user's state is refused (exit 2), and no browser opens");
    rmSync(auth(`${A}.${keyOf['north@two.test']}.json`));
    writeFileSync(auth(`${A}.json`), '{}');
    signin([A, 'north@one.test', '--reuse'], 2, 'names no user', '--reuse of an older folder\'s state, which names no user, is refused');
    writeFileSync(auth(`${A}.${keyOf['north@one.test']}.json`), '{}');
    const cmds = signin([A, 'north@one.test', '--reuse'], 0, 'onReadyPath', "--reuse of the user's own state signs in");
    const marker = existsSync(auth(`${A}.open`)) ? readFileSync(auth(`${A}.open`), 'utf8').trim() : '';
    say(cmds.includes(`-s=${A} state-load .auth/${A}.${keyOf['north@one.test']}.json`) && marker === keyOf['north@one.test'], "--reuse of the user's own state loads it and marks the browser as that user's", `${cmds.trim()} / marker ${marker}`);
    signin([A, 'north@one.test', '--ready'], 0, 'onReadyPath', '--ready in a browser open as the same user');
    writeFileSync(auth(`${A}.open`), `${keyOf['north@two.test']}\n`);
    writeFileSync(list, `### Browsers\n- ${A}:\n  - status: open\n`);
    signin([A, 'north@one.test'], 2, 'is open as another user', 'a fresh sign-in into a browser open as another user is refused, before any sign-in');
    signin([A, 'north@one.test', '--ready'], 2, 'is open as another user', '--ready in a browser open as another user is refused');
    writeFileSync(list, '### Browsers\n');
    signin([A, 'north@one.test', '--reuse'], 0, 'onReadyPath', 'a marker of a browser no longer open does not stop a --reuse');

    // An app with no sign-in (setup's login: null, users empty): one visitor, any id, handle visitor.
    const checkout2 = path.join(tmp, 'checkout-nologin');
    mkdirSync(checkout2, { recursive: true });
    spawnSync('git', ['init', '-q'], { cwd: checkout2 });
    mkdirSync(path.join(qa, 'rf-nologin'), { recursive: true });
    writeFileSync(path.join(qa, 'rf-nologin', 'qa.config.mjs'), `export default {
  project: 'rf-nologin',
  match: { path: ${JSON.stringify(checkout2)} },
  app: { baseURL: 'http://127.0.0.1:9', start: 'nothing: the self-test uses a stub CLI', ready: { path: '/' } },
  login: null,
  users: { default: null, list: [] },
  browser: { playwright: ${JSON.stringify(path.dirname(path.dirname(fake)))}, cli: ${JSON.stringify(stub)} },
};
`);
    const run2 = path.join(qa, 'rf-nologin', 'tickets', 'T-3', 'runs', 'lite-abc1234');
    const prep2 = spawnSync(process.execPath, [me, run2], { cwd: checkout2, env, encoding: 'utf8' });
    say(prep2.status === 0 && prep2.stdout.includes('handles: visitor'), 'with no sign-in, run-folder.mjs names the one handle, visitor', `exit ${prep2.status}: ${prep2.stdout}${prep2.stderr}`);
    const V = 'lite-T-3-c1-visitor';
    writeFileSync(path.join(run2, '.auth', `${V}.nosignin.json`), '{}');
    signin([V, 'visitor', '--reuse'], 0, 'onReadyPath', 'with no sign-in, any id opens the visitor browser', run2);
    signin(['lite-T-3-c1-owner', 'visitor', '--reuse'], 2, 'is not named for visitor', 'with no sign-in, a browser not named for the visitor is refused', run2);

    // A sign-in with no users listed: one user, the loader's default, handle user. Its state is keyed to the
    // configured default, so a state saved while users.default named someone else never reopens as the new one.
    const checkout4 = path.join(tmp, 'checkout-oneuser');
    mkdirSync(checkout4, { recursive: true });
    spawnSync('git', ['init', '-q'], { cwd: checkout4 });
    mkdirSync(path.join(qa, 'rf-oneuser'), { recursive: true });
    const oneUserConfig = (dflt) => writeFileSync(path.join(qa, 'rf-oneuser', 'qa.config.mjs'), `export default {
  project: 'rf-oneuser',
  match: { path: ${JSON.stringify(checkout4)} },
  app: { baseURL: 'http://127.0.0.1:9', start: 'nothing: the self-test uses a stub CLI', ready: { path: '/' } },
  login: async () => {},
  users: { default: ${JSON.stringify(dflt)}, list: [] },
  browser: { playwright: ${JSON.stringify(path.dirname(path.dirname(fake)))}, cli: ${JSON.stringify(stub)} },
};
`);
    const key = (id) => createHash('sha256').update(id).digest('hex').slice(0, 12);
    const run4 = path.join(qa, 'rf-oneuser', 'tickets', 'T-5', 'runs', 'lite-abc1234');
    const prepare4 = () => spawnSync(process.execPath, [me, run4], { cwd: checkout4, env, encoding: 'utf8' });
    oneUserConfig('alpha@one.test');
    const prep4 = prepare4();
    say(prep4.status === 0 && prep4.stdout.includes('handles: user (users.list is empty'), 'with a sign-in and no users listed, run-folder.mjs names the one handle, user', `exit ${prep4.status}: ${prep4.stdout}${prep4.stderr}`);
    const U1 = 'lite-T-5-c1-user';
    writeFileSync(path.join(run4, '.auth', `${U1}.${key('alpha@one.test')}.json`), '{}');
    const cmds4 = signin([U1, 'anyone@x.test', '--reuse'], 0, 'onReadyPath', "with no users listed, any id opens the one user's browser", run4);
    say(cmds4.includes(`state-load .auth/${U1}.${key('alpha@one.test')}.json`), "with no users listed, the state is keyed to the configured default", cmds4.trim());
    signin(['lite-T-5-c1-owner', 'anyone@x.test', '--reuse'], 2, 'is not named for anyone@x.test', 'with no users listed, a browser not named for the one user is refused', run4);
    say(/login 'alpha@one\.test' --state "\$R\/\$S"|login "\$DEFAULT_USER" --state "\$R\/\$S"/.test(readFileSync(path.join(run4, 'signin.sh'), 'utf8')) && readFileSync(path.join(run4, 'signin.sh'), 'utf8').includes("DEFAULT_USER='alpha@one.test'"), 'with no users listed, signin.sh signs in as the configured default by name, never as the id given', 'no login line for the default');
    // users.default changes, the folder is prepared again: alpha's state is another user's now. The state and
    // the open marker carry the key the folder gave alpha, read from its signin.sh, so an older signin.sh that
    // gives every default the same key fails these two.
    const kAlpha = (/\*\) H=user; K=([^;]+);/.exec(readFileSync(path.join(run4, 'signin.sh'), 'utf8')) || [])[1];
    writeFileSync(path.join(run4, '.auth', `${U1}.${kAlpha}.json`), '{}');
    oneUserConfig('beta@two.test');
    prepare4();
    signin([U1, 'anyone@x.test', '--reuse'], 2, "is another user's", "after users.default changes, --reuse of the old default's state is refused, and no browser opens", run4);
    writeFileSync(path.join(run4, '.auth', `${U1}.open`), `${kAlpha}\n`);
    writeFileSync(list, `### Browsers\n- ${U1}:\n  - status: open\n`);
    signin([U1, 'anyone@x.test'], 2, 'is open as another user', 'after users.default changes, a sign-in into a browser open as the old default is refused', run4);
    writeFileSync(list, '### Browsers\n');
    // An older folder's one-user state (.default.json) names no default: refused too.
    writeFileSync(path.join(run4, '.auth', `${U1}.default.json`), '{}');
    rmSync(path.join(run4, '.auth', `${U1}.${key('alpha@one.test')}.json`), { force: true });
    signin([U1, 'anyone@x.test', '--reuse'], 2, "is another user's", "an older folder's one-user state is not reused", run4);
    // No default at all: the login function picks the user, which no config value names, so --reuse is refused.
    oneUserConfig(null);
    prepare4();
    signin([U1, 'anyone@x.test', '--reuse'], 2, 'names no default user', 'with no users listed and no default, --reuse is refused, and no browser opens', run4);
    const sh4 = readFileSync(path.join(run4, 'signin.sh'), 'utf8');
    say(/login --state "\$R\/\$S"/.test(sh4), 'with no default, signin.sh asks the loader for its default user, never for the id given', 'no login line without a user');

    // The ticket comes from the folder's place under tickets/, at any depth, and a folder elsewhere is refused.
    const outside = path.join(tmp, 'elsewhere', 'lite-run');
    const prep5 = spawnSync(process.execPath, [me, outside], { cwd: checkout, env, encoding: 'utf8' });
    say(prep5.status === 2 && prep5.stderr.includes('is not inside a ticket folder') && !existsSync(outside), 'a run folder outside a ticket folder is refused, and nothing is made', `exit ${prep5.status}: ${prep5.stderr}`);
    const old = path.join(home, 'tickets', 'T-1', 'lite-old');
    const prep6 = spawnSync(process.execPath, [me, old], { cwd: checkout, env, encoding: 'utf8' });
    say(prep6.status === 0, 'a run folder under tickets/<TICKET>/ but not under runs/ is prepared', `exit ${prep6.status}: ${prep6.stderr}`);
    signin(['lite-T-1-c1-c1-north', 'north@one.test', '--reuse'], 2, 'its name is lite-T-1-<label>-north', "there too, c1.north's chain 1 browser is not north's", old);
    if (withBrowser) await browserCase({ tmp, qa, checkout, me, say });
  } finally {
    if (good) rmSync(tmp, { recursive: true, force: true });
    else console.log(`the self-test's files are kept in ${tmp}`);
  }
  console.log(`SELFTEST: ${good ? 'ok' : 'FAILED'}`);
  return good ? 0 : 1;
}

// Real sign-ins, after the audit's reproduction: two members whose ids share the part before @, a cookie
// sign-in, and a page that shows who is signed in. Each browser shows its own user, after a fresh sign-in
// and after a --reuse, and one user's state never opens in the other's browser.
async function browserCase({ tmp, qa, checkout, say }) {
  const runtime = path.join(qa, '.runtime');
  const realRuntime = path.join(process.env.QA_HOME || path.join(os.homedir(), 'qa'), '.runtime');
  if (!existsSync(realRuntime)) { say(false, 'browser: Playwright', `no ${realRuntime}`); return; }
  symlinkSync(realRuntime, runtime);
  const sessions = new Map();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const sid = (/(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];
    const page = (b) => `<!doctype html><html><head><meta charset="utf-8"><title>run-folder self-test</title></head><body>${b}</body></html>`;
    if (url.pathname === '/login' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page('<form method="post" action="/login"><label>Email <input name="email"></label><button type="submit">Sign in</button></form>')); return; }
    if (url.pathname === '/login' && req.method === 'POST') {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => {
        const id = createHash('sha256').update(`${Math.random()}`).digest('hex').slice(0, 16);
        sessions.set(id, new URLSearchParams(body).get('email'));
        res.writeHead(303, { location: '/', 'set-cookie': `sid=${id}; Path=/; HttpOnly; SameSite=Lax` });
        res.end();
      });
      return;
    }
    if (url.pathname === '/') {
      const who = sessions.get(sid);
      if (!who) { res.writeHead(303, { location: '/login' }); res.end(); return; }
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(page(`<p id="who">Signed in as ${who}</p>`));
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const home = path.join(qa, 'rf-browser');
  mkdirSync(home, { recursive: true });
  writeFileSync(path.join(home, 'qa.config.mjs'), `export default {
  project: 'rf-browser',
  match: { path: ${JSON.stringify(checkout)} },
  app: { baseURL: '${base}', start: 'served by the run-folder self-test', ready: { path: '/', waitFor: '#who', timeoutMs: 15000 } },
  users: { default: 'north@one.test', list: [{ id: 'north@one.test', role: 'member', note: 'org one' }, { id: 'north@two.test', role: 'member', note: 'org two' }] },
  async login({ page, user, baseURL }) {
    await page.goto(baseURL + '/login');
    await page.getByLabel('Email').fill(user);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(baseURL + '/');
    return user;
  },
  browser: { playwright: ${JSON.stringify(runtime)} },
};
`);
  // Only this config matches the checkout: the stub one moves aside.
  rmSync(path.join(qa, 'rf-selftest'), { recursive: true, force: true });
  // The CLI keeps its sockets under TMPDIR, and refuses a path over about 100 bytes, which the test
  // command's own temp folder can pass: its browsers get a short one of their own.
  const short = mkdtempSync('/tmp/qa-rf-');
  const env = { ...process.env, QA_HOME: qa, TMPDIR: short };
  delete env.QA_CONFIG;
  const run = path.join(home, 'tickets', 'T-2', 'runs', 'lite-abc1234');
  const A = 'lite-T-2-c1-north';
  const B = 'lite-T-2-c1-north-2';
  const V = 'lite-T-4-c1-visitor';
  const OU = 'lite-T-6-c1-user';
  let vrun = null;
  let urun = null;
  const sh = (args, opts = {}) => new Promise((resolve) => {
    const c = spawn('sh', args, { cwd: run, env, ...opts });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    c.on('close', (code) => resolve({ code, out }));
  });
  const tail = (r) => r.out.trim().split('\n').slice(-3).join(' / ');
  const who = async (b) => (await sh(['./pw', `-s=${b}`, '--raw', 'eval', "document.querySelector('#who') ? document.querySelector('#who').textContent : location.pathname"])).out.trim().split('\n').at(-1);
  const close = (b) => sh(['./pw', `-s=${b}`, 'close']);
  try {
    const prep = spawnSync(process.execPath, [fileURLToPath(import.meta.url), run], { cwd: checkout, env, encoding: 'utf8' });
    say(prep.status === 0 && prep.stdout.includes('handles: north = north@one.test, north-2 = north@two.test'), 'browser: run-folder.mjs gives the two users two handles', `${prep.stdout}${prep.stderr}`);
    let r = await sh(['./signin.sh', A, 'north@one.test']);
    let w = await who(A);
    say(r.code === 0 && w.includes('north@one.test'), 'browser: a fresh sign-in as north@one shows north@one', `exit ${r.code}, page: ${w}; signin: ${tail(r)}`);
    r = await sh(['./signin.sh', B, 'north@two.test']);
    const wa = await who(A);
    const wb = await who(B);
    say(r.code === 0 && wb.includes('north@two.test') && wa.includes('north@one.test'), "browser: north@two signs in beside it, and north@one's browser still shows north@one", `exit ${r.code}, A: ${wa}, B: ${wb}; signin: ${tail(r)}`);
    await close(A);
    r = await sh(['./signin.sh', A, 'north@one.test', '--reuse']);
    w = await who(A);
    say(r.code === 0 && w.includes('north@one.test'), 'browser: --reuse reopens north@one as north@one', `exit ${r.code}, page: ${w}; signin: ${tail(r)}`);
    await close(A);
    r = await sh(['./signin.sh', A, 'north@two.test', '--reuse']);
    say(r.code === 2, "browser: north@two's --reuse in north@one's browser is refused", `exit ${r.code}: ${r.out.trim()}`);
    // An app with no sign-in: the visitor's browser opens the ready page with an empty state.
    const checkout3 = path.join(tmp, 'checkout-visitor');
    mkdirSync(checkout3, { recursive: true });
    spawnSync('git', ['init', '-q'], { cwd: checkout3 });
    mkdirSync(path.join(qa, 'rf-visitor'), { recursive: true });
    writeFileSync(path.join(qa, 'rf-visitor', 'qa.config.mjs'), `export default {
  project: 'rf-visitor',
  match: { path: ${JSON.stringify(checkout3)} },
  app: { baseURL: '${base}', start: 'served by the run-folder self-test', ready: { path: '/login', timeoutMs: 15000 } },
  login: null,
  users: { default: null, list: [] },
  browser: { playwright: ${JSON.stringify(runtime)} },
};
`);
    vrun = path.join(qa, 'rf-visitor', 'tickets', 'T-4', 'runs', 'lite-abc1234');
    const prep3 = spawnSync(process.execPath, [fileURLToPath(import.meta.url), vrun], { cwd: checkout3, env, encoding: 'utf8' });
    r = prep3.status === 0 ? await sh(['./signin.sh', V, 'visitor'], { cwd: vrun }) : { code: prep3.status, out: `${prep3.stdout}${prep3.stderr}` };
    say(r.code === 0 && r.out.includes('onReadyPath'), 'browser: with no sign-in, the visitor browser opens the ready page', `exit ${r.code}: ${tail(r)}`);
    // A sign-in with no users listed: whatever id is given, the browser is the loader's default user
    // (here the login function's own fallback, north@one).
    const checkout5 = path.join(tmp, 'checkout-oneuser-browser');
    mkdirSync(checkout5, { recursive: true });
    spawnSync('git', ['init', '-q'], { cwd: checkout5 });
    mkdirSync(path.join(qa, 'rf-oneuser-browser'), { recursive: true });
    writeFileSync(path.join(qa, 'rf-oneuser-browser', 'qa.config.mjs'), `export default {
  project: 'rf-oneuser-browser',
  match: { path: ${JSON.stringify(checkout5)} },
  app: { baseURL: '${base}', start: 'served by the run-folder self-test', ready: { path: '/', waitFor: '#who', timeoutMs: 15000 } },
  users: { default: null, list: [] },
  async login({ page, user, baseURL }) {
    await page.goto(baseURL + '/login');
    await page.getByLabel('Email').fill(user || 'north@one.test');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(baseURL + '/');
    return user || 'north@one.test';
  },
  browser: { playwright: ${JSON.stringify(runtime)} },
};
`);
    urun = path.join(qa, 'rf-oneuser-browser', 'tickets', 'T-6', 'runs', 'lite-abc1234');
    const prep5 = spawnSync(process.execPath, [fileURLToPath(import.meta.url), urun], { cwd: checkout5, env, encoding: 'utf8' });
    r = prep5.status === 0 ? await sh(['./signin.sh', OU, 'north@two.test'], { cwd: urun }) : { code: prep5.status, out: `${prep5.stdout}${prep5.stderr}` };
    w = prep5.status === 0 ? (await sh(['./pw', `-s=${OU}`, '--raw', 'eval', "document.querySelector('#who') ? document.querySelector('#who').textContent : location.pathname"], { cwd: urun })).out.trim().split('\n').at(-1) : '';
    say(r.code === 0 && w.includes('north@one.test'), "browser: with no users listed, any id signs in as the loader's default user", `exit ${r.code}, page: ${w}; signin: ${tail(r)}`);
    // R10: the same folder, users.default named, then changed to the other user and the folder prepared again.
    // A --reuse must not reopen the old default; a fresh sign-in shows the new one.
    const oneCfg = (dflt) => writeFileSync(path.join(qa, 'rf-oneuser-browser', 'qa.config.mjs'), readFileSync(path.join(qa, 'rf-oneuser-browser', 'qa.config.mjs'), 'utf8').replace(/users: \{ default: [^,]+,/, `users: { default: ${JSON.stringify(dflt)},`));
    const whoU = async () => (await sh(['./pw', `-s=${OU}`, '--raw', 'eval', "document.querySelector('#who') ? document.querySelector('#who').textContent : location.pathname"], { cwd: urun })).out.trim().split('\n').at(-1);
    await sh(['./pw', `-s=${OU}`, 'close'], { cwd: urun });
    oneCfg('north@one.test');
    spawnSync(process.execPath, [fileURLToPath(import.meta.url), urun], { cwd: checkout5, env, encoding: 'utf8' });
    r = await sh(['./signin.sh', OU, 'anyone@x.test'], { cwd: urun });
    w = await whoU();
    say(r.code === 0 && w.includes('north@one.test'), 'browser: with no users listed, a named default signs in as that user', `exit ${r.code}, page: ${w}; signin: ${tail(r)}`);
    await sh(['./pw', `-s=${OU}`, 'close'], { cwd: urun });
    oneCfg('north@two.test');
    spawnSync(process.execPath, [fileURLToPath(import.meta.url), urun], { cwd: checkout5, env, encoding: 'utf8' });
    r = await sh(['./signin.sh', OU, 'anyone@x.test', '--reuse'], { cwd: urun });
    w = r.code === 0 ? await whoU() : '';
    say(r.code === 2, 'browser: after users.default changes, --reuse does not reopen the old default', `exit ${r.code}, page: ${w}; signin: ${tail(r)}`);
    r = await sh(['./signin.sh', OU, 'anyone@x.test'], { cwd: urun });
    w = await whoU();
    say(r.code === 0 && w.includes('north@two.test'), 'browser: and a fresh sign-in shows the new default', `exit ${r.code}, page: ${w}; signin: ${tail(r)}`);
  } finally {
    if (vrun) await sh(['./pw', `-s=${V}`, 'close'], { cwd: vrun });
    if (urun) await sh(['./pw', `-s=${OU}`, 'close'], { cwd: urun });
    await close(A);
    await close(B);
    server.close();
    rmSync(short, { recursive: true, force: true });
  }
}
// sync: leave out to here
