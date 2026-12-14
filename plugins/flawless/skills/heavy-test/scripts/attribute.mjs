#!/usr/bin/env node
// Generated from shared/scripts/attribute.mjs by tools/sync.mjs. Edit the source, not this copy.
// Mechanical attribution: is a defect's cause line in code this branch changed?
//
//   node attribute.mjs [--repo <dir>] --base <sha> --head <sha> <file>:<line>[-<line>] ...
//   node attribute.mjs [--repo <dir>] --base <sha> --worktree <file>:<line>[-<line>] ...
//   node attribute.mjs --self-test
//
// <file> is repo-relative (an absolute path inside the repo is accepted), and <line> is a line
// number in the head version (the recorded sha, or the working tree with --worktree). --base is
// the merge base every blame reads (or, for a re-test, the anchor its delta starts from).
// Give the cause line itself, the first wrong step, not the lines of the path that reaches it.
//
// One line per cause, then one RESULT line:
//   <file>:<lines> | introduced | hunk +<start>,<count>                (or: new file, not tracked)
//   <file>:<lines> | moved code | hunk +<start>,<count>, the same lines are removed elsewhere in the diff
//   <file>:<lines> | moved code | hunk +<start>,<count>, the same line the diff removes at base <file>:<line>
//   <file>:<lines> | moved code | hunk +<start>,<count>, an edited copy of the line the diff removes at base <file>:<line>
//   <file>:<lines> | unchanged | base <file>:<line>                    (plus a note, below)
//   <file>:<lines> | whitespace changed | base <file>:<line>; <where> (the spacing may carry meaning)
//   <file>:<lines> | deleted by the branch | base <file>:<line>       (the file is gone at head)
//   <file>:<lines> | not found at head
//   RESULT: introduced | unchanged since base | needs judgment (<why>) | error
//
// "introduced": a cause line is an added or rewritten line of the diff. Whitespace-only changes do
// not count, except in files where indentation is syntax (Python, YAML, and the like). "unchanged
// since base": every cause line was already on the base, so the finding is pre-existing or exposed
// (an old fault reached through a new path), and only that choice needs judgment; an "unchanged"
// line notes a whitespace-only change on it, which is only ever re-indentation, or spacing between
// the tokens of a code file that changes no token. Any other whitespace-only change is "whitespace
// changed" and needs judgment: spacing inside quoted text, a template or a pattern, spacing that
// joins or splits words, indentation inside a multi-line string, or spacing inside a line of a file
// where it can carry meaning (markup, styles, SQL, Markdown, and any file type not listed below).
// "needs judgment" covers the cases git alone cannot settle. Whitespace: see above; the reader
// compares the two lines and decides whether the change alters what the line does. Moved code: most of the hunk's lines are lines the diff removes elsewhere, or every code
// line at the cause is a copy of a line the diff removes within 40 lines in another hunk of the
// same file, the same or edited (the same call with a renamed variable, a dropped argument, or
// hoisted out of a block), so the code is old even though the lines are new, and an edited copy
// may or may not be what fails; a rewrite inside one hunk stays introduced. Lines deleted right at
// the cause: a removed guard leaves the next line unchanged. A cause in a file the branch deleted:
// its line number is then the base's. A cause not found at head makes the RESULT error, unless
// another cause is introduced, which settles it. A cause pasted from prose with a parenthesis, a bracket, a quote, or a
// trailing comma or full stop around it is read without them.
//
// Exit 0 with a RESULT other than error; 3 when the RESULT is error because a cause was not found
// at head; 2 on a usage or git error. Read-only: it runs git diff, git show and git rev-parse, never a checkout. The diff is
// forced to a/ and b/ prefixes and unquoted paths, so a user's git config cannot change what it reads.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, writeFileSync, rmSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function usage(msg) {
  if (msg) console.error(`attribute: ${msg}`);
  console.error('usage: node attribute.mjs [--repo <dir>] --base <sha> (--head <sha> | --worktree) <file>:<line>[-<line>] ...');
  process.exit(2);
}

function git(repo, args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', ['-c', 'core.quotePath=false', '-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    if (allowFail) return null;
    console.error(`attribute: git ${args.join(' ')} failed: ${(e.stderr || e.message).toString().trim().split('\n')[0]}`);
    process.exit(2);
  }
}

