#!/usr/bin/env node
// What ships: the scripts of the plugin folder, read against their sources in shared/. tools/sync.mjs cuts the
// self-tests out of the copies (tools/cut.mjs), and this finds what that cut, or a new file, can break.
//
//   node --expose-internals tools/ship-check.mjs           print the problems, exit 1 on any
//
// It fails when:
// 1. a script or a JSON file of the plugin folder does not parse;
// 2. a copy uses a name that only a cut block defines. In JavaScript, names are resolved by scope: a name that no
//    scope of the copy declares, and that the source declares. In a shell script: a function's name, or a variable
//    never read with a default (${x:-}), that only a cut block sets. Strings and comments count for neither. It sees
//    names alone: not an assignment, an object's entry or a class's method that is cut, nor a shell variable that is
//    set in a cut block and outside it;
// 3. a copy exports other names than its source (read as text: importing some of them runs their command);
// 4. a script still holds a self-test: a function, variable or property with self-test in its name, or code that
//    holds the flag. clip-runner.mjs is the one exception, by name (MAY_SHIP), and its guards part is none;
// 5. a marker of tools/cut.mjs is in the plugin folder, or in a source sits inside a string;
// 6. a file other than an image is 256 KiB or more, the most the plugin directory's validator reads of one.
// It ends with the largest file's size, so growth is seen early.
//
// The JavaScript parser is the one inside Node (acorn), which --expose-internals opens: the repo has no packages.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIKE_MARKER } from './cut.mjs';
import { PLUGIN, readManifest } from './manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIMIT = 256 * 1024;
const IMAGE = /\.(png|jpe?g|gif|webp|ico)$/i;
const JS = /\.[cm]?js$/;
const SH = /\.(sh|bash)$/;
// A run uses the clip runner's bug and pass self-tests (bug-video's and pass-video's troubleshooting), never its guards.
const MAY_SHIP = { 'clip-runner.mjs': /guards/i };
const TEST_NAME = /self_?-?test/i;
const TEST_FLAG = /^(?:--)?self-?test(?:=.*)?$/i;

let acorn;
try {
  acorn = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn');
} catch {
  console.error("ship-check: this Node does not give its parser: run node --expose-internals tools/ship-check.mjs, and if you did, this Node's acorn has moved");
  process.exit(2);
}

const problems = [];
const say = (where, what) => problems.push(`${where}: ${what}`);

// ---------- JavaScript ----------

// A file's syntax tree and its comments: a module, else a script (a .cjs file, or a starter helper).
function parseJS(file, text) {
  const comments = [];
  const ast = acorn.parse(text, { ecmaVersion: 'latest', sourceType: file.endsWith('.mjs') ? 'module' : 'script', allowHashBang: true, allowReturnOutsideFunction: file.endsWith('.cjs'), locations: true, onComment: comments });
  return { ast, comments };
}

const isNode = (x) => x && typeof x === 'object' && typeof x.type === 'string';
function eachChild(node, fn) {
  for (const k of Object.keys(node)) {
    if (k === 'loc') continue;
    const v = node[k];
    if (Array.isArray(v)) { for (const x of v) if (isNode(x)) fn(x, k); } else if (isNode(v)) fn(v, k);
  }
}

// The names a pattern binds.
function bound(p, out = []) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') for (const x of p.properties) bound(x.type === 'RestElement' ? x.argument : x.value, out);
  else if (p.type === 'ArrayPattern') for (const x of p.elements) bound(x, out);
  else if (p.type === 'AssignmentPattern') bound(p.left, out);
  else if (p.type === 'RestElement') bound(p.argument, out);
  return out;
}

