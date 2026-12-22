#!/usr/bin/env node
// Generated from shared/scripts/page-script.mjs by tools/sync.mjs. Edit the source, not this copy.
// Builds the browser scripts of a run from the run's shared helpers and each script's own parts, and adds
// helpers to the run's lib/ folder, so the browser subagents of one run write a helper once, not once per group.
//
//   node page-script.mjs make <run folder> <script.js> <part> [<part> ...]   build one script; a part of - is stdin
//   node page-script.mjs add <run folder>                                     add the helper read from stdin to lib/
//   node page-script.mjs list <run folder>                                    one line per helper: its file and header
//
// A script is one `async page => { ... }` function, the shape the Playwright CLI's run-code takes, with only
// `page` in scope: no require, no setTimeout. make writes `async page => {`, then each lib/ helper the parts
// use (and each helper those use), then the parts in the order given, then `}`, and checks the syntax. Each
// piece starts with a `// ---- ` line naming it, so a reader can skip the helpers. It prints one line. Exit 0
// when the script is sound; exit 1 on a syntax error or a name declared in two pieces, with the script still
// written so its lines can be read. A part is the inside of the function: a file (a name in the run folder,
// or a path), or - for stdin, once.
//
// add takes one helper from stdin: a header line
// `// <name>(<arguments>): <what it does>. Touches: <screens, routes or source files>.`, then exactly one
// top-level declaration of <name>, which runs nothing when a script loads. It writes lib/<name>.js, never over
// a file already there, under a lock so two subagents adding at once never clash: a changed helper is a new
// one under a new name (gotoScreenV2), whose header says `Replaces gotoScreen: <why>`. Exit 0 added, 1
// refused (the line says why), 3 a helper of that name exists.
//
// list prints `lib/<file>: <header>` per helper, sorted, with `(replaced by <name>)` where a later one
// replaces it, or `lib: none`.
//
// Clip and replay scripts (the ES modules the clip runner runs) get the same helpers, pasted in, never
// imported, so a script still runs on its own in a fix session after the library has changed:
//
//   node page-script.mjs module <script.mjs> [--run <run folder>] [--library <folder>]
//                                     paste the helpers the script calls into it, in place
//   node page-script.mjs helpers [--run <run folder>] [--library <folder>]
//                                     one line per helper a script can call: its file and header
//
// module reads the script, finds the helpers it calls and does not declare itself (and the helpers
// those call), and writes them, headers kept and `// check:` lines left out, into one block after the
// script's first comment lines, between a `// ---- helpers pasted by page-script.mjs` line and a
// `// ---- end of pasted helpers ----` line. A rebuild replaces only that block, so a writer builds again
// after every edit. Each helper comes from the run's lib/ when --run names a run folder that has it,
// else from the project's kept library (--library, else the loader's `where` pageHelpers); a kept helper
// the run's start check left off (lib/.kept) is refused, not pasted. It refuses a name the script
// declares that a pasted helper calls or declares, a helper that answers a request itself
// (route.fulfill), and one Flawless took back (qa-config.mjs retiredHelper), then checks the module's
// syntax with `node --check`. One line, like make: exit 0 built, 1 a syntax error, a name clash, a
// helper that was off, that fakes an answer or that was taken back, or a broken block (the file is
// written only for a syntax error, so its lines can be read).
//
// Exit 2 on a usage error. make and add write only in the run folder; module writes only the script.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { retiredHelper } from './qa-config.mjs';

class Usage extends Error {}
class Refused extends Error {
  constructor(message, code = 1) { super(message); this.code = code; }
}

const IDENT = '[A-Za-z_$][\\w$]*';
const HEADER = new RegExp(`^// (${IDENT})\\(([^)]*)\\): (.+)$`);
const DECL = new RegExp(`\\b(?:const|let|var|class|function\\s*\\*?)\\s+(${IDENT})`, 'g');
const DESTRUCT = /\b(?:const|let|var)\s*[{[]([^=;]*)[}\]]\s*=/g;
const KEPT_NAME = /^(report|summary|findings|analysis)/i; // names Claude Code keeps for the main session

