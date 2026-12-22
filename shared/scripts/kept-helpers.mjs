#!/usr/bin/env node
// The project's kept page helpers: the browser helpers runs keep between them, so a run starts from
// checked tooling for the app instead of writing it again. The library is one folder per project,
// <project home>/helpers/page/, which the loader's `where` names (`pageHelpers`). heavy-test and
// lite-test use it at the start of their browser work and at their end:
//
//   node kept-helpers.mjs check <run folder>                         run every kept helper's self-check
//                                                                     on the ready page, and copy the
//                                                                     ones that pass into lib/
//   node kept-helpers.mjs candidates <run folder> --base <base sha>   what this run may give back
//   node kept-helpers.mjs keep <run folder> --base <base sha> --sha <sha>
//                                                                     add, refresh and drop
//   node kept-helpers.mjs warmup [--dry-run] [--again] [--notes <file>] [--route <path>]... [--work <folder>]
//                                                                     setup's warm-up: a first library from
//                                                                     the starter set, and the screen map
//   node kept-helpers.mjs lint <file or folder> ...                   the static checks alone, no browser
// sync: leave out from here
//   node kept-helpers.mjs --self-test
// sync: leave out to here
//
// Run it from inside the checkout under test: it reads the project config through the loader next to
// it (where, get, login) and the branch's changed files through git. `--library <folder>` names
// another library, and `--user <id>` signs in as another seeded user than users.default.
//
// A kept helper is one file, <name>.js, in run-helpers.md's format plus two things: its header ends
// with when it was last seen working, and the file ends with its self-check.
//
//   // readSubmitted(page): the rows of the Submitted table, [] when empty, null when absent (5 s). Touches: src/pages/expenses.js. Checked on 271f771 (2026-11-07).
//   const readSubmitted = async (page) => { ... };
//   // check: const rows = await readSubmitted(page);
//   // check: if (!Array.isArray(rows)) throw new Error('no Submitted table on the ready page');
//   // check: return `${rows.length} rows`;
//
// The header ends with `Checked on <sha> (<YYYY-MM-DD>).`, or `Not checked yet.` for a helper written
// by hand. Touches names the source files or folders the helper reads, or starts with `any` for one
// that works on every screen (any dialog, any page). The `// check:` lines, at the end, are the inside
// of an `async page => {}` function that runs on the ready page as the default user: it returns a short
// text of what it found and throws when the helper does not work. It only reads: no save, no send, no
// delete. It may go to another screen; the check brings the page back.
//
// check: a library with no helper prints `kept helpers: none` and opens no browser. Otherwise it signs
// in through the loader, opens one browser through the run folder's `pw` (named helpers-check, closed
// at the end), waits for the ready page, and runs the checks, at most 20 s each. A helper passes when
// its check returns; one that throws, returns nothing, or needs a helper that failed is off for this
// run. It copies each helper that passed into lib/ as its header and declaration (never over a file
// there), and writes lib/.kept, the marker keep reads to tell a kept helper from a new one: one line per
// library helper, `<name> TAB <the library file's sha256> TAB <ok, FAIL, off or not checked>`. One line
// per helper also goes to <run folder>/helpers.log, for a person. When the check
// cannot run at all (the sign-in, the browser, the ready page), every helper is `not checked` and off
// for this run; keep never drops a helper for that. It never stops a run: exit 0, 2 on a usage error.
// A second check on a run folder whose lib/.kept exists changes nothing.
//
// candidates: one line per new lib/ helper (not kept, not replaced) with the scripts that used it,
// or why it may not be kept (it holds test data, it touches a file the branch changes), one line per
// snippet file with the scripts that pasted it and the names it declares, and the start check's
// failures. The keeper writes each helper it keeps to <run folder>/keep/<name>.js in the kept format.
//
// keep: the end-of-run step. A candidate in keep/ is added when its file passes the static checks,
// holds no test data (no email, phone number, long number, id, data prefix, host, or a seeded user's
// id), touches no file the branch changes (git diff <base>...<sha>, the uncommitted files and the
// untracked ones), differs from a library helper's name by more than letter case (unless it replaces that
// one), needs only helpers the library keeps, and its self-check passes now; at most 10
// new helpers a run, in order of use, and the library stays within 600 lines. A kept helper that
// passed this run's check gets the new `Checked on` stamp. One that failed it is dropped (moved to
// helpers/page-dropped/, never over a file there), unless it touches a file the branch changes (other branches still have
// that screen) or a new helper that replaces it was added. A helper that needs a dropped one is
// dropped too. Nothing is changed in a file another run changed since this run's check. Prints one
// line per outcome and a last `Page helpers:` line for the run's record; the lines also go to
// helpers.log. Exit 0, 2 on a usage error.
//
// warmup: setup's step after the proof, which gives a new project a first library and a screen map. It
// runs when the library holds no helper; when it holds some, it prints one `warm-up: offered` line and
// writes nothing, unless --again (the user's yes). --dry-run says which of the two applies and writes
// nothing. It signs in as the default user and the first listed user of each other role, and opens, read
// only (a goto, never a click), the ready page, the routes given with --route, the links the nav
// shows, and the routes the repo's own files declare, at most 20 pages per role. It fits the starter set
// beside this script (../starter-helpers/) to the app: watchNotices to the UI library's notifications
// (from package.json, or seen on the ready page), byTestId to the test id attribute (the repo's
// Playwright config, or the one the pages use most). It runs each starter's self-check as the default
// user, as check does, and writes each one that passes to the library, stamped `Checked on <sha>`,
// never over a file there and within 600 lines; one that fails is left out with one line. A library
// helper Flawless took back (qa-config.mjs retiredHelper: the 1.0.0 watchNotices), which lint, check and
// keep refuse as they refuse test data, is not the library's own: the fitted starter replaces it, and the
// old file moves to helpers/page-dropped/ (a `replaced` line). Then it writes
// the Screens heading of notes.md (--notes, else the loader's notes): one line per screen a role reached,
// with its route, the roles that reach it, the nav link to it, and what ready looks like, from labels
// and headings only (a heading with a digit, an email, or that differs by role is left out). A route is
// mapped when it is the configured ready path (the route the config gives, not where the app redirected
// it) or a --route (an id in either stays), or when it passes the route and data checks and the repo
// declares it, or two users' navs link to it and the repo's own source holds its path: in full, or each
// segment in its routes, a ready path or a --route. A nav hint names only a page the map keeps. Lines of the
// old heading for routes it did not map stay, except an old line in the warm-up's form with test data, for
// the page the ready page was sent on to (this run's landing, or an id-shaped start page), or for a page a
// nav gave that the repo's source does not back; one whose hint or "sent to" names a page the map leaves
// out loses that part. Both counts go on the last line. The old file is copied to
// notes.md.<stamp>.bak first. The rewrite keeps the file's mode and writes the file a link names. The map is
// never written into the repository under test, nor through a linked notes.md whose real file sits in another
// git work tree that tracks it or does not ignore it. When no page was reached the notes stay as they are, and
// a role whose every user's visit failed stays among the roles of a line it was on. A --route the safety
// rules refuse gets a `route left out:` line. It
// never stops setup: a last `Warm-up:` line says what it did, or `Warm-up: not done: <why>`; exit 0, 2 on
// a usage error. It works in a folder of its own: --work names one that is not there yet (it makes it, and
// leaves it), else a temporary one it deletes. The sign-in states go in a temporary folder of their own,
// deleted at its end, and within seconds when it is stopped (check and keep do the same).
//
// Writes only in the run folder and the library (and helpers/page-dropped/ beside it); warmup also writes
// the notes file and its work folder.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { IDENT, HEADER, FULFILL, normal, parseError, topNames, mentions, helpersFor, runsAtLoad } from './page-script.mjs';
import { retiredHelper } from './qa-config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const LOADER = path.join(here, 'qa-config.mjs');
const MAX_NEW = 10;
const MAX_LINES = 600;
const CHECK_MS = 20000;
const BATCH = 10;
const MARK = 'KEPT-HELPERS ';
const STAMP = / (?:Checked on ([0-9a-f]{7,40}) \((\d{4}-\d{2}-\d{2})\)|Not checked yet)\.$/;
const CHECK_LINE = /^\/\/ check:(?: (.*))?$/;
const FILE_NAME = new RegExp(`^${IDENT}\\.js$`);
const EXT = '[cm]?[jt]sx?|vue|svelte|rb|py|php|erb|html?|s?css|go|java|kt|cs|exs?|graphql|gql|json';
const FILE_TOKEN = new RegExp(`(?:^|[\\s(,;])((?:[\\w@$.\\[\\]-]+\\/)+[\\w@$.\\[\\]-]*|[\\w@$.-]+\\.(?:${EXT}))(?=$|[\\s),;.])`, 'g');
const ROUTE_TOKEN = /(?:^|[\s(,;])(\/[\w:.[\]/-]*)/g;
const DATA = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, 'an email address'],
  [/\+\d[\d\s().-]{7,}\d/, 'a phone number'],
  [/\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/, 'a phone number'],
  [/\b\d{3}[\s.-]\d{4}\b/, 'a phone number'],
  [/\b\d{7,}\b/, 'a long number (an id, a phone, a record)'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, 'an id'],
  [/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{20,}\b/i, 'an id'],
  [/\b(?:QA|LITE)-[A-Z]*\d+-/, "a run's data prefix"],
  [/\bhttps?:\/\//i, 'a host: use new URL(page.url()).origin'],
];

// A helper finds, waits and collects; one that answers a request itself fakes the app's answer, so a run
// would test a stand-in and a clip would show what the app did not do (page-script.mjs refuses to paste one).
const FAKES = "it answers a request itself (route.fulfill): a helper never fakes the app's answer; to hold a request, let it go on later with route.fallback() or route.continue()";

class Usage extends Error {}

const today = () => new Date().toISOString().slice(0, 10);
const now = () => new Date().toISOString();
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const oneLine = (s, n = 240) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- the kept format ----------

// Touches, as its header writes it: what follows `Touches:`, without the stamp and the last period.
export function touchesOf(header) {
  const m = / Touches: (.+)$/.exec(String(header || '').replace(STAMP, ''));
  return m ? m[1].replace(/\.+$/, '').trim() : '';
}