const FUNCTION = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const BLOCK = new Set(['BlockStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'SwitchStatement', 'StaticBlock', 'Program']);

// { free: name -> line of its first use, declared: name -> line }: the names no scope of the file declares, and
// every name it declares anywhere.
function namesJS(ast) {
  const free = new Map();
  const declared = new Map();
  const add = (scope, name, node) => { scope.names.add(name); if (!declared.has(name)) declared.set(name, node.loc.start.line); };
  // var goes to its function's scope, from any block inside it.
  const vars = (node, scope) => {
    if (FUNCTION.has(node.type) || node.type === 'ClassBody') return;
    if (node.type === 'VariableDeclaration' && node.kind === 'var') for (const d of node.declarations) for (const n of bound(d.id)) add(scope, n, d);
    eachChild(node, (c) => vars(c, scope));
  };
  const lexical = (list, scope) => {
    for (const s of list) {
      const d = s.type.startsWith('Export') && s.declaration ? s.declaration : s;
      if (d.type === 'VariableDeclaration' && d.kind !== 'var') for (const x of d.declarations) for (const n of bound(x.id)) add(scope, n, x);
      if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) add(scope, d.id.name, d);
      if (s.type === 'ImportDeclaration') for (const x of s.specifiers) add(scope, x.local.name, x);
    }
  };
  const use = (id, scope) => {
    for (let s = scope; s; s = s.up) if (s.names.has(id.name)) return;
    if (!free.has(id.name)) free.set(id.name, id.loc.start.line);
  };
  const visit = (node, scope) => {
    if (node.type === 'Identifier') return use(node, scope);
    if (FUNCTION.has(node.type)) {
      const inner = { names: new Set(), up: scope };
      if (node.type !== 'ArrowFunctionExpression') inner.names.add('arguments');
      if (node.type === 'FunctionExpression' && node.id) add(inner, node.id.name, node);
      for (const p of node.params) for (const n of bound(p)) add(inner, n, p);
      vars(node.body, inner);
      for (const p of node.params) visit(p, inner);
      return visit(node.body, inner);
    }
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      const inner = { names: new Set(node.id ? [node.id.name] : []), up: scope };
      if (node.superClass) visit(node.superClass, inner);
      return visit(node.body, inner);
    }
    if (node.type === 'CatchClause') {
      const inner = { names: new Set(), up: scope };
      for (const n of bound(node.param)) add(inner, n, node);
      if (node.param) visit(node.param, inner);
      return visit(node.body, inner);
    }
    let here = scope;
    if (BLOCK.has(node.type)) {
      here = { names: new Set(), up: scope };
      if (node.type === 'Program' || node.type === 'StaticBlock') for (const s of node.body) vars(s, here);
      if (node.type === 'SwitchStatement') lexical(node.cases.flatMap((c) => c.consequent), here);
      else if (Array.isArray(node.body)) lexical(node.body, here);
      for (const x of [node.init, node.left]) if (x && x.type === 'VariableDeclaration') lexical([x], here);
    }
    eachChild(node, (c, key) => {
      // Not a use of a name: a property after a dot, a key, a label, an import's or an export's outer name.
      if (key === 'property' && !node.computed && node.type === 'MemberExpression') return;
      if (key === 'key' && !node.computed) return;
      if (key === 'label' || key === 'imported' || key === 'exported' || node.type === 'MetaProperty') return;
      if (node.type === 'ExportNamedDeclaration' && node.source) return;
      if (node.type === 'ImportDeclaration' || node.type === 'ImportAttribute') return;
      visit(c, here);
    });
  };
  visit(ast, null);
  return { free, declared };
}

// What a module exports, by name: export, export default, and module.exports = and module.exports.<name> = .
function exportsJS(ast) {
  const out = new Set();
  const isExports = (n) => n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && n.object.name === 'module' && n.property.name === 'exports';
  for (const s of ast.body) {
    if (s.type === 'ExportDefaultDeclaration') out.add('default');
    if (s.type === 'ExportAllDeclaration') out.add(`* from ${s.source.value}`);
    if (s.type === 'ExportNamedDeclaration') {
      for (const x of s.specifiers) out.add(x.exported.name ?? x.exported.value);
      if (s.declaration) for (const n of s.declaration.declarations ? s.declaration.declarations.flatMap((d) => bound(d.id)) : [s.declaration.id.name]) out.add(n);
    }
    const left = s.type === 'ExpressionStatement' && s.expression.type === 'AssignmentExpression' ? s.expression.left : null;
    if (left && isExports(left)) {
      out.add('module.exports');
      const v = s.expression.right;
      if (v.type === 'ObjectExpression') for (const p of v.properties) if (p.key) out.add(p.key.name ?? p.key.value);
    }
    if (left && left.type === 'MemberExpression' && (isExports(left.object) || left.object.name === 'exports')) out.add(left.property.name ?? left.property.value);
  }
  return out;
}

