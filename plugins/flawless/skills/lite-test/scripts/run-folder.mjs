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
//               as initPage: a navigation off this machine fails with net::ERR_BLOCKED_BY_CLIENT
//               and a redirect that lands there is replaced with a "Blocked" page), the config's
//               browser.contextOptions and its page helpers (browser.helpers, as initScript); the
//               Playwright CLI reads it from the folder it runs in, and the folder also makes this
//               run folder the CLI's own workspace, so a browser name reaches only the browsers
//               opened from here
//   pw          the browser wrapper (a copy of the shared pw-wrapper.sh, its command in
//               .playwright/pw.env): the config's Playwright CLI, run from this folder so its
//               files land here, killed after PW_TIMEOUT seconds (300 when unset), exit 142
//   signin.sh   signin.sh <browser> <user id> [--reuse | --ready]: signs in as that seeded user
//               through the loader (a fresh storage state in .auth/), opens the browser, loads the
//               state, opens the user's ready page and waits for the ready signal; prints the page
//               URL, the login evidence. --reuse reopens a browser with the state saved earlier;
//               --ready only opens the ready page again in a browser already open. HEADED=1 opens
//               a visible browser. Exit 2 when the sign-in or the ready page fails, 1 when no
//               browser can start, 142 when a step timed out; any other exit is the CLI's own.
//   ready.js, ready-u<i>.js       run-code scripts: open the ready page (app.ready, or the
//               users.list entry's own ready) and wait for the ready signal
//   dbq         only when the config sets data.dbRead: dbq <file of SQL> [<bind params>] runs
//               one read-only query through that prefix, from the repo root, the SQL read from
//               the file and any bind parameters passed through, so no subagent decodes and
//               quotes the prefix itself; removed when the config has no data.dbRead
//
// Prints `pw: <the CLI's first help line>` and exits 0 when that line starts with `playwright-cli`,
// 1 when it does not (or no CLI is configured), 3 when the checkout has no QA config.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, chmodSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const loader = path.join(here, 'qa-config.mjs');
const out = process.argv[2];
if (!out) {
  console.error('usage: node run-folder.mjs <run folder>');
  process.exit(2);
}
const R = path.resolve(out);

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
// ready page that answers 400 or more is a failure (so signin.sh exits 2), unless ready.allowStatus
// names that status.
// The base and the ready path are parsed here, where URL exists (the CLI's run-code has none):
// the origin as the browser spells it (a lowercase host, no default port) and the paths without
// a trailing slash, so the page's URL is matched as the loader's smoke check matches it.
const baseUrl = (() => {
  try { return new URL(base); } catch { console.error(`run-folder: app.baseURL is not a URL: ${base}`); process.exit(1); }
})();
const origin = baseUrl.origin;
const basePath = baseUrl.pathname.replace(/\/+$/, '');
function readyScript(r) {
  const spec = {
    path: r.path || '/',
    waitFor: r.waitFor || null,
    goneText: r.goneText || null,
    timeoutMs: Number(r.timeoutMs) > 0 ? Number(r.timeoutMs) : 120000,
    allowStatus: Array.isArray(r.allowStatus) ? r.allowStatus : [],
  };
  const wanted = new URL(base + spec.path).pathname.slice(basePath.length).replace(/\/+$/, '') || '/';
  return `async page => {
  const base = ${JSON.stringify(base)};
  const r = ${JSON.stringify(spec)};
  const t0 = Date.now();
  const left = () => Math.max(1000, r.timeoutMs - (Date.now() - t0));
  const response = await page.goto(base + r.path, { waitUntil: r.waitFor || r.goneText ? 'commit' : 'domcontentloaded', timeout: r.timeoutMs });
  // The main document's own answer after redirects (none for a same-document navigation): an error
  // page can carry the ready signal, so a 4xx or 5xx is a failed ready page, as in the smoke check.
  const status = response ? response.status() : null;
  if (status !== null && status >= 400 && !r.allowStatus.includes(status)) throw new Error('the ready page answered ' + status + ' at ' + page.url());
  if (r.waitFor) await page.locator(r.waitFor).first().waitFor({ state: 'attached', timeout: left() });
  if (r.goneText) await page.waitForFunction(t => document.readyState !== 'loading' && !!document.body && !document.body.innerText.includes(t), r.goneText, { timeout: left() });
  const url = page.url();
  // The page's path under the base, without query, hash or trailing slash, or null off the base.
  const origin = ${JSON.stringify(origin)};
  const bp = ${JSON.stringify(basePath)};
  const m = /^([a-z][a-z0-9+.-]*:\\/\\/[^/?#]*)([^?#]*)/i.exec(url);
  const p = m ? m[2] || '/' : '';
  const at = !m || m[1].toLowerCase() !== origin || (bp && p !== bp && !p.startsWith(bp + '/')) ? null : p.slice(bp.length).replace(/\\/+$/, '') || '/';
  return JSON.stringify({ url, onReadyPath: at !== null && at === ${JSON.stringify(wanted)} });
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
if [ "$M" = "--ready" ]; then ready; exit 0; fi
if [ "$M" != "--reuse" ]; then
  o=$(cd ${q(root)} && bounded 150 node ${q(loader)} login "$U" --state "$R/.auth/$B.json" 2>&1)
  s=$?
  if [ "$s" -ne 0 ]; then
    printf '%s\\n' "$o" | tail -n 15 >&2
    case $s in 1) echo "signin: no browser could start for the sign-in" >&2; exit 1;; 142) echo "signin: the sign-in timed out after 150 s" >&2; exit 142;; esac
    echo "signin: sign-in failed for $U (exit $s)" >&2; exit 2
  fi
fi
[ -f "$R/.auth/$B.json" ] || { echo "signin: no saved state for $B; sign in without --reuse" >&2; exit 2; }
h=; [ "\${HEADED:-}" = 1 ] && h=--headed
step env PW_TIMEOUT=60 ./pw -s="$B" open --browser=chromium $h ${q(base)}
step env PW_TIMEOUT=60 ./pw -s="$B" state-load ".auth/$B.json"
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
console.log(`folder: ${R} (pw, signin.sh, ready.js${readyCases.length ? ` and ${readyCases.length} per-user ready script(s)` : ''}${hasDbRead ? ', dbq' : ''}; ${helperPaths.length} page helper(s))`);
process.exit(first.startsWith('playwright-cli') ? 0 : 1);