// The file and folder names and the routes a Touches text names.
export function touchTokens(text) {
  const files = [...String(text).matchAll(FILE_TOKEN)].map((m) => m[1].replace(/\.+$/, '').replace(/^\.\//, '')).filter(Boolean);
  const routes = [...String(text).matchAll(ROUTE_TOKEN)].map((m) => m[1]);
  return { files, routes, any: /^any\b/i.test(String(text).trim()) };
}

// The first changed file a Touches text reaches, or null. A route reaches a file that has one of its
// segments as a folder or a file name (/team reaches src/pages/team.js): a loose match, so a helper of
// a changed screen is held back rather than kept.
export function touchHit(text, changed) {
  const { files, routes } = touchTokens(text);
  for (const t of files) {
    for (const f of changed) {
      if (t.endsWith('/') ? (f.startsWith(t) || f.includes(`/${t}`)) : (f === t || f.endsWith(`/${t}`) || f.startsWith(`${t}/`) || f.includes(`/${t}/`))) return f;
    }
  }
  for (const r of routes) {
    const segs = r.split('/').map((s) => s.toLowerCase()).filter((s) => s.length >= 3 && !/^[:[]/.test(s));
    for (const f of changed) {
      const parts = f.toLowerCase().split('/').flatMap((p) => [p, p.replace(/\.[^.]+$/, '')]);
      if (segs.some((s) => parts.includes(s))) return f;
    }
  }
  return null;
}

// What test data a text holds, or null.
export function dataIn(text, ids = []) {
  for (const [re, what] of DATA) {
    const m = re.exec(text);
    if (m) return `${what} (${oneLine(m[0], 40)})`;
  }
  for (const id of ids) {
    if (String(id).length >= 3 && [`'${id}'`, `"${id}"`, `\`${id}\``].some((q) => text.includes(q))) return `a seeded user's id (${id})`;
  }
  return null;
}

// One kept file read: { name, file, header, decl (the header and the declaration: the lib/ copy),
// check, touches, problems }. Problems are what the format alone shows. A candidate in keep/ needs no
// stamp (stamp false): keep writes it.
export function parseKept(text, file = '', stamp = true) {
  const src = normal(String(text || ''));
  const lines = src.split('\n');
  const header = lines[0] || '';
  const out = { file, header, decl: '', check: '', touches: '', problems: [], text: src };
  const m = HEADER.exec(header);
  if (!m || !/ Touches: \S/.test(header)) {
    out.problems.push('the first line is not a header: // <name>(<arguments>): <what it does>. Touches: <source files, or any ...>. Checked on <sha> (<date>).');
    return out;
  }
  out.name = m[1];
  if (out.name.startsWith('__kh')) out.problems.push('a name that starts with __kh is the check\'s own');
  const base = path.basename(file);
  if (file && base !== `${out.name}.js`) out.problems.push(`the file is ${base} and its header names ${out.name}`);
  if (stamp && !STAMP.test(header)) out.problems.push('the header ends with `Checked on <sha> (<YYYY-MM-DD>).` or `Not checked yet.`');
  out.touches = touchesOf(header);
  const t = touchTokens(out.touches);
  if (!t.any && !t.files.length) out.problems.push(`Touches names no source file or folder (${out.touches || 'nothing'}): name the files the helper reads, or start it with "any" for a helper that works on every screen`);
  let end = lines.length;
  while (end > 1 && CHECK_LINE.test(lines[end - 1])) end--;
  out.decl = lines.slice(0, end).join('\n');
  out.check = lines.slice(end).map((l) => CHECK_LINE.exec(l)[1] || '').join('\n');
  if (lines.slice(1, end).some((l) => CHECK_LINE.test(l))) out.problems.push('every // check: line goes at the end of the file');
  if (!out.check.trim()) out.problems.push('no self-check: end the file with // check: lines that call the helper on the ready page, return what it found, and throw when it does not work');
  const err = parseError(out.decl);
  if (err) {
    out.problems.push(`syntax error: ${err.message}`);
  } else {
    const names = topNames(out.decl);
    if (names.length !== 1 || names[0] !== out.name) out.problems.push(`one helper per file: it declares ${names.join(', ') || 'nothing'} at its top level and its header names ${out.name}`);
  }
  if (out.check.trim()) {
    const cerr = parseError(out.check);
    if (cerr) out.problems.push(`its check does not parse: ${cerr.message}`);
  }
  return out;
}

const keptText = (k, stampLine) => `${[stampLine ?? k.header, ...k.decl.split('\n').slice(1), ...k.check.split('\n').map((l) => (l ? `// check: ${l}` : '// check:'))].join('\n')}\n`;
const stamped = (header, sha) => `${header.replace(STAMP, '').replace(/\.?$/, '.')} Checked on ${sha} (${today()}).`;
const asLib = (k) => ({ name: k.name, text: k.decl });

// Every helper of a folder: [{ ...parseKept, path, raw }], sorted by name; files that are not <name>.js are left out.
function readFolder(dir, stamp = true) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => FILE_NAME.test(f)).sort().map((f) => {
    const p = path.join(dir, f);
    const raw = fs.readFileSync(p, 'utf8');
    return { ...parseKept(raw, p, stamp), path: p, raw };
  });
}

// The problems a helper has among the helpers it may call: its format's, then whether it runs code at
// load (with the helpers it calls), then its test data.
function problemsOf(k, known, ids) {
  const out = [...k.problems];
  if (out.length) return out;
  const retired = retiredHelper(k.name, k.decl);
  if (retired) return [`Flawless took this helper back, ${retired}: setup's warm-up fits the new one (kept-helpers.mjs warmup --again)`];
  const deps = helpersFor(known.filter((h) => h.name !== k.name), [k.decl.split('\n').slice(1).join('\n'), k.check]);
  const why = runsAtLoad([...deps.map((d) => d.text), k.decl].join('\n'));
  if (why) out.push(`it runs code when a script loads (${why})`);
  if (FULFILL.test([...k.decl.split('\n').slice(1), k.check].join('\n'))) out.push(FAKES);
  const data = dataIn([k.header.replace(STAMP, ''), ...k.decl.split('\n').slice(1), k.check].join('\n'), ids);
  if (data) out.push(`it holds ${data}`);
  return out;
}

// The names in `names` and every helper they call, through `known`, in known's order.
function closure(known, names) {
  const want = known.filter((h) => names.includes(h.name));
  return helpersFor(known, want.map((h) => h.decl.split('\n').slice(1).join('\n') + '\n' + h.check)).concat(want)
    .filter((h, i, a) => a.indexOf(h) === i)
    .sort((a, b) => known.indexOf(a) - known.indexOf(b));
}

// ---------- the browser ----------

// What the check needs from the project config, through the loader: the base URL, the ready page of
// the user it signs in as, and the seeded users' ids.
function appInfo(cwd, user) {
  const get = (keyPath) => JSON.parse(execFileSync(process.execPath, [LOADER, 'get', keyPath], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  const baseURL = get('app.baseURL');
  const users = get('users');
  const id = user || users.default;
  const entry = (users.list || []).find((u) => u.id === id) || {};
  const ready = { ...get('app.ready'), ...(entry.ready || {}) };
  return { baseURL, user: id, ready, ids: (users.list || []).map((u) => u.id) };
}

function realLogin(user, stateFile, cwd) {
  const r = spawnSync(process.execPath, [LOADER, 'login', user, '--state', stateFile], { cwd, encoding: 'utf8', timeout: 150000 });
  if (r.status === 0) return null;
  const last = `${r.stderr || ''}\n${r.stdout || ''}`.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('skipped a home config')).pop();
  return `the sign-in as ${user} failed (exit ${r.status ?? 'killed'})${last ? `: ${oneLine(last, 160)}` : ''}`;
}

function pwCall(run, args, timeout) {
  const r = spawnSync(path.join(run, 'pw'), args, { cwd: run, encoding: 'utf8', env: { ...process.env, PW_TIMEOUT: String(timeout) }, timeout: (timeout + 20) * 1000, maxBuffer: 1 << 24 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

// The run-code script that runs the checks of `members` on the ready page, with every helper in
// `decls` declared.
export function checkScript(decls, members, app) {
  const r = { url: `${app.baseURL}${app.ready.path || '/'}`, waitFor: app.ready.waitFor || null, goneText: app.ready.goneText || null, timeoutMs: app.ready.timeoutMs || 60000, allowStatus: Array.isArray(app.ready.allowStatus) ? app.ready.allowStatus : [] };
  const lines = [
    'async page => {',
    `const __khR = ${JSON.stringify(r)};`,
    'const __khReady = async () => {',
    '  const t0 = Date.now();',
    '  const left = () => Math.max(1000, __khR.timeoutMs - (Date.now() - t0));',
    // An error page is no ready page: its helpers are not checked, rather than failed. The last answer of a
    // main-frame navigation counts too, as in smoke: the page can move on by itself to an error page.
    '  let last = null;',
    "  const onAnswer = (a) => { try { if (a.request().isNavigationRequest() && a.frame() === page.mainFrame()) last = a; } catch { /* a frame that is gone */ } };",
    "  const failed = (a) => { if (a && a.status() >= 400 && !__khR.allowStatus.includes(a.status())) throw new Error('the ready page answered ' + a.status() + ' at ' + page.url()); };",
    "  if (page.on) page.on('response', onAnswer);",
    '  let missed = null;',
    '  try {',
    // From another address of the same page, a goto that ends in #/route loads nothing, so a blank page comes first.
    "    if (__khR.url.includes('#')) await page.goto('about:blank');",
    "    failed(await page.goto(__khR.url, { waitUntil: __khR.waitFor || __khR.goneText ? 'commit' : 'domcontentloaded', timeout: __khR.timeoutMs }));",
    "    if (__khR.waitFor) await page.locator(__khR.waitFor).first().waitFor({ state: 'attached', timeout: left() });",
    "    if (__khR.goneText) await page.waitForFunction((t) => document.readyState !== 'loading' && !!document.body && !document.body.innerText.includes(t), __khR.goneText, { timeout: left() });",
    '  } catch (e) { missed = e; }',
    "  if (page.off) page.off('response', onAnswer);",
    '  failed(last);',
    '  if (missed) throw missed;',
    '};',
    "const __khMsg = (e) => String((e && e.message) || e).split('\\n')[0].slice(0, 240);",
    `try { await __khReady(); } catch (e) { return ${JSON.stringify(MARK)} + JSON.stringify({ lost: 'the ready page did not load: ' + __khMsg(e) }); }`,
  ];
  for (const h of decls) lines.push(`// ---- kept ${h.name}.js`, ...h.decl.split('\n'));
  lines.push('const __khChecks = [');
  for (const h of members) lines.push(`[${JSON.stringify(h.name)}, async () => {`, ...h.check.split('\n'), '}],');
  lines.push(
    '];',
    'const __khOut = [];',
    'const __khHome = page.url();',
    'const __khLate = {};',
    'for (const [name, fn] of __khChecks) {',
    '  let r;',
    '  try {',
    '    const p = Promise.resolve().then(fn);',
    '    p.catch(() => {});',
    `    const v = await Promise.race([p, page.waitForTimeout(${CHECK_MS}).then(() => __khLate, () => __khLate)]);`,
    `    if (v === __khLate) r = { name, ok: false, why: 'the check took over ${CHECK_MS / 1000} s' };`,
    "    else if (v === undefined || v === null || v === false || v === '') r = { name, ok: false, why: 'the check returned ' + JSON.stringify(v ?? null) + ', not what it found' };",
    "    else r = { name, ok: true, said: (typeof v === 'string' ? v : JSON.stringify(v)).replace(/\\s+/g, ' ').slice(0, 160) };",
    '  } catch (e) { r = { name, ok: false, why: __khMsg(e) }; }',
    '  __khOut.push(r);',
    '  if (page.url() !== __khHome) {',
    "    try { await __khReady(); } catch (e) { __khOut.push({ lost: 'the ready page did not come back after the check of ' + name + ': ' + __khMsg(e) }); break; }",
    '  }',
    '}',
    `return ${JSON.stringify(MARK)} + JSON.stringify(__khOut);`,
    '}',
  );
  return `${lines.join('\n')}\n`;
}

// The check's result from run-code's output, or null.
export function parseResult(out) {
  for (const line of String(out).split('\n').reverse()) {
    const at = line.indexOf(MARK);
    if (at < 0) continue;
    let text = line.trim();
    try { if (text.startsWith('"')) text = JSON.parse(text); } catch { /* the line as printed */ }
    const i = text.indexOf(MARK);
    try { return JSON.parse(text.slice(i + MARK.length)); } catch { return null; }
  }
  return null;
}

// Runs the checks of `members` (with every helper in `known` they call) in one signed-in browser of the
// run folder. Returns Map name -> { ok, said | why, notChecked }.
function runChecks(run, known, members, opts, label) {
  const results = new Map();
  const mark = (names, why) => { for (const n of names) if (!results.has(n)) results.set(n, { ok: false, notChecked: true, why }); };
  if (!members.length) return results;
  const browser = `helpers-${label}`;
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-helpers-'));
  const letGo = removeIfStopped([stateDir]);
  const stateFile = path.join(stateDir, 'state.json');
  try {
    const failed = (opts.login || realLogin)(opts.app.user, stateFile, opts.cwd);
    if (failed) { mark(members.map((m) => m.name), failed); return results; }
    pwCall(run, [`-s=${browser}`, 'close'], 30);
    const open = pwCall(run, [`-s=${browser}`, 'open', '--browser=chromium'], 60);
    if (open.code !== 0) { mark(members.map((m) => m.name), `the browser did not open (exit ${open.code}): ${oneLine(open.out.split('\n').filter(Boolean).pop(), 160)}`); return results; }
    const load = pwCall(run, [`-s=${browser}`, 'state-load', stateFile], 60);
    if (load.code !== 0) { mark(members.map((m) => m.name), `the sign-in state did not load (exit ${load.code})`); return results; }
    // One run-code call: the array of results, { lost }, or null when it gave no answer (a native
    // dialog a check opened holds the page: the CLI then ends the call with no result).
    let n = 0;
    const call = (batch) => {
      const decls = closure(known, batch.map((b) => b.name));
      const file = `helpers-${label}-${++n}.js`;
      fs.writeFileSync(path.join(run, file), checkScript(decls, batch, opts.app));
      const timeout = Math.min(570, 30 + Math.ceil((opts.app.ready.timeoutMs || 60000) / 1000) + batch.length * (CHECK_MS / 1000 + 5));
      const res = pwCall(run, [`-s=${browser}`, '--raw', 'run-code', '--filename', file], timeout);
      const got = parseResult(res.out);
      if (got) return got;
      pwCall(run, [`-s=${browser}`, 'dialog-dismiss'], 30);
      return { none: `exit ${res.code}${res.out.trim() ? `: ${oneLine(res.out.split('\n').filter(Boolean).pop(), 160)}` : ''}` };
    };
    const take = (batch, got) => {
      for (const r of got) {
        if (r.lost) { mark(batch.map((b) => b.name), r.lost); break; }
        results.set(r.name, r.ok ? { ok: true, said: r.said } : { ok: false, why: r.why });
      }
      mark(batch.map((b) => b.name), 'the check script returned no line for it');
    };
    const silent = [];
    for (let i = 0; i < members.length; i += BATCH) {
      const batch = members.slice(i, i + BATCH);
      const got = call(batch);
      if (Array.isArray(got)) { take(batch, got); continue; }
      if (got.lost) { mark(batch.map((b) => b.name), got.lost); continue; }
      if (batch.length === 1) { silent.push([batch[0], got.none]); continue; }
      for (const b of batch) {
        const one = call([b]);
        if (Array.isArray(one)) take([b], one);
        else if (one.lost) mark([b.name], one.lost);
        else silent.push([b, one.none]);
      }
    }
    // A check that alone gives no answer is the helper's fault when other checks answered; when none
    // did, the browser is at fault, and every helper is not checked.
    const answered = [...results.values()].some((r) => !r.notChecked);
    for (const [b, why] of silent) {
      if (answered) results.set(b.name, { ok: false, why: `its check gave no answer (${why}): a native dialog it opened, or a crash, held the page` });
      else mark([b.name], `the check script did not finish (${why})`);
    }
    return results;
  } finally {
    pwCall(run, [`-s=${browser}`, 'close'], 30);
    fs.rmSync(stateDir, { recursive: true, force: true });
    letGo();
  }
}

// ---------- the run folder ----------

function checkRun(run) {
  if (!run) throw new Usage('name the run folder');
  if (!fs.existsSync(run) || !fs.statSync(run).isDirectory()) throw new Usage(`no run folder at ${run}`);
}

function log(run, lines) {
  if (lines.length) fs.appendFileSync(path.join(run, 'helpers.log'), lines.map((l) => `${now()} ${l}\n`).join(''));
}

// lib/.kept: name -> { hash: the library file's sha256 when the check read it, outcome: ok, FAIL, off or
// not checked }, or null when this run had no check.
function readKept(run) {
  const f = path.join(run, 'lib', '.kept');
  if (!fs.existsSync(f)) return null;
  const m = new Map();
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const [name, hash, outcome] = line.split('\t');
    if (name) m.set(name, { hash: hash || '', outcome: outcome || 'ok' });
  }
  return m;
}

// How many scripts at the run folder's top that pasted a piece, by the builder's `// ---- ` line.
function usesOf(run, label) {
  const line = `// ---- ${label}`;
  let n = 0;
  for (const f of fs.readdirSync(run)) {
    if (!f.endsWith('.js') || f.startsWith('helpers-')) continue;
    try { if (fs.readFileSync(path.join(run, f), 'utf8').split('\n').includes(line)) n++; } catch { /* a file that went away */ }
  }
  return n;
}

// The files this branch changes: the three-dot diff from the base, the uncommitted files and the
// untracked ones, each name exactly as it is (NUL-delimited, never quoted or trimmed). null when git
// cannot say.
export function changedFiles(base, sha, cwd) {
  const git = (args) => execFileSync('git', ['-c', 'core.quotePath=false', '-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
  try {
    const set = new Set();
    for (const out of [git(['diff', '-z', '--name-only', `${base}...${sha || 'HEAD'}`]), git(['diff', '-z', '--name-only', 'HEAD']), git(['ls-files', '-z', '--others', '--exclude-standard'])]) {
      for (const f of out.split('\0')) if (f) set.add(f);
    }
    return [...set];
  } catch {
    return null;
  }
}

function libraryOf(opts) {
  if (opts.library) return path.resolve(opts.library);
  const where = JSON.parse(execFileSync(process.execPath, [LOADER, 'where'], { cwd: opts.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  if (!where.pageHelpers) throw new Usage('the loader names no kept library (the config has no project): nothing to keep');
  return where.pageHelpers;
}

// One writer at a time in a library: <library>/.lock, a folder with an owner file (pid, host, token), as the
// loader's project lock. keep holds it through its sign-in and checks, which take minutes, so its owner says
// when it is stale, not its age: at once when that process is gone on this host, else after 30 minutes. One
// with no owner that reads (a kill between the two writes, or an older version's) is stale after 60 s.
function lockOwner(lock) {
  try { const o = JSON.parse(fs.readFileSync(path.join(lock, 'owner'), 'utf8')); return o && Number.isInteger(o.pid) && o.pid > 0 ? o : null; } catch { return null; } // none, or not whole
}
function lockStale(lock) {
  const age = Date.now() - fs.statSync(lock).mtimeMs;
  const o = lockOwner(lock);
  if (!o) return age > 60000;
  if (o.host === os.hostname()) { try { process.kill(o.pid, 0); } catch (e) { if (e.code === 'ESRCH') return true; } }
  return age > 30 * 60000;
}

// Takes a stale lock away, judged again under a second, short-lived folder (<lock>.break), so two waiters never
// both do it and none removes a lock another has just taken. True when it is gone; throws when it cannot be
// removed, as when it holds anything but its owner file, which is never deleted.
function breakLock(lock) {
  const brk = `${lock}.break`;
  try { fs.mkdirSync(brk); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    if (Date.now() - fs.statSync(brk).mtimeMs > 60000) fs.rmdirSync(brk); // left by a run killed in these milliseconds
    return false;
  }
  try {
    if (!lockStale(lock)) return false;
    if (fs.readdirSync(lock).join() === 'owner') fs.unlinkSync(path.join(lock, 'owner'));
    fs.rmdirSync(lock);
    return true;
  } finally { try { fs.rmdirSync(brk); } catch { /* gone */ } }
}

// Waits up to waitMs for a run that holds the lock and names itself, and 15 s for anything else in its place.
// keep's 120 s is what its 600 s Bash call leaves over its own work at its caps: the sign-in (150 s), the ready
// page (120 s by default), 10 checks of 20 s, and 10 s for the rest. Giving up throws a Usage whose why is the reason alone,
// for the warm-up, where running keep again is no advice.
function withLock(dir, fn, waitMs = 120000, oddMs = 15000) {
  const lock = path.join(dir, '.lock');
  const ownerFile = path.join(lock, 'owner');
  const token = `${process.pid}-${Date.now()}-${Math.random()}`;
  const giveUp = (why, then) => { throw Object.assign(new Usage(`${why}${then}`), { why }); };
  const since = Date.now();
  let odd = null; // since when no run that names itself holds it
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { giveUp(`the kept library ${dir} cannot be made (${e.code})`, ''); }
  for (;;) {
    let made = false;
    try {
      fs.mkdirSync(lock);
      made = true;
      fs.writeFileSync(ownerFile, JSON.stringify({ pid: process.pid, host: os.hostname(), token }));
      break;
    } catch (e) {
      if (made) fs.rmSync(lock, { recursive: true, force: true });
      if (made || e.code !== 'EEXIST') giveUp(`the kept library ${dir} cannot be locked (${e.code})`, ': nothing was changed in it');
    }
    // Only a lock really taken away goes on at once; whatever else is there is waited for, and named at the end.
    let why = '';
    try { if (lockStale(lock) && breakLock(lock)) continue; } catch (e) { if (fs.lstatSync(lock, { throwIfNoEntry: false })) why = e.code || e.message; }
    const o = why ? null : lockOwner(lock);
    const now = Date.now();
    odd = o ? null : odd ?? now;
    if (now - since > waitMs || (odd !== null && now - odd > oddMs)) {
      if (why) giveUp(`the lock ${lock} cannot be removed (${why})`, '; when no other run keeps helpers, remove it and run keep again');
      const at = fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? now;
      const clock = (ms) => new Date(ms).toTimeString().slice(0, 8);
      const held = `the kept library ${dir} is locked by another run`;
      if (!o) giveUp(`${held}, which has not named itself (${lock}, since ${clock(at)})`, '; wait a minute and run keep again');
      const who = `${held} (pid ${o.pid} on ${o.host}, since ${clock(at)}; waited ${Math.round((now - since) / 1000)} s)`;
      if (o.host === os.hostname()) giveUp(who, `; wait a minute and run keep again. If pid ${o.pid} is not a keep or a warm-up, remove ${lock}`);
      giveUp(who, `; this machine cannot see whether that run still works. Wait a minute and run keep again; if it is over, remove ${lock}, which is otherwise taken over at ${clock(at + 30 * 60000)}`);
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
  try { return fn(); } finally {
    // Its own lock only: one broken after 30 minutes may be another run's by now.
    try { if (JSON.parse(fs.readFileSync(ownerFile, 'utf8')).token === token) fs.rmSync(lock, { recursive: true, force: true }); } catch { /* gone */ }
  }
}

// The file a path leads to, links followed, also when that file is not there (yet).
function linkEnd(file) {
  try { return fs.realpathSync.native(file); } catch { /* not there yet: followed by hand */ }
  let at = path.resolve(file);
  for (let n = 0; n < 40; n++) {
    let to;
    try { to = fs.readlinkSync(at); } catch { break; }
    // A relative link starts at the real folder it is in.
    let dir = path.dirname(at);
    try { dir = fs.realpathSync(dir); } catch { /* as written */ }
    at = path.resolve(dir, to);
  }
  return at;
}

// Removes these folders when this process is gone, however it was stopped: the commands here wait in
// spawnSync, where no signal handler runs. A shell of its own holds a pipe from this process and waits for
// its end. A sign-in still running may write its state after that and makes the folder again, so the
// shell looks for as long as one may take (realLogin). Returns what lets the shell go; call it once the
// folders, the first of them above all, are removed.
function removeIfStopped(dirs, seconds = 160) {
  const sh = spawn('/bin/sh', ['-c', 'cat >/dev/null; max=$1; shift; [ -e "$1" ] || exit 0; n=0; while [ "$n" -lt "$max" ]; do rm -rf "$@"; sleep 1; n=$((n + 1)); done', 'sh', String(Math.trunc(seconds)), ...dirs], { cwd: '/', detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  sh.on('error', () => {});
  sh.stdin.on('error', () => {});
  sh.unref();
  sh.stdin.unref();
  return () => sh.stdin.destroy();
}

// Written whole beside the file, then renamed over it, so a reader never sees half. The file keeps its
// place and who may read it: a link stays a link (the file it names is written), and the new file gets the
// old one's mode, and its owner and group where the system lets it.
function writeAtomic(file, text) {
  const at = linkEnd(file);
  let old = null;
  try { old = fs.statSync(at); } catch { /* a new file */ }
  const tmp = `${at}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, text, old ? { mode: 0o600 } : {});
    if (old) {
      try { fs.chownSync(tmp, old.uid, old.gid); } catch { /* not ours to give */ }
      fs.chmodSync(tmp, old.mode & 0o777);
    }
    fs.renameSync(tmp, at);
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

// ---------- the commands ----------

export function check(run, opts = {}) {
  checkRun(run);
  const libDir = path.join(run, 'lib');
  const keptFile = path.join(libDir, '.kept');
  if (fs.existsSync(keptFile)) {
    const names = [...readKept(run)].filter(([, v]) => v.outcome === 'ok').map(([n]) => n);
    return [`kept helpers: already checked for this run (${names.length ? names.join(', ') : 'none'} in lib/)`];
  }
  const library = libraryOf(opts);
  const all = readFolder(library);
  fs.mkdirSync(libDir, { recursive: true });
  if (!all.length) {
    fs.writeFileSync(keptFile, '');
    return [`kept helpers: none (no helper in ${library} yet)`];
  }
  if (!fs.existsSync(path.join(run, 'pw'))) throw new Usage(`no pw in ${run}: prepare the run folder's browser files first`);
  opts.app = opts.app || appInfo(opts.cwd, opts.user);
  const result = new Map();
  for (const k of all) {
    const p = problemsOf(k, all.filter((h) => !h.problems.length).map(asLib), opts.app.ids);
    if (p.length) result.set(k.name || path.basename(k.path), { ok: false, why: p[0] });
  }
  const sound = all.filter((k) => !result.has(k.name));
  for (const [n, r] of runChecks(run, sound, sound, opts, 'check')) result.set(n, r);
  // A helper that calls one that is off is off too.
  for (let grew = true; grew;) {
    grew = false;
    for (const k of sound) {
      const r = result.get(k.name);
      if (!r || !r.ok) continue;
      const dep = helpersFor(sound.filter((h) => h.name !== k.name).map(asLib), [k.decl.split('\n').slice(1).join('\n')]).find((d) => !result.get(d.name)?.ok);
      if (dep) { result.set(k.name, { ok: false, off: true, why: `needs ${dep.name}, which is off` }); grew = true; }
    }
  }
  const lines = [];
  const logLines = [];
  const kept = [];
  for (const k of all) {
    const name = k.name || path.basename(k.path);
    const r = result.get(name) || { ok: false, notChecked: true, why: 'not checked' };
    if (r.ok) {
      try {
        fs.writeFileSync(path.join(libDir, `${name}.js`), `${k.decl}\n`, { flag: 'wx' });
        kept.push(`${name}\t${sha256(k.raw)}\tok`);
        lines.push(`ok ${name}: ${r.said}`);
        logLines.push(`check ${name} ok: ${oneLine(r.said, 160)}`);
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        kept.push(`${name}\t${sha256(k.raw)}\tnot checked`);
        result.set(name, { ok: false, notChecked: true, why: 'lib/ already had a file of that name' });
        lines.push(`not checked ${name}: lib/${name}.js was already there, left as it was`);
        logLines.push(`check ${name} not checked: lib/${name}.js was already there`);
      }
    } else {
      const word = r.notChecked ? 'not checked' : r.off ? 'off' : 'FAIL';
      kept.push(`${name}\t${sha256(k.raw)}\t${word}`);
      lines.push(`${r.notChecked ? 'not checked' : 'OFF'} ${name}: ${r.why}`);
      logLines.push(`check ${name} ${word}: ${oneLine(r.why)}`);
    }
  }
  fs.writeFileSync(keptFile, kept.map((l) => `${l}\n`).join(''));
  log(run, logLines);
  const off = all.map((k) => k.name || path.basename(k.path)).filter((n) => !result.get(n)?.ok);
  lines.push(`kept helpers: ${all.length - off.length} of ${all.length} in lib/${off.length ? `; off for this run: ${off.join(', ')}` : ''}`);
  return lines;
}

// Why the rules hold a run's new lib/ helper back from the library, or null: it holds test data, it
// touches a file the branch changes, or it touches source files and the changed files are unknown.
function heldBy(h, changed, ids) {
  if (FULFILL.test(h.decl.split('\n').slice(1).join('\n'))) return FAKES;
  const data = dataIn(h.decl.split('\n').slice(1).join('\n'), ids);
  if (data) return `it holds ${data}`;
  const touches = touchesOf(h.header);
  const hit = changed ? touchHit(touches, changed) : null;
  if (hit) return `touches ${hit}, which this branch changes`;
  if (!changed && touchTokens(touches).files.length) return 'the changed files are unknown';
  return null;
}

// The lib/ helpers of a run that replace another: the replaced name -> the new one.
function replacements(lib) {
  const out = new Map();
  for (const h of lib) {
    const m = new RegExp(`\\bReplaces (${IDENT})`).exec(h.header);
    if (m && m[1] !== h.name) out.set(m[1], h.name);
  }
  return out;
}

export function candidates(run, opts = {}) {
  checkRun(run);
  if (!opts.base) throw new Usage('name the base sha: --base <base sha>');
  const changed = changedFiles(opts.base, opts.sha, opts.cwd);
  const kept = readKept(run) || new Map();
  const ids = opts.ids || [];
  const lib = readFolder(path.join(run, 'lib'));
  const replacedBy = replacements(lib);
  const lines = [changed ? `changed files: ${changed.length} (the branch's diff from ${opts.base}, the uncommitted and the untracked files)` : `changed files: git could not list them, so no helper that touches a source file may be kept`];
  for (const h of lib) {
    if (kept.get(h.name)?.outcome === 'ok') continue;
    const why = replacedBy.has(h.name) ? `replaced by ${replacedBy.get(h.name)}` : heldBy(h, changed, ids);
    lines.push(why ? `lib/${h.name}.js: not kept: ${why}` : `lib/${h.name}.js: may be kept; used in ${plural(usesOf(run, `lib/${h.name}.js`), 'script')}. ${h.header.slice(3)}`);
  }
  for (const f of fs.readdirSync(run).filter((x) => x.endsWith('.snippet')).sort()) {
    const text = normal(fs.readFileSync(path.join(run, f), 'utf8'));
    const names = topNames(text);
    lines.push(`${f}: pasted in ${plural(usesOf(run, `part: ${f}`), 'script')}; declares ${names.length ? names.join(', ') : 'nothing'}`);
  }
  const failed = [...kept].filter(([, v]) => v.outcome === 'FAIL' || v.outcome === 'off').map(([n]) => n);
  if (failed.length) lines.push(`kept helpers that failed this run's start check: ${failed.join(', ')} (a fixed one is a new helper whose header says Replaces <name>)`);
  if (lines.length === 1) lines.push('nothing new: no lib/ helper of this run and no snippet');
  lines.push(`write each helper you keep to ${path.join(run, 'keep')}/<name>.js in the kept format, then run keep`);
  return lines;
}

export function keep(run, opts = {}) {
  checkRun(run);
  if (!opts.base || !opts.sha) throw new Usage('name the base sha and the run\'s sha: --base <base sha> --sha <sha>');
  const library = libraryOf(opts);
  const changed = changedFiles(opts.base, opts.sha, opts.cwd);
  const start = readKept(run) || new Map();
  const lib = readFolder(path.join(run, 'lib'));
  const cands = readFolder(path.join(run, 'keep'), false);
  const out = [];
  const logLines = [];
  const say = (line) => { out.push(line); logLines.push(`keep ${line}`); };
  let ids = opts.ids;
  const needApp = () => { if (!opts.app) opts.app = appInfo(opts.cwd, opts.user); return opts.app; };
  if (!ids) { try { ids = needApp().ids; } catch { ids = []; } }

  return withLock(library, () => {
    const libraryNow = readFolder(library);
    const byName = new Map(libraryNow.map((k) => [k.name, k]));
    // A library helper whose name differs from c's only by letter case: on many disks the two are one file.
    const twin = (c) => libraryNow.find((k) => FILE_NAME.test(path.basename(k.path)) && path.basename(k.path) !== `${c.name}.js` && path.basename(k.path).toLowerCase() === `${c.name}.js`.toLowerCase());
    const replacesOf = (c) => (new RegExp(`\\bReplaces (${IDENT})`).exec(c.header) || [])[1];
    const twinName = (c) => { const t = twin(c); return t && (t.name !== replacesOf(c) || (start.has(t.name) && !unchanged(t.name))) ? path.basename(t.path, '.js') : null; };
    const unchanged = (name) => { const k = byName.get(name); return !!k && start.has(name) && start.get(name).hash === sha256(k.raw); };
    const libReplaced = new Map();
    for (const h of lib) {
      const m = new RegExp(`\\bReplaces (${IDENT})`).exec(h.header);
      if (m && m[1] !== h.name && start.get(h.name)?.outcome !== 'ok') libReplaced.set(m[1], h.name);
    }

    // 1. The candidates, by their files alone.
    const usable = [];
    const known = [...libraryNow.filter((k) => !k.problems.length), ...cands.filter((c) => !c.problems.length)].map(asLib);
    for (const c of cands) {
      const name = c.name || path.basename(c.path);
      const p = problemsOf(c, known, ids);
      const hit = changed ? touchHit(c.touches, changed) : null;
      const why = p.length ? p[0]
        : byName.has(c.name) ? `the library already has ${c.name}: a changed helper is a new one whose header says Replaces ${c.name}`
        : twinName(c) ? `the library already has ${twinName(c)}, the same name but for its letter case, which is one file on many disks: give it another name`
        : libReplaced.has(c.name) ? `this run replaced it with ${libReplaced.get(c.name)}`
        : hit ? `touches ${hit}, which this branch changes`
        : !changed && touchTokens(c.touches).files.length ? 'the branch\'s changed files could not be read'
        : null;
      if (why) say(`${name} held back: ${why}`);
      else usable.push(c);
    }
    // The run's new lib/ helpers the keeper did not write to keep/ and the rules hold back (test data, a
    // file the branch changes): named too, so the record says what candidates said.
    const candNames = new Set(cands.map((c) => c.name));
    const replacedBy = replacements(lib);
    for (const h of lib) {
      if (!h.name || candNames.has(h.name) || replacedBy.has(h.name) || start.get(h.name)?.outcome === 'ok') continue;
      const why = heldBy(h, changed, ids);
      if (why) say(`${h.name} held back: ${why} (lib/${h.name}.js, not offered)`);
    }

    // 2. Their checks, with the library's helpers that passed this run declared beside them.
    const passedKept = libraryNow.filter((k) => start.get(k.name)?.outcome === 'ok' && unchanged(k.name) && !k.problems.length);
    let checked = new Map();
    if (usable.length) {
      const pool = [...passedKept, ...usable];
      checked = runChecks(run, pool, usable, { ...opts, app: needApp() }, 'keep');
      logLines.push(...usable.map((c) => { const r = checked.get(c.name) || {}; return `keep-check ${c.name} ${r.ok ? `ok: ${oneLine(r.said, 160)}` : `${r.notChecked ? 'not checked' : 'FAIL'}: ${oneLine(r.why)}`}`; }));
    }

    // 3. What the library becomes.
    const lines = (k) => k.raw.split('\n').filter((l, i, a) => i < a.length - 1 || l).length;
    const drop = new Map();
    const refresh = [];
    for (const [name, { outcome: state }] of start) {
      if (!byName.has(name)) continue;
      if (!unchanged(name)) { say(`${name} left as it is: another run changed it since this run's check`); continue; }
      const k = byName.get(name);
      if (state === 'FAIL' || state === 'off') {
        const hit = changed ? touchHit(k.touches, changed) : null;
        if (!changed) say(`${name} kept: it failed this run's check, and the branch's changed files could not be read`);
        else if (hit) say(`${name} kept: it failed this run's check on ${hit}, which this branch changes; other branches still have that screen`);
        else drop.set(name, state === 'off' ? 'a helper it calls was off this run' : 'it failed this run\'s check');
      } else if (state === 'ok') {
        refresh.push(name);
      }
    }
    const order = usable
      .filter((c) => checked.get(c.name)?.ok)
      .map((c) => ({ c, uses: usesOf(run, `lib/${c.name}.js`) }))
      .sort((a, b) => b.uses - a.uses || a.c.name.localeCompare(b.c.name));
    for (const c of usable) {
      const r = checked.get(c.name);
      if (r && !r.ok) say(`${c.name} held back: its check ${r.notChecked ? `did not run: ${r.why}` : `failed: ${r.why}`}`);
    }
    let total = libraryNow.filter((k) => !drop.has(k.name)).reduce((n, k) => n + lines(k), 0);
    const add = [];
    for (const { c } of order) {
      const repl = new RegExp(`\\bReplaces (${IDENT})`).exec(c.header);
      const replaces = repl && byName.has(repl[1]) ? repl[1] : null;
      const size = keptText(c, stamped(c.header, opts.sha)).split('\n').length - 1;
      const freed = replaces && !drop.has(replaces) ? lines(byName.get(replaces)) : 0;
      const other = add.find((a) => a.name.toLowerCase() === c.name.toLowerCase());
      if (other) { say(`${c.name} held back: this run adds ${other.name}, the same name but for its letter case`); continue; }
      if (add.length >= MAX_NEW) { say(`${c.name} held back: ${MAX_NEW} helpers were added this run`); continue; }
      if (total + size - freed > MAX_LINES) { say(`${c.name} held back: the library would pass ${MAX_LINES} lines`); continue; }
      add.push(c);
      total += size - freed;
      if (replaces) drop.set(replaces, `replaced by ${c.name}`);
    }
    // A helper that calls one that goes, and is not going itself, goes too; so does an added one.
    const stays = () => [...libraryNow.filter((k) => !drop.has(k.name)), ...add];
    for (let grew = true; grew;) {
      grew = false;
      const pool = stays();
      const all = [...libraryNow, ...cands].map(asLib);
      for (const k of pool) {
        const dep = helpersFor(all.filter((h) => h.name !== k.name), [k.decl.split('\n').slice(1).join('\n'), k.check]).find((d) => !pool.some((p) => p.name === d.name));
        if (!dep) continue;
        grew = true;
        if (add.includes(k)) { add.splice(add.indexOf(k), 1); say(`${k.name} held back: it needs ${dep.name}, which the library does not keep`); }
        else drop.set(k.name, `it needs ${dep.name}, which goes`);
      }
    }

    // 4. Write it.
    const dropped = path.join(path.dirname(library), 'page-dropped');
    const there = (f) => { try { fs.lstatSync(f); return true; } catch { return false; } };
    for (const [name, why] of drop) {
      const k = byName.get(name);
      if (start.has(name) && !unchanged(name)) { say(`${name} kept: another run changed it since this run's check`); continue; }
      fs.mkdirSync(dropped, { recursive: true });
      let to = path.join(dropped, `${name}-${opts.sha}.js`);
      for (let n = 2; there(to); n++) to = path.join(dropped, `${name}-${opts.sha}-${n}.js`);
      fs.renameSync(k.path, to);
      say(`${name} dropped: ${why}`);
    }
    for (const c of add) {
      writeAtomic(path.join(library, `${c.name}.js`), keptText(c, stamped(c.header, opts.sha)));
      say(`${c.name} added: ${c.header.replace(STAMP, '').slice(3)}`);
    }
    let refreshed = 0;
    for (const name of refresh) {
      if (drop.has(name) || !unchanged(name)) continue;
      const k = byName.get(name);
      writeAtomic(k.path, keptText(k, stamped(k.header, opts.sha)));
      refreshed++;
    }
    const final = readFolder(library);
    const size = final.reduce((n, k) => n + lines(k), 0);
    const addedNames = add.map((c) => c.name);
    const droppedNames = [...drop.keys()].filter((n) => !final.some((k) => path.basename(k.path) === `${n}.js`));
    const held = out.filter((l) => / held back: /.test(l)).map((l) => l.split(' ')[0]);
    const passed = [...start.values()].filter((v) => v.outcome === 'ok').length;
    const offNames = [...start].filter(([, v]) => v.outcome !== 'ok').map(([n]) => n);
    const list = (names) => (names.length ? names.join(', ') : 'none');
    const summary = `Page helpers: ${start.size ? `${passed} of ${start.size} kept helpers passed the start check${offNames.length ? ` (off this run: ${offNames.join(', ')})` : ''}.` : 'no kept helper was checked at the start.'} Added: ${list(addedNames)}. Dropped: ${list(droppedNames)}. Held back: ${list(held)}. The library holds ${plural(final.length, 'helper')} in ${size} lines.`;
    out.push(summary);
    logLines.push(`keep ${summary}`);
    log(run, logLines);
    return out;
  });
}

export function lint(targets, ids = []) {
  const files = [];
  for (const t of targets) {
    if (fs.existsSync(t) && fs.statSync(t).isDirectory()) files.push(...readFolder(t));
    else if (fs.existsSync(t)) files.push({ ...parseKept(fs.readFileSync(t, 'utf8'), t), path: t });
    else throw new Usage(`no file or folder at ${t}`);
  }
  const known = files.filter((k) => !k.problems.length).map(asLib);
  const lines = files.map((k) => {
    const p = problemsOf(k, known, ids);
    return p.length ? `BAD ${path.basename(k.path)}: ${p.join('; ')}` : `ok ${k.name}: ${touchesOf(k.header)}`;
  });
  return { lines, bad: lines.filter((l) => l.startsWith('BAD')).length };
}

// ---------- the warm-up ----------

const STARTERS = path.join(here, '..', 'starter-helpers');
const MAX_VISITS = 20;
const MAX_SCAN = 25;
const VISIT_BUDGET_MS = 420000;
// The second user of the default role opens only screens already reached, with a minute of page loads
// on top of its sign-in and browser start, and only when the warm-up has run less than PEER_START_S.
const PEER_BUDGET_MS = 60000;
const PEER_START_S = 240;
const NOTICE_BASE = '[role=alert], [role=status]';
const NOTICE_DEFAULT = `'${NOTICE_BASE}'`;
const TESTID_DEFAULT = "'data-testid'";
const TESTID_ATTRS = ['data-testid', 'data-test-id', 'data-test', 'data-cy', 'data-qa'];
// The UI libraries whose notifications watchNotices learns at setup: [their packages, the selector of
// one notification, a selector the library puts on the page before any notification shows, or null].
export const NOTICE_LIBS = [
  [['@mui/material', '@material-ui/core'], '.MuiSnackbar-root, .MuiSnackbarContent-root', null],
  [['notistack'], '#notistack-snackbar, [class*=notistack-Snackbar]', '.notistack-SnackbarContainer'],
  [['react-toastify'], '.Toastify__toast', '.Toastify'],
  [['sonner'], '[data-sonner-toast]', '[data-sonner-toaster]'],
  [['antd'], '.ant-message-notice, .ant-notification-notice', null],
  [['@chakra-ui/react', '@chakra-ui/toast'], '.chakra-alert, .chakra-toast', null],
  [['@mantine/notifications'], '.mantine-Notification-root', null],
  [['vuetify'], '.v-snackbar', null],
  [['element-plus', 'element-ui'], '.el-message, .el-notification', null],
  [['primereact', 'primevue', 'primeng'], '.p-toast-message', '.p-toast'],
  [['vue-toastification'], '.Vue-Toastification__toast', '.Vue-Toastification__container'],
  [['ngx-toastr', 'toastr'], '#toast-container .toast, .toast-container .ngx-toastr', '#toast-container'],
  [['@angular/material'], '.mat-mdc-snack-bar-container, .mat-snack-bar-container', null],
  [['react-bootstrap', 'bootstrap', 'bootstrap-vue'], '.toast', null],
  [['quasar'], '.q-notification', '.q-notifications'],
  [['naive-ui'], '.n-message, .n-notification', null],
  [['@blueprintjs/core'], '.bp3-toast, .bp4-toast, .bp5-toast', null],
];
// A path segment the warm-up never opens: it signs in or out, changes or deletes something, sends a
// file, or is an API, a callback or a build folder.
const SKIP_SEG = /^(?:log-?out|log_out|sign-?out|sign_out|log-?off|log-?in|sign-?in|sign_in|sign-?up|sign_up|register|forgot|password|reset|delete|remove|destroy|revoke|unsubscribe|disconnect|deactivate|cancel|impersonate|approve|reject|confirm|verify|activate|callback|oauth|auth|api|graphql|health|healthz|static|assets|_next|webhooks?|cron|download|export|print)$/i;
const ERROR_PAGE = /\b(?:not found|404|forbidden|access denied|not allowed|no access|not authori[sz]ed|permission|only an? \w+ can)\b/i;
const TESTY = /(?:^|\/)(?:node_modules|dist|build|out|vendor|coverage|tests?|spec|__tests__|__mocks__|e2e|cypress|playwright|fixtures?|stories|storybook|docs?|examples?|seeds?|migrations?)\//i;
const NAV_ORDER = ['nav', 'side bar', 'tab list', 'menu', 'header'];

// A route as the map writes it: a leading slash, no trailing one.
export const normRoute = (r) => (`/${String(r).trim()}`.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/');

// Whether a path may be opened as a screen: a plain path on this app, with no parameter, no id, no file
// extension, and no segment that signs out, changes or deletes something, or names an API. ids false
// skips the id rules only (a route a person gave with --route may hold one), never the safety ones. The
// browser script carries a copy of this function (Function.toString), so it uses nothing from outside it.
export function routeOk(p, skip = SKIP_SEG, ids = true) {
  if (typeof p !== 'string' || !p.startsWith('/') || p.startsWith('//') || p.length > 120) return false;
  if (/[?#:[\]{}*<>()$\s'"`\\,;=+!@%&|^~]/.test(p)) return false;
  // No control or format character (a zero-width space, a bidi override): a decoded link can hold one.
  if (/\p{C}/u.test(p)) return false;
  const segs = p.split('/').filter(Boolean);
  if (segs.length > 4) return false;
  return !segs.some((s) => /\.[a-z0-9]{1,5}$/i.test(s) || skip.test(s) || (ids && (/^\d+$/.test(s)
    || (/\d/.test(s) && /^[0-9a-f-]{8,}$/i.test(s)) || (/\d/.test(s) && /[a-z]/i.test(s) && s.length >= 12))));
}

// Whether a route has a segment shaped like an id or a record's key: the id rules of routeOk alone.
const idShaped = (p) => String(p).split('/').filter(Boolean).some((s) => /^\d+$/.test(s)
  || (/\d/.test(s) && /^[0-9a-f-]{8,}$/i.test(s)) || (/\d/.test(s) && /[a-z]/i.test(s) && s.length >= 12));

// The repo's tracked files (under the pathspecs given), by name as they are: NUL-separated and unquoted, so a
// name with a non-ASCII letter, a quote or a tab is read as it is.
const gitFiles = (root, specs = []) => execFileSync('git', ['-c', 'core.quotePath=false', '-C', root, 'ls-files', '-z', ...(specs.length ? ['--', ...specs] : [])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).split('\0').filter(Boolean);

// The routes the repo's own files declare: file-system routers (app/**/page, pages/**, routes/**/+page,
// app/routes/*) and route strings in files named for routes, nav or menus, or the app's entry file. A
// hint list only: the warm-up opens each one and keeps the screens that answer.
export const scanRoutes = (root) => declaredRoutes(root).routes.slice(0, MAX_SCAN);

// Every route those files declare that may be opened (routes), and every fixed segment of any they declare, those
// with a parameter too: members of /[org]/members, never [org] (segs).
export function declaredRoutes(root) {
  let files;
  try { files = gitFiles(root).filter((f) => !TESTY.test(f)); } catch { return { routes: [], segs: new Set() }; }
  const out = [];
  const fixed = new Set();
  const add = (r) => { const n = normRoute(r); for (const x of n.split('/')) if (x && routeOk(`/${x}`)) fixed.add(x); if (routeOk(n) && !out.includes(n)) out.push(n); };
  const segs = (s) => s.split('/').filter((x) => x && !/^\(.*\)$/.test(x) && !x.startsWith('@'));
  for (const f of files) {
    let m;
    if ((m = /(?:^|\/)app\/((?:[^/]+\/)*)page\.(?:[cm]?[jt]sx?|mdx)$/.exec(f))) add(`/${segs(m[1]).join('/')}`);
    else if ((m = /(?:^|\/)routes\/((?:[^/]+\/)*)\+page\.svelte$/.exec(f))) add(`/${segs(m[1]).join('/')}`);
    else if ((m = /(?:^|\/)app\/routes\/([^/]+?)(?:\/route)?\.[cm]?[jt]sx?$/.exec(f))) add(`/${m[1].split('.').filter((s) => s && !s.startsWith('_')).join('/')}`);
    else if ((m = /(?:^|\/)pages\/((?:[^/]+\/)*[^/]+)\.(?:[cm]?[jt]sx?|vue)$/.exec(f)) && !/(?:^|\/)(?:_[^/]*|404|500)$/.test(m[1]) && !/^api\//.test(m[1])) add(`/${m[1].replace(/(?:^|\/)index$/, '')}`);
  }
  const pats = [
    /\bpath\s*[:=]\s*['"`]([^'"`\s]*)['"`]/g,
    /<Route\b[^>]*?\bpath=\{?\s*['"`]([^'"`\s]*)['"`]/g,
    /['"`](?:GET|HEAD)\s+(\/[^'"`\s]*)['"`]/g,
    /\.(?:get|route)\(\s*['"`](\/[^'"`\s]*)['"`]/g,
    /^\s*get\s+['"](\/[^'"\s]*)['"]/gm,
    /\bpath\(\s*['"]([^'"\s]*)['"]/g,
    /\b(?:href|to)\s*=\s*\{?\s*['"`](\/[^'"`\s]*)['"`]/g,
  ];
  // A route string in a mock or a seed file is made-up data; a page file in such a folder is still a page.
  const routey = files.filter((f) => !SEEDY.test(f) && /\.(?:[cm]?[jt]sx?|vue|svelte|rb|py|php)$/.test(f) && /rout|nav|menu|sidebar|urls\.py$|(?:^|\/)(?:app|server|main|index)\.[cm]?[jt]sx?$/i.test(f));
  for (const f of routey.slice(0, 200)) {
    let text;
    try { const p = path.join(root, f); if (fs.statSync(p).size > 300000) continue; text = fs.readFileSync(p, 'utf8'); } catch { continue; }
    // Rails and Laravel write a route as a word, not a path (resources :teams, :users; Route::prefix('admin')):
    // its parts count as fixed segments, and nothing more is opened for them.
    if (/\.(?:rb|php)$/.test(f)) for (const m of text.matchAll(/\b(?:resources?|namespace|scope|prefix|get|view)\s*\(?\s*((?::\w+|'[^'\s]*'|"[^"\s]*")(?:\s*,\s*:\w+(?!\w*\s*=>)|\s*,\s*(?:'[^'\s]*'|"[^"\s]*")(?!\s*=>))*)/g)) {
      const names = m[1].split(',').map((x) => x.trim().replace(/^:|^['"]|['"]$/g, ''));
      for (const n of /^resource/.test(m[0]) ? names : names.slice(0, 1)) for (const x of n.split('/')) if (x && routeOk(`/${x}`)) fixed.add(x);
    }
    for (const re of pats) for (const m of text.matchAll(re)) if (!m[1].includes('${')) add(m[1]);
  }
  return { routes: out, segs: fixed };
}

// The UI libraries of NOTICE_LIBS the repo's package.json files depend on, by their first package name.
export function uiLibraries(root) {
  let files;
  try { files = gitFiles(root, ['package.json', '*/package.json']).filter((f) => !TESTY.test(f)); } catch { return []; }
  const names = new Set();
  for (const f of files.slice(0, 60)) {
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); } catch { continue; }
    for (const k of ['dependencies', 'devDependencies', 'peerDependencies']) for (const n of Object.keys((j && j[k]) || {})) names.add(n);
  }
  return NOTICE_LIBS.filter(([pkgs]) => pkgs.some((p) => names.has(p))).map(([pkgs]) => pkgs[0]);
}

// The test id attribute the repo's Playwright config names (testIdAttribute), or null.
export function testIdFromRepo(root) {
  let files;
  try { files = gitFiles(root, ['playwright.config.*', '*/playwright.config.*']); } catch { return null; }
  for (const f of files.slice(0, 10)) {
    try { const m = /testIdAttribute\s*:\s*['"]([\w-]+)['"]/.exec(fs.readFileSync(path.join(root, f), 'utf8')); if (m) return m[1]; } catch { /* unreadable */ }
  }
  return null;
}

// The starter set, as kept files: a synced copy starts with the sync tool's line, which goes.
function readStarters(dir) {
  if (!fs.existsSync(dir)) throw new Usage(`no starter set at ${dir}: the warm-up runs from the setup skill, which ships it`);
  return fs.readdirSync(dir).filter((f) => FILE_NAME.test(f)).sort().map((f) => {
    const raw = fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\/\/ Generated from shared\/[^\n]*\n/, '');
    return { ...parseKept(raw, path.join(dir, f)), raw };
  });
}

const quoteJs = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const fitNote = (text, note) => text.replace(/ Touches: /, ` ${note}. Touches: `);

// The starter set fitted to this app: watchNotices learns the UI library's notifications, byTestId the
// attribute the app's tests use. facts: { libs: [{ name, from }], testId: { attr, from } | null }.
export function fitStarters(starters, facts) {
  return starters.map((k) => {
    let text = k.text;
    if (k.name === 'watchNotices') {
      const libs = facts.libs || [];
      const sel = [NOTICE_BASE, ...NOTICE_LIBS.filter(([p]) => libs.some((l) => l.name === p[0])).map(([, s]) => s)].join(', ');
      text = text.split(NOTICE_DEFAULT).join(quoteJs(sel));
      text = fitNote(text, libs.length ? `Fitted at setup to ${libs.map((l) => `${l.name} (${l.from})`).join(', ')}` : 'Fitted at setup: no UI library notifications found, so role alert and role status only');
    } else if (k.name === 'byTestId' && facts.testId) {
      text = text.split(TESTID_DEFAULT).join(quoteJs(facts.testId.attr));
      text = fitNote(text, `Fitted at setup to ${facts.testId.attr} (${facts.testId.from})`);
    }
    return { ...parseKept(text, `${k.name}.js`), raw: `${text}\n` };
  });
}

// The facts the fit needs, from the repo and from the pages the visits saw.
export function fitFacts(root, roles) {
  const libs = [];
  for (const name of uiLibraries(root)) libs.push({ name, from: 'in package.json' });
  const seen = (r) => (r.visits || []).filter((v) => v.from === 'ready');
  for (const r of roles) for (const v of seen(r)) for (const name of v.markers || []) if (!libs.some((l) => l.name === name)) libs.push({ name, from: 'on the ready page' });
  let testId = null;
  const named = testIdFromRepo(root);
  if (named) testId = { attr: named, from: "the repo's Playwright config" };
  else {
    const count = {};
    for (const r of roles) for (const v of r.visits || []) for (const [a, n] of Object.entries(v.ids || {})) count[a] = (count[a] || 0) + n;
    const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
    if (best) testId = { attr: best[0], from: 'the most used on the pages opened' };
  }
  return { libs, testId };
}

// What the visit script reads on a page, in the browser: where the nav links go, the page's heading and
// title, what its main region holds, the UI libraries' markers and the test id attributes it uses.
function warmupLook(cfg) {
  // A path as the route list writes it: decoded (/café, not /caf%C3%A9), with no trailing slash.
  const dec = (p) => { let d = p; try { d = decodeURI(p); } catch (e) { /* keep it encoded */ } return d.replace(/\/+$/, '') || '/'; };
  const vis = (e) => !!(e.getClientRects && e.getClientRects().length);
  const txt = (e) => String(e.innerText || e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim();
  const NAV = 'nav, [role=navigation], header, aside, [role=tablist], [role=menubar], [role=menu]';
  const place = (el) => {
    const n = el.closest(NAV);
    if (!n) return null;
    const role = n.getAttribute('role');
    const kind = n.tagName === 'NAV' || role === 'navigation' ? 'nav' : n.tagName === 'HEADER' ? 'header' : n.tagName === 'ASIDE' ? 'side bar' : role === 'tablist' ? 'tab list' : 'menu';
    const name = String(n.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return { kind, where: name ? `${kind} "${name}"` : `the ${kind}` };
  };
  const links = [];
  for (const a of document.querySelectorAll('a[href]')) {
    if (!vis(a)) continue;
    let u;
    try { u = new URL(a.getAttribute('href'), location.href); } catch (e) { continue; }
    if (u.origin !== location.origin) continue;
    const p = place(a);
    if (!p) continue;
    links.push({ path: dec(u.pathname), query: !!u.search, label: txt(a).slice(0, 80), kind: p.kind, where: p.where });
  }
  const main = document.querySelector('main, [role=main]') || document.body;
  const h = [...document.querySelectorAll('h1, [role=heading][aria-level="1"]')].filter(vis)[0]
    || [...main.querySelectorAll('h2, [role=heading][aria-level="2"]')].filter(vis)[0] || null;
  const count = (s) => [...main.querySelectorAll(s)].filter(vis).length;
  const ids = {};
  for (const a of cfg.attrs) { const n = document.querySelectorAll(`[${a}]`).length; if (n) ids[a] = n; }
  return {
    path: dec(location.pathname),
    title: String(document.title || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    heading: h ? txt(h).slice(0, 120) : null,
    tables: count('table, [role=grid], [role=table]'),
    forms: count('form'),
    tabs: count('[role=tab]'),
    signIn: [...document.querySelectorAll('input[type=password]')].some(vis),
    markers: cfg.markers.filter((m) => { try { return !!document.querySelector(m[1]); } catch (e) { return false; } }).map((m) => m[0]),
    ids,
    links,
  };
}

// The visit, in the browser: the ready page, then the routes given, the nav's links (as they show up),
// and the repo's routes, at most C.max pages in C.budget ms, each opened read only (goto, never a click).
async function warmupVisit(page, C, routeOk, look) {
  const t0 = Date.now();
  const norm = (r) => String(r).replace(/\/+$/, '') || '/';
  const msg = (e) => String((e && e.message) || e).split('\n')[0].slice(0, 200);
  const ready = async () => {
    const t = Date.now();
    const left = () => Math.max(1000, C.ready.timeoutMs - (Date.now() - t));
    // The last answer of a main-frame navigation, as in smoke: the page can move on by itself to an error page.
    let last = null;
    const onAnswer = (a) => { try { if (a.request().isNavigationRequest() && a.frame() === page.mainFrame()) last = a; } catch (e) { /* a frame that is gone */ } };
    if (page.on) page.on('response', onAnswer);
    // From another address of the same page, a goto that ends in #/route loads nothing, so a blank page comes first.
    if (String(C.ready.path).includes('#')) await page.goto('about:blank');
    const r = await page.goto(C.base + C.ready.path, { waitUntil: C.ready.waitFor || C.ready.goneText ? 'commit' : 'domcontentloaded', timeout: C.ready.timeoutMs });
    if (C.ready.waitFor) await page.locator(C.ready.waitFor).first().waitFor({ state: 'attached', timeout: left() });
    if (C.ready.goneText) await page.waitForFunction((x) => document.readyState !== 'loading' && !!document.body && !document.body.innerText.includes(x), C.ready.goneText, { timeout: left() });
    await page.waitForLoadState('load', { timeout: 5000 }).catch(() => {});
    if (page.off) page.off('response', onAnswer);
    return last || r ? (last || r).status() : null;
  };
  const out = { visits: [] };
  let status;
  try { status = await ready(); } catch (e) { return C.mark + JSON.stringify({ lost: `the ready page did not load: ${msg(e)}` }); }
  const first = await page.evaluate(look, C);
  // The ready visit's route is the configured ready path, never where a redirect took it: the page the app
  // sent a user on to can be that user's own (/u/<their name>) or a record (/records/231231). Its path
  // stays, so a redirect shows as one (the map then does not count the ready page as reached), and
  // configured marks the route as the config's own.
  // Decoded like the page's path (warmupLook), so a ready path written encoded (/caf%C3%A9) still matches.
  const asked = norm((() => { const r = String(C.ready.path || '/').split(/[?#]/)[0]; try { return decodeURI(r); } catch (e) { return r; } })());
  out.visits.push({ ...first, route: asked, from: 'ready', configured: true, status });
  // Where the redirect landed is a route like any other: opened when a source gives it, mapped when one vouches.
  const seen = new Set([asked]);
  const primary = [];
  const scan = [];
  const push = (r, from) => { const n = norm(r); if (seen.has(n) || !routeOk(n, from !== 'given')) return; seen.add(n); primary.push({ route: n, from }); };
  for (const r of C.given) push(r, 'given');
  if (C.follow) for (const l of first.links) if (!l.query) push(l.path, 'nav');
  for (const r of C.scan) if (!scan.some((s) => s.route === norm(r))) scan.push({ route: norm(r), from: 'repo' });
  let n = 1;
  while (n < C.max && (primary.length || scan.length) && Date.now() - t0 < C.budget) {
    const next = primary.length ? primary.shift() : scan.shift();
    if (next.from === 'repo') { if (seen.has(next.route) || !routeOk(next.route)) continue; seen.add(next.route); }
    n++;
    const v = { route: next.route, from: next.from };
    try {
      const resp = await page.goto(C.base + next.route, { waitUntil: 'domcontentloaded', timeout: 12000 });
      v.status = resp ? resp.status() : null;
      const type = resp ? String(resp.headers()['content-type'] || '') : '';
      if (type && !/html/i.test(type)) { v.skip = `not a page (${type.split(';')[0]})`; out.visits.push(v); continue; }
      await page.waitForLoadState('load', { timeout: 5000 }).catch(() => {});
      await page.waitForFunction(() => !!document.querySelector('h1, [role=heading], main, [role=main]'), null, { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(250);
      Object.assign(v, await page.evaluate(look, C));
      if (C.follow) for (const l of v.links) if (!l.query) push(l.path, 'nav');
    } catch (e) {
      v.error = msg(e);
    }
    out.visits.push(v);
    if (v.signIn && v.path !== first.path) {
      // Sent to the sign-in page: the session may have ended. Go on only when the ready page still opens.
      try { await ready(); } catch (e) { out.lost = `the session ended after ${next.route} was opened`; break; }
    }
  }
  return C.mark + JSON.stringify(out);
}

export function visitScript(cfg) {
  return [
    'async page => {',
    `const C = ${JSON.stringify(cfg)};`,
    `const SKIP_SEG = new RegExp(${JSON.stringify(SKIP_SEG.source)}, 'i');`,
    `const routeOk = ${routeOk.toString()};`,
    `const look = ${warmupLook.toString()};`,
    `return (${warmupVisit.toString()})(page, C, (p, ids = true) => routeOk(p, SKIP_SEG, ids), look);`,
    '}',
    '',
  ].join('\n');
}

// The users the warm-up signs in as: the default user, then the first listed user of each other role.
export function visitUsers(info) {
  const roleOf = (id) => (info.list.find((u) => u.id === id) || {}).role || null;
  const out = [];
  if (info.def) out.push({ id: info.def, role: roleOf(info.def) || 'default user' });
  for (const u of info.list) if (u.role && !out.some((o) => o.role === u.role)) out.push({ id: u.id, role: u.role });
  return out;
}

// A second listed user of the default user's role, or null. The map keeps a heading, a title or a label
// only when two different users see the same one (screensMap), and with one user per role a screen only
// the default role reaches has a single viewer. This user opens only the screens the default user reached,
// and follows no link: one more sign-in, and one page load per screen, within PEER_BUDGET_MS.
export function peerOf(info) {
  const me = info.list.find((u) => u.id === info.def);
  if (!me || !me.role) return null;
  const other = info.list.find((u) => u.id !== info.def && u.role === me.role);
  return other ? { id: other.id, role: me.role, peer: true } : null;
}

function projectInfo(cwd) {
  const get = (keyPath) => JSON.parse(execFileSync(process.execPath, [LOADER, 'get', keyPath], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  const users = get('users');
  const list = users.list || [];
  const ready = get('app.ready');
  return { baseURL: get('app.baseURL'), def: users.default, list, ids: list.map((u) => u.id), readyOf: (id) => ({ ...ready, ...((list.find((u) => u.id === id) || {}).ready || {}) }) };
}

// A browser folder of its own, as make-pw.sh writes a run folder's: the pw wrapper, the off-machine
// guard and the config's context options and page scripts.
function makePw(work, cwd) {
  const loader = (args) => execFileSync(process.execPath, [LOADER, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const where = JSON.parse(loader(['where']));
  if (!where.cli) throw new Error('the loader names no Playwright CLI (setup step 6 installs one)');
  let ctx = {};
  try { ctx = JSON.parse(loader(['get', 'browser.contextOptions'])) || {}; } catch { /* none */ }
  fs.mkdirSync(path.join(work, '.playwright'), { recursive: true });
  const guard = path.join(work, '.playwright', 'local-guard.cjs');
  fs.copyFileSync(path.join(here, 'local-guard.cjs'), guard);
  const browser = { initPage: [guard] };
  if (ctx && typeof ctx === 'object' && Object.keys(ctx).length) browser.contextOptions = ctx;
  const helpers = (where.helpers || []).filter((h) => fs.existsSync(h));
  if (helpers.length) browser.initScript = helpers;
  fs.writeFileSync(path.join(work, '.playwright', 'cli.config.json'), `${JSON.stringify({ browser }, null, 2)}\n`);
  const q = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
  fs.writeFileSync(path.join(work, '.playwright', 'pw.env'), `CLI=${q(where.cli)}\nTIMEOUT_HELP=${q('check the stack, then run the warm-up again')}\n`);
  fs.copyFileSync(path.join(here, 'pw-wrapper.sh'), path.join(work, 'pw'));
  fs.chmodSync(path.join(work, 'pw'), 0o755);
}

// One role's visit: sign in, open the browser, run the visit script, close. { role, id, visits, lost }.
function visitAs(work, u, k, info, routes, opts, stateFile) {
  const failed = (opts.login || realLogin)(u.id, stateFile, opts.cwd);
  if (failed) return { ...u, visits: [], lost: failed };
  const browser = `warmup-${k}`;
  try {
    pwCall(work, [`-s=${browser}`, 'close'], 30);
    const open = pwCall(work, [`-s=${browser}`, 'open', '--browser=chromium'], 60);
    if (open.code !== 0) return { ...u, visits: [], lost: `the browser did not open (exit ${open.code})` };
    const load = pwCall(work, [`-s=${browser}`, 'state-load', stateFile], 60);
    if (load.code !== 0) return { ...u, visits: [], lost: `the sign-in state did not load (exit ${load.code})` };
    const ready = info.readyOf(u.id);
    const cfg = { mark: MARK, base: info.baseURL, ready: { path: ready.path || '/', waitFor: ready.waitFor || null, goneText: ready.goneText || null, timeoutMs: ready.timeoutMs || 60000 }, given: routes.given, scan: routes.scan, follow: routes.follow !== false, max: MAX_VISITS, budget: routes.budget || VISIT_BUDGET_MS, markers: NOTICE_LIBS.filter((l) => l[2]).map((l) => [l[0][0], l[2]]), attrs: TESTID_ATTRS };
    const file = `warmup-visit-${k}.js`;
    fs.writeFileSync(path.join(work, file), visitScript(cfg));
    const timeout = Math.min(570, 60 + Math.ceil(cfg.ready.timeoutMs / 1000) + cfg.budget / 1000);
    const res = pwCall(work, [`-s=${browser}`, '--raw', 'run-code', '--filename', file], timeout);
    const got = parseResult(res.out);
    if (!got) return { ...u, visits: [], lost: `the visit script gave no answer (exit ${res.code}${res.out.trim() ? `: ${oneLine(res.out.split('\n').filter(Boolean).pop(), 160)}` : ''})` };
    return { ...u, visits: got.visits || [], lost: got.lost || null };
  } finally {
    pwCall(work, [`-s=${browser}`, 'close'], 30);
  }
}

// ---------- the screen map ----------

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// A heading or title the map may quote: short, with no digit and no email (a count, a date or a
// record's value), and no test data; else null.
const safeText = (s) => { const t = clean(s); return t && t.length <= 60 && !/\d|@/.test(t) && !dataIn(t) ? t : null; };
// A nav link's label, its count badge ("Inbox (3)", "Inbox3") taken off first.
const safeLabel = (s) => safeText(clean(s).replace(/\s*\(?\d+\)?$/, ''));
const reachedOk = (v, route) => !v.error && !v.skip && (v.status == null || v.status < 400) && normRoute(v.path || '') === route && !v.signIn && !(v.heading && ERROR_PAGE.test(v.heading));
// Whether a user's visit failed for a route: the page gave no answer, the visit stopped before it, or the ready
// page, whose nav gives the links, could not be read.
const visitMissed = (r, route) => {
  const ready = (r.visits || []).find((v) => v.from === 'ready');
  if (!ready || ready.error || ready.signIn || ready.status >= 400 || (ready.heading && ERROR_PAGE.test(ready.heading))) return true;
  const mine = r.visits.filter((v) => normRoute(v.route) === route);
  return mine.length ? mine.every((v) => v.error) : !!r.lost;
};
// Why a role does not reach a screen. A screen it is sent to is named only when the map vouches for that
// route (mapRoutes) and it passes the route and data checks, so a user's own page never is.
const whyNot = (v, vouched = new Set()) => {
  if (v.error) return 'could not open it';
  if (v.signIn) return 'is sent to sign-in';
  if (v.status >= 400) return `gets ${v.status}`;
  if (v.path && normRoute(v.path) !== v.route) { const r = normRoute(v.path); return vouched.has(r) && routeOk(r) && !dataIn(r) ? `is sent to ${r}` : 'is sent to another page'; }
  return 'gets an error page';
};
// A greeting names the person it greets ("Welcome back, Taylor"); "Hi-Fi" is no greeting.
const GREETING = /(?:^|[^\w-])(?:welcome|hi|hello|hey|howdy|greetings|good (?:morning|afternoon|evening|day))(?![\w-])/i;
// A nav's name from its description (`nav "Main"`), or null for `the nav`.
const navName = (where) => { const m = /^.+? "(.*)"$/.exec(String(where || '')); return m ? m[1] : null; };

// The text two or more different signed-in users saw, the same for each of them, or null: one user's
// screen can show their own name, so a text seen by one user alone is never kept. pairs: [user, text].
function sharedText(pairs) {
  const users = new Set(pairs.map(([u]) => u));
  const texts = new Set(pairs.map(([, t]) => clean(t)));
  return users.size >= 2 && texts.size === 1 ? [...texts][0] || null : null;
}

// The title part every screen shares (the product's name after a separator), so a title says only its own part.
function titleCore(titles) {
  const sep = /\s+[|·–—:-]\s+/;
  const tails = titles.filter(Boolean).map((t) => t.split(sep));
  if (tails.length < 2) return (t) => t;
  const last = tails[0][tails[0].length - 1];
  if (!tails.every((p) => p.length > 1 && p[p.length - 1] === last)) return (t) => t;
  return (t) => t.split(sep).slice(0, -1).join(' ');
}

// The routes the map may vouch for, from every role's visits: the configured ready page (the visit keeps
// the route the config gives, wherever the app sent it, and marks it configured) and a route a person gave
// (--route), both even with an id in them, since a person chose them; and a route that passes the route
// and data checks and that the repo declares, or that two different users' navs link to and isStatic (the
// repo's own source holds it: two users seeing a record's page makes it shared, not the app's). A path the app
// redirected to is never one by itself: it is mapped only when one of these gives it. refused: the other
// routes this run saw, opened, was sent to, or found a link to; redirected: the paths a visit landed on.
function mapRoutes(roles, { isStatic = () => true, declared = new Set(), unbacked = (r) => !isStatic(r) } = {}) {
  const who = (r) => r.id || r.role;
  const order = [];
  const byRoute = new Map();
  for (const r of roles) {
    for (const v of r.visits || []) {
      if (v.skip) continue;
      const route = normRoute(v.route);
      if (!byRoute.has(route)) { byRoute.set(route, []); order.push(route); }
      byRoute.get(route).push({ role: r.role, user: who(r), v: { ...v, route } });
    }
  }
  const links = roles.flatMap((r) => (r.visits || []).filter((v) => !v.error && !v.skip).flatMap((v) => (v.links || []).filter((l) => !l.query).map((l) => ({ ...l, path: normRoute(l.path), kind: l.kind || 'nav', role: r.role, user: who(r), on: normRoute(v.route), onReady: v.from === 'ready' }))));
  const vouched = new Set(order.filter((route) => !dataIn(route) && (byRoute.get(route).some((s) => s.v.from === 'ready' && s.v.configured)
    || (byRoute.get(route).some((s) => s.v.from === 'given') && routeOk(route, SKIP_SEG, false))
    || (routeOk(route) && (byRoute.get(route).some((s) => ['ready', 'given', 'repo'].includes(s.v.from)) || declared.has(route)
      || (isStatic(route) && new Set(links.filter((l) => l.path === route).map((l) => l.user)).size >= 2))))));
  const seen = new Set([...order, ...links.map((l) => l.path)]);
  for (const r of roles) for (const v of r.visits || []) if (v.path) seen.add(normRoute(v.path));
  const refused = new Set([...seen].filter((route) => !vouched.has(route)));
  const redirected = new Set();
  // Only the ready page's landing: the one redirect an older version turned into a route of its own.
  for (const r of roles) for (const v of r.visits || []) if (v.from === 'ready' && !v.error && !v.skip && v.path && normRoute(v.path) !== normRoute(v.route)) redirected.add(normRoute(v.path));
  // Pages the navs link to whose path the repo's own source does not hold: a record's, or a person's.
  const records = new Set(links.map((l) => l.path).filter((r) => refused.has(r) && routeOk(r) && unbacked(r)));
  return { who, order, byRoute, links, vouched, refused, redirected, records, unbacked, missed: (role, route) => { const same = roles.filter((r) => r.role === role); return same.length > 0 && same.every((r) => visitMissed(r, route)); } };
}

// For mergeScreens: the routes the map vouches for, those it saw this run and refused, the pages a visit
// was redirected to, the records' pages the navs link to, which routes the repo's source does not
// back, and whether the visits of every user of a role failed for a route.
export function screensRoutes(roles, code) {
  const { order, byRoute, links, who, ...said } = mapRoutes(roles, code);
  return said;
}

// The Screens lines from every role's visits: one line per screen at least one role reached, whose route
// the map can vouch for (mapRoutes): the configured ready page or a --route, or a route that passes the
// route and data checks and that the repo declares or at least two different users' navs link to (a link only one user's nav shows can be their own page, such as /u/<their name>). A nav hint names
// only a ready page or a page the map vouches for. A heading, a title, a link's label or a nav's name is
// written only when two different users saw the same one, it passes the text checks (no test data, no
// greeting), and inCode says the repo's own source holds it (seed data two users share is not in the
// code); else the line says what the screen holds (a link in the nav, a form, a table). A line with test
// data left in it is written with no text, or not at all.
export function screensMap(roles, { inCode = () => true, ...code } = {}) {
  const { order, byRoute, links, vouched } = mapRoutes(roles, code);
  const core = titleCore([...byRoute.values()].flat().filter((s) => reachedOk(s.v, s.v.route)).map((s) => s.v.title));
  const keep = (t) => (t && !GREETING.test(t) && !dataIn(t) && inCode(t) ? t : null);
  const out = [];
  for (const route of order) {
    if (!vouched.has(route)) continue;
    const all = byRoute.get(route);
    const ok = all.filter((s) => reachedOk(s.v, route));
    if (!ok.length) continue;
    const roleNames = [...new Set(ok.map((s) => s.role))];
    const not = [...new Set(all.filter((s) => !reachedOk(s.v, route) && !roleNames.includes(s.role)).map((s) => `${s.role} ${whyNot(s.v, vouched)}`))];
    const start = [...new Set(ok.filter((s) => s.v.from === 'ready').map((s) => s.role))];
    // The nav: the link to this route a ready page shows, in the nav before the header, by its kind. Links
    // on each user's own start page count as one place, whatever its route.
    // A link counts only on a ready page or on a page the map vouches for, since a hint names the page it is on.
    const to = links.filter((l) => l.path === route && (l.onReady || vouched.has(l.on))).sort((a, b) => (b.onReady - a.onReady) || (NAV_ORDER.indexOf(a.kind) - NAV_ORDER.indexOf(b.kind)));
    const best = to[0] || null;
    const same = best ? to.filter((l) => l.kind === best.kind && l.onReady === best.onReady && (best.onReady || l.on === best.on)) : [];
    const label = best ? keep(safeLabel(sharedText(same.map((l) => [l.user, clean(l.label).replace(/\s*\(?\d+\)?$/, '')])) || '')) : null;
    const named = best ? keep(safeText(sharedText(same.map((l) => [l.user, navName(l.where) || ''])) || '')) : null;
    const head = keep(safeText(sharedText(ok.map((s) => [s.user, s.v.heading || ''])) || ''));
    // The title is checked even when the heading is kept, so the first pass of mapWithCode asks for it too.
    const titleKept = keep(safeText(sharedText(ok.map((s) => [s.user, core(clean(s.v.title))])) || ''));
    const title = head ? null : titleKept;
    const v = ok[0].v;
    const holds = [v.tables && 'a table', v.forms && 'a form', v.tabs && 'tabs'].filter(Boolean);
    const write = (text) => {
      const t = text || {};
      let nav = 'no link found; open it by its route';
      if (best) {
        const withLink = [...new Set(same.map((l) => l.role))];
        nav = `${t.label ? `"${t.label}"` : 'a link'} in ${t.named ? `${best.kind} "${t.named}"` : `the ${best.kind}`}${best.onReady ? '' : ` on \`${best.on}\``}${withLink.length < roleNames.length ? ` (for ${withLink.join(', ')})` : ''}`;
      }
      const name = t.label || t.head || t.title;
      const sign = t.head ? `heading "${t.head}"` : t.title ? `title "${t.title}"` : null;
      const readyText = [sign, ...holds].filter(Boolean).join(', ') || 'no heading or title of its own; wait for its main content';
      return `- \`${route}\`${name ? ` ${name}` : ''}: ${roleNames.join(', ')}${not.length ? ` (${not.join('; ')})` : ''}.${start.length ? ` Start page after sign-in for ${start.join(', ')}.` : ''} Nav: ${nav}. Ready: ${readyText}.`;
    };
    let line = write({ label, named, head, title });
    if (dataIn(line)) line = write(null);
    if (dataIn(line)) continue;
    out.push({ route, line });
  }
  return out;
}

// Where a screen's own label never lives, though the made-up records two test users share may: seed,
// fixture, factory and mock files, test and story files beside the code (Board.test.tsx), __x__/ folders
// (__snapshots__/), lockfiles, SQL, and Markdown outside a route or content folder (a README).
const SEEDY = new RegExp([
  /(?:^|\/)[^/]*(?:seed|fixture|factor(?:y|ies)|mock|fake)[^/]*$/,
  /(?:^|\/)(?:mocks?|factories|fakes?)\//,
  /(?:^|\/)__\w+__\//,
  /\.(?:test|spec|stories|story|cy|e2e)\.[^/]+$/,
  /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Gemfile\.lock|poetry\.lock|Pipfile\.lock|uv\.lock|Cargo\.lock|composer\.lock|go\.sum|mix\.lock|pubspec\.lock|Podfile\.lock)$/,
  /\.sql$/,
].map((r) => r.source).join('|'), 'i');
const isProse = (f) => /\.mdx?$/i.test(f) && !/(?:^|\/)(?:pages|routes|content|app)\//i.test(f);

// Which of the texts the repo's tracked source holds as a whole word or phrase, case aside, outside tests,
// seeds, fixtures, mocks and prose: one git grep -w. A Set of what it matched (lower case), or null when
// git could not tell.
export function textsInCode(root, texts) {
  const want = [...new Set(texts.map(clean).filter(Boolean))];
  if (!want.length) return new Set();
  let text;
  try {
    text = execFileSync('git', ['-C', root, 'grep', '-I', '-i', '-w', '-o', '-F', '-z', '--no-color', ...want.flatMap((t) => ['-e', t]), '--', '.'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
  } catch (e) {
    if (e.status === 1) return new Set();
    return null;
  }
  const found = new Set();
  for (const line of text.split('\n')) {
    const i = line.indexOf('\0');
    if (i < 0) continue;
    const file = line.slice(0, i);
    if (!TESTY.test(file) && !SEEDY.test(file) && !isProse(file)) found.add(line.slice(i + 1).toLowerCase());
  }
  return found;
}

// A text is in the code when the search matched it, or matched a longer phrase that holds it as whole
// words (one match can hide a shorter text inside it: "Your settings" holds "Settings").
const wordsIn = (found, t) => {
  const want = clean(t).toLowerCase();
  const esc = want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[^\\p{L}\\p{N}_])${esc}(?:$|[^\\p{L}\\p{N}_])`, 'u');
  return found.has(want) || [...found].some((m) => re.test(m));
};

// What the repo's own source says about the routes the navs link to: declared, the routes its router and nav
// files give; isStatic, whether a route is one of the app's own and not a record's page; unbacked, the
// opposite, never said when git could not answer. A route is static when the source holds it in full, or when
// each of its segments is one the repo's routes, a configured ready path or a --route have (a nested router
// writes /settings/billing in two places, and an org's slug that starts every path is in the ready path).
// chosen: the ready paths and the --routes; notes: the old notes, whose map lines are asked about too.
export function routesInCode(roles, root, { chosen = [], notes = '' } = {}) {
  const own = declaredRoutes(root);
  const declared = new Set(own.routes);
  const old = notes.split('\n').filter((l) => MAP_LINE.test(l)).flatMap((l) => [...l.matchAll(/(?:`|is sent to )(\/[^`\s);]*)/g)].map((m) => decodedRoute(m[1])));
  const linked = roles.flatMap((r) => r.visits || []).flatMap((v) => (v.links || []).map((l) => normRoute(l.path)));
  // An old line's route is asked whatever the safety rules say: they never take an old line out.
  const found = textsInCode(root, [...linked.filter((r) => routeOk(r)), ...old].filter((r) => r !== '/'));
  const segs = new Set([...own.segs, ...chosen.flatMap((r) => decodedRoute(r).split('/')).filter(Boolean)]);
  const isStatic = (r) => wordsIn(found || new Set(), r) || r.split('/').filter(Boolean).every((s) => segs.has(s));
  return { declared, isStatic, unbacked: (r) => found !== null && !declared.has(r) && !isStatic(r) };
}

// The Screens lines with the code rule: a first pass asks every text the other rules keep, one search
// answers them all, and the second pass keeps those the code holds. With no answer from git, no text.
export function mapWithCode(roles, root, code = routesInCode(roles, root)) {
  const asked = [];
  screensMap(roles, { ...code, inCode: (t) => { asked.push(t); return true; } });
  const found = textsInCode(root, asked) || new Set();
  return screensMap(roles, { ...code, inCode: (t) => wordsIn(found, t) });
}

const INTRO = /^Mapped by setup's warm-up\b/;

// A line in the shape the warm-up writes (its route, its roles, `Nav: ...`, `Ready: ...`).
const MAP_LINE = /^- `\/[^`]*`[^:]*: .*\bNav: .*\. Ready: .*\.$/;

// A route as the map compares it: decoded (an older version wrote /u/jos%C3%A9, this one /u/josé).
const decodedRoute = (r) => { try { return normRoute(decodeURI(r)); } catch { return normRoute(r); } };

// An old warm-up line checked again: null when it must go, else the line, with a part that names a page
// the map leaves out made neutral. It goes only for what an older version could leak: test data in it (a
// link's host aside), a route of its own shaped like an id in the one form an older version wrote it (the
// ready page's landing, "Start page after sign-in for"), or a route of its own this run's ready page was
// redirected to (a user's own page, a record), or a page a nav gave, then or now, whose path the repo's own
// source does not back (records, unbacked), each unless the map vouches for it now. A line that says `no link
// found` was not a nav's: it may be a --route of then, so it goes only when a nav links to it now. A nav hint on a
// page the map leaves out becomes `no link found`, and `is sent to` such a page `another page`. Nothing
// here goes because a visit failed or was skipped this run, nor for the safety rules of routeOk.
function recheckMapLine(l, { vouched = new Set(), refused = new Set(), redirected = new Set(), records = new Set(), unbacked = () => false } = {}) {
  if (!MAP_LINE.test(l)) return l;
  if (dataIn(l.replace(/\bhttps?:\/\//gi, ''))) return null;
  const own = decodedRoute(/^- `([^`]+)`/.exec(l)[1]);
  // An id-shaped route of its own is a leak only in the form an older version gave it, the ready page's
  // landing ("Start page after sign-in for"): a year, a wizard step or a person's --route /teams/42 stays.
  if (!vouched.has(own) && ((idShaped(own) && /\. Start page after sign-in for /.test(l)) || redirected.has(own) || records.has(own)
    || (unbacked(own) && !idShaped(own) && !/ Nav: no link found;/.test(l)))) return null;
  const out = (r) => { const n = decodedRoute(r); return !vouched.has(n) && (idShaped(n) || refused.has(n) || redirected.has(n) || unbacked(n)); };
  return l
    .replace(/ Nav: (.*?) on `(\/[^`]*)`((?: \(for [^)]*\))?)\. Ready: /, (m, nav, on, forWho) => (out(on) ? ' Nav: no link found; open it by its route. Ready: ' : m))
    .replace(/is sent to (\/[^\s);]*)/g, (m, r) => (out(r) ? 'is sent to another page' : m));
}

// notes.md with its Screens heading written: the map's lines first, then the lines of the old section
// whose route the map does not have (a person's own lines stay). An old line in the warm-up's own shape
// is checked again (recheckMapLine), so a line an older version let through goes or loses the page it
// named; each one that goes is pushed to dropped, each one changed to rewritten. The other headings are
// left as they are.
export function mergeScreens(text, intro, entries, { missed = () => false, dropped = [], rewritten = [], ...said } = {}) {
  const lines = String(text || '').replace(/\s+$/, '').split('\n');
  const at = lines.findIndex((l) => /^## Screens\s*$/.test(l));
  let end = lines.length;
  if (at >= 0) { end = lines.findIndex((l, i) => i > at && /^## /.test(l)); if (end < 0) end = lines.length; }
  const routes = new Set(entries.map((e) => e.route));
  const old = at >= 0 ? lines.slice(at + 1, end).filter((l) => l.trim() && !INTRO.test(l) && !routes.has((/^- `([^`]+)`/.exec(l) || [])[1])) : [];
  // A role whose every visit failed this run says nothing, so one the old line has reach the screen stays among
  // the new line's roles. Only its name is taken from the old line, never a label.
  const newLines = entries.map((e) => {
    const l = at < 0 ? null : lines.slice(at + 1, end).find((x) => MAP_LINE.test(x) && decodedRoute(/^- `([^`]+)`/.exec(x)[1]) === e.route);
    const m = l && ROLES.exec(e.line);
    if (!m) return e.line;
    const now = m[2].split(', ');
    const not = (m[3] || '').split('; ').filter(Boolean);
    const add = reachedBy(l).filter((r) => missed(r, e.route) && !now.includes(r) && !not.some((x) => x.startsWith(`${r} `) && x !== `${r} could not open it`));
    const others = not.filter((x) => !add.some((r) => x === `${r} could not open it`));
    return add.length ? `${m[1]}${[...now, ...add].join(', ')}${others.length ? ` (${others.join('; ')})` : ''}${m[4]}` : e.line;
  });
  const kept = [];
  for (const l of old) {
    const n = recheckMapLine(l, said);
    if (n === null) dropped.push(l);
    else { if (n !== l) rewritten.push(n); kept.push(n); }
  }
  const block = ['## Screens', intro, ...newLines, ...kept];
  const next = at >= 0 ? [...lines.slice(0, at), ...block, ...(end < lines.length ? ['', ...lines.slice(end)] : [])] : [...(lines.length === 1 && !lines[0] ? [] : [...lines, '']), ...block];
  return `${next.join('\n')}\n`;
}

// A map line's parts: its start, the roles that reach it, those that do not and why, the rest.
const ROLES = /^(- `[^`]*`[^:]*: )([^(]*?)(?: \(((?:[^()])*)\))?(\.(?: Start page after sign-in for | Nav: ).*)$/;
const reachedBy = (l) => ((ROLES.exec(l) || [])[2] || '').split(', ').filter(Boolean);

// How many map lines a notes file's Screens heading holds, or null when it has none.
function screensIn(file) {
  if (!file || !fs.existsSync(file)) return null;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const at = lines.findIndex((l) => /^## Screens\s*$/.test(l));
  if (at < 0) return null;
  let n = 0;
  for (let i = at + 1; i < lines.length && !/^## /.test(lines[i]); i++) if (/^- `\//.test(lines[i])) n++;
  return n;
}

// A file is in this repository: under its root, or in a folder of another worktree of it (the same git
// common dir). The warm-up never writes the map, or its backup, there: a repo config's notes.md is a
// tracked file, and the map holds what the test users saw.
function inRepo(file, root) {
  if (!file || !root) return false;
  let dir = path.resolve(file);
  const rest = [];
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) { rest.unshift(path.basename(dir)); dir = path.dirname(dir); }
  const real = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  const f = path.join(real(dir), ...rest);
  const r = real(root);
  if (f === r || f.startsWith(r + path.sep)) return true;
  const common = (d) => { try { return real(path.resolve(d, execFileSync('git', ['-C', d, 'rev-parse', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim())); } catch { return null; } };
  const from = fs.existsSync(dir) && fs.statSync(dir).isDirectory() ? dir : path.dirname(dir);
  const mine = common(r);
  return mine !== null && common(from) === mine;
}

// Why the map may not be written to a notes file, or null. The map is never written into the repository under
// test (inRepo), nor through a linked notes.md whose real file sits in another git work tree that tracks it
// or does not ignore it. A QA home a person keeps in git themselves keeps its map.
function notesStop(notes, root) {
  if (!notes) return null;
  const end = linkEnd(notes);
  if (inRepo(notes, root) || inRepo(end, root)) return { line: `${notes} is in the repository (a repo config's notes.md)`, last: 'the notes are in the repository' };
  try { if (!fs.lstatSync(notes).isSymbolicLink()) return null; } catch { return null; }
  const dir = path.dirname(end);
  if (!fs.existsSync(dir)) return { line: `${notes} links to ${end}, whose folder is not there`, last: 'the notes link leads nowhere' };
  const git = (at, ...args) => spawnSync('git', ['-C', at, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const treeOf = (at) => { const r = git(at, 'rev-parse', '--show-toplevel'); return r.status === 0 ? r.stdout.trim() : ''; };
  const tree = treeOf(dir);
  // Linked within one work tree: that is the person's own QA home in git. check-ignore says no for a tracked file.
  if (!tree || tree === treeOf(path.dirname(path.resolve(notes))) || git(dir, 'check-ignore', '-q', '--', path.basename(end)).status === 0) return null;
  return { line: `${notes} links into a git repository (${tree}) that tracks it or does not ignore it`, last: 'the notes link into a repository' };
}

// What the merge did to old map lines, for the screens: and Warm-up: lines, or ''.
const oldLines = (dropped, rewritten) => [
  dropped.length && `${plural(dropped.length, 'old map line')} left out (test data, a page the app sent the ready page on to, or a record's page or one whose path the source does not hold)`,
  rewritten.length && `${plural(rewritten.length, 'old map line')} no longer naming a page the map leaves out`,
].filter(Boolean).map((t) => `; ${t}`).join('');

const stampNow = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

// ---------- warmup ----------

export function warmup(opts = {}) {
  const started = Date.now();
  const lines = [];
  const say = (l) => lines.push(l);
  const library = libraryOf(opts);
  const have = readFolder(library);
  let notes = opts.notes ? path.resolve(opts.notes) : null;
  if (!opts.notes && !opts.info) {
    try { notes = JSON.parse(execFileSync(process.execPath, [LOADER, 'where'], { cwd: opts.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })).notes; } catch { notes = null; }
  }
  const alone = !have.length;
  let top = opts.root;
  if (!top) { try { top = execFileSync('git', ['-C', opts.cwd || '.', 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch { top = null; } }
  const stop = notesStop(notes, top);
  const notWritten = stop && `screens: not written: ${stop.line}, and the map holds what the test users saw, so it stays out of tracked files`;
  // The offer says when a yes also replaces a helper Flawless took back.
  const taken = have.filter((k) => retiredHelper(k.name, k.decl)).map((k) => k.name);
  const replaces = taken.length ? `; a yes also replaces ${taken.join(', ')}, which Flawless took back` : '';
  if (opts.dryRun) {
    say(alone ? `warm-up: runs by itself: ${library} holds no helper yet` : `warm-up: offered: ${library} holds ${plural(have.length, 'helper')}, so it runs only on a yes (warmup --again)${replaces}`);
    const n = screensIn(notes);
    say(!notes ? 'screens: no notes.md, so there is no map to write' : stop ? notWritten : n === null ? `screens: ${notes} has no Screens heading yet` : `screens: ${notes} maps ${plural(n, 'screen')}`);
    return lines;
  }
  if (!alone && !opts.again) {
    say(`warm-up: offered: ${library} already holds ${plural(have.length, 'helper')}; it runs only on a yes (warmup --again)${replaces}`);
    return lines;
  }
  say(alone ? `warm-up: ${library} holds no helper yet, so the warm-up runs` : `warm-up: run again on a yes; ${library} holds ${plural(have.length, 'helper')}, which stay as they are`);
  const starters = readStarters(opts.starters || STARTERS);
  const work = opts.work ? path.resolve(opts.work) : fs.mkdtempSync(path.join(os.tmpdir(), 'kept-warmup-'));
  // Made by one mkdir, so the folder is this run's alone: never one with files in it, nor one another warm-up uses.
  if (opts.work && opts.newWork) {
    try { fs.mkdirSync(path.dirname(work), { recursive: true }); fs.mkdirSync(work); } catch (e) { throw new Usage(e.code === 'EEXIST' ? `--work names ${opts.work}, which is there already: name a new folder, which the warm-up makes` : `--work: ${oneLine(e.message)}`); }
  }
  // The sign-in states go in a folder of this run's own, never under --work: what is deleted at the end is
  // only what this run wrote.
  const auth = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-warmup-auth-'));
  const letGo = removeIfStopped([auth, ...(opts.work ? [] : [work])], opts.linger);
  const problems = [];
  try {
    let info;
    try { info = opts.info || projectInfo(opts.cwd); } catch (e) { throw new Error(`the config could not be read: ${oneLine(e.stderr || e.message, 160)}`); }
    const root = top || opts.cwd;
    let sha = null;
    try { sha = execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch { /* no commit */ }
    if (!fs.existsSync(path.join(work, 'pw'))) makePw(work, opts.cwd);

    // 1. The screens, as one user of each role.
    // A --route keeps an id a person put in it, never a route the safety rules refuse (sign-out, API, a file).
    const asked = (opts.routes || []).map(normRoute);
    const given = asked.filter((r) => routeOk(r, SKIP_SEG, false));
    for (const r of asked.filter((x) => !given.includes(x))) say(`route left out: ${r} (the warm-up never opens a route that signs out, changes or deletes something, names an API or a file, or has a parameter)`);
    const routes = { given, scan: scanRoutes(root) };
    const users = visitUsers(info);
    const states = new Map();
    const roles = users.map((u, k) => {
      const stateFile = path.join(auth, `${k}.json`);
      const r = visitAs(work, u, k, info, routes, opts, stateFile);
      if (fs.existsSync(stateFile)) states.set(u.id, stateFile);
      const reached = r.visits.filter((v) => reachedOk(v, normRoute(v.route))).length;
      say(`signed in as ${u.role} (${u.id}): ${plural(r.visits.length, 'page')} opened, ${reached} reached${r.lost ? `; stopped: ${r.lost}` : ''}`);
      if (r.lost && !r.visits.length) problems.push(`${u.role}: ${r.lost}`);
      return r;
    });
    // A second user of the default role, on the screens the default user reached, so the map can keep
    // the labels two users share.
    const peer = peerOf(info);
    const spent = Math.round((Date.now() - started) / 1000);
    if (peer && roles[0] && roles[0].visits.length && spent > PEER_START_S) say(`no second ${peer.role} visit: the warm-up has run ${spent} s already, so the map keeps only the labels two roles share`);
    else if (peer && roles[0] && roles[0].visits.length) {
      const reached = [...new Set(roles[0].visits.filter((v) => v.from !== 'ready' && reachedOk(v, normRoute(v.route))).map((v) => normRoute(v.route)))];
      const k = users.length;
      const stateFile = path.join(auth, `${k}.json`);
      const r = visitAs(work, peer, k, info, { given: reached, scan: [], follow: false, budget: PEER_BUDGET_MS }, opts, stateFile);
      if (fs.existsSync(stateFile)) states.set(peer.id, stateFile);
      // Its routes came from the first user's visit, so they vouch for nothing by themselves.
      r.visits = r.visits.map((v) => (v.from === 'given' ? { ...v, from: 'peer' } : v));
      say(`signed in as a second ${peer.role} (${peer.id}), to keep only the labels two users share: ${plural(r.visits.length, 'page')} opened${r.lost ? `; stopped: ${r.lost}` : ''}`);
      roles.push(r);
    }

    // 2. The fit and the check, as the default user.
    const facts = fitFacts(root, roles);
    say(`notices: ${facts.libs.length ? `role alert and role status, and ${facts.libs.map((l) => `${l.name} (${l.from})`).join(', ')}` : 'role alert and role status; no UI library notifications found in the repo or on the ready page'}`);
    say(`test ids: ${facts.testId ? `${facts.testId.attr} (${facts.testId.from})` : 'none found'}`);
    const fitted = fitStarters(starters, facts);
    // A starter Flawless took back is not the library's own: the warm-up replaces it with the one it fits now.
    const mine = new Set(have.filter((k) => !retiredHelper(k.name, k.decl)).map((k) => k.name));
    const result = new Map();
    for (const k of fitted) {
      if (mine.has(k.name)) { result.set(k.name, { skip: true }); continue; }
      const p = problemsOf(k, fitted.filter((h) => !h.problems.length).map(asLib), info.ids);
      if (p.length) result.set(k.name, { ok: false, why: p[0] });
    }
    const members = fitted.filter((k) => !result.has(k.name));
    const app = { baseURL: info.baseURL, user: info.def, ready: info.readyOf(info.def), ids: info.ids };
    const reuse = (user, stateFile, cwd) => {
      if (states.has(user)) { fs.copyFileSync(states.get(user), stateFile); return null; }
      return (opts.login || realLogin)(user, stateFile, cwd);
    };
    for (const [n, r] of runChecks(work, fitted, members, { ...opts, app, login: reuse }, 'warmup')) result.set(n, r);
    // A starter that calls one left out, in its body or its check, is left out too.
    for (let grew = true; grew;) {
      grew = false;
      for (const k of members) {
        if (!result.get(k.name)?.ok) continue;
        const dep = helpersFor(fitted.filter((h) => h.name !== k.name).map(asLib), [k.decl.split('\n').slice(1).join('\n'), k.check]).find((d) => !mine.has(d.name) && !result.get(d.name)?.ok);
        if (dep) { result.set(k.name, { ok: false, why: `it needs ${dep.name}, which is left out` }); grew = true; }
      }
    }

    // 3. Keep the ones that passed, never over a file the library has, within 600 lines.
    const kept = [];
    const out = [];
    const lineCount = (t) => t.split('\n').filter((l, i, a) => i < a.length - 1 || l).length;
    // A library it cannot lock or write keeps no starter; the map below is written all the same.
    const store = () => withLock(library, () => {
      let total = readFolder(library).reduce((n, k) => n + lineCount(k.raw), 0);
      for (const k of fitted) {
        const r = result.get(k.name);
        if (r.skip) { out.push(`left as it is ${k.name}: the library has its own`); continue; }
        if (!r.ok) { out.push(`left out ${k.name}: ${r.notChecked ? `not checked: ${r.why}` : r.why}`); continue; }
        const text = sha ? keptText(k, stamped(k.header, sha)) : k.raw;
        // Read again under the lock: a helper Flawless took back moves aside, never deleted and never over a file there.
        const file = path.join(library, `${k.name}.js`);
        const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
        const retired = old !== null && retiredHelper(k.name, old);
        if (total - (retired ? lineCount(old) : 0) + lineCount(text) > MAX_LINES) { out.push(`left out ${k.name}: the library would pass ${MAX_LINES} lines`); continue; }
        if (retired) {
          const dropped = path.join(path.dirname(library), 'page-dropped');
          fs.mkdirSync(dropped, { recursive: true });
          let to = path.join(dropped, `${k.name}-retired.js`);
          for (let n = 2; fs.existsSync(to); n++) to = path.join(dropped, `${k.name}-retired-${n}.js`);
          fs.renameSync(file, to);
          total -= lineCount(old);
          out.push(`replaced ${k.name}: Flawless took back ${retired}; the old file is ${to}`);
        }
        try {
          fs.writeFileSync(path.join(library, `${k.name}.js`), text, { flag: 'wx' });
          total += lineCount(text);
          kept.push(k.name);
          out.push(`ok ${k.name}: ${r.said}`);
        } catch (e) {
          if (e.code !== 'EEXIST') { fs.rmSync(path.join(library, `${k.name}.js`), { force: true }); throw e; } // no empty or cut file stays
          out.push(`left as it is ${k.name}: another run added one of that name`);
        }
      }
    }, opts.lockWaitMs || 15000);
    try { store(); } catch (e) {
      const why = e.why || e.message;
      problems.push(`starters not kept: ${why}`);
      for (const k of fitted.slice(out.length)) { // each starter done has its line
        const r = result.get(k.name);
        out.push(r.skip ? `left as it is ${k.name}: the library has its own` : `left out ${k.name}: ${r.ok ? why : r.notChecked ? `not checked: ${r.why}` : r.why}`);
      }
    }
    lines.push(...out);
    const leftOut = fitted.filter((k) => !result.get(k.name).skip && !kept.includes(k.name)).map((k) => k.name);
    const candidatesN = fitted.filter((k) => !result.get(k.name).skip).length;
    say(`kept: ${kept.length ? `${kept.length} starter helpers in ${library}${sha ? `, Checked on ${sha}` : ', not stamped (no commit to name)'}` : `none in ${library}`}`);

    // 4. The Screens heading.
    // Texts the two-user rule keeps must also be in the repo's own source, and so must the routes.
    const before = notes && !stop && fs.existsSync(notes) ? fs.readFileSync(notes, 'utf8') : '';
    const ready = [info.def, ...(info.list || []).map((u) => u.id)].map((id) => info.readyOf(id)?.path || '/');
    const code = routesInCode(roles, root, { chosen: [...ready, ...given], notes: before });
    const entries = mapWithCode(roles, root, code);
    let screensLine;
    const dropped = [];
    const rewritten = [];
    const intro = `Mapped by setup's warm-up on ${today()}${sha ? ` at ${sha}` : ''}, signed in as one test user of each role (${[...new Set(roles.filter((r) => r.visits.length).map((r) => r.role))].join(', ')}), opening each route read only. Routes, and only the labels two test users see alike.`;
    // With no page reached (the app down, no sign-in), the notes stay exactly as they are.
    const anyReached = roles.some((r) => r.visits.some((v) => reachedOk(v, normRoute(v.route))));
    const after = notes && !stop && anyReached ? mergeScreens(before, intro, entries, { ...screensRoutes(roles, code), dropped, rewritten }) : before;
    if (!notes) screensLine = 'screens: no notes.md, so the map was not written';
    else if (stop) screensLine = notWritten;
    else if (!entries.length && !dropped.length && !rewritten.length) screensLine = `screens: none reached, so ${notes} was left as it was`;
    else {
      let bak = null;
      if (before && after !== before) { bak = `${notes}.${stampNow()}.bak`; fs.copyFileSync(notes, bak); }
      if (after !== before) writeAtomic(notes, after);
      screensLine = `screens: ${plural(entries.length, 'screen')} under ## Screens in ${notes}${oldLines(dropped, rewritten)}${bak ? ` (the old file copied to ${path.basename(bak)})` : ''}`;
    }
    say(screensLine);
    const roleNames = [...new Set(roles.filter((r) => r.visits.length).map((r) => r.role))];
    say(`Warm-up: ${kept.length} of ${candidatesN} starter helpers kept${leftOut.length ? ` (left out: ${leftOut.join(', ')})` : ''}; ${stop ? `map not written (${stop.last})` : `${plural(entries.length, 'screen')} mapped${roleNames.length ? ` for ${roleNames.join(', ')}` : ''}${oldLines(dropped, rewritten)}`}${problems.length ? `; ${problems.join('; ')}` : ''}.`);
  } catch (e) {
    if (e instanceof Usage) throw e;
    say(`Warm-up: not done: ${oneLine(e.message, 240)}`);
  } finally {
    fs.rmSync(auth, { recursive: true, force: true });
    if (!opts.work) fs.rmSync(work, { recursive: true, force: true });
    letGo();
  }
  return lines;
}

// sync: leave out from here
// ---------- self-test ----------

async function selfTest() {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kept-helpers-test-')));
  let failed = 0;
  const expect = (name, got, want) => {
    const ok = want instanceof RegExp ? want.test(String(got)) : JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(got)}, want ${want instanceof RegExp ? want : JSON.stringify(want)}`}`);
  };
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const sh = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    // The format.
    const good = [
      '// pageTitle(page): the page title, read once. Touches: any page. Checked on abc1234 (2026-11-01).',
      'const pageTitle = async (page) => {',
      '  return await page.title();',
      '};',
      '// check: const t = await pageTitle(page);',
      "// check: if (!t) throw new Error('no title');",
      '// check: return t;',
    ].join('\n');
    const k = parseKept(good, '/x/pageTitle.js');
    expect('a kept file reads', [k.name, k.problems, k.touches, k.check.split('\n').length], ['pageTitle', [], 'any page', 3]);
    expect('its lib/ copy is the header and the declaration', k.decl.split('\n').length, 4);
    expect('a file named after another helper is refused', parseKept(good, '/x/other.js').problems, [/the file is other\.js/].map(() => 'the file is other.js and its header names pageTitle'));
    expect('a file with no self-check is refused', parseKept(good.split('\n').slice(0, 4).join('\n')).problems.join(' '), /no self-check/);
    expect('a header with no stamp is refused', parseKept(good.replace(' Checked on abc1234 (2026-11-01).', '')).problems.join(' '), /Checked on <sha>/);
    expect('Not checked yet is a stamp', parseKept(good.replace('Checked on abc1234 (2026-11-01)', 'Not checked yet')).problems, []);
    expect('Touches that names no file and does not start with any is refused', parseKept(good.replace('Touches: any page.', 'Touches: the Team screen.')).problems.join(' '), /names no source file/);
    expect('a check line in the middle is refused', parseKept(good.replace('  return await page.title();', '// check: x\n  return await page.title();')).problems.join(' '), /at the end/);
    expect('two declarations are refused', parseKept(good.replace('};', '};\nconst other = 1;')).problems.join(' '), /declares pageTitle, other/);
    expect('a check that does not parse is refused', parseKept(`${good}\n// check: if (`).problems.join(' '), /does not parse/);

    // Touches and the diff.
    expect('touch tokens', touchTokens('/ (src/pages/expenses.js usage section), app/ui/, /team'), { files: ['src/pages/expenses.js', 'app/ui/'], routes: ['/', '/team'], any: false });
    expect('a file hits the same file', touchHit('src/pages/team.js', ['README.md', 'src/pages/team.js']), 'src/pages/team.js');
    expect('a short file name hits the full path', touchHit('team.js', ['src/pages/team.js']), 'src/pages/team.js');
    expect('a folder hits a file in it', touchHit('src/pages/', ['src/pages/team.js']), 'src/pages/team.js');
    expect('a route hits a file named like it', touchHit('/team', ['src/pages/team.js']), 'src/pages/team.js');
    expect('the root route alone hits nothing', touchHit('/', ['src/pages/team.js']), null);
    expect('any page hits nothing', touchHit('any page', ['src/pages/team.js']), null);
    expect('another file hits nothing', touchHit('src/pages/expenses.js', ['src/pages/team.js', 'src/limits.js']), null);

    // Test data.
    expect('an email is test data', dataIn("fill('ada@example.com')"), /an email address/);
    expect('a phone number is test data', dataIn("fill('+1 555 010 4477')"), /a phone number/);
    expect('a short phone number is test data', dataIn("fill('555-0142')"), /a phone number/);
    expect('an id is test data', dataIn("goto('/records/5f1d7c2e9b3a4c0012345678')"), /an id/);
    expect('a data prefix is test data', dataIn("fill('LITE-C1-used8')"), /data prefix/);
    expect('a host is refused', dataIn("goto('http://localhost:3100/team')"), /a host/);
    expect("a seeded user's id is test data", dataIn("pick('owner2')", ['owner2']), /seeded user's id/);
    expect('a timeout is not', dataIn('waitFor({ timeout: 120000 })'), null);

    // A checkout with a branch that changes src/team.js, a run folder and a library.
    const repo = path.join(tmp, 'repo');
    write(path.join(repo, 'src/team.js'), 'one\n');
    write(path.join(repo, 'src/home.js'), 'one\n');
    sh(tmp, 'init', '-q', '-b', 'main', repo);
    sh(repo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '.');
    sh(repo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'base');
    const base = sh(repo, 'rev-parse', 'HEAD');
    write(path.join(repo, 'src/team.js'), 'two\n');
    sh(repo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-am', 'change');
    const sha = sh(repo, 'rev-parse', '--short', 'HEAD');
    write(path.join(repo, 'notes.txt'), 'untracked\n');
    expect('the changed files are the diff and the untracked ones', changedFiles(base, sha, repo).sort(), ['notes.txt', 'src/team.js']);
    expect('git that cannot say gives null', changedFiles('nope', sha, repo), null);
    // Names git quotes or pads: each exactly as it is.
    const odd = path.join(tmp, 'odd');
    const ODD = ['src/Área b/y.js', 'src/q"t".js', ' lead.js', 'src/tab\there.js'];
    for (const f of ODD) write(path.join(odd, f), 'one\n');
    sh(tmp, 'init', '-q', '-b', 'main', odd);
    sh(odd, 'add', '.'); sh(odd, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'base');
    const oddBase = sh(odd, 'rev-parse', 'HEAD');
    write(path.join(odd, ODD[0]), 'two\n'); sh(odd, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-am', 'change');
    write(path.join(odd, ODD[1]), 'two\n'); write(path.join(odd, ODD[2]), 'two\n'); write(path.join(odd, 'src/páginas/x.js'), 'new\n');
    write(path.join(odd, ODD[3]), 'two\n');
    expect('changed files with quotes, accents, tabs and spaces are named as they are', changedFiles(oddBase, null, odd).sort(), [...ODD, 'src/páginas/x.js'].sort());

    // A rewrite keeps who may read a file, and a link stays a link.
    write(path.join(tmp, 'wa', 'real.md'), 'one\n'); fs.chmodSync(path.join(tmp, 'wa', 'real.md'), 0o640); fs.symlinkSync(path.join(tmp, 'wa', 'real.md'), path.join(tmp, 'wa', 'link.md'));
    writeAtomic(path.join(tmp, 'wa', 'link.md'), 'two\n');
    expect('a rewrite keeps the mode, and writes the file a link names', [fs.readFileSync(path.join(tmp, 'wa', 'real.md'), 'utf8'), (fs.statSync(path.join(tmp, 'wa', 'real.md')).mode & 0o777).toString(8), fs.lstatSync(path.join(tmp, 'wa', 'link.md')).isSymbolicLink(), fs.readdirSync(path.join(tmp, 'wa')).length], ['two\n', '640', true, 2]);

    const library = path.join(tmp, 'home', 'helpers', 'page');
    const kept = (name, decl, check, touches = 'any page') => write(path.join(library, `${name}.js`), [
      `// ${name}(page): ${name} for the test. Touches: ${touches}. Checked on abc1234 (2026-11-01).`, ...decl, ...check.map((l) => `// check: ${l}`)].join('\n') + '\n');
    kept('pageTitle', ['const pageTitle = async (page) => await page.title();'], ['return await pageTitle(page);']);
    kept('teamCount', ["const teamCount = async (page) => page.count('team');"], ["const n = await teamCount(page);", "if (n == null) throw new Error('no team table');", 'return `${n} rows`;'], 'src/team.js');
    kept('homeCount', ["const homeCount = async (page) => page.count('home');"], ["const n = await homeCount(page);", "if (n == null) throw new Error('no home list');", 'return `${n} rows`;'], 'src/home.js');
    kept('homeLine', ["const homeLine = async (page) => 'home: ' + await homeCount(page);"], ['return await homeLine(page);'], 'src/home.js');
    kept('slow', ['const slow = async (page) => page.never();'], ['return await slow(page);']);
    kept('alerts', ['const alerts = async (page) => page.evaluate(() => 1);'], ["await page.evaluate(() => window.alert('x'));", 'return await alerts(page);']);
    write(path.join(library, 'broken.js'), '// broken(page): no check. Touches: any page. Checked on abc1234 (2026-11-01).\nconst broken = (page) => 1;\n');
    const libLines = () => fs.readdirSync(library).filter((f) => f.endsWith('.js')).sort();

    // A fake Playwright CLI: it runs a run-code file in node with a page whose answers the test sets.
    const run = path.join(tmp, 'run');
    fs.mkdirSync(run);
    // late: the status of a page the first one moves on to by itself, answered while the ready signal is awaited.
    const fakePw = (counts, status = null, dir = run, late = null) => {
      write(path.join(dir, 'pw'), `#!/usr/bin/env node
const fs = require('fs'); const vm = require('vm');
const a = process.argv.slice(2); const i = a.indexOf('--filename');
fs.appendFileSync(${JSON.stringify(path.join(dir, 'pw.calls'))}, a.filter((x) => !x.startsWith('-s=')).join(' ') + '\\n');
if (i < 0) process.exit(0);
if (fs.readFileSync(a[i + 1], 'utf8').includes('window.alert(')) process.exit(0);
let url = 'http://localhost:3000/';
const counts = ${JSON.stringify(counts)};
let heard = null; const frame = {};
const page = {
  url: () => url,
  mainFrame: () => frame,
  on: (what, fn) => { if (what === 'response') heard = fn; },
  off: (what, fn) => { if (heard === fn) heard = null; },
  goto: async (u) => { url = u; return ${status === null ? 'undefined' : `{ status: () => ${status} }`}; },
  title: async () => 'Team Expenses',
  count: async (what) => (what in counts ? counts[what] : null),
  never: () => new Promise(() => {}),
  waitForTimeout: (ms) => new Promise((r) => setTimeout(r, 30)),
  locator: () => ({ first: () => ({ waitFor: async () => { if (${late} && heard) heard({ status: () => ${late}, frame: () => frame, request: () => ({ isNavigationRequest: () => true }) }); } }) }),
  waitForFunction: async () => {},
};
const fn = vm.runInNewContext('(' + fs.readFileSync(a[i + 1], 'utf8') + ')', {});
fn(page).then((v) => { console.log('### Result'); console.log(JSON.stringify(v)); });
`);
      fs.chmodSync(path.join(dir, 'pw'), 0o755);
    };
    fakePw({ team: 4 });
    const app = { baseURL: 'http://localhost:3000', user: 'owner', ready: { path: '/', waitFor: 'text=Signed in', goneText: null, timeoutMs: 5000 }, ids: ['owner'] };
    const opts = { library, app, cwd: repo, login: () => null, ids: ['owner'] };
    const lines = check(run, opts);
    expect('check: a helper whose check returns is ok', lines.find((l) => l.startsWith('ok pageTitle')), 'ok pageTitle: Team Expenses');
    expect('check: a check that throws is off', lines.find((l) => /homeCount/.test(l)), 'OFF homeCount: no home list');
    expect('check: a helper that calls an off one is off', lines.find((l) => /homeLine/.test(l)), 'OFF homeLine: needs homeCount, which is off');
    expect('check: a check that never answers is off', lines.find((l) => /slow/.test(l)), 'OFF slow: the check took over 20 s');
    expect('check: a file with no self-check is off without a browser', lines.find((l) => /broken/.test(l)), /^OFF broken: no self-check/);
    expect('check: a check that opens a native dialog is off, alone', lines.find((l) => /alerts/.test(l)), /^OFF alerts: its check gave no answer/);
    expect('check: the last line counts them', lines[lines.length - 1], 'kept helpers: 2 of 7 in lib/; off for this run: alerts, broken, homeCount, homeLine, slow');
    expect('check: the stuck dialog was dismissed and the batch run again one by one', fs.readFileSync(path.join(run, 'pw.calls'), 'utf8').split('\n').filter((l) => l === 'dialog-dismiss').length, 2);
    expect('check: only the ones that passed are in lib/', fs.readdirSync(path.join(run, 'lib')).filter((f) => f.endsWith('.js')).sort(), ['pageTitle.js', 'teamCount.js']);
    expect('check: the lib/ copy has no check lines', fs.readFileSync(path.join(run, 'lib', 'pageTitle.js'), 'utf8').includes('// check:'), false);
    expect('check: lib/.kept marks every helper with its hash and outcome', [...readKept(run)].map(([n, v]) => `${n}:${v.outcome}:${v.hash === sha256(fs.readFileSync(path.join(library, `${n}.js`), 'utf8'))}`),
      ['alerts:FAIL:true', 'broken:FAIL:true', 'homeCount:FAIL:true', 'homeLine:off:true', 'pageTitle:ok:true', 'slow:FAIL:true', 'teamCount:ok:true']);
    expect('check: helpers.log has one line per helper', fs.readFileSync(path.join(run, 'helpers.log'), 'utf8').trim().split('\n').length, 7);
    expect('check: a second check changes nothing', check(run, opts), ['kept helpers: already checked for this run (pageTitle, teamCount in lib/)']);
    expect('check: the browser was closed', fs.readFileSync(path.join(run, 'pw.calls'), 'utf8').trim().split('\n').pop(), 'close');
    {
      // A ready page that answers an error page: its helpers are not checked, and none is failed.
      const errRun = path.join(tmp, 'run-500');
      fs.mkdirSync(errRun);
      fakePw({ team: 4 }, 500, errRun);
      const el = check(errRun, opts);
      expect('check: on a ready page that answers 500, a helper is not checked', el.find((l) => /teamCount/.test(l)), /^not checked teamCount: the ready page did not load: the ready page answered 500 at /);
      expect('check: on a ready page that answers 500, no helper is off', el.some((l) => /^OFF (pageTitle|teamCount|homeCount)/.test(l)), false);
      const lateRun = path.join(tmp, 'run-late-503');
      fs.mkdirSync(lateRun);
      fakePw({ team: 4 }, 200, lateRun, 503);
      const ll = check(lateRun, opts);
      expect('check: on a ready page that moves on by itself to a 503, a helper is not checked', ll.find((l) => /teamCount/.test(l)), /^not checked teamCount: the ready page did not load: the ready page answered 503 at /);
      expect('check:    and no helper is off', ll.some((l) => /^OFF (pageTitle|teamCount|homeCount)/.test(l)), false);
      // The screen map records the status of the page the browser shows, after the ready page moved on by itself.
      const frame = {}; let heard = null;
      const moved = {
        url: () => 'http://localhost:3000/', mainFrame: () => frame, on: (w, fn) => { heard = fn; }, off: () => {},
        goto: async () => ({ status: () => 200 }), evaluate: async () => ({ path: '/', links: [] }), waitForFunction: async () => {}, waitForLoadState: async () => {}, waitForTimeout: async () => {},
        locator: () => ({ first: () => ({ waitFor: async () => { if (heard) heard({ status: () => 503, frame: () => frame, request: () => ({ isNavigationRequest: () => true }) }); } }) }),
      };
      const visit = visitScript({ mark: MARK, base: 'http://localhost:3000', ready: { path: '/', waitFor: 'main', goneText: null, timeoutMs: 5000 }, given: [], scan: [], follow: true, max: 1, budget: 60000, markers: [], attrs: [] });
      expect('map: a ready page that moves on by itself to a 503 is recorded as one', parseResult(String(await vm.runInNewContext(`(${visit})`, {})(moved))).visits[0].status, 503);
      // A ready address with a route after its # loads in full wherever the browser is: a blank page comes first.
      const readyAt = (p) => ({ path: p, waitFor: 'main', goneText: null, timeoutMs: 5000 });
      for (const [what, script] of [
        ['check', (p) => checkScript([], [], { baseURL: 'http://localhost:3000', ready: readyAt(p) })],
        ['map', (p) => visitScript({ mark: MARK, base: 'http://localhost:3000', ready: readyAt(p), given: [], scan: [], follow: true, max: 1, budget: 60000, markers: [], attrs: [] })],
      ]) {
        const went = async (p) => { const to = []; await vm.runInNewContext(`(${script(p)})`, {})({ ...moved, on: undefined, off: undefined, goto: async (u) => { to.push(u); return { status: () => 200 }; } }); return to; };
        expect(`${what}: a hash route loads from a blank page, a path as it is`, [(await went('/#/home')).slice(0, 2), (await went('/'))[0]], [['about:blank', 'http://localhost:3000/#/home'], 'http://localhost:3000/']);
      }
      const allowRun = path.join(tmp, 'run-404-allowed');
      fs.mkdirSync(allowRun);
      fakePw({ team: 4 }, 404, allowRun);
      const al = check(allowRun, { ...opts, app: { ...app, ready: { ...app.ready, allowStatus: [404] } } });
      expect('check: a ready page that answers a status in ready.allowStatus is checked', al.find((l) => l.startsWith('ok pageTitle')), 'ok pageTitle: Team Expenses');
    }

    // The run adds helpers to lib/ and a snippet, as step 1's builder does.
    write(path.join(run, 'lib', 'rowCount.js'), "// rowCount(page): the team rows. Touches: any page.\nconst rowCount = async (page) => page.count('team');\n");
    write(path.join(run, 'lib', 'teamRows.js'), "// teamRows(page): the team rows. Touches: src/team.js.\nconst teamRows = async (page) => page.count('team');\n");
    write(path.join(run, 'lib', 'fillAda.js'), "// fillAda(page): types Ada's email. Touches: any form.\nconst fillAda = async (page) => page.fill('ada@example.com');\n");
    write(path.join(run, 'lib', 'fakeTeam.js'), "// fakeTeam(page): answers the team request with no rows. Touches: any page.\nconst fakeTeam = async (page) => page.route('**/team', (route) => route.fulfill({ status: 200, body: '[]' }));\n");
    write(path.join(run, 'c1-helpers.snippet'), "  const toCents = (t) => Number(t.replace(/[$,.]/g, ''));\n  const log = [];\n");
    write(path.join(run, 'case-1.js'), 'async page => {\n// ---- lib/rowCount.js\n// ---- part: c1-helpers.snippet\n}\n');
    write(path.join(run, 'case-2.js'), 'async page => {\n// ---- lib/rowCount.js\n}\n');
    const cl = candidates(run, { base, sha, cwd: repo, ids: ['owner'] });
    expect('candidates: a new generic helper may be kept, with its uses', cl.find((l) => l.startsWith('lib/rowCount.js')), /^lib\/rowCount\.js: may be kept; used in 2 scripts\. rowCount\(page\)/);
    expect('candidates: one on a changed file may not', cl.find((l) => l.startsWith('lib/teamRows.js')), 'lib/teamRows.js: not kept: touches src/team.js, which this branch changes');
    expect('candidates: one with test data may not', cl.find((l) => l.startsWith('lib/fillAda.js')), /^lib\/fillAda\.js: not kept: it holds an email address/);
    expect('candidates: one that answers a request itself may not', cl.find((l) => l.startsWith('lib/fakeTeam.js')), /^lib\/fakeTeam\.js: not kept: it answers a request itself \(route\.fulfill\)/);
    expect('candidates: kept ones are not listed', cl.some((l) => l.startsWith('lib/pageTitle.js')), false);
    expect('candidates: a snippet with its uses and names', cl.find((l) => l.startsWith('c1-helpers.snippet')), 'c1-helpers.snippet: pasted in 1 script; declares toCents, log');
    expect('candidates: the start check failures', cl.find((l) => l.startsWith('kept helpers that failed')), /homeCount, homeLine, slow/);

    // The keeper writes its picks to keep/.
    const cand = (name, decl, check, touches = 'any page', extra = '', dir = path.join(run, 'keep')) => write(path.join(dir, `${name}.js`), [
      `// ${name}(page): ${name} for the test.${extra} Touches: ${touches}.`, ...decl, ...check.map((l) => `// check: ${l}`)].join('\n') + '\n');
    cand('rowCount', ["const rowCount = async (page) => page.count('team');"], ['const n = await rowCount(page);', "if (n == null) throw new Error('no rows');", 'return `${n} rows`;']);
    cand('toCents', ["const toCents = (t) => Number(String(t).replace(/[$,.]/g, ''));"], ["if (toCents('$1,234.50') !== 123450) throw new Error('wrong cents');", "return 'ok';"]);
    cand('teamRows', ["const teamRows = async (page) => page.count('team');"], ['return await teamRows(page);'], 'src/team.js');
    cand('fillAda', ["const fillAda = async (page) => page.fill('ada@example.com');"], ["return 'x';"]);
    cand('pageTitle', ['const pageTitle = async (page) => 1;'], ['return 1;']);
    cand('homeCountV2', ["const homeCountV2 = async (page) => page.count('team');"], ['const n = await homeCountV2(page);', "if (n == null) throw new Error('none');", 'return `${n}`;'], 'any list', ' Replaces homeCount: the home list moved.');
    cand('badCheck', ["const badCheck = async (page) => page.count('nothing');"], ['const n = await badCheck(page);', "if (n == null) throw new Error('nothing there');", 'return n;']);
    cand('usesRow', ['const usesRow = async (page) => 2 * await rowCount(page);'], ['return await usesRow(page);']);
    cand('fakeAnswer', ["const fakeAnswer = async (page) => page.route('**/team', (route) => route.fulfill({ status: 200, body: '[]' }));"], ["await fakeAnswer(page);", "return 'faked';"]);
    const kl = keep(run, { ...opts, base, sha });
    const has = (re) => kl.some((l) => re.test(l));
    expect('keep: a generic helper whose check passes is added', has(/^rowCount added: /), true);
    expect('keep: a pure helper from a snippet is added', has(/^toCents added: /), true);
    expect('keep: one that calls another added one is added', has(/^usesRow added: /), true);
    expect('keep: one on a changed file is held back', has(/^teamRows held back: touches src\/team\.js, which this branch changes$/), true);
    expect('keep: one with test data is held back', has(/^fillAda held back: it holds an email address/), true);
    expect('keep: one that answers a request itself is held back', has(/^fakeAnswer held back: it answers a request itself \(route\.fulfill\)/), true);
    expect('keep: a name the library has is held back', has(/^pageTitle held back: the library already has pageTitle/), true);
    expect('keep: one whose check fails is held back', has(/^badCheck held back: its check failed: nothing there$/), true);
    expect('keep: a replacement is added and the one it replaces dropped', [has(/^homeCountV2 added: /), has(/^homeCount dropped: replaced by homeCountV2$/)], [true, true]);
    expect('keep: a failed helper that calls a dropped one is dropped', has(/^homeLine dropped: /), true);
    expect('keep: a failed one with no fix is dropped', has(/^slow dropped: it failed this run's check$/), true);
    expect('keep: a broken file is dropped', has(/^broken dropped: /), true);
    expect('keep: the library now', libLines(), ['homeCountV2.js', 'pageTitle.js', 'rowCount.js', 'teamCount.js', 'toCents.js', 'usesRow.js']);
    expect('keep: the dropped ones are moved aside, not deleted', fs.readdirSync(path.join(path.dirname(library), 'page-dropped')).sort(), [`alerts-${sha}.js`, `broken-${sha}.js`, `homeCount-${sha}.js`, `homeLine-${sha}.js`, `slow-${sha}.js`]);
    expect('keep: an added helper is stamped with the sha', fs.readFileSync(path.join(library, 'rowCount.js'), 'utf8').split('\n')[0], `// rowCount(page): rowCount for the test. Touches: any page. Checked on ${sha} (${today()}).`);
    expect('keep: an added helper carries its check', parseKept(fs.readFileSync(path.join(library, 'rowCount.js'), 'utf8'), 'rowCount.js').problems, []);
    expect('keep: a kept helper that passed gets the new stamp', fs.readFileSync(path.join(library, 'pageTitle.js'), 'utf8').split('\n')[0], `// pageTitle(page): pageTitle for the test. Touches: any page. Checked on ${sha} (${today()}).`);
    expect('keep: the last line is for the record', kl[kl.length - 1], /^Page helpers: 2 of 7 kept helpers passed the start check \(off this run: alerts, broken, homeCount, homeLine, slow\)\. Added: rowCount, homeCountV2, toCents, usesRow\. Dropped: .*homeCount.*\. Held back: .*teamRows.*\. The library holds 6 helpers in \d+ lines\.$/);
    expect('keep: no lock is left', fs.existsSync(path.join(library, '.lock')), false);

    // The library's lock: held by its owner for as long as that runs, taken at once when it is gone, and
    // anything else in its place waited for to the deadline, named, and left there.
    {
      const lib = path.join(tmp, 'locked');
      const lock = path.join(lib, '.lock');
      const gone = spawnSync('true').pid;
      const aged = (ms) => { const t = new Date(Date.now() - ms); fs.utimesSync(lock, t, t); };
      const owned = (o, ms) => { fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'owner'), o); aged(ms); };
      const owner = (pid, host = os.hostname()) => JSON.stringify({ pid, host, token: 'theirs' });
      const take = (...waits) => {
        const t0 = Date.now();
        const cpu = process.cpuUsage();
        let said = '';
        try { said = withLock(lib, () => 'took it', ...(waits.length ? waits : [600])); } catch (e) { said = e.message; }
        const spent = process.cpuUsage(cpu);
        return { said, ms: Date.now() - t0, quick: Date.now() - t0 < 5000 && (spent.user + spent.system) / 1000 < 400 };
      };
      fs.mkdirSync(lib);
      for (const [name, put, want] of [
        ['a live run\'s, 5 minutes old', () => owned(owner(process.pid), 300000), new RegExp(`is locked by another run \\(pid ${process.pid} on ${os.hostname()}, since \\d\\d:\\d\\d:\\d\\d; waited 1 s\\); wait a minute and run keep again\\. If pid ${process.pid} is not a keep or a warm-up, remove .*\\.lock$`)],
        ['another machine\'s, 5 minutes old', () => owned(owner(gone, 'other-host.example'), 300000), /is locked by another run \(pid \d+ on other-host\.example, since .*cannot see whether that run still works\. Wait a minute and run keep again; if it is over, remove .*\.lock, which is otherwise taken over at \d\d:\d\d:\d\d$/],
        ['a run\'s that is gone, new', () => owned(owner(gone), 0), /^took it$/],
        ['one over 30 minutes old', () => owned(owner(process.pid), 31 * 60000), /^took it$/],
        ['one with half an owner file, 2 minutes old', () => owned('{"pi', 120000), /^took it$/],
        ['an empty one, new', () => fs.mkdirSync(lock), /locked by another run, which has not named itself \(.*\.lock, since .*\); wait a minute and run keep again$/],
        ['an empty one, 2 minutes old', () => { fs.mkdirSync(lock); aged(120000); }, /^took it$/],
        ['a file, old', () => { fs.writeFileSync(lock, 'x'); aged(120000); }, /\.lock cannot be removed \(ENOTDIR\)/],
        ['a folder with a file of someone\'s, old', () => { fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'mine.txt'), 'mine'); aged(120000); }, /\.lock cannot be removed \(ENOTEMPTY\)/],
        ['a link to nowhere', () => fs.symlinkSync(path.join(tmp, 'nowhere'), lock), /\.lock cannot be removed \(ENOENT\)/],
      ]) {
        put();
        const r = take();
        expect(`lock: ${name}`, [want.test(r.said) || r.said, r.quick, !!fs.lstatSync(lock, { throwIfNoEntry: false }), fs.existsSync(`${lock}.break`)], [true, true, !want.test('took it'), false]);
        // Not rmSync alone: Node 23.0 to 24.13.0 and 25.0 to 25.3 leave a link to nowhere in place (nodejs/node#61020).
        try { fs.unlinkSync(lock); } catch { fs.rmSync(lock, { recursive: true, force: true }); }
      }
      owned(owner(process.pid), 0);
      const named = take(1500, 300).ms;
      fs.rmSync(lock, { recursive: true });
      fs.mkdirSync(lock);
      const nameless = take(1500, 300).ms;
      fs.rmSync(lock, { recursive: true });
      expect('lock: a run that names itself is waited for longer than anything else in its place', [named >= 1500, nameless < 1200], [true, true]);
      withLock(lib, () => {
        expect('lock: it names this process while it is held', JSON.parse(fs.readFileSync(path.join(lock, 'owner'), 'utf8')).pid, process.pid);
        fs.writeFileSync(path.join(lock, 'owner'), owner(process.pid));
      });
      expect('lock: a lock that is another run\'s by now is not released', fs.existsSync(lock), true);
      const waiting = spawn(process.execPath, [fileURLToPath(import.meta.url), 'keep', run, '--library', lib, '--base', base, '--sha', sha], { cwd: repo, stdio: 'ignore' });
      const ended = new Promise((done) => waiting.on('exit', (code, signal) => done(signal || code)));
      await new Promise((done) => setTimeout(done, 1500));
      waiting.kill('SIGTERM');
      const how = await Promise.race([ended, new Promise((done) => { setTimeout(() => done('still running'), 5000).unref(); })]);
      waiting.kill('SIGKILL');
      expect('lock: SIGTERM ends a keep that waits for it', how, 'SIGTERM');
      if (!(process.getuid && process.getuid() === 0)) {
        fs.chmodSync(lib, 0o555);
        fs.utimesSync(path.join(lock, 'owner'), new Date(), new Date());
        fs.writeFileSync(path.join(lock, 'owner'), owner(gone));
        expect('lock: a stale one in a read-only library', take().said, /\.lock cannot be removed \(EACCES\)/);
        fs.chmodSync(lib, 0o755);
        fs.rmSync(lock, { recursive: true });
        fs.chmodSync(lib, 0o555);
        expect('lock: a read-only library with none', take().said, /^the kept library .* cannot be locked \(EACCES\): nothing was changed in it$/);
        fs.chmodSync(lib, 0o755);
      }
    }

    // A helper that failed on a file the branch changes stays; the caps hold.
    const run2 = path.join(tmp, 'run2');
    fs.mkdirSync(run2);
    write(path.join(run2, 'pw'), fs.readFileSync(path.join(run, 'pw'), 'utf8').replace(JSON.stringify(path.join(run, 'pw.calls')), JSON.stringify(path.join(run2, 'pw.calls'))).replace('{"team":4}', '{"home":1}'));
    fs.chmodSync(path.join(run2, 'pw'), 0o755);
    check(run2, opts);
    expect('run 2: teamCount fails its check', readKept(run2).get('teamCount').outcome, 'FAIL');
    for (let i = 1; i <= 12; i++) cand(`extra${i}`, [`const extra${i} = async (page) => ${i};`], [`return await extra${i}(page);`], 'any page', '', path.join(run2, 'keep'));
    const k2 = keep(run2, { ...opts, base, sha });
    expect('run 2: a helper that failed on a changed file is kept', k2.some((l) => /^teamCount kept: it failed this run's check on src\/team\.js, which this branch changes/.test(l)), true);
    expect('run 2: at most 10 are added a run', k2.filter((l) => / added: /.test(l)).length, 10);
    expect('run 2: the others are held back for the cap', k2.filter((l) => /held back: 10 helpers were added this run/.test(l)).length, 2);
    expect('run 2: teamCount is still in the library', fs.existsSync(path.join(library, 'teamCount.js')), true);

    // A check that cannot sign in: nothing is copied, and keep drops nothing for it.
    const run3 = path.join(tmp, 'run3');
    fs.mkdirSync(run3);
    write(path.join(run3, 'pw'), fs.readFileSync(path.join(run2, 'pw'), 'utf8'));
    fs.chmodSync(path.join(run3, 'pw'), 0o755);
    const c3 = check(run3, { ...opts, login: () => 'the sign-in as owner failed (exit 2)' });
    expect('run 3: a failed sign-in leaves every helper not checked', c3.filter((l) => l.startsWith('not checked ')).length, c3.length - 1);
    expect('run 3: and nothing in lib/', fs.readdirSync(path.join(run3, 'lib')).filter((f) => f.endsWith('.js')), []);
    write(path.join(run3, 'keep', 'huge.js'), ['// huge(page): a long one. Touches: any page.', 'const huge = async (page) => {', ...Array.from({ length: 700 }, (_, i) => `  const v${i} = ${i};`), '  return 1;', '};', '// check: return await huge(page);'].join('\n') + '\n');
    const before = libLines();
    const k3 = keep(run3, { ...opts, base, sha, login: () => null });
    expect('run 3: keep drops nothing that was not checked', libLines().filter((f) => !f.startsWith('huge')), before);
    expect('run 3: a helper that would pass 600 lines is held back', k3.some((l) => /^huge held back: the library would pass 600 lines$/.test(l)), true);

    // A helper another run changed between this run's check and its keep is left as it is.
    kept('gone', ["const gone = async (page) => page.count('gone');"], ["const n = await gone(page);", "if (n == null) throw new Error('gone');", 'return n;']);
    const run4 = path.join(tmp, 'run4');
    fs.mkdirSync(run4);
    write(path.join(run4, 'pw'), fs.readFileSync(path.join(run2, 'pw'), 'utf8').replace(JSON.stringify(path.join(run2, 'pw.calls')), JSON.stringify(path.join(run4, 'pw.calls'))));
    fs.chmodSync(path.join(run4, 'pw'), 0o755);
    check(run4, opts);
    expect('run 4: gone fails its check', readKept(run4).get('gone').outcome, 'FAIL');
    fs.writeFileSync(path.join(library, 'gone.js'), fs.readFileSync(path.join(library, 'gone.js'), 'utf8').replace('gone for the test', 'gone, fixed by another run'));
    const k4 = keep(run4, { ...opts, base, sha });
    expect('run 4: a helper another run changed is left as it is', k4.some((l) => /^gone left as it is: another run changed it/.test(l)) && fs.existsSync(path.join(library, 'gone.js')), true);

    // A browser that answers no check at all: every helper is not checked, none is off for its own fault.
    const run5 = path.join(tmp, 'run5');
    write(path.join(run5, 'pw'), '#!/bin/sh\nexit 0\n');
    fs.chmodSync(path.join(run5, 'pw'), 0o755);
    const c5 = check(run5, opts);
    expect('run 5: a browser that never answers leaves every helper not checked', c5.slice(0, -1).every((l) => l.startsWith('not checked ') || l.startsWith('OFF broken')), true);

    // keep names a lib/ helper the rules hold back even when the keeper did not offer it.
    const run6 = path.join(tmp, 'run6');
    fs.mkdirSync(path.join(run6, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(run6, 'lib', '.kept'), '');
    write(path.join(run6, 'lib', 'readTeam.js'), "// readTeam(page): the team rows. Touches: src/team.js.\nconst readTeam = async (page) => page.count('team');\n");
    write(path.join(run6, 'lib', 'anyRows.js'), "// anyRows(page): any rows. Touches: any table.\nconst anyRows = async (page) => page.count('rows');\n");
    const k6 = keep(run6, { ...opts, base, sha });
    expect('run 6: a lib/ helper on a changed file the keeper did not offer is held back', k6.includes('readTeam held back: touches src/team.js, which this branch changes (lib/readTeam.js, not offered)'), true);
    expect('run 6: a generic one the keeper did not pick is not', k6.some((l) => /^anyRows /.test(l)), false);
    expect('run 6: the summary counts it', k6[k6.length - 1], /Held back: readTeam\. /);

    // A name that differs from a library helper's only by letter case is one file with it on many disks, and a
    // second drop at one sha keeps the first.
    const run7 = path.join(tmp, 'run7');
    write(path.join(run7, 'pw'), fs.readFileSync(path.join(run4, 'pw'), 'utf8').replace(JSON.stringify(path.join(run4, 'pw.calls')), JSON.stringify(path.join(run7, 'pw.calls'))));
    fs.chmodSync(path.join(run7, 'pw'), 0o755);
    fs.mkdirSync(path.join(run7, 'lib'));
    fs.writeFileSync(path.join(run7, 'lib', '.kept'), '');
    cand('rowcount', ['const rowcount = async (page) => 7;'], ['return await rowcount(page);'], 'any page', '', path.join(run7, 'keep'));
    cand('tocents', ['const tocents = async (page) => 7;'], ['return await tocents(page);'], 'any page', ' Replaces toCents: a new way.', path.join(run7, 'keep'));
    const lib7 = path.join(run7, 'helpers', 'page');
    const droppedDir = path.join(run7, 'helpers', 'page-dropped');
    for (const n of ['rowCount', 'toCents']) write(path.join(lib7, `${n}.js`), `// ${n}(page): ${n} for the test. Touches: any page. Checked on abc1234 (2026-11-01).\nconst ${n} = async (page) => 1;\n// check: return await ${n}(page);\n`);
    const rowBefore = fs.readFileSync(path.join(lib7, 'rowCount.js'), 'utf8');
    write(path.join(droppedDir, `toCents-${sha}.js`), 'an earlier drop\n');
    const k7 = keep(run7, { ...opts, library: lib7, base, sha });
    expect('run 7: a name that differs only by letter case is held back', [k7.some((l) => /^rowcount held back: the library already has rowCount, the same name but for its letter case/.test(l)), fs.readFileSync(path.join(lib7, 'rowCount.js'), 'utf8') === rowBefore], [true, true]);
    expect('run 7: unless it replaces that one', [k7.some((l) => /^tocents added: /.test(l)), fs.readdirSync(lib7).filter((f) => /^tocents\.js$/i.test(f))], [true, ['tocents.js']]);
    expect('run 7: the summary names the one that went', k7[k7.length - 1], / Dropped: toCents\. /);
    expect('run 7: a second drop at one sha keeps the first', [fs.readFileSync(path.join(droppedDir, `toCents-${sha}.js`), 'utf8'), fs.existsSync(path.join(droppedDir, `toCents-${sha}-2.js`))], ['an earlier drop\n', true]);

    // ---------- the warm-up ----------
    expect('routes: plain paths open', ['/', '/team', '/settings/profile'].map((r) => routeOk(r)), [true, true, true]);
    expect('routes: sign-out, API, ids, params and files do not', ['/logout', '/sign-out', '/api/me', '/items/123', '/x/5f1d7c2e9b3a', '/a/:id', '/[slug]', '/style.css', '/team?x=1', 'team'].map((r) => routeOk(r)), [false, false, false, false, false, false, false, false, false, false]);
    expect('routes: written with a leading slash and no trailing one', [normRoute('team/'), normRoute('/'), normRoute('//a//b/')], ['/team', '/', '/a/b']);

    const wrepo = path.join(tmp, 'wrepo');
    write(path.join(wrepo, 'src/Account.jsx'), '<a href="/profile">Your account</a>\n<a href="/settings/password">Password</a>\n');
    write(path.join(wrepo, 'package.json'), JSON.stringify({ name: 'x', dependencies: { 'react-toastify': '9.0.0' } }));
    write(path.join(wrepo, 'playwright.config.js'), "export default { use: { testIdAttribute: 'data-cy' } };\n");
    write(path.join(wrepo, 'src/app.js'), "const routes = { 'GET /team': 1, 'GET /review': 2, 'GET /logout': 3, 'GET /api/me': 4, 'GET /records/12345': 5 };\n");
    write(path.join(wrepo, 'app/(shop)/settings/page.tsx'), 'export default 1;\n');
    write(path.join(wrepo, 'tests/routes.js'), "const r = { path: '/from-a-test' };\n");
    // The app's own labels, and seed data two users share, which the map never quotes.
    write(path.join(wrepo, 'src/labels.js'), "export const labels = ['Home', 'Settings', 'Your settings', 'Team', 'Review', 'Main', 'Projects', 'Supernova'];\n");
    // Seed names that also sit in a test beside the code, a snapshot and a README: none of them is code.
    write(path.join(wrepo, 'src/Board.test.tsx'), "expect(screen.getByText('Acme Board')).toBeVisible();\n");
    write(path.join(wrepo, 'src/__snapshots__/Board.snap'), 'exports[`board`] = `<h1>Zed Works</h1>`;\n');
    write(path.join(wrepo, 'README.md'), '# Demo\nSign in as Ops Lead.\n');
    write(path.join(wrepo, 'db/seeds.js'), "export const team = { name: \"Taylor Example's team\" };\n");
    sh(tmp, 'init', '-q', '-b', 'main', wrepo);
    sh(wrepo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '.');
    sh(wrepo, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'app');
    const wsha = sh(wrepo, 'rev-parse', '--short', 'HEAD');
    expect('scan: the file router and the routes in code, none from tests, none that sign out', scanRoutes(wrepo).sort(), ['/review', '/settings', '/team']);
    expect('scan: the UI library from package.json', uiLibraries(wrepo), ['react-toastify']);
    // A route file whose name git would quote (a non-ASCII letter) is read by its real name.
    const qrepo = path.join(tmp, 'quoted-repo');
    write(path.join(qrepo, 'app/café/page.tsx'), 'export default function P() { return null; }\n');
    write(path.join(qrepo, 'app/naïve/page.tsx'), 'export default function P() { return null; }\n');
    sh(tmp, 'init', '-q', '-b', 'main', qrepo);
    sh(qrepo, '-c', 'core.quotePath=true', 'add', '.');
    expect('scan: a route file with a non-ASCII name is found', scanRoutes(qrepo).sort(), ['/café', '/naïve']);
    expect("scan: the test id attribute from the repo's Playwright config", testIdFromRepo(wrepo), 'data-cy');

    // The starter set of the test: helpers a stand-in page can answer.
    const starters = path.join(tmp, 'starters');
    const st = (name, decl, check, extra = '') => write(path.join(starters, `${name}.js`), [`// ${name}(page): ${name} for the test.${extra} Touches: any page. Not checked yet.`, ...decl, ...check.map((c) => `// check: ${c}`)].join('\n') + '\n');
    st('pageTitle', ['const pageTitle = async (page) => await page.title();'], ['return await pageTitle(page);']);
    st('watchNotices', [`const watchNotices = async (page, sel = ${NOTICE_DEFAULT}) => sel;`], ['return await watchNotices(page);']);
    st('byTestId', [`const byTestId = (page, id, attr = ${TESTID_DEFAULT}) => attr;`], [`const attr = ${TESTID_DEFAULT};`, 'return byTestId(page, 1) === attr ? attr : null;']);
    st('needsTable', ["const needsTable = async (page) => page.count('table');"], ["if (await needsTable(page) == null) throw new Error('no table on the ready page');", "return 'a table';"]);
    st('usesNeeds', ['const usesNeeds = async (page) => 2 * await needsTable(page);'], ["return 'x';"]);
    write(path.join(starters, 'pageTitle.js'), `// Generated from shared/starter-helpers/pageTitle.js by tools/sync.mjs. Edit the source, not this copy.\n${fs.readFileSync(path.join(starters, 'pageTitle.js'), 'utf8')}`);

    // A stand-in browser for the warm-up: each user sees its own site, and every page it opens is logged.
    const wwork = path.join(tmp, 'wwork');
    fs.mkdirSync(wwork);
    const looks = (heading, title, links = [], more = {}) => ({ heading, title, links, ...more });
    const navLink = (p, label, kind = 'nav', where = 'nav "Main"') => ({ path: p, query: false, label, kind, where });
    const site = {
      'member@test': {
        '/': { status: 200, look: looks('Home', 'Home | Demo', [navLink('/', 'Home'), navLink('/settings', 'Settings', 'side bar', 'the side bar'), navLink('/records/12345', 'A record'), navLink('/profile', 'Ada Member', 'header', 'header "ada@example.test"')], { tables: 1, markers: [], ids: { 'data-cy': 4 } }) },
        '/team': { status: 403, look: looks('Admins only', 'Admins only | Demo') },
        '/review': { status: 200, final: '/', look: looks('Home', 'Home | Demo') },
        '/settings': { status: 200, look: looks('Your settings', 'Settings | Demo', [], { forms: 1 }) },
        '/profile': { status: 200, look: looks('Ada Member', 'Ada Member | Demo', [], { forms: 1 }) },
      },
      // A second member: the same screens, with her own name on her profile.
      'other@test': {
        '/': { status: 200, look: looks('Home', 'Home | Demo', [navLink('/', 'Home'), navLink('/settings', 'Settings', 'side bar', 'the side bar'), navLink('/profile', 'Bo Other', 'header', 'header "bo@example.test"')], { tables: 1 }) },
        '/settings': { status: 200, look: looks('Your settings', 'Settings | Demo', [], { forms: 1 }) },
        '/profile': { status: 200, look: looks('Bo Other', 'Bo Other | Demo', [], { forms: 1 }) },
      },
      'admin@test': {
        '/': { status: 200, look: looks('Home', 'Home | Demo', [navLink('/', 'Home'), navLink('/team', 'Team (3)'), navLink('/review', 'Review')], { tables: 1, markers: ['react-toastify'] }) },
        '/team': { status: 200, look: looks('Team of 3', 'Team | Demo', [], { tables: 1 }) },
        '/review': { status: 200, look: looks('Review', 'Review | Demo') },
        '/settings': { status: 200, look: looks('Admin settings', 'Settings | Demo', [], { forms: 1 }) },
      },
    };
    write(path.join(wwork, 'pw'), `#!/usr/bin/env node
const fs = require('fs'); const vm = require('vm'); const path = require('path');
const dir = ${JSON.stringify(wwork)};
const a = process.argv.slice(2);
fs.appendFileSync(path.join(dir, 'pw.calls'), a.join(' ') + '\\n');
const s = (a.find((x) => x.startsWith('-s=')) || '-s=none').slice(3);
const userFile = path.join(dir, 'pw.user.' + s);
const li = a.indexOf('state-load');
if (li >= 0) { fs.writeFileSync(userFile, JSON.parse(fs.readFileSync(a[li + 1], 'utf8')).user); process.exit(0); }
const i = a.indexOf('--filename');
if (i < 0) process.exit(0);
const user = fs.existsSync(userFile) ? fs.readFileSync(userFile, 'utf8') : 'nobody';
const site = ${JSON.stringify(site)}[user] || {};
const base = 'http://localhost:3000';
let url = base + '/';
const pathOf = (u) => u.replace(base, '') || '/';
const blank = { path: '/', title: '', heading: null, tables: 0, forms: 0, tabs: 0, signIn: false, markers: [], ids: {}, links: [] };
const page = {
  url: () => url,
  goto: async (u) => {
    const p = pathOf(u);
    fs.appendFileSync(path.join(dir, 'gotos'), user + ' ' + p + '\\n');
    const x = site[p] || { status: 404, look: { heading: 'Page not found' } };
    url = base + (x.final || p);
    return { status: () => x.status, headers: () => ({ 'content-type': 'text/html' }) };
  },
  title: async () => 'Home | Demo',
  count: async (what) => (what === 'table' ? null : 2),
  waitForLoadState: async () => {}, waitForFunction: async () => {},
  waitForTimeout: () => new Promise((r) => setTimeout(r, 5)),
  locator: () => ({ first: () => ({ waitFor: async () => {} }) }),
  evaluate: async () => { const p = pathOf(url); return { ...blank, ...((site[p] || { look: { heading: 'Page not found' } }).look), path: p }; },
};
const fn = vm.runInNewContext('(' + fs.readFileSync(path.join(dir, a[i + 1]), 'utf8') + ')', {});
fn(page).then((v) => { console.log('### Result'); console.log(JSON.stringify(v)); });
`);
    fs.chmodSync(path.join(wwork, 'pw'), 0o755);
    const winfo = {
      baseURL: 'http://localhost:3000', def: 'member@test', ids: ['member@test', 'admin@test', 'viewer@test'],
      list: [{ id: 'member@test', role: 'member' }, { id: 'other@test', role: 'member' }, { id: 'admin@test', role: 'admin' }, { id: 'viewer@test', role: 'viewer' }],
      readyOf: () => ({ path: '/', waitFor: 'text=Home', timeoutMs: 5000 }),
    };
    expect('warm-up: one user of each role, the default first', visitUsers(winfo).map((u) => `${u.role}:${u.id}`), ['member:member@test', 'admin:admin@test', 'viewer:viewer@test']);
    expect('warm-up: a second user of the default role, when the config lists one', [peerOf(winfo), peerOf({ ...winfo, list: winfo.list.filter((u) => u.id !== 'other@test') })], [{ id: 'other@test', role: 'member', peer: true }, null]);
    const states = [];
    const wlogin = (user, stateFile) => { states.push(stateFile); if (user === 'viewer@test') return 'the sign-in as viewer@test failed (exit 2)'; fs.writeFileSync(stateFile, JSON.stringify({ user })); return null; };
    const whome = path.join(tmp, 'whome');
    const wlib = path.join(whome, 'helpers', 'page');
    const wnotes = path.join(whome, 'notes.md');
    write(wnotes, '## Known failures\n\n## App quirks\n- A quirk.\n\n## Screens\n- `/team` Team: an old line.\n- `/old` Old: a line a person wrote.\n\n## Words\n- Use: team.\n');
    const wopts = { cwd: wrepo, root: wrepo, library: wlib, notes: wnotes, routes: ['reports', '/logout'], work: wwork, starters, info: winfo, login: wlogin };
    fs.chmodSync(wnotes, 0o600);
    write(path.join(wwork, '.auth', 'other.json'), 'a state of another run\n');
    const notesBefore = fs.readFileSync(wnotes, 'utf8');
    const dry = warmup({ ...wopts, dryRun: true });
    expect('warm-up: a dry run on an empty library says it runs by itself', dry[0], `warm-up: runs by itself: ${wlib} holds no helper yet`);
    expect('warm-up: and writes nothing', [fs.existsSync(wlib), fs.readFileSync(wnotes, 'utf8') === notesBefore, fs.existsSync(path.join(wwork, 'pw.calls'))], [false, true, false]);
    expect('warm-up: the dry run reads the Screens heading', dry[1], `screens: ${wnotes} maps 2 screens`);
    const w1 = warmup(wopts);
    const wl = (re) => w1.find((l) => re.test(l));
    expect('warm-up: each role signs in and opens its pages', [wl(/^signed in as member /), wl(/^signed in as admin /)], ['signed in as member (member@test): 6 pages opened, 3 reached', 'signed in as admin (admin@test): 5 pages opened, 4 reached']);
    expect('warm-up: the second member opens only the screens the first reached', [wl(/^signed in as a second member/), fs.readFileSync(path.join(wwork, 'gotos'), 'utf8').split('\n').filter((x) => x.startsWith('other@test ')).sort()], ['signed in as a second member (other@test), to keep only the labels two users share: 3 pages opened', ['other@test /', 'other@test /profile', 'other@test /settings']]);
    expect('warm-up: a role whose sign-in fails is named, and the rest goes on', w1[w1.length - 1], /viewer: the sign-in as viewer@test failed/);
    const gotos = fs.readFileSync(path.join(wwork, 'gotos'), 'utf8');
    expect('warm-up: never opens a sign-out, an API or a record route', /\/logout|\/api\/|\/records\//.test(gotos), false);
    expect('warm-up: opens the given routes and the repo routes', ['/reports', '/settings', '/team', '/review'].every((r) => gotos.includes(`member@test ${r}\n`)), true);
    expect('warm-up: the notices fit from package.json', wl(/^notices: /), 'notices: role alert and role status, and react-toastify (in package.json)');
    expect("warm-up: the test id attribute from the repo's Playwright config", wl(/^test ids: /), "test ids: data-cy (the repo's Playwright config)");
    expect('warm-up: a fitted helper says what it was fitted to', wl(/^ok watchNotices: /), 'ok watchNotices: [role=alert], [role=status], .Toastify__toast');
    expect('warm-up: byTestId fitted in its body and its check', wl(/^ok byTestId: /), 'ok byTestId: data-cy');
    expect('warm-up: a starter whose check fails is left out with one line', wl(/needsTable/), 'left out needsTable: no table on the ready page');
    expect('warm-up: one that needs a left-out starter is left out too', wl(/usesNeeds/), 'left out usesNeeds: it needs needsTable, which is left out');
    expect('warm-up: the passing ones are in the library, stamped', fs.readdirSync(wlib).sort(), ['byTestId.js', 'pageTitle.js', 'watchNotices.js']);
    expect('warm-up: a kept starter is a sound kept file with the sha', [parseKept(fs.readFileSync(path.join(wlib, 'watchNotices.js'), 'utf8'), 'watchNotices.js').problems, fs.readFileSync(path.join(wlib, 'watchNotices.js'), 'utf8').split('\n')[0]], [[], `// watchNotices(page): watchNotices for the test. Fitted at setup to react-toastify (in package.json). Touches: any page. Checked on ${wsha} (${today()}).`]);
    expect("warm-up: the sync tool's line is not copied", fs.readFileSync(path.join(wlib, 'pageTitle.js'), 'utf8').startsWith('// pageTitle(page)'), true);
    const notesAfter = fs.readFileSync(wnotes, 'utf8');
    const screens = notesAfter.split('\n').filter((x) => x.startsWith('- `'));
    expect('warm-up: the start page, with the nav label and the heading', screens[0], '- `/` Home: member, admin. Start page after sign-in for member, admin. Nav: "Home" in nav "Main". Ready: heading "Home", a table.');
    expect('warm-up: a screen one user alone reaches keeps no text, and says why the other role does not', screens.find((x) => x.startsWith('- `/team`')), '- `/team`: admin (member gets 403). Nav: a link in the nav. Ready: a table.');
    expect('warm-up: a redirect is not a reach', screens.find((x) => x.startsWith('- `/review`')), '- `/review`: admin (member is sent to /). Nav: a link in the nav. Ready: no heading or title of its own; wait for its main content.');
    expect('warm-up: headings that differ by user give way to the title; a label two members share stays', screens.find((x) => x.startsWith('- `/settings`')), '- `/settings` Settings: member, admin. Nav: "Settings" in the side bar (for member). Ready: title "Settings", a form.');
    expect("warm-up: a profile keeps neither member's name nor the header's email", screens.find((x) => x.startsWith('- `/profile`')), '- `/profile`: member. Nav: a link in the header. Ready: a form.');
    expect('warm-up: a route no role reached is not on the map', screens.some((x) => x.startsWith('- `/reports`')), false);
    expect("warm-up: a person's line for another route stays, the old line of a mapped route goes", [screens.includes('- `/old` Old: a line a person wrote.'), notesAfter.includes('an old line')], [true, false]);
    expect('warm-up: the other headings stay, in their order', notesAfter.split('\n').filter((x) => x.startsWith('## ')), ['## Known failures', '## App quirks', '## Screens', '## Words']);
    expect('warm-up: the old notes are copied first', fs.readdirSync(whome).filter((f) => /^notes\.md\.\d{8}-\d{6}\.bak$/.test(f)).length, 1);
    expect('warm-up: no sign-in state of its own is left, and another run\'s stays', [states.length > 2, states.filter((f) => fs.existsSync(path.dirname(f))), fs.readdirSync(path.join(wwork, '.auth'))], [true, [], ['other.json']]);
    expect('warm-up: a private notes file stays private', (fs.statSync(wnotes).mode & 0o777).toString(8), '600');
    expect('warm-up: the last line is for the summary', w1[w1.length - 1], /^Warm-up: 3 of 5 starter helpers kept \(left out: needsTable, usesNeeds\); 5 screens mapped for member, admin; viewer: /);

    // --work names a new folder, made only when the warm-up runs.
    const cli = (...args) => { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'warmup', '--library', wlib, '--notes', wnotes, ...args], { cwd: wrepo, encoding: 'utf8' }); return [r.status, r.stdout]; };
    const inWork = () => fs.readdirSync(wwork, { recursive: true }).length;
    const workBefore = inWork();
    const taken = cli('--again', '--work', wwork);
    expect('warm-up: a --work folder that is there is refused, nothing written in it', [taken[0], /is there already: name a new folder/.test(taken[1]), inWork() === workBefore], [2, true, true]);
    expect('warm-up: one that is only offered makes no --work folder', [cli('--work', path.join(tmp, 'new-work'))[0], fs.existsSync(path.join(tmp, 'new-work'))], [0, false]);

    // Stopped while a sign-in runs, even by a signal nothing can catch: the folder of the states goes, also when
    // the sign-in left behind writes its state after that.
    const stopTmp = path.join(tmp, 'stop-tmp');
    fs.mkdirSync(stopTmp);
    const late = path.join(tmp, 'late.mjs');
    write(late, `import fs from 'node:fs'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
const m = await import(pathToFileURL(${JSON.stringify(fileURLToPath(import.meta.url))}).href);
const login = (user, f) => { fs.writeFileSync(f, '{}'); spawn('/bin/sh', ['-c', 'sleep 2; mkdir -p "$(dirname "$1")"; echo late > "$1"; echo > "$2"', 'sh', f, ${JSON.stringify(path.join(tmp, 'late.done'))}], { detached: true, stdio: 'ignore' }).unref(); fs.writeFileSync(${JSON.stringify(path.join(tmp, 'late.at'))}, ''); spawnSync('sleep', ['30']); return null; };
m.warmup({ cwd: ${JSON.stringify(wrepo)}, root: ${JSON.stringify(wrepo)}, library: ${JSON.stringify(path.join(tmp, 'late-lib'))}, notes: ${JSON.stringify(path.join(tmp, 'late-notes.md'))}, work: ${JSON.stringify(wwork)}, starters: ${JSON.stringify(starters)}, info: { baseURL: 'http://localhost:3000', def: 'a', ids: ['a'], list: [{ id: 'a', role: 'member' }], readyOf: () => ({ path: '/' }) }, login, linger: 5 });
`);
    const until = async (fn, ms) => { for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) return true; await new Promise((r) => setTimeout(r, 50)); } return fn(); };
    const held = spawn(process.execPath, [late], { env: { ...process.env, TMPDIR: stopTmp }, stdio: 'ignore' });
    const reachedLogin = await until(() => fs.existsSync(path.join(tmp, 'late.at')), 20000);
    const during = fs.readdirSync(stopTmp).length;
    held.kill('SIGKILL');
    const wroteLate = await until(() => fs.existsSync(path.join(tmp, 'late.done')), 20000);
    await until(() => !fs.readdirSync(stopTmp).length, 10000);
    expect('warm-up: stopped, it leaves no sign-in state behind', [reachedLogin, during, wroteLate, fs.readdirSync(stopTmp)], [true, 1, true, []]);

    // Run again: offered only, until --again; then nothing in the library is written over.
    const libBefore = fs.readdirSync(wlib).map((f) => fs.readFileSync(path.join(wlib, f), 'utf8')).join('');
    expect('warm-up: a library with helpers is offered, and nothing is written', [warmup(wopts), fs.readdirSync(wlib).map((f) => fs.readFileSync(path.join(wlib, f), 'utf8')).join('') === libBefore], [[`warm-up: offered: ${wlib} already holds 3 helpers; it runs only on a yes (warmup --again)`], true]);
    expect('warm-up: its dry run says so', warmup({ ...wopts, dryRun: true })[0], /^warm-up: offered: .* holds 3 helpers, so it runs only on a yes/);
    fs.writeFileSync(path.join(wlib, 'pageTitle.js'), fs.readFileSync(path.join(wlib, 'pageTitle.js'), 'utf8').replace('for the test', 'as the project keeps it'));
    const w2 = warmup({ ...wopts, again: true });
    expect('warm-up: --again leaves the library its own helpers', [w2.includes('left as it is pageTitle: the library has its own'), fs.readFileSync(path.join(wlib, 'pageTitle.js'), 'utf8').includes('as the project keeps it')], [true, true]);
    // The 1.0.0 watchNotices as setup's warm-up kept it, a helper Flawless took back: lint names it, and --again puts the
    // starter it fits now in its place, the old file moved aside.
    const retiredText = `${[
      "// watchNotices(page, sel = <this app's notification selector>): starts recording every notification the page shows until it navigates, as { t, text, bg } with bg its background color. Fitted at setup to react-toastify (in package.json). Touches: any page. Checked on 271f771 (2026-11-07).",
      "const watchNotices = async (page, sel = '[role=alert], [role=status], .Toastify__toast') => page.evaluate((SEL) => {",
      '  window.__qaNotices = [];',
      '  if (window.__qaNoticeObs) window.__qaNoticeObs.disconnect();',
      '  const seen = new WeakSet();',
      '  const scan = () => {',
      '    for (const el of document.querySelectorAll(SEL)) {',
      '      if (seen.has(el) || (el.parentElement && el.parentElement.closest(SEL))) continue;',
      "      const text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();",
      '      if (!text) continue;',
      '      seen.add(el);',
      '      window.__qaNotices.push({ t: Date.now(), text, bg: getComputedStyle(el).backgroundColor });',
      '    }',
      '  };',
      '  window.__qaNoticeObs = new MutationObserver(scan);',
      '  window.__qaNoticeObs.observe(document.body, { childList: true, subtree: true, characterData: true });',
      '  scan();',
      "  return 'watching';",
      '}, sel);',
      "// check: return await watchNotices(page);",
    ].join('\n')}\n`;
    write(path.join(tmp, 'seed-retired', 'watchNotices.js'), retiredText);
    expect('lint: a helper Flawless took back is bad, and says how to get the new one', lint([path.join(tmp, 'seed-retired')]).lines[0], /^BAD watchNotices\.js: Flawless took this helper back, the 1\.0\.0 version, .*\(kept-helpers\.mjs warmup --again\)$/);
    write(path.join(wlib, 'watchNotices.js'), retiredText);
    expect('warm-up --dry-run: the offer says a yes also replaces a helper Flawless took back', warmup({ ...wopts, dryRun: true })[0], /^warm-up: offered: .*; a yes also replaces watchNotices, which Flawless took back$/);
    const wRetired = warmup({ ...wopts, again: true });
    const droppedOld = path.join(whome, 'helpers', 'page-dropped', 'watchNotices-retired.js');
    expect('warm-up --again: a helper Flawless took back is replaced, the old file moved aside', [wRetired.find((l) => l.startsWith('replaced watchNotices: ')), fs.existsSync(droppedOld) && fs.readFileSync(droppedOld, 'utf8') === retiredText], [`replaced watchNotices: Flawless took back the 1.0.0 version, which recorded a notice that stays on the page only with its first text (a status going from "Saving…" to "Saved" gave "Saving…" alone), and recorded hidden text; the old file is ${droppedOld}`, true]);
    expect('warm-up --again: by the starter it fits now, the library\'s own helpers left as they are', [wRetired.find((l) => /^ok watchNotices: /.test(l)), fs.readFileSync(path.join(wlib, 'watchNotices.js'), 'utf8').includes('new WeakSet'), wRetired.includes('left as it is pageTitle: the library has its own')], ['ok watchNotices: [role=alert], [role=status], .Toastify__toast', false, true]);
    // Once a run's keep dropped it instead (moved to page-dropped/), --again puts the starter back all the same.
    fs.renameSync(path.join(wlib, 'watchNotices.js'), path.join(whome, 'helpers', 'page-dropped', 'watchNotices-0000000.js'));
    const wDropped = warmup({ ...wopts, again: true });
    expect('warm-up --again: after keep dropped it, the library gets the new one', [wDropped.find((l) => /^ok watchNotices: /.test(l)), fs.existsSync(path.join(wlib, 'watchNotices.js'))], ['ok watchNotices: [role=alert], [role=status], .Toastify__toast', true]);

    // The map's text rules: a text is kept only when two users saw the same one, and passes the checks.
    const blankLook = { title: '', heading: null, tables: 0, forms: 0, tabs: 0, signIn: false, links: [] };
    const seen = (id, role, route, look, from = route === '/' ? 'ready' : 'given') => ({ id, role, visits: [{ ...blankLook, ...look, route, path: route, from, status: 200 }] });
    expect('map: one user\'s profile heading leaves no name', screensMap([seen('a', 'member', '/profile', { heading: 'Taylor Example', title: 'Taylor Example | Demo', forms: 1 })])[0].line, '- `/profile`: member. Nav: no link found; open it by its route. Ready: a form.');
    const mailNav = (id) => seen(id, 'member', '/', { heading: 'Home', links: [{ path: '/', query: false, label: 'Home', kind: 'nav', where: 'nav "team@example.test"' }] });
    expect('map: a nav named by an email is the nav, even when two users see it', screensMap([mailNav('a'), mailNav('b')])[0].line, '- `/` Home: member. Start page after sign-in for member. Nav: "Home" in the nav. Ready: heading "Home".');
    expect('map: a greeting heading is dropped, the line written with no text', screensMap([seen('a', 'member', '/', { heading: 'Good morning', tables: 1 }), seen('b', 'admin', '/', { heading: 'Good morning', tables: 1 })])[0].line, '- `/`: member, admin. Start page after sign-in for member, admin. Nav: no link found; open it by its route. Ready: a table.');
    expect('map: a heading two users see alike stays', screensMap([seen('a', 'member', '/projects', { heading: 'Projects' }), seen('b', 'member', '/projects', { heading: 'Projects' })])[0].line, '- `/projects` Projects: member. Nav: no link found; open it by its route. Ready: heading "Projects".');
    const ownNav = (id, slug) => ({ id, role: 'member', visits: [{ ...blankLook, heading: 'Home', route: '/', path: '/', from: 'ready', status: 200, links: [{ path: `/u/${slug}`, query: false, label: 'My page', kind: 'nav', where: 'the nav' }] }, { ...blankLook, route: `/u/${slug}`, path: `/u/${slug}`, from: 'nav', status: 200, forms: 1 }] });
    expect("map: a route only one user's nav links to is left out, even with a second user", screensMap([ownNav('a', 'ada-lovelace'), ownNav('b', 'bo-other')]).map((e) => e.route), ['/']);
    expect('map: one two users\' navs link to stays', screensMap([ownNav('a', 'shared'), ownNav('b', 'shared')]).map((e) => e.route), ['/', '/u/shared']);
    expect("map: a redirect to a route the map does not vouch for is not named", screensMap([seen('a', 'member', '/x', {}), { id: 'b', role: 'viewer', visits: [{ ...blankLook, route: '/x', path: '/u/ada-lovelace', from: 'given', status: 200 }] }])[0].line, /\(viewer is sent to another page\)/);
    expect('map: a page two users\' navs link to is left out when the code does not hold its path', screensMap([ownNav('a', 'shared'), ownNav('b', 'shared')], { isStatic: (r) => r === '/' }).map((e) => e.route), ['/']);
    expect('map: and an old line for it goes, a person\'s own line stays', mergeScreens('## Screens\n- `/u/shared`: member. Nav: a link in the nav. Ready: a form.\n- `/u/shared` a line of mine\n', 'x', [], screensRoutes([ownNav('a', 'shared'), ownNav('b', 'shared')], { isStatic: (r) => r === '/' })), '## Screens\nx\n- `/u/shared` a line of mine\n');
    const linked = [{ id: 'a', role: 'member', visits: [{ ...blankLook, route: '/', path: '/', from: 'ready', configured: true, status: 200, links: ['/profile', '/settings', '/customers/casey-example', '/review/settings'].map((p) => ({ path: p, query: false, label: 'x', kind: 'nav', where: 'the nav' })) }] }];
    const rrepo = path.join(tmp, 'rrepo');
    write(path.join(rrepo, 'config/routes.rb'), "resources :teams, :users, only: [:index]\nresources 'crews'\nget 'dashboard', to: 'home#index'\nget 'reports/monthly'\nscope '/crm' do\n  resource :account\nend\n");
    write(path.join(rrepo, 'routes/web.php'), "<?php\nRoute::prefix('admin')->group(function () { Route::get('audits', [A::class, 'index']); Route::resource(\"invoices\", B::class); });\n");
    write(path.join(rrepo, 'src/nav.js'), "const asks = 'scope:billing'; // get :wages\n");
    write(path.join(rrepo, 'src/mockNav.js'), "export default [{ path: '/customers/casey-example' }, { path: '/people' }];\n");
    write(path.join(rrepo, 'app/people/page.tsx'), 'x\n');
    sh(rrepo, 'init', '-q'); sh(rrepo, 'add', '.');
    expect('routes: Rails and Laravel words back a route, in their own files only', ['/teams', '/users', '/crews', '/dashboard', '/reports/monthly', '/crm/account', '/admin/audits', '/admin/invoices', '/index', '/billing', '/wages', '/customers/casey-example'].map(routesInCode([], rrepo).isStatic), [true, true, true, true, true, true, true, true, false, false, false, false]);
    expect('routes: they open no page, and neither does a path only a mock file holds', scanRoutes(rrepo), ['/people']);
    const oneNav = [{ id: 'a', role: 'member', visits: [{ ...blankLook, route: '/', path: '/', from: 'ready', configured: true, status: 200, links: ['/people', '/teams'].map((p) => ({ path: p, query: false, label: 'x', kind: 'nav', where: 'the nav' })) }, ...['/people', '/teams'].map((p) => ({ ...blankLook, route: p, path: p, from: 'nav', status: 200 }))] }];
    expect("map: a page the repo declares stays though one user's nav alone links to it", mapWithCode(oneNav, rrepo).map((e) => e.route), ['/', '/people']);
    const lineOf = (roles, before) => mergeScreens(before, 'x', screensMap(roles), screensRoutes(roles)).split('\n').filter((l) => l.startsWith('- `/t`'));
    const oldT = "## Screens\n- `/t` Casey Example's team: member, admin (viewer gets 403). Nav: \"Casey's\" in the nav. Ready: heading \"Casey Example\".\n";
    const teamBy = (id, role) => ({ id, role, visits: [{ ...blankLook, route: '/', path: '/', from: 'ready', status: 200 }, { ...blankLook, route: '/t', path: '/t', from: 'given', status: 200, heading: 'Team' }] });
    const failedBy = (id, role) => ({ id, role, visits: [], lost: 'the sign-in failed' });
    const team = (who) => [`- \`/t\` Team: ${who}. Nav: no link found; open it by its route. Ready: heading "Team".`];
    expect('map: a role that could not sign in keeps its place, and nothing else of the old line stays', lineOf([teamBy('a', 'member'), teamBy('b', 'member'), failedBy('c', 'admin'), failedBy('d', 'viewer')], oldT), team('member, admin'));
    expect('map: a second user of a role that fails takes nothing from the line, and adds nothing', lineOf([teamBy('a', 'member'), teamBy('c', 'admin'), failedBy('b', 'member')], oldT), team('member, admin'));
    const slow = teamBy('c', 'admin');
    slow.visits[1] = { route: '/t', from: 'given', error: 'timeout' };
    expect('map: a page that did not answer is no answer, a 403 is one', [lineOf([teamBy('a', 'member'), teamBy('b', 'member'), slow], oldT), lineOf([teamBy('a', 'member'), teamBy('b', 'member'), { ...slow, visits: [slow.visits[0], { ...blankLook, route: '/t', path: '/t', from: 'given', status: 403 }] }], oldT)], [team('member, admin'), team('member (admin gets 403)')]);
    const codeOf = (more) => routesInCode(linked, wrepo, more);
    const oldNav = '## Screens\n- `/people/casey-example`: member. Nav: a link in the nav. Ready: a form.\n- `/acme/board`: member. Nav: no link found; open it by its route. Ready: a form.\n- `/team`: member (viewer is sent to /people/casey-example). Nav: "Team" in the nav on `/people/casey-example`. Ready: a table.\n';
    expect('map: an old line for a page a nav gave goes when the code does not back it, linked now or not; one no nav gave stays', mergeScreens(oldNav, 'x', [], screensRoutes([], codeOf({ notes: oldNav }))), '## Screens\nx\n- `/acme/board`: member. Nav: no link found; open it by its route. Ready: a form.\n- `/team`: member (viewer is sent to another page). Nav: no link found; open it by its route. Ready: a table.\n');
    const oldSafe = '## Screens\n- `/settings/password`: member. Nav: a link in the nav. Ready: a form.\n';
    expect('map: an old line the code backs stays, also when the safety rules now refuse its route', [routeOk('/settings/password'), mergeScreens(oldSafe, 'x', [], screensRoutes([], codeOf({ notes: oldSafe }))).includes('- `/settings/password`')], [false, true]);
    expect('map: a part of a ready path or a --route backs a route', ['/acme/team', '/zed/team'].map(codeOf({ chosen: ['/acme/home'] }).isStatic), [true, false]);
    expect('map: with no answer from git, no old line goes for the code', routesInCode(linked, path.join(tmp, 'no-repo')).unbacked('/customers/casey-example'), false);
    expect('map: a path is the app\'s own when the code holds it in full, or each of its parts as a route', ['/profile', '/settings', '/customers/casey-example', '/review/settings'].map(routesInCode(linked, wrepo).isStatic), [true, true, false, true]);
    expect('map: seed text two users share is left out when the code does not hold it', screensMap([seen('a', 'member', '/t', { heading: "Taylor Example's team" }), seen('b', 'member', '/t', { heading: "Taylor Example's team" })], { inCode: (t) => t !== "Taylor Example's team" })[0].line, '- `/t`: member. Nav: no link found; open it by its route. Ready: no heading or title of its own; wait for its main content.');
    const found = textsInCode(wrepo, ["Taylor Example's team", 'Settings', 'Nowhere at all', 'Acme Board', 'Zed Works', 'Ops Lead', 'Nova']) || new Set();
    expect('map: the code search finds UI labels, never seed data, a test, a snapshot, a README or part of a word', ["Taylor Example's team", 'Settings', 'Nowhere at all', 'Acme Board', 'Zed Works', 'Ops Lead', 'Nova'].map((t) => wordsIn(found, t)), [false, true, false, false, false, false, false]);
    expect('map: a text inside a longer phrase of the code counts as whole words only', [wordsIn(new Set(['your settings']), 'Settings'), wordsIn(new Set(['supernova']), 'Nova')], [true, false]);
    const board = (id) => ({ id, role: 'member', visits: [
      { ...blankLook, route: '/', path: '/', from: 'ready', status: 200, heading: 'Home', title: 'Home | Demo' },
      { ...blankLook, route: '/projects', path: '/projects', from: 'given', status: 200, heading: 'Acme Board', title: 'Projects | Demo' },
    ] });
    expect('map: a heading the code lacks gives way to a title it holds', mapWithCode([board('a'), board('b')], wrepo).find((e) => e.route === '/projects').line, '- `/projects` Projects: member. Nav: no link found; open it by its route. Ready: title "Projects".');
    const greetNav = (id, role) => seen(id, role, '/', { heading: 'Good morning', links: [{ path: '/', query: false, label: 'Home', kind: 'nav', where: 'the nav' }] });
    expect('map: a greeting drops only itself, a shared label stays', screensMap([greetNav('a', 'member'), greetNav('b', 'admin')])[0].line, '- `/` Home: member, admin. Start page after sign-in for member, admin. Nav: "Home" in the nav. Ready: no heading or title of its own; wait for its main content.');
    expect('map: "Hi-Fi" is no greeting', screensMap([seen('a', 'member', '/hifi', { heading: 'Hi-Fi' }), seen('b', 'member', '/hifi', { heading: 'Hi-Fi' })])[0].line, /^- `\/hifi` Hi-Fi: /);
    const startOn = (id, role, start) => ({ id, role, visits: [{ ...blankLook, route: start, path: start, from: 'ready', status: 200, links: [{ path: '/docs', query: false, label: 'Docs', kind: 'nav', where: 'the nav' }] }, { ...blankLook, route: '/docs', path: '/docs', from: 'given', status: 200 }] });
    expect('map: a label two roles share stays when they start on different pages', screensMap([startOn('a', 'member', '/'), startOn('b', 'admin', '/admin')]).find((e) => e.route === '/docs').line, /Nav: "Docs" in the nav\./);
    expect('map: a redirect to a path with data in it is not named', screensMap([seen('a', 'member', '/x', {}), { id: 'b', role: 'viewer', visits: [{ ...blankLook, route: '/x', path: '/u/ada@example.test', status: 200 }] }])[0].line, /\(viewer is sent to another page\)/);
    // R09: the visit script on a stand-in page whose ready page redirects. The ready visit keeps the configured
    // route, so neither a record nor a user's own page the app sent the user on to becomes a screen, and a
    // nav hint never names a page the map leaves out.
    const visitOn = async (site, given = [], readyPath = '/') => {
      const cfg = { mark: MARK, base: 'http://localhost:3000', ready: { path: readyPath, waitFor: null, goneText: null, timeoutMs: 5000 }, given, scan: [], follow: true, max: MAX_VISITS, budget: 60000, markers: [], attrs: [] };
      let url = `${cfg.base}/`;
      const at = (u) => u.replace(cfg.base, '') || '/';
      const page = {
        url: () => url,
        goto: async (u) => { const x = site[at(u)] || { status: 404, look: { heading: 'Page not found' } }; url = cfg.base + (x.final || at(u)); return { status: () => x.status, headers: () => ({ 'content-type': 'text/html' }) }; },
        evaluate: async () => ({ ...blankLook, markers: [], ids: {}, ...((site[at(url)] || {}).look || {}), path: at(url) }),
        waitForLoadState: async () => {}, waitForFunction: async () => {}, waitForTimeout: async () => {},
        locator: () => ({ first: () => ({ waitFor: async () => {} }) }),
      };
      return (parseResult(String(await vm.runInNewContext(`(${visitScript(cfg)})`, {})(page))) || {}).visits || [];
    };
    const mainLink = (p, label) => ({ path: p, query: false, label, kind: 'nav', where: 'nav "Main"' });
    const toRecord = await visitOn({
      '/': { status: 200, final: '/records/231231' },
      '/records/231231': { status: 200, look: { heading: 'Record', links: [mainLink('/u/casey-example', 'My page')] } },
      '/u/casey-example': { status: 200, look: { heading: 'Casey Example', forms: 1, links: [mainLink('/home', 'Home')] } },
      '/home': { status: 200, look: { heading: 'Home', tables: 1 } },
    }, ['/home']);
    expect('map: the ready visit keeps the configured route when the app redirects', toRecord[0] && [toRecord[0].route, toRecord[0].path], ['/', '/records/231231']);
    expect('map: a ready page sent on to a record maps neither the record nor the page one user links to', screensMap([{ id: 'a', role: 'member', visits: toRecord }]).map((e) => e.line), ['- `/home`: member. Nav: no link found; open it by its route. Ready: a table.']);
    const toOwn = await visitOn({ '/': { status: 200, final: '/u/casey-example' }, '/u/casey-example': { status: 200, look: { heading: 'Casey Example', forms: 1 } } });
    expect("map: a ready page sent on to the user's own page maps no screen", screensMap([{ id: 'a', role: 'member', visits: toOwn }]), []);
    const sentOn = await visitOn({ '/': { status: 200, final: '/u/casey-example' }, '/u/casey-example': { status: 200, look: {} }, '/admin': { status: 200, final: '/u/casey-example' } }, ['/admin']);
    expect("map: a role sent to the page its own ready page redirected to is sent to another page", screensMap([{ id: 'a', role: 'member', visits: sentOn }, seen('b', 'admin', '/admin', { heading: 'Admin' })]).find((e) => e.route === '/admin')?.line, /\(member is sent to another page\)/);
    expect('map: a repo route the route check refuses is never mapped', screensMap([seen('a', 'member', '/records/231231', { forms: 1 }, 'repo')]), []);
    expect('map: a --route with an id stays, since a person gave it', screensMap([seen('a', 'member', '/records/231231', { forms: 1 }, 'given')]).map((e) => e.route), ['/records/231231']);
    expect('map: a --route with an id is opened, one that signs out is not', (await visitOn({ '/': { status: 200 }, '/records/231231': { status: 200, look: { forms: 1 } }, '/logout': { status: 200 } }, ['/records/231231', '/logout'])).map((v) => v.route), ['/', '/records/231231']);
    // S1: the page a ready redirect lands on is a route like any other: kept when a source gives it.
    const toDash = await visitOn({ '/': { status: 200, final: '/dashboard' }, '/dashboard': { status: 200, look: { heading: 'Dashboard', tables: 1 } } }, ['/dashboard']);
    expect('map: a ready page sent on to an ordinary route that --route gives keeps that route on the map', screensMap([{ id: 'a', role: 'member', visits: toDash }]).map((e) => e.route), ['/dashboard']);
    const toOwnLinked = await visitOn({ '/': { status: 200, final: '/u/casey-example' }, '/u/casey-example': { status: 200, look: { forms: 1, links: [mainLink('/u/casey-example', 'My page')] } } });
    expect("map: a ready page sent on to the user's own page, linked by that user's nav alone, maps nothing", screensMap([{ id: 'a', role: 'member', visits: toOwnLinked }]), []);
    expect('map: a configured ready path with an id stays, since the config holds it', screensMap([seen('a', 'member', '/orgs/42/inbox', { forms: 1, configured: true }, 'ready')]).map((e) => e.route), ['/orgs/42/inbox']);
    expect('map: a ready visit that does not say its route is the configured one passes the route check', screensMap([seen('a', 'member', '/records/231231', { forms: 1 }, 'ready')]), []);
    expect('map: the routes a redirect or one user\'s nav showed are refused', [...screensRoutes([{ id: 'a', role: 'member', visits: toRecord }]).refused].sort(), ['/records/231231', '/u/casey-example']);
    expect('map: a nav hint never names a page the map leaves out', screensMap([{ id: 'a', role: 'member', visits: [
      { ...blankLook, route: '/', path: '/', from: 'ready', status: 200, links: [mainLink('/u/casey-example', 'My page')] },
      { ...blankLook, route: '/home', path: '/home', from: 'given', status: 200 },
      { ...blankLook, route: '/u/casey-example', path: '/u/casey-example', from: 'nav', status: 200, links: [mainLink('/home', 'Home')] },
    ] }]).find((e) => e.route === '/home').line, '- `/home`: member. Nav: no link found; open it by its route. Ready: no heading or title of its own; wait for its main content.');
    expect('map: a nav hint through a page the map keeps still names it', screensMap(['a', 'b'].map((id) => ({ id, role: 'member', visits: [
      { ...blankLook, route: '/', path: '/', from: 'ready', status: 200 },
      { ...blankLook, route: '/help', path: '/help', from: 'given', status: 200, links: [mainLink('/docs', 'Docs')] },
      { ...blankLook, route: '/docs', path: '/docs', from: 'given', status: 200 },
    ] }))).find((e) => e.route === '/docs').line, /Nav: "Docs" in nav "Main" on `\/help`\./);

    // The map is never written into the repository: a repo config's notes.md is a tracked file.
    const repoNotes = path.join(wrepo, '.claude', 'qa', 'notes.md');
    write(repoNotes, '## Known failures\n\n## Screens\n');
    const repoNotesBefore = fs.readFileSync(repoNotes, 'utf8');
    const w3 = warmup({ ...wopts, notes: repoNotes, again: true });
    expect('warm-up: repo notes are left untouched, with no backup beside them', [fs.readFileSync(repoNotes, 'utf8') === repoNotesBefore, fs.readdirSync(path.dirname(repoNotes)), w3.find((x) => x.startsWith('screens: '))], [true, ['notes.md'], `screens: not written: ${repoNotes} is in the repository (a repo config's notes.md), and the map holds what the test users saw, so it stays out of tracked files`]);
    expect('warm-up: the last line says the map was not written', w3[w3.length - 1], /; map not written \(the notes are in the repository\)/);
    expect('warm-up: its dry run says so too', warmup({ ...wopts, notes: repoNotes, dryRun: true })[1], /^screens: not written: /);

    // Notes that link into another repository: the map stays out of it, unless it ignores them.
    const dots = path.join(tmp, 'dots');
    write(path.join(dots, 'shop-notes.md'), '## Screens\n');
    sh(dots, 'init', '-q');
    const linkNotes = path.join(tmp, 'lhome', 'notes.md');
    fs.mkdirSync(path.dirname(linkNotes));
    fs.symlinkSync('../dots/shop-notes.md', linkNotes);
    const l1 = warmup({ ...wopts, notes: linkNotes, again: true });
    expect('warm-up: notes that link into any git work tree are left untouched', [fs.readFileSync(path.join(dots, 'shop-notes.md'), 'utf8'), fs.readdirSync(path.dirname(linkNotes)), /^screens: not written: .* links into a git repository \(.*\) that tracks it or does not ignore it,/.test(l1.find((x) => x.startsWith('screens: '))), /; map not written \(the notes link into a repository\)/.test(l1[l1.length - 1])], ['## Screens\n', ['notes.md'], true, true]);
    write(path.join(dots, '.gitignore'), 'shop-notes.md\n');
    warmup({ ...wopts, notes: linkNotes, again: true });
    expect('warm-up: and written through the link when it ignores them', [fs.lstatSync(linkNotes).isSymbolicLink(), fs.readFileSync(path.join(dots, 'shop-notes.md'), 'utf8').includes('- `/team`'), fs.readdirSync(dots).sort()], [true, true, ['.git', '.gitignore', 'shop-notes.md']]);
    fs.rmSync(path.join(dots, 'shop-notes.md'));
    fs.rmSync(path.join(dots, '.gitignore'));
    expect('warm-up: a link to a file that is not there yet is followed too', warmup({ ...wopts, notes: linkNotes, dryRun: true })[1], /^screens: not written: .* links into a git repository \(/);
    // A QA home its person keeps in git keeps its map, also when the notes are committed.
    const gitNotes = path.join(tmp, 'ghome', 'notes.md');
    write(gitNotes, '## Screens\n');
    sh(path.dirname(gitNotes), 'init', '-q');
    sh(path.dirname(gitNotes), 'add', '.');
    expect('warm-up: notes in a QA home kept in git get their map', warmup({ ...wopts, notes: gitNotes, again: true }).some((x) => /^screens: 5 screens under/.test(x)), true);

    // So do notes that link to a file of the same work tree.
    const sameTree = path.join(tmp, 'ghome', 'shop', 'notes.md');
    fs.mkdirSync(path.dirname(sameTree));
    fs.symlinkSync('../kept-notes.md', sameTree);
    write(path.join(tmp, 'ghome', 'kept-notes.md'), '## Screens\n');
    warmup({ ...wopts, notes: sameTree, again: true });
    expect('warm-up: and notes that link to a file of the same work tree', [fs.lstatSync(sameTree).isSymbolicLink(), fs.readFileSync(path.join(tmp, 'ghome', 'kept-notes.md'), 'utf8').includes('- `/team`')], [true, true]);

    // No page reached: the notes stay byte for byte, with no .bak.
    const downNotes = path.join(tmp, 'down', 'notes.md');
    const downText = "## Screens\nMapped by setup's warm-up on 2026-11-07 at 1a2b3c4.\n- `/dashboard`: member. Nav: a link in the nav. Ready: a table.\n";
    write(downNotes, downText);
    const d1 = warmup({ ...wopts, notes: downNotes, again: true, login: () => 'the sign-in failed (exit 2)' });
    expect('warm-up: one that reached no page leaves the notes as they were', [fs.readFileSync(downNotes, 'utf8') === downText, fs.readdirSync(path.dirname(downNotes)), d1.find((x) => x.startsWith('screens: ')), /left out \(test data/.test(d1[d1.length - 1])], [true, ['notes.md'], `screens: none reached, so ${downNotes} was left as it was`, false]);
    // One role (viewer) could not sign in: it keeps its place, the lines are written again.
    const halfNotes = path.join(tmp, 'half', 'notes.md');
    write(halfNotes, '## Screens\n- `/settings` Old label: member. Nav: a link in the nav. Ready: a form.\n- `/team` Casey Example: admin, viewer. Nav: "Casey" in the nav. Ready: heading "Casey Example".\n');
    warmup({ ...wopts, notes: halfNotes, again: true });
    const half = fs.readFileSync(halfNotes, 'utf8');
    expect('warm-up: every line is written again, and a role that could not sign in keeps its place', [half.split('\n').find((x) => x.startsWith('- `/team`')), /Old label|Casey/.test(half)], ['- `/team`: admin, viewer (member gets 403). Nav: a link in the nav. Ready: a table.', false]);

    // A library it cannot write, or that a keep still holds, keeps no starter, and stops nothing: each starter is
    // left out with why, and the map and the last line come all the same.
    const stopped = [['a live keep holds it', (lib) => { fs.mkdirSync(path.join(lib, '.lock')); fs.writeFileSync(path.join(lib, '.lock', 'owner'), JSON.stringify({ pid: process.pid, host: os.hostname(), token: 'theirs' })); }, /is locked by another run \(pid \d+ on .*; waited \d+ s\)$/]];
    if (!(process.getuid && process.getuid() === 0)) stopped.push(['it is read-only', (lib) => fs.chmodSync(lib, 0o555), /cannot be locked \(EACCES\)$/]);
    for (const [name, put, why] of stopped) {
      const home = path.join(tmp, `whome-${stopped.findIndex((s) => s[0] === name)}`);
      const lib = path.join(home, 'helpers', 'page');
      const notesFile = path.join(home, 'notes.md');
      fs.mkdirSync(lib, { recursive: true });
      write(notesFile, '## Words\n');
      put(lib);
      let w = [];
      try { w = warmup({ ...wopts, library: lib, notes: notesFile, lockWaitMs: 300 }); } catch (e) { w = [`it threw: ${e.message}`]; }
      fs.chmodSync(lib, 0o755);
      const line = (n) => w.find((x) => x.startsWith(`left out ${n}: `)) || '';
      expect(`warm-up: ${name}: the starters that passed are left out with why, the others with their own reason`, [why.test(line('pageTitle')) || line('pageTitle'), why.test(line('byTestId')), line('needsTable'), w.some((x) => /^ok |run keep again/.test(x))], [true, true, 'left out needsTable: no table on the ready page', false]);
      expect(`warm-up: ${name}: the map is written, and the last line says both`, [/^## Screens$/m.test(fs.readFileSync(notesFile, 'utf8')), fs.readFileSync(notesFile, 'utf8').includes('- `/team`'), /^Warm-up: 0 of 5 starter helpers kept .*; 5 screens mapped for .*; starters not kept: /.test(w[w.length - 1]) || w[w.length - 1]], [true, true, true]);
    }
    expect('map: a label loses its count badge', [safeLabel('Inbox (3)'), safeLabel('Inbox3'), safeLabel('Review')], ['Inbox', 'Inbox', 'Review']);
    expect('map: a heading with a digit or an email is left out', [safeText('Team of 3'), safeText('Hello ada@example.test'), safeText('Review')], [null, null, 'Review']);
    // R09: lines an older version leaked are checked again when the map is merged. A line goes only for an
    // id of its own, test data, or a page this run was redirected to; a hint or a "sent to" naming a page the
    // map leaves out is made neutral; a person's lines, the safety rules and a one-off refusal take nothing.
    const leaked = ['## Screens', "Mapped by setup's warm-up on an older day.",
      '- `/records/231231`: member. Start page after sign-in for member. Nav: no link found; open it by its route. Ready: a form.',
      '- `/home`: member. Nav: a link in the nav on `/u/casey-example`. Ready: a table.',
      '- `/admin`: admin (member is sent to /u/casey-example). Nav: no link found; open it by its route. Ready: a form.',
      '- `/u/casey-example`: member. Start page after sign-in for member. Nav: no link found; open it by its route. Ready: a form.',
      '- `/people`: member. Nav: a link in the nav. Ready: heading "ada@example.test".',
      '- `/orders/:id`: member. Nav: no link found; open it by its route. Ready: a form.',
      '- `/settings/password`: member. Nav: no link found; open it by its route. Ready: a form.',
      '- `/billing`: member, admin. Nav: a link in the nav. Ready: a table.',
      '- `/help`: member. Nav: a link in the nav. Ready: a link to https://docs.example.test.',
      '- `/reports/2024`: member. Nav: no link found; open it by its route. Ready: a table.',
      '- `/teams/42`: member. Nav: no link found; open it by its route. Ready: a form.',
      '- `/settings/profile`: member. Nav: a link in the nav. Ready: a form.',
      '- `/u/casey-example` Casey: a line a person wrote.', ''].join('\n');
    const gone = [];
    const changed = [];
    // R2-1: /settings sends on to /settings/profile this run; only the ready page's landing counts as a leak.
    const ownRoutes = screensRoutes([{ id: 'a', role: 'member', visits: [...toOwn, { ...blankLook, route: '/settings', path: '/settings/profile', from: 'given', status: 200 }] }]);
    const merged = mergeScreens(leaked, 'Mapped by setup\'s warm-up on a day.', [{ route: '/', line: '- `/`: member. Nav: no link found; open it by its route. Ready: a form.' }], { ...ownRoutes, refused: new Set([...ownRoutes.refused, '/billing']), dropped: gone, rewritten: changed });
    expect('map: a merge drops an old line with an id, test data or this run\'s redirect target, and makes a hint or a "sent to" on a left-out page neutral', merged.split('\n').filter((l) => l.startsWith('- ')), [
      '- `/`: member. Nav: no link found; open it by its route. Ready: a form.',
      '- `/home`: member. Nav: no link found; open it by its route. Ready: a table.',
      '- `/admin`: admin (member is sent to another page). Nav: no link found; open it by its route. Ready: a form.',
      '- `/orders/:id`: member. Nav: no link found; open it by its route. Ready: a form.',
      '- `/settings/password`: member. Nav: no link found; open it by its route. Ready: a form.',
      '- `/billing`: member, admin. Nav: a link in the nav. Ready: a table.',
      '- `/help`: member. Nav: a link in the nav. Ready: a link to https://docs.example.test.',
      '- `/reports/2024`: member. Nav: no link found; open it by its route. Ready: a table.',
      '- `/teams/42`: member. Nav: no link found; open it by its route. Ready: a form.',
      '- `/settings/profile`: member. Nav: a link in the nav. Ready: a form.',
      '- `/u/casey-example` Casey: a line a person wrote.']);
    expect('map: a year route and a --route with an id survive a later warm-up that maps neither, and so does the page another redirect lands on', ['/reports/2024', '/teams/42', '/settings/profile'].map((r) => merged.includes(`- \`${r}\``)), [true, true, true]);
    // R2-3: the look decodes the page's path and its links, so a route like /café is reached by its own name.
    const anchor = { getClientRects: () => [1], getAttribute: (k) => (k === 'href' ? '/na%C3%AFve/' : null), closest: () => ({ tagName: 'NAV', getAttribute: () => null }), innerText: 'Naive' };
    const doc = { title: '', body: { querySelectorAll: () => [] }, querySelector: () => null, querySelectorAll: (q) => (q === 'a[href]' ? [anchor] : []) };
    const looked = vm.runInNewContext(`(${warmupLook.toString()})(cfg)`, { document: doc, location: { pathname: '/caf%C3%A9', href: 'http://localhost/caf%C3%A9', origin: 'http://localhost' }, URL, cfg: { attrs: [], markers: [] } });
    expect('look: the page path and its links are decoded', [looked.path, looked.links.map((x) => x.path)], ['/café', ['/naïve']]);
    // R3-1: a decoded route with a zero-width space or a bidi override is refused.
    expect('routes: a control or format character is refused', ['/x\u200b', '/x\u202etxt', '/x\u2066y', '/\ufeffx', '/x\u0007'].map((r) => routeOk(r)), [false, false, false, false, false]);
    // R3-2: a ready path written encoded, as smoke's note gives it, is still the start page.
    const encReady = await visitOn({ '/caf%C3%A9': { status: 200, final: '/café', look: { tables: 1 } }, '/café': { status: 200, look: { tables: 1 } } }, [], '/caf%C3%A9');
    expect('map: a ready path written encoded is the start page under its decoded route', screensMap([{ id: 'a', role: 'member', visits: encReady }]).map((e) => e.line), ['- `/café`: member. Start page after sign-in for member. Nav: no link found; open it by its route. Ready: a table.']);
    // R3-3: an old leaked start-page line written encoded goes when this run's ready page lands on it decoded.
    const toJose = await visitOn({ '/': { status: 200, final: '/u/josé' }, '/u/josé': { status: 200, look: { forms: 1 } } });
    const joseOld = ['## Screens', '- `/u/jos%C3%A9`: member. Start page after sign-in for member. Nav: no link found; open it by its route. Ready: a form.', '- `/home`: member. Nav: a link in the nav on `/u/jos%C3%A9`. Ready: a table.', ''].join('\n');
    expect('map: an old line for an encoded slug the ready page lands on goes, and a hint on it is made neutral', mergeScreens(joseOld, 'x', [], screensRoutes([{ id: 'a', role: 'member', visits: toJose }])).split('\n').filter((l) => l.startsWith('- ')), ['- `/home`: member. Nav: no link found; open it by its route. Ready: a table.']);
    expect('map: a merge counts the old lines it dropped and those it changed', [gone.length, changed.length], [3, 2]);
    expect('map: with no visits to go by, a merge still drops an old line with an id', mergeScreens(leaked, 'x', []).includes('/records/231231'), false);
    expect('map: a new notes file gets the heading alone', mergeScreens('', 'Mapped by setup\'s warm-up on a day.', [{ route: '/', line: '- `/` Home.' }]), "## Screens\nMapped by setup's warm-up on a day.\n- `/` Home.\n");

    // lint.
    const l = lint([library]);
    expect('lint: the library is sound', l.bad, 0);
    write(path.join(tmp, 'seed', 'reachOut.js'), "// reachOut(page): x. Touches: any page. Not checked yet.\nconst reachOut = (page) => page.fill('+44 20 7946 0958');\n// check: return 1;\n");
    expect('lint: a seed with a phone number is bad', lint([path.join(tmp, 'seed')]).lines[0], /^BAD reachOut\.js: it holds a phone number/);
    write(path.join(tmp, 'seed2', 'fakeList.js'), "// fakeList(page): x. Touches: any page. Not checked yet.\nconst fakeList = async (page) => page.route('**/list', (route) => route.fulfill({ json: [] }));\n// check: return 1;\n");
    expect('lint: a helper that answers a request itself is bad', lint([path.join(tmp, 'seed2')]).lines[0], /^BAD fakeList\.js: it answers a request itself \(route\.fulfill\)/);
    write(path.join(tmp, 'seed3', 'holdOne.js'), "// holdOne(page): x. Touches: any page. Not checked yet.\nconst holdOne = async (page) => page.route('**/one', async (route) => { await new Promise((r) => setTimeout(r, 10)); await route.fallback(); });\n// check: return 1;\n// check: await page.route('**/two', (route) => route.fulfill({ status: 500 }));\n");
    expect('lint: so is a self-check that does', lint([path.join(tmp, 'seed3')]).lines[0], /^BAD holdOne\.js: it answers a request itself/);
    if (fs.existsSync(STARTERS)) {
      const starters = readStarters(STARTERS);
      expect('lint: the starter set holds no faked answer', starters.filter((k) => problemsOf(k, starters.filter((h) => !h.problems.length).map(asLib), []).length).map((k) => k.name), []);
    }
  } catch (e) {
    failed++;
    console.log(`FAIL the self-test stopped: ${e.stack || e.message}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(failed ? `${failed} failed` : 'all passed');
  return failed;
}
// sync: leave out to here

// ---------- the command line ----------

function isMain() {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

function flags(args) {
  const out = { rest: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (['--base', '--sha', '--library', '--user', '--notes', '--work', '--route'].includes(a)) {
      if (i + 1 >= args.length) throw new Usage(`${a} needs a value`);
      if (a === '--route') (out.routes ||= []).push(args[++i]);
      else out[a.slice(2)] = args[++i];
    } else if (a === '--again' || a === '--dry-run') {
      out[a === '--again' ? 'again' : 'dryRun'] = true;
    } else if (a.startsWith('--')) {
      throw new Usage(`unknown option ${a}`);
    } else {
      out.rest.push(a);
    }
  }
  return out;
}

if (isMain()) {
  const [cmd, ...args] = process.argv.slice(2);
  const usage = 'usage: node kept-helpers.mjs check <run folder> | candidates <run folder> --base <base sha> [--sha <sha>] | keep <run folder> --base <base sha> --sha <sha> | warmup [--dry-run] [--again] [--notes <file>] [--route <path>]... [--work <folder>] | lint <file or folder> ...; check, candidates, keep and warmup take [--library <folder>], and the first three [--user <id>]';
  try {
    if (cmd === 'warmup') {
      const f = flags(args);
      if (f.rest.length || f.user || f.base || f.sha) throw new Usage(usage);
      console.log(warmup({ cwd: process.cwd(), library: f.library, notes: f.notes, routes: f.routes, work: f.work, newWork: true, again: f.again, dryRun: f.dryRun }).join('\n'));
    } else if (['check', 'candidates', 'keep'].includes(cmd)) {
      const f = flags(args);
      if (f.rest.length !== 1 || f.notes || f.routes || f.work || f.again || f.dryRun) throw new Usage(usage);
      const run = path.resolve(f.rest[0]);
      const opts = { cwd: process.cwd(), library: f.library, user: f.user, base: f.base, sha: f.sha };
      if (cmd === 'candidates') { try { opts.ids = appInfo(opts.cwd, opts.user).ids; } catch { opts.ids = []; } }
      const lines = cmd === 'check' ? check(run, opts) : cmd === 'candidates' ? candidates(run, opts) : keep(run, opts);
      console.log(lines.join('\n'));
    } else if (cmd === 'lint') {
      const f = flags(args);
      if (!f.rest.length) throw new Usage(usage);
      const r = lint(f.rest);
      console.log(r.lines.join('\n'));
      process.exitCode = r.bad ? 1 : 0;
    // sync: leave out from here
    } else if (cmd === '--self-test') {
      selfTest().then((n) => { process.exitCode = n ? 1 : 0; });
    // sync: leave out to here
    } else {
      throw new Usage(usage);
    }
  } catch (e) {
    console.log(`kept-helpers: ${e instanceof Usage ? e.message : (e.stack || e.message)}`);
    process.exitCode = 2;
  }
}
