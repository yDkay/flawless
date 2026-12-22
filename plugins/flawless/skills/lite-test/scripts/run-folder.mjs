#!/usr/bin/env node
// Generated from shared/scripts/run-folder.mjs by tools/sync.mjs. Edit the source, not this copy.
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