const normal = (s) => s.replace(/\r\n/g, '\n').replace(/\s+$/, '');

// The syntax error a body has as the inside of `async page => {}`, or null.
function parseError(body) {
  try { new vm.Script(`(async page => {\n${body}\n})`); return null; } catch (e) { return e; }
}

// The 1-based line a SyntaxError from vm.Script points at, from its stack's first line (`<file>:<line>`).
function errorLine(e) {
  const m = /:(\d+)\s*$/.exec(String(e.stack || '').split('\n')[0]);
  return m ? Number(m[1]) : null;
}

// The names a body declares at its own top level (not inside a function or a block). Each declared-looking
// name is tested by declaring it once more at the end: only a top-level one makes the parser object.
// parse is the parser to ask (parseError, or moduleParseError for a module's body).
function topNames(body, parse = parseError) {
  if (parse(body)) return []; // a piece that does not parse alone (a block another piece closes)
  const found = new Set();
  for (const m of body.matchAll(DECL)) found.add(m[1]);
  for (const m of body.matchAll(DESTRUCT)) for (const id of m[1].match(new RegExp(IDENT, 'g')) || []) found.add(id);
  found.delete('page');
  return [...found].filter((id) => {
    const e = parse(`${body}\n;const ${id} = 0;`);
    return !!e && e.message === `Identifier '${id}' has already been declared`;
  });
}

const escapeRe = (s) => s.replace(/[$]/g, '\\$');
const mentions = (text, name) => new RegExp(`(^|[^\\w$])${escapeRe(name)}($|[^\\w$])`).test(text);

function checkRun(run) {
  if (!run) throw new Usage('name the run folder');
  if (!fs.existsSync(run) || !fs.statSync(run).isDirectory()) throw new Usage(`no run folder at ${run}`);
}

// A helper file without its self-check: the header and the declaration, as a run's lib/ holds it.
function declOf(text) {
  const lines = normal(text).split('\n');
  let end = lines.length;
  while (end > 1 && /^\/\/ check:/.test(lines[end - 1])) end--;
  return lines.slice(0, end).join('\n');
}

// Every <name>.js of a folder, sorted: { file (label + file name), name, text (no check lines), header }.
function helperFiles(dir, label) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => new RegExp(`^${IDENT}\\.js$`).test(f))
    .sort()
    .map((f) => {
      const text = declOf(fs.readFileSync(path.join(dir, f), 'utf8'));
      return { file: `${label}${f}`, name: f.slice(0, -3), text, header: text.split('\n')[0] };
    });
}

function readLib(run) {
  return helperFiles(path.join(run, 'lib'), 'lib/');
}

// The helpers the texts use, and the helpers those use, in lib order. A helper's header line is left out of
// the search, so a new version that names the one it replaces does not pull the old one in.
function helpersFor(lib, texts) {
  const used = new Set();
  let reach = texts.join('\n');
  for (let grew = true; grew;) {
    grew = false;
    for (const h of lib) {
      if (!used.has(h) && mentions(reach, h.name)) {
        used.add(h);
        reach += `\n${h.text.split('\n').slice(1).join('\n')}`;
        grew = true;
      }
    }
  }
  return lib.filter((h) => used.has(h));
}

// Why a body runs code when a script loads, or null. It runs the body as the script would, in a bare context
// (no timers, no require, like run-code) with a `page` that refuses every use, and bounds it at 2 s.
function runsAtLoad(body) {
  const touched = [];
  const page = new Proxy(function () {}, {
    get(_, k) { touched.push(String(k)); throw new Error(`page.${String(k)}`); },
    apply() { touched.push('()'); throw new Error('page()'); },
  });
  const out = {};
  const ctx = vm.createContext({ __page: page, __out: out }, { microtaskMode: 'afterEvaluate' });
  try {
    vm.runInContext(`(async page => {\n${body}\n})(__page).then(() => { __out.done = true; }, (e) => { __out.error = String((e && e.message) || e); });`, ctx, { timeout: 2000 });
  } catch (e) {
    return /timed out/.test(e.message) ? 'it keeps running when the script loads' : e.message;
  }
  if (touched.length) return `it uses page.${touched[0]} when the script loads`;
  if (out.error) return `it fails when the script loads: ${out.error}`;
  if (!out.done) return 'it waits on something when the script loads';
  return null;
}