// Parse `git diff -U0` output into, per head path: its hunks (with the lines each removes), its base
// path, and whether it is new. Also every removed line, by file and hunk, for the moved-code test.
export function parseDiff(text) {
  const files = new Map();
  let cur = null;
  let hunk = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('diff --git ')) {
      const m = line.match(/^diff --git a\/(.*) b\/(.*)$/);
      cur = { headPath: m ? m[2] : null, basePath: m ? m[1] : null, isNew: false, deleted: false, hunks: [] };
      hunk = null;
      if (cur.headPath) files.set(cur.headPath, cur);
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('new file mode')) cur.isNew = true;
    else if (line.startsWith('deleted file mode')) cur.deleted = true;
    else if (line.startsWith('rename from ')) cur.basePath = line.slice('rename from '.length);
    else if (line.startsWith('rename to ')) {
      files.delete(cur.headPath);
      cur.headPath = line.slice('rename to '.length);
      files.set(cur.headPath, cur);
    } else if (line.startsWith('--- ') && !hunk) {
      if (line === '--- /dev/null') cur.isNew = true;
    } else if (line.startsWith('+++ ') && !hunk) {
      if (line === '+++ /dev/null') cur.deleted = true;
    } else if (line.startsWith('@@')) {
      const m = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      hunk = m ? { a: +m[1], b: m[2] === undefined ? 1 : +m[2], c: +m[3], d: m[4] === undefined ? 1 : +m[4], removed: [] } : null;
      if (hunk) cur.hunks.push(hunk);
    } else if (hunk && line.startsWith('-')) {
      const t = line.slice(1).trim();
      if (t) hunk.removed.push(t);
      // With -U0 a hunk's removed lines are the base lines a, a+1, ... in order.
      hunk.removedLines = hunk.removedLines || [];
      hunk.removedLines.push({ t, n: hunk.a + hunk.removedLines.length });
    }
  }
  return files;
}

// Whether head line L was added, and if not, its line number on the base.
export function locate(hunks, L) {
  let shift = 0;
  for (const h of hunks) {
    if (h.d > 0 && L >= h.c && L <= h.c + h.d - 1) return { added: true, hunk: h };
    const before = h.d > 0 ? h.c + h.d - 1 < L : h.c < L;
    if (before) shift += h.b - h.d;
  }
  return { added: false, baseLine: L + shift };
}

function meaningful(t) {
  return t.length >= 12 && /[A-Za-z0-9]/.test(t);
}

// Words that say nothing about which code a line is: keywords and literals of the usual languages.
const KEYWORDS = new Set(('const let var await async return if else for while do switch case break continue function class new this super ' +
  'null undefined true false typeof instanceof in of void delete try catch finally throw import export from default as yield static ' +
  'public private protected readonly def self none elif and or not is lambda pass with nil end then fn pub mut func').split(' '));