// Where the code holds the self-test flag, or a property or method named after a self-test.
function flagsJS(ast) {
  const found = [];
  const look = (n) => {
    const text = n.type === 'Literal' ? n.value : n.type === 'TemplateElement' ? n.value.cooked : null;
    if ((typeof text === 'string' && TEST_FLAG.test(text)) || (n.regex && /self-?\??test/i.test(n.regex.pattern))) found.push([n.loc.start.line, 'its code still reads the self-test flag']);
    const name = n.computed ? null : (n.key || (n.type === 'MemberExpression' && n.property) || {}).name;
    if (name && TEST_NAME.test(name)) found.push([n.loc.start.line, `it still holds a self-test: ${name}`]);
    eachChild(n, look);
  };
  look(ast);
  return found;
}

// ---------- shell ----------

// A shell script's code alone, line for line: no comment, no quoted text but its expansions (and a self-test flag),
// no here-document but its expansions. The text of a trap is code. comments holds the lines that are a comment, and
// lost the line of a quote, an expansion or a here-document this never saw end: it then read nothing after it right.
function codeSh(text) {
  let out = '';
  const comments = new Set();
  let line = 1;
  let i = 0;
  let lost = 0;
  const docs = []; // the here-documents the current line opened
  const put = (s) => { for (const c of s) { out += c; if (c === '\n') line++; } };
  const newlines = (s) => put(s.replace(/[^\n]/g, ''));
  const FLAG_TEXT = /^x?--self-?test$/;
  const afterTrap = () => /(?:^|[\s;&|({])trap\s+$/.test(out.slice(-20));
  // A quoted text that is code of its own (a trap's): read apart, and put in place.
  const inner = (s) => { const r = codeSh(s); put(`;${r.code};`); if (r.lost) lost ||= line; };
  // From i, just after an opening: copies code until `end` ('' for the file's end), and stops on it.
  const code = (end) => {
    const from = line;
    let depth = 0;
    let cases = 0; // inside case ... esac, a ) alone ends a pattern
    let fresh = true; // a # here starts a comment
    while (i < text.length) {
      const c = text[i];
      if (end && c === end && depth === 0 && !(end === ')' && cases)) return;
      if (end === ')' && c === '(') depth++;
      if (end === ')' && c === ')' && depth) depth--;
      if (c === '\\') { put(text[i + 1] === '\n' ? ' \n' : ' '); i += 2; fresh = false; continue; }
      if (c === '#' && fresh) { comments.add(line); const nl = text.indexOf('\n', i); i = nl < 0 ? text.length : nl; continue; }
      if (c === "'") { single(); fresh = false; continue; }
      if (c === '"') { double(); fresh = false; continue; }
      if (c === '$') { expansion(false); fresh = false; continue; }
      if (c === '`') { ticks(); fresh = false; continue; }
      if (fresh && text.startsWith('((', i)) { arithmetic(i + 2); fresh = false; continue; }
      const doc = c === '<' && text[i - 1] !== '<' && /^<<(-?)[ \t]*(?:(['"])(.*?)\2|(\\?)([^\s;&|<>()'"]+))/.exec(text.slice(i, i + 120));
      if (doc && !text.startsWith('<<<', i)) { docs.push({ word: doc[2] ? doc[3] : doc[5], tabs: !!doc[1], plain: !!(doc[2] || doc[4]) }); i += doc[0].length; put(' '); continue; }
      const word = fresh && /^(?:case(?=\s)|esac\b)/.exec(text.slice(i, i + 8));
      if (word) { cases = Math.max(0, cases + (word[0] === 'case' ? 1 : -1)); put(word[0]); i += word[0].length; fresh = false; continue; }
      put(c); i++;
      if (c === '\n') for (const d of docs.splice(0)) hereDoc(d);
      fresh = /[\s;&|()]/.test(c);
    }
    if (end) lost ||= from;
  };
  const single = () => {
    const to = text.indexOf("'", i + 1);
    if (to < 0) { lost ||= line; i = text.length; return; }
    const s = text.slice(i + 1, to);
    if (afterTrap()) inner(s); else if (FLAG_TEXT.test(s)) put(s); else { put("'"); newlines(s); put("'"); }
    i = to + 1;
  };
  const double = () => {
    const flag = /^"(x?--self-?test)"/.exec(text.slice(i, i + 20));
    if (flag) { put(flag[1]); i += flag[0].length; return; }
    const trap = afterTrap() && /^"((?:[^"\\]|\\[^])*)"/.exec(text.slice(i));
    if (trap) { inner(trap[1].replace(/\\(["$`\\])/g, '$1')); i += trap[0].length; return; }
    put('"'); i++; quoted(); put('"');
  };
  // To the closing " and past it.
  const quoted = () => {
    const from = line;
    while (i < text.length && text[i] !== '"') literal();
    if (i >= text.length) lost ||= from;
    i++;
  };
  // One character of a text whose expansions count: a double-quoted one's, a here-document's.
  const literal = () => {
    if (text[i] === '\\') { newlines(text[i + 1] || ''); i += 2; } else if (text[i] === '$') expansion(true);
    else if (text[i] === '`') ticks();
    else { newlines(text[i]); i++; }
  };
  const ticks = () => { put(' $('); i++; code('`'); put(')'); i++; };
  const arithmetic = (start) => { // each word in it is a variable, read, or set by an =
    const to = text.indexOf('))', start);
    if (to < 0) { lost ||= line; i = text.length; return; }
    for (const m of text.slice(start, to).matchAll(/\n|([A-Za-z_]\w*)\s*((?:<<|>>|[-+*/%&|^])?=(?!=))?/g)) put(!m[1] ? '\n' : m[2] === '=' ? ` ${m[1]}= ` : ` $${m[1]} `);
    i = to + 2;
  };
  const hereDoc = ({ word, tabs, plain }) => {
    const from = line;
    while (i < text.length) {
      const nl = text.indexOf('\n', i);
      const l = text.slice(i, nl < 0 ? text.length : nl);
      if ((tabs ? l.replace(/^\t+/, '') : l) === word) { i += l.length; return; }
      if (plain) i += l.length; else while (i < text.length && text[i] !== '\n') literal();
      if (i < text.length) { put('\n'); i++; }
    }
    lost ||= from;
  };
  const expansion = (inQuotes) => {
    if (text.startsWith('$((', i)) { arithmetic(i + 3); return; }
    if (text[i + 1] === '(') { put(' $('); i += 2; code(')'); put(')'); i++; return; }
    if (text[i + 1] === "'" && !inQuotes) {
      const m = /^\$'(?:[^'\\]|\\[^])*'/.exec(text.slice(i));
      if (!m) { lost ||= line; i = text.length; return; }
      newlines(m[0]); i += m[0].length;
      return;
    }
    if (text[i + 1] === '"') { i++; return; } // $"..." is a "..."; a $ at a "..."'s end is itself
    if (text[i + 1] === '{') {
      const from = line;
      const m = /^\$\{[#!]?([A-Za-z_]\w*)?(?:\[[^\]\n]*\])?(:?[-+=?])?/.exec(text.slice(i, i + 200));
      put(` \${${m[1] || ''}${m[2] ? m[2].slice(-1) : ''}`);
      i += m[0].length;
      const pattern = /[%#/]/.test(text[i] || ''); // where a ' quotes, also inside "..."
      while (i < text.length && text[i] !== '}') {
        if (text[i] === '"') { i++; quoted(); } else if (text[i] === "'" && (!inQuotes || pattern)) {
          const to = text.indexOf("'", i + 1);
          if (to < 0) { lost ||= from; i = text.length; return; }
          newlines(text.slice(i, to)); i = to + 1;
        } else literal();
      }
      if (i >= text.length) lost ||= from;
      put('} '); i++;
      return;
    }
    const m = /^\$([A-Za-z_]\w*|[^])/.exec(text.slice(i, i + 120));
    put(` ${m && m[1] !== '\n' ? m[0] : '$'} `);
    i += m && m[1] !== '\n' ? m[0].length : 1;
  };
  code('');
  return { code: out, comments, lost };
}

const at = (text, index) => text.slice(0, index).split('\n').length;
// The functions (written f()) and the variables a script sets, and the variables it reads and never with a default,
// each with the line of its first read.
function namesSh(code) {
  const sets = new Set();
  const all = (re, fn) => { for (const m of code.matchAll(re)) fn(m); };
  all(/(?:^|[\s;&|(){])([A-Za-z_][\w-]*)\s*\(\s*\)/g, (m) => sets.add(`${m[1]}()`));
  all(/(?:^|[\s;&|(){])function\s+([A-Za-z_][\w-]*)/g, (m) => sets.add(`${m[1]}()`));
  all(/(?:^|[\s;&|(){])([A-Za-z_]\w*)(?:\[[^\]\n]*\])?\+?=/g, (m) => sets.add(m[1]));
  all(/\b(?:for|select)\s+([A-Za-z_]\w*)/g, (m) => sets.add(m[1]));
  all(/\bgetopts\s+\S+\s+([A-Za-z_]\w*)|\bprintf\s+-v\s+([A-Za-z_]\w*)/g, (m) => sets.add(m[1] || m[2]));
  all(/\b(?:read|mapfile|readarray|local|export|readonly|declare|typeset)\b([^\n;&|<]*)/g, (m) => { for (const w of m[1].split(/\s+/)) if (/^[A-Za-z_]\w*$/.test(w)) sets.add(w); });
  const uses = new Map();
  const soft = new Set();
  all(/\$\{([A-Za-z_]\w*)([-+=?]?)|\$([A-Za-z_]\w*)/g, (m) => {
    const n = m[1] ?? m[3];
    if (m[2]) soft.add(n); else if (!uses.has(n)) uses.set(n, at(code, m.index));
  });
  for (const n of soft) uses.delete(n);
  return { sets, uses };
}
// The line where a shell script's code names a function, anywhere but as the pattern of a case; 0 for none.
function namedAt(code, f) {
  const word = new RegExp(`(?<![\\w$./=-])${f}(?![\\w=./-])`, 'g');
  for (const m of code.matchAll(word)) {
    const before = code.slice(code.lastIndexOf('\n', m.index - 1) + 1, m.index);
    const after = code.slice(m.index + f.length, m.index + f.length + 200);
    if (/(?:^|;;|\sin)\s*\(?\s*(?:[^\s()|]+\s*\|\s*)*$/.test(before) && /^\s*(?:\|[^()\n]*)?\)/.test(after)) continue;
    return at(code, m.index);
  }
  return 0;
}
// Set by the system or the shell, so read with no script setting them.
const SYSTEM = new Set(['PATH', 'HOME', 'PWD', 'OLDPWD', 'TMPDIR', 'IFS', 'USER', 'LANG', 'LC_ALL', 'RANDOM', 'SECONDS', 'LINENO', 'BASH_SOURCE', 'OPTARG', 'OPTIND', 'PPID', 'SHELL', 'TERM']);

// ---------- the files ----------

const UNREAD = 'this check cannot read the shell script past here (a quote, an expansion or a here-document it sees no end of): write it more plainly, or teach codeSh() the form';

const walk = (dir) => readdirSync(dir).sort().flatMap((e) => { const f = path.join(dir, e); return statSync(f).isDirectory() ? walk(f) : [f]; });
const relOf = (f) => path.relative(root, f).split(path.sep).join('/');
const shipped = walk(path.join(root, PLUGIN));
const sourceOf = new Map();
for (const [rel, skills] of Object.entries(readManifest(root))) for (const s of skills) sourceOf.set(`${PLUGIN}/skills/${s}/${rel}`, `shared/${rel}`);

const seen = new Map(); // text -> the first file that holds it: most copies are the same text
const memo = new Map();
const once = (key, make) => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key); };
const interpreter = (text) => (/^#!.*\bbash\b/.test(text) ? 'bash' : 'sh');

let largest = { size: 0, file: '' };
for (const full of shipped) {
  const file = relOf(full);
  const size = statSync(full).size;
  if (IMAGE.test(file)) continue;
  if (size > largest.size) largest = { size, file };
  if (size >= LIMIT) say(file, `${size} bytes: a file of ${LIMIT} or more is not read whole by the plugin directory's validator`);
  const text = readFileSync(full, 'utf8');
  if (LIKE_MARKER.test(text)) say(file, 'it holds a marker of tools/cut.mjs, which only a source under shared/ may');
  const name = path.basename(file);
  const source = sourceOf.get(file);
  if (seen.has(text) && seen.get(text).source === source && seen.get(text).name === name) continue;
  seen.set(text, { source, name });

  if (file.endsWith('.json')) {
    try { JSON.parse(text); } catch (e) { say(file, `does not parse: ${e.message}`); }
    continue;
  }
  if (file.endsWith('.py')) {
    const r = spawnSync('python3', ['-c', 'import ast, sys; ast.parse(sys.stdin.read())'], { input: text, encoding: 'utf8' });
    if (!r.error && r.status !== 0) say(file, `does not parse: ${r.stderr.trim().split('\n').pop()}`);
    if (/^\s*(?:def\s+\w*self_?test|[^#\n]*['"]--self-?test['"])/im.test(text)) say(file, 'it still holds a self-test');
    continue;
  }
  if (JS.test(file)) {
    let js;
    try { js = parseJS(file, text); } catch (e) { say(file, `does not parse: ${e.message}`); continue; }
    const r = spawnSync(process.execPath, ['--check', full], { encoding: 'utf8' });
    if (r.status !== 0) say(file, `does not parse: ${(r.stderr || '').split('\n').find((l) => /Error/.test(l)) || r.stderr}`);
    const { free, declared } = namesJS(js.ast);
    const never = MAY_SHIP[name] || TEST_NAME;
    for (const [n, l] of declared) if (never.test(n)) say(`${file}:${l}`, `it still holds a self-test: ${n}`);
    if (!MAY_SHIP[name]) for (const [l, what] of flagsJS(js.ast)) say(`${file}:${l}`, what);
    if (!source) continue;
    const src = once(source, () => { const p = parseJS(source, readFileSync(path.join(root, source), 'utf8')); return { ...p, ...namesJS(p.ast), exports: exportsJS(p.ast) }; });
    for (const [n, l] of free) if (!src.free.has(n)) say(`${file}:${l}`, `it uses ${n}, which only a cut block of ${source} defines`);
    const mine = exportsJS(js.ast);
    const lost = [...src.exports].filter((x) => !mine.has(x));
    const more = [...mine].filter((x) => !src.exports.has(x));
    if (lost.length || more.length) say(file, `its exports differ from those of ${source}: ${[...lost.map((x) => `${x} is gone`), ...more.map((x) => `${x} is new`)].join(', ')}`);
  }
  if (SH.test(file)) {
    const r = spawnSync(interpreter(text), ['-n', full], { encoding: 'utf8' });
    if (r.status !== 0) say(file, `does not parse: ${r.error ? r.error.message : r.stderr.trim().split('\n')[0]}`);
    const { code, lost } = codeSh(text);
    if (lost) { say(`${file}:${lost}`, UNREAD); continue; }
    const { sets, uses } = namesSh(code);
    for (const n of sets) if (TEST_NAME.test(n)) say(file, `it still holds a self-test: ${n}`);
    code.split('\n').forEach((l, k) => { if (/--self-?test\b/.test(l)) say(`${file}:${k + 1}`, 'its code still reads the self-test flag'); });
    if (!source) continue;
    const src = once(source, () => namesSh(codeSh(readFileSync(path.join(root, source), 'utf8')).code));
    for (const n of src.sets) {
      if (sets.has(n) || SYSTEM.has(n)) continue;
      const l = n.endsWith('()') ? namedAt(code, n.slice(0, -2)) : uses.get(n);
      if (l) say(`${file}:${l}`, `it uses ${n}, which only a cut block of ${source} sets`);
    }
  }
}

// The markers of each source: a line of code, never text a string holds.
for (const source of new Set(sourceOf.values())) {
  if (!existsSync(path.join(root, source))) continue; // sync says so
  const text = readFileSync(path.join(root, source), 'utf8');
  if (!LIKE_MARKER.test(text)) continue;
  let comments;
  const shell = () => { const r = codeSh(text); if (r.lost) say(`${source}:${r.lost}`, UNREAD); return r.lost ? null : r.comments; };
  try {
    comments = JS.test(source) ? new Set(parseJS(source, text).comments.filter((c) => c.type === 'Line').map((c) => c.loc.start.line)) : SH.test(source) ? shell() : null;
  } catch (e) { say(source, `does not parse: ${e.message}`); continue; }
  if (comments) text.split('\n').forEach((l, i) => { if (LIKE_MARKER.test(l) && !comments.has(i + 1)) say(`${source}:${i + 1}`, 'a marker inside a string, or in a comment of several lines'); });
}

const size = `largest file: ${largest.file}, ${largest.size} bytes, ${Math.round((largest.size / LIMIT) * 100)}% of the ${LIMIT} the plugin directory reads`;
if (problems.length) {
  console.error(`ship check failed:\n  ${problems.join('\n  ')}\n${size}`);
  process.exit(1);
}
console.log(`ship check: the copies parse and hold no test code\n${size}`);