function withLock(run, fn, waitMs = 10000) {
  const dir = path.join(run, 'lib');
  fs.mkdirSync(dir, { recursive: true });
  const lock = path.join(dir, '.lock');
  const until = Date.now() + waitMs;
  for (;;) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      // One over 30 s old was left by an add that died. Only one really taken away goes on at once; whatever else
      // is there (a file, a folder that is not empty, a link to nowhere) is waited for, and named at the end.
      let why = '';
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 30000) { fs.rmdirSync(lock); continue; } } catch (x) { if (fs.lstatSync(lock, { throwIfNoEntry: false })) why = x.code || x.message; }
      if (Date.now() > until) throw new Refused(why ? `the lock ${lock} cannot be removed (${why}); when no other add runs, remove it and run the add again` : 'lib/ has been locked by another add for 10 s; run the add again');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try { return fn(); } finally { try { fs.rmdirSync(lock); } catch {} }
}

export function add(run, input) {
  checkRun(run);
  const src = normal(String(input || ''));
  if (!src) throw new Refused('no helper on stdin: pipe it in with a heredoc');
  const header = src.split('\n')[0];
  const m = HEADER.exec(header);
  if (!m || !/ Touches: \S/.test(header)) {
    throw new Refused('the first line is the header: // <name>(<arguments>): <what it does>. Touches: <screens, routes or source files>.');
  }
  const name = m[1];
  const err = parseError(src);
  if (err) throw new Refused(`${name}: syntax error: ${err.message}${errorLine(err) ? ` (line ${errorLine(err) - 1} of the helper)` : ''}`);
  const names = topNames(src);
  if (names.length !== 1 || names[0] !== name) {
    throw new Refused(`one helper per file: this one declares ${names.join(', ') || 'nothing'} at its top level and its header names ${name}; declare only ${name} there (const ${name} = async (page, ...) => { ... };)`);
  }
  return withLock(run, () => {
    const lib = readLib(run);
    const same = lib.find((h) => h.name.toLowerCase() === name.toLowerCase());
    if (same) throw new Refused(existsLine(same.file, name), 3);
    const clash = lib.find((h) => topNames(h.text).includes(name));
    if (clash) throw new Refused(`${name} is already declared in ${clash.file}: use it, or pick another name`);
    const deps = helpersFor(lib, [src]);
    const why = runsAtLoad([...deps.map((d) => d.text), src].join('\n'));
    if (why) throw new Refused(`${name} runs code when a script loads (${why}): a helper only defines; its body runs when a script calls it`);
    const file = path.join(run, 'lib', `${name}.js`);
    try { fs.writeFileSync(file, `${src}\n`, { flag: 'wx' }); } catch (e) {
      if (e.code === 'EEXIST') throw new Refused(existsLine(`lib/${name}.js`, name), 3);
      throw e;
    }
    return `added lib/${name}.js: ${header.slice(3)}`;
  });
}

const existsLine = (file, name) => `EXISTS ${file}: a lib file is never rewritten; use it as it is, or add a new version under another name (${name}V2) whose header says Replaces ${name}: <why>`;

export function list(run) {
  checkRun(run);
  const lib = readLib(run);
  if (!lib.length) return 'lib: none';
  const replacedBy = new Map();
  for (const h of lib) {
    const m = new RegExp(`\\bReplaces (${IDENT})`).exec(h.header);
    if (m && m[1] !== h.name) replacedBy.set(m[1], h.name);
  }
  return lib.map((h) => `${h.file}: ${h.header.replace(/^\/\/\s*/, '')}${replacedBy.has(h.name) ? ` (replaced by ${replacedBy.get(h.name)})` : ''}`).join('\n');
}