const STRING = /(['"`])(?:\\.|(?!\1).)*\1/g;
const code = (t) => t.replace(STRING, ' ');
const words = (t) => new Set((code(t).match(/[A-Za-z_$][\w$]*/g) || []).filter((w) => !KEYWORDS.has(w.toLowerCase())));
const calls = (t) => new Set([...code(t).matchAll(/([A-Za-z_$][\w$]*)\s*(?:<[^<>()]*>)?\s*\(/g)].map((m) => m[1]).filter((w) => !KEYWORDS.has(w.toLowerCase())));
const strings = (t) => (t.match(STRING) || []).sort().join('\n');
const isComment = (t) => /^(\/\/|\/\*|\*|#(?!!)|--|<!--)/.test(t);

// A copy, the same or edited: the same operation, perhaps with its surroundings changed (a variable
// renamed, an argument dropped, the call hoisted out of a block). Both lines call one function with
// a long name, hold the same quoted text, and share at least half of their words. A line with no
// such call (an argument, a brace, an assignment) is too common to count as a copy. The call test
// reads one level of type arguments: a call with nested ones (`f<Map<K, V>>(x)`) is not seen as a
// call, and a comparison such as `limit < max && total > (x)` may read as one. Both cases can only
// keep a line introduced, never make it moved code.
function editedCopy(a, b) {
  if (!meaningful(a) || !meaningful(b) || strings(a) !== strings(b)) return false;
  const ca = calls(a), cb = calls(b);
  if (![...ca].some((c) => c.length >= 8 && cb.has(c))) return false;
  const wa = words(a), wb = words(b);
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return (2 * shared) / (wa.size + wb.size) >= 0.5;
}

// How far (in base lines) an edited copy may sit from where the cause's hunk starts on the base.
const NEAR = 40;

const INDENT_SYNTAX =/\.(py|pyi|yaml|yml|coffee|pug|jade|haml|slim|sass|styl|nim|fs)$|(^|\/)Makefile$/;

// Whitespace that changes no token. In these code files, spacing between tokens is formatting: a space
// added after a comma or around an operator, or a run of spaces made longer or shorter. Spacing inside a
// quoted text, a template, or a pattern is not, and neither is spacing that joins or splits a word.
// Files where spacing outside quotes can change meaning (Ruby and Swift operators, JSX text, markup,
// selectors, SQL, Markdown) are not on the list, so a change inside one of their lines needs judgment.
const TOKEN_CODE = /\.(m?js|cjs|ts|mts|cts|java|kts?|scala|go|rs|c|h|cc|cpp|cxx|hpp|hh|cs|php|dart|json|jsonc|groovy|gradle)$/i;
// Where indentation can carry meaning without being syntax.
const INDENT_MEANING = /\.(md|mdx|markdown|rst)$/i;
// Multi-line strings that keep their indentation: backtick templates and raw strings, and triple quotes.
const BACKTICK_STRINGS = /\.(m?js|cjs|jsx|ts|mts|cts|tsx|vue|svelte|go)$/i;
const TRIPLE_STRINGS = /\.(java|kts?|scala|swift|dart|groovy|cs)$/i;
const TAG = /<\/?[A-Za-z][\w.:-]*(?:\s[^<>]*)?\/?>/;
// A slash where an expression starts reads as a pattern literal (/a b/), not a division.
const PATTERN_START = /(?:^|[=(,:[!&|?{};]|\breturn)\s*\/(?![/*])/;
const tokensOf = (t) => (code(t).match(/[A-Za-z0-9_$]+|\S/g) || []).join('\u0000');
const quotedOf = (t) => (t.match(STRING) || []).join('\n');

// Whether a head line sits inside a multi-line string that started on an earlier line: an odd number of
// unescaped backticks (or of triple quotes) above it. A comment holding one unpaired backtick can make a
// line look inside one; that only ever sends it to judgment.
function insideMultiline(f, lines, L) {
  const fence = BACKTICK_STRINGS.test(f) ? /(?<!\\)`/g : TRIPLE_STRINGS.test(f) ? /"""/g : null;
  if (!fence) return false;
  let n = 0;
  for (let i = 0; i < L - 1; i++) n += ((lines[i] || '').match(fence) || []).length;
  return n % 2 === 1;
}

// Why a whitespace-only change on a line may carry meaning, or null when it is formatting.
export function whitespaceMeaning(f, head, base, inside) {
  if (head === base) return null;
  if (inside) return 'indentation or spacing inside a multi-line string';
  if (head.trim() === base.trim()) return INDENT_MEANING.test(f) ? 'indentation in a file where it can carry meaning' : null;
  if (quotedOf(head) !== quotedOf(base)) return 'spacing inside quoted text';
  if (!TOKEN_CODE.test(f)) return 'spacing inside the line, in a file where it can carry meaning';
  if (TAG.test(head) || TAG.test(base)) return 'spacing in a line with markup, where it can carry meaning';
  if (PATTERN_START.test(code(head)) || PATTERN_START.test(code(base))) return 'spacing in a line with a pattern literal';
  if (/^\s*#\s*define\b/.test(head)) return 'spacing in a macro definition';
  if (tokensOf(head) !== tokensOf(base)) return 'spacing that joins or splits words';
  return null;
}

export function attribute({ repo, base, head, worktree, causes }) {
  const top = git(repo, ['rev-parse', '--show-toplevel']).trim();
  const diffFor = (ws) => {
    const args = ['diff', '-U0', '-M', ws, '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', base];
    if (!worktree) args.push(head);
    args.push('--');
    return parseDiff(git(top, args));
  };
  const filesW = diffFor('-w');                       // whitespace ignored
  const filesE = diffFor('--ignore-space-at-eol');    // indentation counts
  // Every removed line of the diff, with where it was removed, for the moved-code test.
  const removedAt = new Map();
  for (const [f, e] of filesE) e.hunks.forEach((h, i) => h.removed.forEach((t) => { if (!removedAt.has(t)) removedAt.set(t, []); removedAt.get(t).push(`${f}#${i}`); }));
  const headText = new Map();
  const readHead = (f) => {
    if (headText.has(f)) return headText.get(f);
    let t = null;
    if (worktree) t = existsSync(path.join(top, f)) ? readFileSync(path.join(top, f), 'utf8') : null;
    else t = git(top, ['show', `${head}:${f}`], { allowFail: true });
    headText.set(f, t);
    return t;
  };
  const onBase = (f) => git(top, ['cat-file', '-e', `${base}:${f}`], { allowFail: true }) !== null;
  const baseText = new Map();
  const baseLineOf = (f, n) => {
    if (!baseText.has(f)) {
      const t = git(top, ['show', `${base}:${f}`], { allowFail: true });
      baseText.set(f, t === null ? null : t.split('\n'));
    }
    const ls = baseText.get(f);
    return ls ? ls[n - 1] ?? null : null;
  };

  const out = [];
  let anyIntroduced = false, anyMissing = false;
  const judge = new Set();
  for (const given of causes) {
    // A cause copied from prose may carry a parenthesis, bracket, quote, or a trailing comma or stop.
    const raw = given.trim().replace(/^[(\[`'"]+/, '').replace(/[)\]`'",.;]+$/, '');
    const m = raw.match(/^(.*):(\d+)(?:-(\d+))?$/);
    if (!m) usage(`not a <file>:<line> cause: ${raw}`);
    let f = m[1];
    if (path.isAbsolute(f)) f = path.relative(top, f);
    f = f.replace(/^\.\//, '');
    const from = +m[2], to = m[3] ? +m[3] : +m[2];
    if (to < from) usage(`range ends before it starts: ${raw}`);
    const label = `${f}:${from}${to !== from ? '-' + to : ''}`;
    const text = readHead(f);
    const gone = (filesE.get(f) || filesW.get(f) || {}).deleted;
    if (text === null && gone && onBase(f)) {
      // The branch deleted the whole file: the cause is code it removed, read on the base.
      out.push(`${label} | deleted by the branch | base ${f}:${from}`);
      judge.add('file deleted by the branch');
      continue;
    }
    if (text === null) { out.push(`${label} | not found at head`); anyMissing = true; continue; }
    const lines = text.split('\n');
    // A file that ends in a newline splits into one empty element more than it has lines.
    const count = text === '' ? 0 : text.endsWith('\n') ? lines.length - 1 : lines.length;
    if (from < 1 || to > count) { out.push(`${label} | not found at head (the file has ${count} lines)`); anyMissing = true; continue; }
    const eW = filesW.get(f), eE = filesE.get(f);
    if (!eW && !eE && !onBase(f)) {
      // In no diff and not on the base: a file the working tree adds that git does not track yet.
      out.push(`${label} | introduced | new file, not tracked`);
      anyIntroduced = true;
      continue;
    }
    const indentSyntax = INDENT_SYNTAX.test(f);
    const basePath = (eW || eE || {}).basePath || f;
    const added = [];
    const wsMeaning = [];
    let firstBase = null, wsOnly = false;
    for (let L = from; L <= to; L++) {
      const rW = eW ? locate(eW.hunks, L) : { added: false, baseLine: L };
      const rE = eE ? locate(eE.hunks, L) : { added: false };
      if (rW.added) added.push({ L, hunk: rE.added ? rE.hunk : rW.hunk });
      else if (rE.added && indentSyntax) added.push({ L, hunk: rE.hunk, indent: true });
      else {
        if (rE.added) {
          wsOnly = true;
          // The same line on the base, as the whitespace-blind diff pairs them. A base line it cannot
          // read is never taken as formatting.
          const was = baseLineOf(basePath, rW.baseLine);
          const why = was === null ? 'the base line could not be read' : whitespaceMeaning(f, lines[L - 1] || '', was, insideMultiline(f, lines, L));
          if (why) wsMeaning.push({ base: rW.baseLine, why });
        }
        if (firstBase === null) firstBase = rW.baseLine;
      }
    }
    if (!added.length && wsMeaning.length) {
      const w = wsMeaning[0];
      out.push(`${label} | whitespace changed | base ${basePath}:${w.base}; ${w.why}`);
      judge.add('whitespace that may carry meaning');
      continue;
    }
    if (!added.length) {
      const notes = [];
      if (wsOnly) notes.push('whitespace-only change on this line');
      // Lines deleted right at the cause: a pure deletion after head line c, with c in [from-1, to].
      const del = (eE ? eE.hunks : []).find((h) => h.d === 0 && h.c >= from - 1 && h.c <= to);
      if (del) { notes.push(`lines deleted right at it (base lines ${del.a}-${del.a + del.b - 1})`); judge.add('lines deleted at the cause'); }
      out.push(`${label} | unchanged | base ${basePath}:${firstBase}${notes.length ? '; ' + notes.join('; ') : ''}`);
      continue;
    }
    // Moved code: most meaningful lines of the cause's hunk are removed elsewhere in the diff
    // (not in this same hunk, where a re-indented or rewritten line would match itself).
    const first = added[0];
    const h = first.hunk;
    const own = `${f}#${(eE || eW).hunks.indexOf(h)}`;
    const movedElsewhere = (t) => (removedAt.get(t) || []).some((at) => at !== own);
    const hunkLines = [];
    for (let L = h.c; L <= h.c + h.d - 1; L++) hunkLines.push((lines[L - 1] || '').trim());
    const sig = hunkLines.filter(meaningful);
    const moved = sig.filter(movedElsewhere);
    const causeText = (lines[first.L - 1] || '').trim();
    // Moved and edited: every added code line in the cause's range is an edited copy of a line the diff
    // removes nearby, in another hunk of the same file. A rewrite in place (the same hunk) stays introduced.
    const fileHunks = (eE || eW).hunks;
    const copyOf = (a) => {
      const t = (lines[a.L - 1] || '').trim();
      for (const o of fileHunks) {
        if (o === a.hunk) continue;
        const hit = (o.removedLines || []).find((r) => Math.abs(r.n - a.hunk.a) <= NEAR && editedCopy(t, r.t));
        if (hit) return { ...hit, same: hit.t === t };
      }
      return null;
    };
    const codeLines = added.filter((a) => { const t = (lines[a.L - 1] || '').trim(); return t && !a.indent && !isComment(t); });
    const copies = codeLines.map(copyOf);
    if (sig.length >= 2 && moved.length / sig.length >= 0.6 && meaningful(causeText) && movedElsewhere(causeText)) {
      out.push(`${label} | moved code | hunk +${h.c},${h.d}, the same lines are removed elsewhere in the diff`);
      judge.add('moved code');
    } else if (codeLines.length && copies.every(Boolean)) {
      const c = copies[0];
      out.push(`${label} | moved code | hunk +${h.c},${h.d}, ${c.same ? 'the same line' : 'an edited copy of the line'} the diff removes at base ${basePath}:${c.n}`);
      judge.add('moved code');
    } else {
      out.push(`${label} | introduced | ${first.indent ? 'indentation change in a file where indentation is syntax, ' : ''}hunk +${h.c},${h.d}${(eE || eW).isNew ? ' (new file)' : ''}`);
      anyIntroduced = true;
    }
  }
  const result = anyIntroduced ? 'introduced' : anyMissing ? 'error' : judge.size ? `needs judgment (${[...judge].join(', ')})` : 'unchanged since base';
  out.push(`RESULT: ${result}`);
  return { lines: out, result };
}

function selfTest() {
  const dir = mkdtempSync(path.join(tmpdir(), 'attribute-test-'));
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const w = (f, s) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), s); };
  let failed = 0;
  const expect = (name, got, want) => {
    const ok = got === want;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got "${got}", want "${want}"`}`);
  };
  try {
    g('init', '-q', '-b', 'main');
    w('src/a.js', ['function total(items) {', '  let sum = 0;', '  for (const i of items) sum += i.price;', '  return sum;', '}', 'export const label = "Total";',
      'export function helperThatMoves(value) {', '  const doubled = value * 2 + offset;', '  return clampToRange(doubled, 0, 100);', '}', ''].join('\n'));
    w('src/b.js', ['export function untouched() {', '  return "same in both";', '}', ''].join('\n'));
    w('src/e.js', ['export function e() {', '  return null;', '}', ''].join('\n'));
    w('src/g.js', ['export function g() {', '  return 1;', '}', ''].join('\n'));
    w('src/guard.js', ['export function save(user, doc) {', '  if (!user.canEdit) return false;', '  return store.put(doc);', '}', ''].join('\n'));
    w('src/gone.js', ['export function check(token) {', '  return verify(token, secretKey);', '}', ''].join('\n'));
    w('src/ñame.js', ['export const greeting = "hello there";', ''].join('\n'));
    w('tool.py', ['def run(items):', '    for item in items:', '        check(item)', '        commit(item)', '    return True', ''].join('\n'));
    const pad = (n) => Array.from({ length: n }, (_, i) => `const filler${i} = computeFillerValue(${i});`);
    w('src/hoist.js', ['export function stackCaptions(rows, width) {', '  const placed = [];', '  for (const row of rows) {',
      '    const metrics = measureTextMetrics(defaultFont, sharedCache);', '    placed.push(placeRow(row, metrics, width));', '  }',
      '  placed.sort(byTopEdge);', '  const total = placed.length;', '  return total;', '}', ''].join('\n'));
    w('src/far.js', ['export function captionHeight(defaultFont, sharedCache) {', '  const metrics = measureTextMetrics(defaultFont, sharedCache);', '  return metrics;', '}',
      ...pad(50), 'export function later(defaultFont) {', '  return defaultFont.size;', '}', ''].join('\n'));
    w('src/copies.js', ['export function track(doc, documentIdentifier) {', "  trackingService.recordEvent('doc_sent', doc);", '  const payload = buildPayload(',
      '    documentIdentifier,', '    doc.title,', '  );', '  return payload;', '}', ''].join('\n'));
    w('src/inplace.js', ['export function captionHeight(defaultFont, sharedCache) {', '  const metrics = measureTextMetrics(defaultFont, sharedCache);', '  return metrics;', '}', ''].join('\n'));
    w('src/short.js', ['export function apply(cart, coupon) {', '  if (cart.open) {', '    prices.update(cart, { coupon });', '  }', '  return cart;', '}', ''].join('\n'));
    // Whitespace-only edits: some change a value, some are formatting.
    w('src/ws.js', ['export const accepted = "not approved";', 'export const sum = add(a,b);', 'export const pattern = /a b/;',
      'export function f(x) {', '  if (x) return value;', '}', 'export const sql = `', 'SELECT id', 'FROM t`;', 'export const msg = `Hello ${name}`;',
      'export const total = price*qty;', ''].join('\n'));
    w('src/view.jsx', ['export const V = () => <p>Hello world</p>;', ''].join('\n'));
    w('src/style.css', ['.card .title { color: red; }', '.box { margin: 0; }', ''].join('\n'));
    w('docs/guide.md', ['Steps:', '', 'run the build', ''].join('\n'));
    g('add', '.'); g('commit', '-q', '-m', 'base');
    const base = g('rev-parse', 'HEAD').trim();
    g('checkout', '-q', '-b', 'feature');
    // a.js: line 3 rewritten, a comment inserted at the top, line 6 re-indented only, helperThatMoves moved to d.js.
    w('src/a.js', ['// new comment', 'function total(items) {', '  let sum = 0;', '  for (const i of items) sum += i.price * i.qty;', '  return sum;', '}', '    export const label = "Total";', ''].join('\n'));
    w('src/d.js', ['export function helperThatMoves(value) {', '  const doubled = value * 2 + offset;', '  return clampToRange(doubled, 0, 100);', '}', 'export const fresh = "brand new line here";', ''].join('\n'));
    g('mv', 'src/b.js', 'src/c.js');
    g('rm', '-q', 'src/gone.js');
    w('src/e.js', ['export function e() {', '}', ''].join('\n'));                      // removes "return null;"
    w('src/g.js', ['export function g() {', '  return null;', '}', ''].join('\n'));       // adds "return null;" in a one-line hunk
    w('src/guard.js', ['export function save(user, doc) {', '  return store.put(doc);', '}', ''].join('\n')); // the guard is deleted
    w('src/ñame.js', ['export const greeting = "hello, changed";', ''].join('\n'));
    w('tool.py', ['def run(items):', '    for item in items:', '        check(item)', '    commit(item)', '    return True', ''].join('\n')); // commit dedented out of the loop
    // hoist.js: the measuring call is hoisted out of the loop with its variable renamed and an argument
    // dropped; the push is rewritten in place.
    w('src/hoist.js', ['export function stackCaptions(rows, width) {', '  // Every row uses the default font, so measure it once.',
      '  const fontMetrics = measureTextMetrics(defaultFont);', '  const placed = [];',
      '  for (const row of rows)', '    placed.push(placeRow(row, fontMetrics, width));',
      '  placed.sort(byTopEdge);', '  const total = placed.length;', '  reportLayout(measureTextMetrics(headerFont), columns, gutters, margins);',
      '  return total;', '}', ''].join('\n'));
    // far.js: the measuring call is removed at the top, and a call of the same function is added 50 lines below.
    w('src/far.js', ['export function captionHeight(defaultFont, sharedCache) {', '  return null;', '}',
      ...pad(50), 'export function later(defaultFont) {', '  const again = measureTextMetrics(defaultFont);', '  return defaultFont.size;', '}', ''].join('\n'));
    // copies.js: two removed lines come back further down, one with its quoted text changed, one a bare argument.
    w('src/copies.js', ['export function track(doc, documentIdentifier) {', '  const payload = buildPayload(', '    doc.title,', '  );',
      "  trackingService.recordEvent('docs_sent', doc);", '  const extra = [', '    documentIdentifier,', '  ];', '  return payload;', '}', ''].join('\n'));
    // inplace.js: the measuring call loses an argument where it stands, so its old and new lines share one hunk.
    w('src/inplace.js', ['export function captionHeight(defaultFont, sharedCache) {', '  const metrics = measureTextMetrics(defaultFont);', '  return metrics;', '}', ''].join('\n'));
    // short.js: a call with a short name is hoisted out of its block, losing an argument.
    w('src/short.js', ['export function apply(cart, coupon) {', '  prices.update(cart);', '  if (cart.open) {', '  }', '  return cart;', '}', ''].join('\n'));
    w('src/ws.js', ['export const accepted = "notapproved";', 'export const sum = add(a, b);', 'export const pattern = /a  b/;',
      'export function f(x) {', '  if (x) returnvalue;', '}', 'export const sql = `', '  SELECT id', 'FROM t`;', 'export const msg = `Hello  ${name}`;',
      '    export const total = price * qty;', ''].join('\n'));
    w('src/view.jsx', ['export const V = () => <p>Helloworld</p>;', ''].join('\n'));
    w('src/style.css', ['.card.title { color: red; }', '  .box { margin: 0; }', ''].join('\n'));
    w('docs/guide.md', ['Steps:', '', '    run the build', ''].join('\n'));
    g('add', '.'); g('commit', '-q', '-m', 'feature');
    const head = g('rev-parse', 'HEAD').trim();
    // A user's git config must not change what the helper reads.
    g('config', 'diff.noprefix', 'true');
    g('config', 'diff.mnemonicPrefix', 'true');
    g('config', 'core.quotePath', 'true');
    const one = (cause) => attribute({ repo: dir, base, head, worktree: false, causes: [cause] });
    expect('rewritten line is introduced', one('src/a.js:4').result, 'introduced');
    expect('inserted line is introduced', one('src/a.js:1').result, 'introduced');
    expect('unchanged line below an insert maps to its base line', one('src/a.js:5').lines[0], 'src/a.js:5 | unchanged | base src/a.js:4');
    expect('whitespace-only change is unchanged', one('src/a.js:7').result, 'unchanged since base');
    expect('whitespace-only change is noted', one('src/a.js:7').lines[0].endsWith('whitespace-only change on this line'), true);
    expect('renamed file, unchanged line', one('src/c.js:2').lines[0], 'src/c.js:2 | unchanged | base src/b.js:2');
    expect('moved block needs judgment', one('src/d.js:2').result, 'needs judgment (moved code)');
    expect('new line beside a moved block is introduced', one('src/d.js:5').result, 'introduced');
    expect('a common line removed elsewhere is still introduced', one('src/g.js:2').result, 'introduced');
    expect('range with one changed line is introduced', one('src/a.js:3-5').result, 'introduced');
    expect('a deleted guard needs judgment', one('src/guard.js:2').result, 'needs judgment (lines deleted at the cause)');
    expect('a non-ASCII path is read', one('src/ñame.js:1').result, 'introduced');
    expect('a Python dedent is introduced', one('tool.py:4').result, 'introduced');
    expect('missing file is an error', one('src/zzz.js:1').result, 'error');
    expect('a line past the end of the file is an error', one('src/a.js:8').result, 'error');
    expect('the last line of the file is read', one('src/a.js:7').lines[0].startsWith('src/a.js:7 | unchanged'), true);
    expect('two causes, one introduced', attribute({ repo: dir, base, head, worktree: false, causes: ['src/c.js:2', 'src/a.js:4'] }).result, 'introduced');
    expect('a file the branch deleted needs judgment', one('src/gone.js:2').result, 'needs judgment (file deleted by the branch)');
    expect('a missing cause beside an introduced one is introduced', attribute({ repo: dir, base, head, worktree: false, causes: ['src/zzz.js:1', 'src/a.js:4'] }).result, 'introduced');
    expect('a missing cause beside an unchanged one is an error', attribute({ repo: dir, base, head, worktree: false, causes: ['src/c.js:2', 'src/zzz.js:1'] }).result, 'error');
    expect('a cause pasted with parentheses is read', one('(src/a.js:4)').result, 'introduced');
    expect('a cause pasted with a trailing comma is read', one('`src/a.js:4`,').result, 'introduced');
    expect('a hoisted, edited line needs judgment', one('src/hoist.js:3').result, 'needs judgment (moved code)');
    expect('a hoisted line names its base line', one('src/hoist.js:3').lines[0], 'src/hoist.js:3 | moved code | hunk +2,2, an edited copy of the line the diff removes at base src/hoist.js:4');
    expect('a comment above a hoisted line does not count', one('src/hoist.js:2-3').result, 'needs judgment (moved code)');
    expect('a line rewritten inside its own hunk is introduced', one('src/hoist.js:6').result, 'introduced');
    expect('a nearby line that only shares the call is introduced', one('src/hoist.js:9').result, 'introduced');
    expect('an edited copy far from the removed line is introduced', one('src/far.js:55').result, 'introduced');
    expect('a copy that changes the quoted text is introduced', one('src/copies.js:5').result, 'introduced');
    expect('a bare argument line removed nearby is introduced', one('src/copies.js:7').result, 'introduced');
    expect('an edit inside its own hunk is introduced, not a copy of its old line', one('src/inplace.js:2').result, 'introduced');
    expect('a hoisted call with a short name is introduced', one('src/short.js:2').result, 'introduced');
    const wsJudge = 'needs judgment (whitespace that may carry meaning)';
    expect('a space removed inside quoted text needs judgment', one('src/ws.js:1').result, wsJudge);
    expect('and its line says so and names the base line', one('src/ws.js:1').lines[0], 'src/ws.js:1 | whitespace changed | base src/ws.js:1; spacing inside quoted text');
    expect('a space added after a comma is formatting', one('src/ws.js:2').result, 'unchanged since base');
    expect('spacing inside a pattern literal needs judgment', one('src/ws.js:3').result, wsJudge);
    expect('a space that joins two words needs judgment', one('src/ws.js:5').result, wsJudge);
    expect('indentation inside a multi-line template needs judgment', one('src/ws.js:8').result, wsJudge);
    expect('spacing inside a one-line template needs judgment', one('src/ws.js:10').result, wsJudge);
    expect('re-indenting and spacing around an operator is formatting', one('src/ws.js:11').result, 'unchanged since base');
    expect('a formatting line beside a meaningful one needs judgment', one('src/ws.js:1-2').result, wsJudge);
    expect('an introduced line beside a whitespace one is introduced', attribute({ repo: dir, base, head, worktree: false, causes: ['src/ws.js:1', 'src/a.js:4'] }).result, 'introduced');
    expect('JSX text that loses a space needs judgment', one('src/view.jsx:1').result, wsJudge);
    expect('a selector that loses a space needs judgment', one('src/style.css:1').result, wsJudge);
    expect('a re-indented style rule is formatting', one('src/style.css:2').result, 'unchanged since base');
    expect('indentation in Markdown needs judgment', one('docs/guide.md:3').result, wsJudge);
    // Working tree mode: an uncommitted edit counts, and so does a file git does not track yet.
    w('src/c.js', ['export function untouched() {', '  return "edited in the working tree";', '}', ''].join('\n'));
    w('src/untracked.js', ['export const brandNew = "not in git yet";', ''].join('\n'));
    expect('worktree edit is introduced', attribute({ repo: dir, base, head: null, worktree: true, causes: ['src/c.js:2'] }).result, 'introduced');
    expect('untracked file is introduced', attribute({ repo: dir, base, head: null, worktree: true, causes: ['src/untracked.js:1'] }).result, 'introduced');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
}

function isMain() {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (isMain()) {
  const args = process.argv.slice(2);
  if (args[0] === '--self-test') selfTest();
  let repo = process.cwd(), base = null, head = null, worktree = false;
  const causes = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--repo') repo = args[++i];
    else if (a === '--base') base = args[++i];
    else if (a === '--head') head = args[++i];
    else if (a === '--worktree') worktree = true;
    else if (a.startsWith('--')) usage(`unknown option ${a}`);
    else causes.push(a);
  }
  if (!repo || !base || (!head && !worktree) || (head && worktree) || !causes.length) usage();
  const { lines, result } = attribute({ repo, base, head, worktree, causes });
  console.log(lines.join('\n'));
  process.exit(result === 'error' ? 3 : 0);
}
