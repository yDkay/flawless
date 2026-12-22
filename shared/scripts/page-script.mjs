#!/usr/bin/env node
// Builds the browser scripts of a run from the run's shared helpers and each script's own parts, and adds
// helpers to the run's lib/ folder, so the browser subagents of one run write a helper once, not once per group.
//
//   node page-script.mjs make <run folder> <script.js> <part> [<part> ...]   build one script; a part of - is stdin
//   node page-script.mjs add <run folder>                                     add the helper read from stdin to lib/
//   node page-script.mjs list <run folder>                                    one line per helper: its file and header
// sync: leave out from here
//   node page-script.mjs --self-test
// sync: leave out to here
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

// sync: leave out from here
async function selfTest() {
  const run = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'page-script-test-')));
  let failed = 0;
  const expect = (name, got, want) => {
    const ok = want instanceof RegExp ? want.test(String(got)) : JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(got)}, want ${want instanceof RegExp ? want : JSON.stringify(want)}`}`);
  };
  const tryAdd = (src) => { try { return { code: 0, line: add(run, src) }; } catch (e) { return { code: e.code || 2, line: e.message }; } };
  const tryMake = (out, parts, stdin = '') => { try { return make(run, out, parts, () => stdin); } catch (e) { return { code: 2, line: e.message }; } };
  const read = (f) => fs.readFileSync(path.join(run, f), 'utf8');
  const dialog = [
    '// dialogNamed(page, title): the open dialog whose text holds title, once it shows (10 s). Touches: any dialog.',
    'const dialogNamed = async (page, title) => {',
    "  const d = page.getByRole('dialog').filter({ hasText: title });",
    '  await d.waitFor({ timeout: 10000 });',
    '  return d;',
    '};',
  ].join('\n');
  const dialogV2 = [
    '// dialogNamedV2(page, title): the open dialog named title (15 s). Replaces dialogNamed: 10 s was too short on a cold start. Touches: any dialog.',
    'const dialogNamedV2 = async (page, title) => {',
    "  const d = page.getByRole('dialog', { name: title });",
    '  await d.waitFor({ timeout: 15000 });',
    '  return d;',
    '};',
  ].join('\n');
  const title = [
    '// pageTitle(page): the page title, read once. Touches: any page.',
    'async function pageTitle(page) {',
    '  const t = await page.title();',
    '  return t;',
    '}',
  ].join('\n');
  const greeting = [
    '// greeting(page): the page title after the word hello, through pageTitle. Touches: any page.',
    "const greeting = async (page) => 'hello ' + await pageTitle(page);",
  ].join('\n');
  try {
    expect('list on a new run folder', list(run), 'lib: none');
    expect('add a helper', tryAdd(dialog), { code: 0, line: 'added lib/dialogNamed.js: dialogNamed(page, title): the open dialog whose text holds title, once it shows (10 s). Touches: any dialog.' });
    expect('the helper is on disk as given', read('lib/dialogNamed.js'), `${dialog}\n`);
    expect('a second add of the same name is refused as existing', tryAdd(dialog.replace('10000', '5000')).code, 3);
    expect('and the file stays as the first add wrote it', read('lib/dialogNamed.js'), `${dialog}\n`);
    expect('a helper with no header is refused', tryAdd('const x = async (page) => 1;').line, /first line is the header/);
    expect('a header without Touches is refused', tryAdd('// x(page): one.\nconst x = async (page) => 1;').line, /first line is the header/);
    expect('a helper that declares two names is refused', tryAdd('// a(page): a. Touches: any page.\nconst a = 1;\nconst b = 2;').line, /one helper per file: this one declares a, b/);
    expect('a header that names another helper is refused', tryAdd('// a(page): a. Touches: any page.\nconst b = async (page) => 1;').line, /declares b at its top level and its header names a/);
    expect('a helper that acts on the page when a script loads is refused',
      tryAdd("// watchAll(page): every response. Touches: any page.\nconst watchAll = [];\npage.on('response', (r) => watchAll.push(r));").line, /one helper per file|uses page\.on when the script loads/);
    expect('a helper whose only name acts on the page at load is refused',
      tryAdd("// seen(page): every response. Touches: any page.\nconst seen = page.on('response', () => {});").line, /uses page\.on when the script loads/);
    expect('a helper that waits when a script loads is refused',
      tryAdd('// stuck(page): never. Touches: any page.\nconst stuck = await new Promise(() => {});').line, /waits on something when the script loads/);
    expect('a helper with a syntax error is refused', tryAdd('// broken(page): no. Touches: any page.\nconst broken = async (page) => { ;').line, /^broken: syntax error/);
    expect('add a helper declared as a function', tryAdd(title).code, 0);
    expect('add a helper that uses another one', tryAdd(greeting).code, 0);
    expect('a new version under a new name is added', tryAdd(dialogV2).code, 0);
    expect('list names every helper and marks the replaced one', list(run).split('\n'), [
      'lib/dialogNamed.js: dialogNamed(page, title): the open dialog whose text holds title, once it shows (10 s). Touches: any dialog. (replaced by dialogNamedV2)',
      'lib/dialogNamedV2.js: dialogNamedV2(page, title): the open dialog named title (15 s). Replaces dialogNamed: 10 s was too short on a cold start. Touches: any dialog.',
      'lib/greeting.js: greeting(page): the page title after the word hello, through pageTitle. Touches: any page.',
      'lib/pageTitle.js: pageTitle(page): the page title, read once. Touches: any page.',
    ]);
    fs.writeFileSync(path.join(run, 'g1-data.snippet'), "  const log = [];\n  const PREFIX = 'QA-G1-';\n");
    expect('make builds a script from the helpers it uses and its parts',
      tryMake('item-1.js', ['g1-data.snippet', '-'], "  log.push(await greeting(page));\n  log.push(PREFIX);\n  return log.join('\\n');\n"),
      { code: 0, line: 'built item-1.js: lib greeting, pageTitle; 2 parts; syntax ok' });
    const text = read('item-1.js');
    expect('the script opens as run-code takes it', text.split('\n')[0], 'async page => {');
    expect('and closes the function', text.trimEnd().split('\n').pop(), '}');
    expect('the pieces come in order, each named', text.split('\n').filter((l) => l.startsWith('// ---- ')),
      ['// ---- lib/greeting.js', '// ---- lib/pageTitle.js', '// ---- part: g1-data.snippet', '// ---- part: stdin']);
    expect('a helper the parts do not use stays out', text.includes('dialogNamed'), false);
    const fn = vm.runInNewContext(`(${text})`, {});
    expect('the built script runs and returns what its body returns', await fn({ title: async () => 'Demo' }), 'hello Demo\nQA-G1-');
    expect('a new version does not pull in the one it replaces',
      tryMake('item-2.js', ['-'], "  return dialogNamedV2(page, 'Invite');\n").line, 'built item-2.js: lib dialogNamedV2; 1 part; syntax ok');
    expect('a syntax error names the part and its line',
      tryMake('item-3.js', ['g1-data.snippet', '-'], "  log.push(1;\n  return log.join('');\n").line,
      /^SYNTAX ERROR item-3\.js: .* at line 1 of stdin \(line \d+ of item-3\.js\)$/);
    expect('the script is written even then, so its lines can be read', fs.existsSync(path.join(run, 'item-3.js')), true);
    expect("a part that declares a lib helper's name is a clash",
      tryMake('item-4.js', ['-'], "  const pageTitle = 'mine';\n  return greeting(page);\n").line,
      /^NAME CLASH item-4\.js: pageTitle is declared in lib\/pageTitle\.js and in stdin/);
    expect('two parts that declare one name are a clash, a function too',
      tryMake('item-5.js', ['g1-data.snippet', '-'], '  function PREFIX() {}\n  return 1;\n').line,
      /^NAME CLASH item-5\.js: PREFIX is declared in g1-data\.snippet and in stdin/);
    expect('a part that is a whole function is refused', tryMake('item-6.js', ['-'], 'async page => {\n  return 1;\n}\n').line, /is a whole function/);
    expect('a missing part is a usage error', tryMake('item-7.js', ['nope.snippet']).code, 2);
    expect('a script name with a folder is refused', tryMake('lib/item-8.js', ['-'], 'return 1;').code, 2);
    expect('a script name Claude Code keeps is refused', tryMake('summary-1.js', ['-'], 'return 1;').code, 2);
    expect('a script with no helper calls takes no lib', tryMake('item-9.js', ['-'], 'return 1;').line, 'built item-9.js: lib none; 1 part; syntax ok');
    fs.writeFileSync(path.join(run, 'lib', 'handMade.js'), '// handMade(page): written by hand. Touches: any page.\nconst sharedName = 1;\n');
    expect('a name a hand-written lib file declares is refused', tryAdd('// sharedName(page): x. Touches: any page.\nconst sharedName = (page) => 1;').line, /already declared in lib\/handMade\.js/);
    fs.unlinkSync(path.join(run, 'lib', 'handMade.js'));
    const lock = path.join(run, 'lib', '.lock');
    fs.mkdirSync(lock);
    const old = new Date(Date.now() - 60000);
    fs.utimesSync(lock, old, old);
    expect('a lock left by an add that died is taken over', tryAdd('// lateHelper(page): x. Touches: any page.\nconst lateHelper = (page) => 1;').code, 0);
    expect('the lock is gone after an add', fs.existsSync(lock), false);
    for (const [name, put, why] of [
      ['a file', () => { fs.writeFileSync(lock, 'x'); fs.utimesSync(lock, old, old); }, 'ENOTDIR'],
      ['a folder that holds a file', () => { fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'mine.txt'), 'mine'); fs.utimesSync(lock, old, old); }, 'ENOTEMPTY'],
      ['a link to nowhere', () => fs.symlinkSync(path.join(run, 'nowhere'), lock), 'ENOENT'],
    ]) {
      put();
      const t0 = Date.now();
      const cpu = process.cpuUsage();
      let said = 'it ran';
      try { withLock(run, () => {}, 600); } catch (e) { said = e.message; }
      const spent = process.cpuUsage(cpu);
      expect(`${name} in the lock's place: given up at the deadline, named, not busy, left there`, [said.startsWith(`the lock ${lock} cannot be removed (${why})`) || said, Date.now() - t0 < 5000, (spent.user + spent.system) / 1000 < 400, !!fs.lstatSync(lock, { throwIfNoEntry: false })], [true, true, true, true]);
      // Not rmSync alone: Node 23.0 to 24.13.0 and 25.0 to 25.3 leave a link to nowhere in place (nodejs/node#61020).
      try { fs.unlinkSync(lock); } catch { fs.rmSync(lock, { recursive: true, force: true }); }
    }
    fs.mkdirSync(lock);
    {
      const waiting = spawn(process.execPath, [fileURLToPath(import.meta.url), 'add', run], { stdio: ['pipe', 'ignore', 'ignore'] });
      waiting.stdin.end('// waits(page): x. Touches: any page.\nconst waits = (page) => 1;\n');
      const ended = new Promise((done) => waiting.on('exit', (code, signal) => done(signal || code)));
      await new Promise((done) => setTimeout(done, 1500));
      waiting.kill('SIGTERM');
      const how = await Promise.race([ended, new Promise((done) => { setTimeout(() => done('still running'), 5000).unref(); })]);
      waiting.kill('SIGKILL');
      expect('SIGTERM ends an add that waits for the lock', how, 'SIGTERM');
    }
    fs.rmdirSync(lock);

    // The module mode: clip and replay scripts.
    const library = path.join(run, 'library');
    fs.mkdirSync(library);
    const kept = {
      'toCents.js': [
        '// toCents(text): an amount like "$1,234.50" in whole cents, or null. Touches: any amount text. Checked on 271f771 (2026-11-07).',
        'const toCents = (t) => {',
        '  const m = /^\\$([\\d,]+)\\.(\\d{2})$/.exec(String(t).trim());',
        "  return m ? Number(m[1].replace(/,/g, '')) * 100 + Number(m[2]) : null;",
        '};',
        "// check: if (toCents('$1,234.50') !== 123450) throw new Error('wrong cents');",
        "// check: return 'amounts read';",
      ],
      'readTotal.js': [
        '// readTotal(page): the total the page shows, in whole cents, through toCents. Touches: src/total.js. Checked on 271f771 (2026-11-07).',
        'const readTotal = async (page) => toCents(await page.total());',
        '// check: return String(await readTotal(page));',
      ],
      'fakeTotal.js': [
        '// fakeTotal(page): answers every total request with 0. Touches: any page. Not checked yet.',
        "const fakeTotal = async (page) => page.route('**/total', (route) => route.fulfill({ status: 200, body: '0' }));",
        "// check: return 'faked';",
      ],
      'offHelper.js': [
        '// offHelper(page): the page title. Touches: any page. Checked on 271f771 (2026-11-07).',
        'const offHelper = async (page) => page.title();',
        '// check: return await offHelper(page);',
      ],
      'greeting.js': [
        '// greeting(page): the word hi. Touches: any page. Checked on 271f771 (2026-11-07).',
        "const greeting = async (page) => 'hi';",
        "// check: return await greeting(page);",
      ],
    };
    for (const [f, ls] of Object.entries(kept)) fs.writeFileSync(path.join(library, f), `${ls.join('\n')}\n`);
    const repros = path.join(run, 'repros');
    fs.mkdirSync(repros);
    const script = (n, ls) => { const f = path.join(repros, `defect-${n}.mjs`); fs.writeFileSync(f, `${ls.join('\n')}\n`); return f; };
    const tryModule = (f, o = {}) => { try { return buildModule(f, { library, ...o }); } catch (e) { return { code: 2, line: e.message }; } };
    const lineOf = (f, i) => fs.readFileSync(f, 'utf8').split('\n')[i];
    const d1 = script(1, [
      '// T defect 1, written for replay on 271f771: the total is wrong.',
      '// Writes nothing.',
      "import path from 'node:path';",
      'export const total = async (page) => readTotal(page);',
      "export default { kind: 'bug', title: 'Defect 1: x', expected: 'a', actual: 'b', run: async ({ page }) => readTotal(page) };",
    ]);
    expect('module pastes the helpers a script calls, and the ones those call',
      tryModule(d1), { code: 0, line: 'built defect-1.mjs: helpers readTotal, toCents from the kept library; syntax ok' });
    const built = fs.readFileSync(d1, 'utf8');
    expect('the block goes after the header comment', [lineOf(d1, 1), lineOf(d1, 2).startsWith(BLOCK_START)], ['// Writes nothing.', true]);
    expect('the headers stay and the check lines are left out', [built.includes('Checked on 271f771 (2026-11-07).'), built.includes('// check:')], [true, false]);
    expect('a helper the script does not reach stays out', built.includes('fakeTotal') || built.includes('offHelper'), false);
    const mod = await import(`${pathToFileURL(d1).href}?t=1`);
    expect('the built module loads and its helpers run', await mod.total({ total: async () => '$12.50' }), 1250);
    expect('a rebuild of an unchanged script changes nothing', [tryModule(d1).code, fs.readFileSync(d1, 'utf8') === built], [0, true]);
    fs.appendFileSync(d1, "export const half = (t) => toCents(t) / 2;\n");
    expect('a rebuild after an edit keeps the edit', tryModule(d1).code, 0);
    const again = fs.readFileSync(d1, 'utf8');
    expect('and replaces only its own block', [again.split('\n').filter((l) => l.startsWith(BLOCK_START)).length, again.endsWith('export const half = (t) => toCents(t) / 2;\n'), again.replace('export const half = (t) => toCents(t) / 2;\n', '') === built], [1, true, true]);
    const d2 = script(2, ['// T defect 2.', 'const toCents = (t) => 5;', "export default { run: async () => toCents('x') };"]);
    const d2before = fs.readFileSync(d2, 'utf8');
    expect('a helper the script declares itself is not pasted', [tryModule(d2).line, fs.readFileSync(d2, 'utf8') === d2before], ['built defect-2.mjs: helpers none; syntax ok', true]);
    const d3 = script(3, ['// T defect 3.', 'const toCents = (t) => 5;', 'export default { run: async ({ page }) => readTotal(page) };']);
    const d3before = fs.readFileSync(d3, 'utf8');
    expect('a name the script declares that a pasted helper calls is a clash',
      tryModule(d3).line, 'NAME CLASH defect-3.mjs: toCents is declared in defect-3.mjs and in helpers/page/toCents.js, which the pasted readTotal calls: rename yours');
    expect('and the script is left as it was', fs.readFileSync(d3, 'utf8') === d3before, true);
    const d4 = script(4, ['// T defect 4.', 'export default { run: async ({ page }) => greeting(page) };']);
    expect("with --run, a helper comes from the run's lib/ first",
      tryModule(d4, { run }).line, "built defect-4.mjs: helpers greeting, pageTitle from the run's lib/; syntax ok");
    expect("and is the run's version", [fs.readFileSync(d4, 'utf8').includes("'hello ' + await pageTitle(page)"), fs.readFileSync(d4, 'utf8').includes("'hi'")], [true, false]);
    fs.writeFileSync(path.join(run, 'lib', '.kept'), 'offHelper\tabc\tFAIL\n');
    const d5 = script(5, ['// T defect 5.', 'export default { run: async ({ page }) => [await offHelper(page), toCents("$1.00")] };']);
    expect("a kept helper that was off for the run is refused, not pasted",
      tryModule(d5, { run }).line, 'OFF defect-5.mjs: offHelper was off for that run (its start check said FAIL), so it is never pasted: write that part in the script under another name, then build again');
    fs.writeFileSync(d5, "// T defect 5.\nexport default { run: async ({ page }) => toCents('$1.00') };\n");
    expect('with --run, a helper lib/ lacks comes from the kept library',
      tryModule(d5, { run }).line, 'built defect-5.mjs: helpers toCents from the kept library; syntax ok');
    const d6 = script(6, ['// T defect 6.', 'export default { run: async ({ page }) => fakeTotal(page) };']);
    expect('a helper that answers a request itself is refused',
      tryModule(d6).line, "FAKES AN ANSWER defect-6.mjs: helpers/page/fakeTotal.js calls route.fulfill, and a clip never fakes the app's answers: write that part in the script without it, then build again");
    const d7 = script(7, ['// T defect 7.', 'export default { run: async ({ page }) => { readTotal(page; } };']);
    const r7 = tryModule(d7);
    const at7 = Number(/ at line (\d+) of defect-7\.mjs$/.exec(r7.line)?.[1]);
    expect('a syntax error names the line of the built script', [r7.code, /^SYNTAX ERROR defect-7\.mjs: /.test(r7.line), lineOf(d7, at7 - 1)], [1, true, 'export default { run: async ({ page }) => { readTotal(page; } };']);
    const d8 = script(8, ['// T defect 8.', `${BLOCK_START} from the kept library ----`, 'const x = 1;', 'export default {};']);
    expect('a block with no end line is refused', tryModule(d8).line, /^BROKEN BLOCK defect-8\.mjs: /);
    expect('a script that is not a .mjs file is a usage error', tryModule(path.join(repros, 'defect-9.js')).code, 2);
    expect('a module\'s own names, imports and exports included',
      moduleNames("import fs from 'node:fs';\nimport { a, b as c } from 'x';\nimport * as ns from 'y';\nexport const d = 1;\nfunction e() { const inner = 2; }\nconst u = import.meta.url;\nexport default { run() { const deeper = 1; } };").sort(),
      ['a', 'c', 'd', 'e', 'fs', 'ns', 'u']);
    const listing = moduleHelpers({ run, library }).split('\n');
    expect('helpers lists the run\'s lib/ first, then the library\'s other helpers', [listing[0].startsWith('lib/dialogNamed.js: '), listing.some((l) => l.startsWith('helpers/page/greeting.js'))], [true, false]);
    expect('and marks what is never pasted', [listing.find((l) => l.startsWith('helpers/page/offHelper.js')).endsWith('(off for that run, its start check said FAIL: never pasted)'), listing.find((l) => l.startsWith('helpers/page/fakeTotal.js')).endsWith('(calls route.fulfill: never pasted)')], [true, true]);
  } catch (e) {
    failed++;
    console.log(`FAIL the self-test stopped: ${e.message}`);
  } finally {
    fs.rmSync(run, { recursive: true, force: true });
  }
  console.log(failed ? `${failed} failed` : 'all passed');
  return failed;
}
// sync: leave out to here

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
    // sync: leave out from here
    } else if (cmd === '--self-test') {
      selfTest().then((failed) => { process.exitCode = failed ? 1 : 0; });
    // sync: leave out to here
    } else {
      throw new Usage(usage);
    }
  } catch (e) {
    if (e instanceof Refused) { console.log(e.message); process.exitCode = e.code; } else { console.log(`page-script: ${e.message}`); process.exitCode = 2; }
  }
}