// Returns { code, line }: code 0 when the script is sound, 1 on a syntax error or a name clash.
export function make(run, out, parts, readStdin) {
  checkRun(run);
  if (!out || !/^[\w][\w.-]*\.js$/.test(out)) throw new Usage(`the script is a file name in the run folder ending in .js, not ${out || 'nothing'}`);
  if (KEPT_NAME.test(out)) throw new Usage('a script name never starts with report, summary, findings or analysis');
  if (!parts.length) throw new Usage('name at least one part (a file, or - for stdin)');
  let stdinTaken = false;
  const pieces = parts.map((p) => {
    let label, text;
    if (p === '-') {
      if (stdinTaken) throw new Usage('stdin (-) can be one part only');
      stdinTaken = true;
      label = 'stdin';
      text = readStdin();
    } else {
      const abs = path.isAbsolute(p) ? p : path.join(run, p);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Usage(`no part file at ${abs}`);
      label = path.relative(run, abs).startsWith('..') ? abs : path.relative(run, abs);
      text = fs.readFileSync(abs, 'utf8');
    }
    text = normal(text);
    if (/^async\s*(\(\s*page\s*\)|page)\s*=>/.test(text.replace(/^(\s*\/\/.*\n)*\s*/, ''))) {
      throw new Usage(`part ${label} is a whole function: a part is only its inside, without async page => { and its closing }`);
    }
    return { label: `part: ${label}`, text };
  });
  const helpers = helpersFor(readLib(run), pieces.map((p) => p.text)).map((h) => ({ label: h.file, text: h.text, name: h.name }));
  const all = [...helpers, ...pieces];
  const lines = ['async page => {'];
  const spans = [];
  for (const piece of all) {
    lines.push(`// ---- ${piece.label}`);
    const start = lines.length + 1;
    if (piece.text) lines.push(...piece.text.split('\n'));
    spans.push({ label: piece.label.replace(/^part: /, ''), start, end: lines.length });
  }
  lines.push('}');
  const text = `${lines.join('\n')}\n`;
  fs.writeFileSync(path.join(run, out), text);
  const libWord = helpers.length ? helpers.map((h) => h.name).join(', ') : 'none';
  const declaredIn = new Map();
  for (const piece of all) {
    for (const n of topNames(piece.text)) {
      const at = piece.label.replace(/^part: /, '');
      if (declaredIn.has(n)) return { code: 1, line: `NAME CLASH ${out}: ${n} is declared in ${declaredIn.get(n)} and in ${at}: call the lib helper, or rename yours` };
      declaredIn.set(n, at);
    }
  }
  try {
    new vm.Script(`(${text})`, { filename: out });
  } catch (e) {
    const at = errorLine(e);
    const span = at && spans.find((s) => at >= s.start && at <= s.end);
    const where = span ? ` at line ${at - span.start + 1} of ${span.label} (line ${at} of ${out})` : at ? ` at line ${at} of ${out}` : '';
    return { code: 1, line: `SYNTAX ERROR ${out}: ${e.message}${where}` };
  }
  return { code: 0, line: `built ${out}: lib ${libWord}; ${pieces.length} part${pieces.length === 1 ? '' : 's'}; syntax ok` };
}

// ---------- clip and replay scripts: the module mode ----------

const LOADER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'qa-config.mjs');
const BLOCK_START = '// ---- helpers pasted by page-script.mjs';
const BLOCK_END = '// ---- end of pasted helpers ----';
// A helper that answers a request itself fakes the app's answer: a clip's verdict would claim what the
// app did not do, and a run would test a stand-in. kept-helpers.mjs refuses one in the library too.
const FULFILL = /\.fulfill\s*\(/;

const inner = (h) => h.text.split('\n').slice(1).join('\n'); // a helper without its header line
const codeOf = (text) => text.replace(/^[ \t]*\/\/.*$/gm, ''); // a text without its whole-line comments

// The syntax error a module's body has once asBody has made it a function body, or null.
function moduleParseError(src) {
  try { new vm.Script(`(async () => {\n'use strict';\n${src}\n})`); return null; } catch (e) { return e; }
}

// A module's text as a function body moduleParseError reads: each import becomes a `let` of every name it
// binds, an export loses the word export, and import.meta is a plain name. Only to find the module's names.
function asBody(src) {
  const bound = (clause) => {
    const names = [];
    const named = /\{([^}]*)\}/.exec(clause);
    if (named) {
      for (const part of named[1].split(',')) {
        const ids = part.match(new RegExp(IDENT, 'g'));
        if (ids) names.push(ids[ids.length - 1]);
      }
    }
    const rest = clause.replace(/\{[^}]*\}/, '');
    const ns = new RegExp(`\\*\\s*as\\s+(${IDENT})`).exec(rest);
    if (ns) names.push(ns[1]);
    const first = new RegExp(`^\\s*(${IDENT})`).exec(rest);
    if (first) names.push(first[1]);
    return names;
  };
  return src
    .replace(/^[ \t]*import(?=[\s{*])([^'"]*?)\bfrom\s*(['"])[^'"\n]*\2[ \t]*;?/gm, (m, clause) => bound(clause).map((n) => `let ${n};`).join(' '))
    .replace(/^[ \t]*import\s*(['"])[^'"\n]*\1[ \t]*;?/gm, '')
    .replace(/\bimport\.meta\b/g, '__importMeta')
    .replace(/^([ \t]*)export\s+default\b/gm, '$1const __exportDefault =')
    .replace(/^([ \t]*)export\s+(?=(?:async\s+)?function\b|class\b|const\b|let\b|var\b)/gm, '$1')
    .replace(/^[ \t]*export\s*(?:\*\s*(?:as\s+[\w$]+\s*)?|\{[^}]*\}\s*)(?:from\s*(['"])[^'"\n]*\1)?[ \t]*;?/gm, '');
}

// The names a module declares at its top level, its imports included; null when it cannot be read.
function moduleNames(src) {
  const body = asBody(src);
  if (moduleParseError(body)) return null;
  return topNames(body, moduleParseError).filter((n) => n !== '__exportDefault');
}

function libraryPath(opts) {
  if (opts.library) return path.resolve(opts.library);
  try {
    const where = JSON.parse(execFileSync(process.execPath, [LOADER, 'where'], { cwd: opts.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
    return where.pageHelpers || null;
  } catch {
    return null;
  }
}

// What a clip or replay script may call: the run's lib/ (with --run), then the kept library's other helpers.
// A kept helper the run's start check left out of lib/ (lib/.kept says FAIL, off or not checked) is set apart.
function moduleSources(opts) {
  const run = opts.run ? path.resolve(opts.run) : null;
  if (run) checkRun(run);
  const library = libraryPath(opts);
  if (!run && !library) throw new Usage('no kept library: run it from inside the checkout under test (the loader names the library), or name --library <folder> or --run <run folder>');
  const lib = run ? readLib(run).map((h) => ({ ...h, from: 'run' })) : [];
  const off = new Map();
  const keptFile = run ? path.join(run, 'lib', '.kept') : null;
  if (keptFile && fs.existsSync(keptFile)) {
    for (const line of fs.readFileSync(keptFile, 'utf8').split('\n')) {
      const [name, , outcome] = line.split('\t');
      if (name && outcome && outcome !== 'ok') off.set(name, outcome);
    }
  }
  const inLib = new Set(lib.map((h) => h.name));
  const kept = helperFiles(library, 'helpers/page/').filter((h) => !inLib.has(h.name)).map((h) => ({ ...h, from: 'library' }));
  return {
    lib,
    kept: kept.filter((h) => !off.has(h.name)),
    off: kept.filter((h) => off.has(h.name)).map((h) => ({ ...h, outcome: off.get(h.name) })),
  };
}

// helpers: one line per helper a clip or replay script may call, or `helpers: none`.
export function moduleHelpers(opts = {}) {
  const src = moduleSources(opts);
  const all = [...src.lib, ...src.kept, ...src.off];
  if (!all.length) return 'helpers: none';
  const replacedBy = new Map();
  for (const h of all) {
    const m = new RegExp(`\\bReplaces (${IDENT})`).exec(h.header);
    if (m && m[1] !== h.name) replacedBy.set(m[1], h.name);
  }
  return all.map((h) => `${h.file}: ${h.header.replace(/^\/\/\s*/, '')}`
    + (replacedBy.has(h.name) ? ` (replaced by ${replacedBy.get(h.name)})` : '')
    + (h.outcome ? ` (off for that run, its start check said ${h.outcome}: never pasted)` : '')
    + (FULFILL.test(inner(h)) ? ' (calls route.fulfill: never pasted)' : '')
    + (retiredHelper(h.name, h.text) ? " (Flawless took it back: never pasted; setup's warm-up fits the new one)" : '')).join('\n');
}

// module: paste the helpers a clip or replay script calls into it. Returns { code, line }, code 0 when built.
export function buildModule(script, opts = {}) {
  if (!script || !/\.mjs$/.test(script)) throw new Usage(`the script is a clip or replay script, a file ending in .mjs, not ${script || 'nothing'}`);
  const file = path.resolve(script);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Usage(`no script at ${file}: write it, then build it`);
  const name = path.basename(file);
  const raw = fs.readFileSync(file, 'utf8');
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const starts = lines.flatMap((l, i) => (l.startsWith(BLOCK_START) ? [i] : []));
  const ends = lines.flatMap((l, i) => (l.trimEnd() === BLOCK_END ? [i] : []));
  if (starts.length > 1 || ends.length > 1 || starts.length !== ends.length || (starts.length && ends[0] < starts[0])) {
    return { code: 1, line: `BROKEN BLOCK ${name}: the pasted helpers sit between one line that starts \`${BLOCK_START}\` and one \`${BLOCK_END}\` line after it; take out what is left of the block and build again` };
  }
  let at = 0;
  let rest = lines;
  if (starts.length) {
    at = starts[0];
    rest = [...lines.slice(0, starts[0]), ...lines.slice(ends[0] + 1)];
  } else {
    while (at < lines.length - 1 && /^\s*(\/\/.*)?$/.test(lines[at])) at++; // after the header comment
  }
  const text = rest.join('\n');
  const own = moduleNames(text) || [];
  const src = moduleSources(opts);
  const pool = [...src.lib, ...src.kept];
  const used = helpersFor(pool.filter((h) => !own.includes(h.name)), [codeOf(text)]);
  const reach = [codeOf(text), ...used.map(inner)].join('\n');
  const off = src.off.find((h) => !own.includes(h.name) && mentions(reach, h.name));
  if (off) return { code: 1, line: `OFF ${name}: ${off.name} was off for that run (its start check said ${off.outcome}), so it is never pasted: write that part in the script under another name, then build again` };
  const fakes = used.find((h) => FULFILL.test(inner(h)));
  if (fakes) return { code: 1, line: `FAKES AN ANSWER ${name}: ${fakes.file} calls route.fulfill, and a clip never fakes the app's answers: write that part in the script without it, then build again` };
  const taken = used.find((h) => retiredHelper(h.name, h.text));
  if (taken) return { code: 1, line: `RETIRED ${name}: ${taken.file} is a helper Flawless took back, ${retiredHelper(taken.name, taken.text)}, so it is never pasted: write that part in the script under another name, or ask the user to run /flawless:setup and say yes to Warm up again${taken.from === 'run' ? ', then build without --run' : ' (it fits the new one), then build again'}` };
  for (const h of used) {
    const mine = own.find((n) => pool.some((p) => p.name === n) && mentions(inner(h), n));
    if (mine) return { code: 1, line: `NAME CLASH ${name}: ${mine} is declared in ${name} and in ${pool.find((p) => p.name === mine).file}, which the pasted ${h.name} calls: rename yours` };
  }
  const declaredIn = new Map(own.map((n) => [n, name]));
  for (const h of used) {
    for (const n of topNames(h.text)) {
      if (declaredIn.has(n)) return { code: 1, line: `NAME CLASH ${name}: ${n} is declared in ${declaredIn.get(n)} and in ${h.file}${declaredIn.get(n) === name ? ': rename yours' : ''}` };
      declaredIn.set(n, h.file);
    }
  }
  const block = [];
  const spans = [];
  if (used.length) {
    const fromWords = [src.lib, src.kept].map((s, i) => (used.some((h) => s.includes(h)) ? ["the run's lib/", 'the kept library'][i] : '')).filter(Boolean).join(' and ');
    block.push(`${BLOCK_START} from ${fromWords}: never edit them here, build the script again ----`);
    for (const h of used) {
      spans.push({ file: h.file, start: at + block.length + 1, end: at + block.length + h.text.split('\n').length });
      block.push(...h.text.split('\n'));
    }
    block.push(BLOCK_END);
  }
  const out = [...rest.slice(0, at), ...block, ...rest.slice(at)].join('\n');
  if (out !== raw) fs.writeFileSync(file, out);
  const words = ['run', 'library'].map((from) => {
    const names = used.filter((h) => h.from === from).map((h) => h.name);
    return names.length ? `${names.join(', ')} from ${from === 'run' ? "the run's lib/" : 'the kept library'}` : '';
  }).filter(Boolean).join(', ');
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (r.status === 0) return { code: 0, line: `built ${name}: helpers ${words || 'none'}; syntax ok` };
  const err = String(r.stderr || r.stdout || r.error || '');
  const line = Number(/:(\d+)\s*$/.exec(err.split('\n')[0])?.[1]) || null;
  const msg = /^SyntaxError: (.*)$/m.exec(err)?.[1] || err.trim().split('\n').pop();
  const dup = /^Identifier '(.+)' has already been declared$/.exec(msg);
  const theirs = dup && used.find((h) => h.name === dup[1]);
  if (theirs) return { code: 1, line: `NAME CLASH ${name}: ${dup[1]} is declared in ${name} and in ${theirs.file}: rename yours` };
  const span = line && spans.find((s) => line >= s.start && line <= s.end);
  return { code: 1, line: `SYNTAX ERROR ${name}: ${msg}${line ? ` at line ${line} of ${name}` : ''}${span ? `, in the pasted ${span.file}` : ''}` };
}


// The parts kept-helpers.mjs (the project's kept library) shares with this builder.
export { IDENT, HEADER, FULFILL, normal, parseError, topNames, mentions, readLib, helpersFor, runsAtLoad };

// The flags of module and helpers: --run <folder> and --library <folder>; the rest is positional.
function moduleArgs(args) {
  const out = { rest: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--run' || a === '--library') {
      const v = args[++i];
      if (!v || v.startsWith('--')) throw new Usage(`${a} takes a folder`);
      out[a.slice(2)] = v;
    } else if (a.startsWith('--')) {
      throw new Usage(`no flag ${a}: module and helpers take --run <run folder> and --library <folder>`);
    } else {
      out.rest.push(a);
    }
  }
  return out;
}

function isMain() {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (isMain()) {
  const [cmd, run, ...rest] = process.argv.slice(2);
  const usage = 'usage: node page-script.mjs make <run folder> <script.js> <part> [<part> ...] | add <run folder> (helper on stdin) | list <run folder> | module <script.mjs> [--run <run folder>] [--library <folder>] | helpers [--run <run folder>] [--library <folder>]';
  const stdin = () => {
    if (process.stdin.isTTY) throw new Usage('stdin is a terminal: pipe the text in with a heredoc');
    return fs.readFileSync(0, 'utf8');
  };
  try {
    if (cmd === 'make') {
      const [out, ...parts] = rest;
      const r = make(run, out, parts, stdin);
      console.log(r.line);
      process.exitCode = r.code;
    } else if (cmd === 'add' && rest.length === 0) {
      console.log(add(run, stdin()));
    } else if (cmd === 'list' && rest.length === 0) {
      console.log(list(run));
    } else if (cmd === 'module') {
      const a = moduleArgs(process.argv.slice(3));
      if (a.rest.length !== 1) throw new Usage(usage);
      const r = buildModule(a.rest[0], { run: a.run, library: a.library, cwd: process.cwd() });
      console.log(r.line);
      process.exitCode = r.code;
    } else if (cmd === 'helpers') {
      const a = moduleArgs(process.argv.slice(3));
      if (a.rest.length) throw new Usage(usage);
      console.log(moduleHelpers({ run: a.run, library: a.library, cwd: process.cwd() }));
    } else {
      throw new Usage(usage);
    }
  } catch (e) {
    if (e instanceof Refused) { console.log(e.message); process.exitCode = e.code; } else { console.log(`page-script: ${e.message}`); process.exitCode = 2; }
  }
}
