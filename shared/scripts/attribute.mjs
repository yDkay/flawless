#!/usr/bin/env node
// Mechanical attribution: is a defect's cause line in code this branch changed?
//
//   node attribute.mjs [--repo <dir>] --base <sha> --head <sha> [--base-uncertain] <file>:<line>[-<line>] ...
//   node attribute.mjs [--repo <dir>] --base <sha> --worktree [--base-uncertain] <file>:<line>[-<line>] ...
// sync: leave out from here
//   node attribute.mjs --self-test
// sync: leave out to here
//
// <file> is repo-relative (an absolute path inside the repo is accepted), and <line> is a line
// number in the head version (the recorded sha, or the working tree with --worktree). --base is
// the merge base every blame reads (or, for a re-test, the anchor its delta starts from).
// --base-uncertain: base-sha.mjs exited 3, so --base may be older than the true base and a hunk may be
// base work the branch merged in; the RESULT is then never a definite one (below).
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
//   <file>:<lines> | no line diff | <why>                             (the file changed, git shows no line of it)
//   <file>:<lines> | not found at head
//   RESULT: introduced | unchanged since base | needs judgment (<why>, ...) | error
//
// "introduced": a cause line is an added or rewritten line of the diff. Whitespace-only changes do
// not count, except a change of the leading whitespace in a file where indentation is syntax (Python, YAML, and
// the like), on a line that is not blank and not inside a string, nor, in Python, inside brackets. "unchanged
// since base": every cause line was already on the base, so the finding is pre-existing or exposed
// (an old fault reached through a new path), and only that choice needs judgment; an "unchanged"
// line notes a whitespace-only change on it, which is only ever re-indentation, or spacing between
// the tokens of a code file that changes no token. Python's strings are read from the top of both versions, prefixes
// included, and below one this reading cannot place every such change needs judgment. Any other whitespace-only change is "whitespace
// changed" and needs judgment: spacing inside quoted text, a template or a pattern (after whatever
// starts it, or between two slashes of the line; in the languages LITERAL_LEX lists, also as a lexer that
// follows interpolation holes reads it, so the text of a template or string nested in a ${…}, of a raw string
// with a quote in it, or of a string after an apostrophe in a comment counts too), spacing that joins or splits words or operators,
// indentation or trailing spaces inside a multi-line string (or below a lone backtick or triple quote that may
// open one), any whitespace change on a line inside a string a backslash may continue, or within the line that
// opens it (the lines above end in a backslash, and one holds a quote), any whitespace change in a file that holds
// a multi-line string this helper does not read and that runs past its line (a heredoc, a C++ raw string,
// a C# verbatim string, a Lua long string, a Ruby %q or Perl q quote, a quoted string in PHP, Ruby, shell,
// Perl, Rust, SQL or Elixir) or a <pre> or <textarea>, indentation in Markdown, plain text and any file type whose
// strings are not known here, trailing spaces after a line continuation or in a
// file not listed below as code (TOKEN_CODE and TRAIL_FORMAT), or spacing inside a line of a file where
// it can carry meaning (markup, JSX, a .js file that holds a tag outside its comments and quoted text, styles, SQL, Markdown, and any file
// type not listed below).
// "needs judgment" covers the cases git alone cannot settle. Whitespace: see above; the reader
// compares the two lines and decides whether the change alters what the line does. Moved code: most of the hunk's lines are lines the diff removes elsewhere, or every code
// line at the cause is a copy of a line the diff removes within 40 lines in another hunk of the
// same file, the same or edited (the same call with a renamed variable, a dropped argument, or
// hoisted out of a block), so the code is old even though the lines are new, and an edited copy
// may or may not be what fails; a rewrite inside one hunk stays introduced. Lines deleted right at
// the cause: a removed guard leaves the next line unchanged. A cause in a file the branch deleted:
// its line number is then the base's. No line diff: the file changed but git shows it as binary or with
// no hunk, or the diff has no entry for it (a file in no diff is unchanged only when its blob is the
// base's, or its text differs only by line endings), or a section of the diff matches none of its files,
// so no line can be placed: the reader compares the two versions. Base uncertain (with
// --base-uncertain): the RESULT is "needs judgment (base uncertain)", with any other reason after it,
// whatever the lines say, unless it is error; each cause's own line still says what git shows against
// --base. A cause not found at head makes the RESULT error, unless
// another cause is introduced, which settles it. A cause pasted from prose with a parenthesis, a bracket, a quote, or a
// trailing comma or full stop around it is read without them.
//
// With --worktree, a cause in a file git does not track reads as it would once staged: the diff then runs on a
// copy of the index, in a temp folder, that also lists the untracked files, so a renamed file's old lines stay
// the base's and a moved function reads as moved code. With over 1000 untracked files, or 8 MiB of them, that
// could be a base file's new name, its RESULT is "needs judgment (no line diff)".
//
// Exit 0 with a RESULT other than error; 3 when the RESULT is error because a cause was not found
// at head; 2 on a usage or git error. Read-only: it runs git diff (with no refresh of the index),
// cat-file, rev-parse, ls-files and hash-object (without -w), and update-index on that copy alone, never a checkout. The diff is pinned, so a user's git
// config or environment cannot change what it reads: file names from the same call's NUL-delimited raw
// part (--raw -z), never from a section's header (each section is paired with the file whose header it
// is; a file with no section, as git before 2.51.1 lists a whitespace-only one under -w, is read as left
// out of the diff), a/ and b/ prefixes, submodules as one short section, no diff.orderFile, no hunk context and no inter-hunk
// context, the myers algorithm (git's default) with the indent heuristic, git's default rename limit, no textconv, no external diff, and GIT_DIFF_OPTS, GIT_EXTERNAL_DIFF and
// the pathspec variables dropped from its environment. Each hunk is read line by line, so only its '+'
// lines count as added. A cause's file git shows as binary (a NUL byte, a -diff attribute, a binary diff
// driver) is read again as text, so it is never "unchanged" for want of a line diff; other changed ones
// feed the moved-code test up to 8 MiB in all (those an attribute or a driver made binary first), and a
// note on stderr counts the ones left out. When one an attribute or a driver made binary is left out, an
// introduced result becomes "needs judgment (moved-code test incomplete: <n> files left out)".
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, renameSync, copyFileSync, utimesSync, mkdtempSync, writeFileSync, rmSync, mkdirSync, realpathSync, statSync, lstatSync, chmodSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function usage(msg) {
  if (msg) console.error(`attribute: ${msg}`);
  console.error('usage: node attribute.mjs [--repo <dir>] --base <sha> (--head <sha> | --worktree) [--base-uncertain] <file>:<line>[-<line>] ...');
  process.exit(2);
}

// The environment git runs in: the variables that change a diff's output or a pathspec's meaning are dropped,
// and every pathspec is literal.
function gitEnv() {
  const env = { ...process.env, GIT_LITERAL_PATHSPECS: '1' };
  for (const k of ['GIT_DIFF_OPTS', 'GIT_EXTERNAL_DIFF', 'GIT_GLOB_PATHSPECS', 'GIT_NOGLOB_PATHSPECS', 'GIT_ICASE_PATHSPECS']) delete env[k];
  return env;
}

function git(repo, args, { allowFail = false, input, env = {} } = {}) {
  try {
    return execFileSync('git', ['-c', 'core.quotePath=false', '-c', 'diff.interHunkContext=0', '-c', 'diff.autoRefreshIndex=false', '-C', repo, ...args],
      { env: { ...gitEnv(), ...env }, encoding: 'utf8', maxBuffer: 1 << 30, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], input });
  } catch (e) {
    if (allowFail) return null;
    console.error(`attribute: git ${args.join(' ')} failed: ${(e.stderr || e.message).toString().trim().split('\n')[0]}`);
    process.exit(2);
  }
}

// The raw part of `git diff --raw -z`, which the same call prints before its patch: per file, in the patch's
// order, its status and path(s), each path exactly as it is (no quoting, NUL-delimited). Returns the entries
// and the patch text after them.
export function splitRaw(out) {
  const names = [];
  let p = 0;
  while (p < out.length && out[p] === ':') {
    const z1 = out.indexOf('\0', p);
    if (z1 < 0) break;
    const head = out.slice(p + 1, z1).split(' ');
    const status = head[4] || '';
    const z2 = out.indexOf('\0', z1 + 1);
    if (z2 < 0) break;
    const a = out.slice(z1 + 1, z2);
    let b = a, end = z2;
    if (/^[RC]/.test(status)) { end = out.indexOf('\0', z2 + 1); if (end < 0) break; b = out.slice(z2 + 1, end); }
    names.push({ status: status[0], basePath: a, headPath: b });
    p = end + 1;
  }
  if (out[p] === '\0') p++;
  return { names, patch: out.slice(p) };
}

// A path as a diff header prints it under core.quotePath=false: in double quotes, with C escapes, when it
// holds a double quote, a backslash or a control character; as it is otherwise (spaces included).
const CQ = { '\x07': '\\a', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\v': '\\v', '\f': '\\f', '\r': '\\r', '"': '\\"', '\\': '\\\\' };
const UNSAFE = /["\\\x00-\x1f\x7f]/;
export const headerPath = (p) => (UNSAFE.test(p)
  ? `"${p.replace(new RegExp(UNSAFE.source, 'g'), (c) => CQ[c] || `\\${c.charCodeAt(0).toString(8).padStart(3, '0')}`)}"` : p);

// Parse `git diff` output into, per head path: its hunks, its base path, whether it is new or deleted, its
// blob ids, and whether git showed it as binary. Each hunk body is walked line by line with the counts of
// its header: a '+' line is an added head line, a '-' line a removed base line, and a context line (' ', or
// an empty line under diff.suppressBlankEmpty) is neither, with its base line kept, so no context setting
// can make an untouched line read as added.
// With `names` (splitRaw), each `diff --git` section takes its paths from its entry, never from its header,
// so no file name (a quote, a backslash, a tab, " b/") can be misread: the entry is the next one whose paths
// git would print as that header. An entry with no section is left out, as a file the diff does not show;
// a section that matches no entry marks the map unreadable. Without names (a unit test), the header and
// the rename lines are read instead.
export function parseDiff(text, names = null) {
  const files = new Map();
  let ni = 0;
  const headerOf = (n) => `diff --git ${headerPath(`a/${n.basePath}`)} ${headerPath(`b/${n.headPath}`)}`;
  let cur = null;
  let hunk = null;
  let oldLeft = 0, newLeft = 0, oldN = 0, newN = 0;
  for (const line of text.split('\n')) {
    if (hunk && (oldLeft > 0 || newLeft > 0)) {
      const k = line[0];
      if (k === '+' && newLeft > 0) {
        hunk.added.push(newN); hunk.addedSet.add(newN);
        newN++; newLeft--;
        continue;
      }
      if (k === '-' && oldLeft > 0) {
        const t = line.slice(1).trim();
        if (t) hunk.removed.push(t);
        hunk.removedLines.push({ t, n: oldN });
        if (hunk.delAt === null) hunk.delAt = newN - 1;
        oldN++; oldLeft--;
        continue;
      }
      if ((k === ' ' || line === '') && oldLeft > 0 && newLeft > 0) {
        hunk.context.set(newN, oldN);
        oldN++; newN++; oldLeft--; newLeft--;
        continue;
      }
      if (k === '\\') continue; // \ No newline at end of file
      hunk = null; // a line the counts did not expect: read it as a header
    }
    if (line.startsWith('diff --git ')) {
      let m = line.match(/^diff --git a\/(.*) b\/(.*)$/);
      if (names) {
        // A section is its record's when its header is the one git prints for that record's paths. The
        // records before it have no section: an unmerged path, or a change the diff's options hide (git
        // before 2.51.1 still lists a whitespace-only or line-ending-only file under -w or
        // --ignore-cr-at-eol), read as if the diff left it out. A type change (a file to a link, a
        // submodule to a file) prints two sections for its one record: the second, the head side, wins.
        let k = ni;
        while (k < names.length && headerOf(names[k]) !== line) k++;
        let n = null;
        if (k < names.length) { n = names[k]; ni = k + 1; }
        else if (ni > 0 && names[ni - 1].status === 'T' && headerOf(names[ni - 1]) === line) n = names[ni - 1];
        else files.unreadable = true;
        m = n ? [null, n.basePath, n.headPath] : null;
      }
      cur = { headPath: m ? m[2] : null, basePath: m ? m[1] : null, isNew: false, deleted: false, binary: false, blobs: null, hunks: [] };
      hunk = null;
      if (cur.headPath) files.set(cur.headPath, cur);
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('new file mode')) cur.isNew = true;
    else if (line.startsWith('deleted file mode')) cur.deleted = true;
    else if (line.startsWith('rename from ')) { if (!names) cur.basePath = line.slice('rename from '.length); }
    else if (line.startsWith('rename to ') && !names) {
      files.delete(cur.headPath);
      cur.headPath = line.slice('rename to '.length);
      files.set(cur.headPath, cur);
    } else if (line.startsWith('index ') && !hunk) {
      const m = line.match(/^index ([0-9a-f]+)\.\.([0-9a-f]+)/);
      if (m) cur.blobs = [m[1], m[2]];
    } else if (line.startsWith('Binary files ') || line === 'GIT binary patch') {
      cur.binary = true;
    } else if (line.startsWith('--- ') && !cur.hunks.length) {
      if (line === '--- /dev/null') cur.isNew = true;
    } else if (line.startsWith('+++ ') && !cur.hunks.length) {
      if (line === '+++ /dev/null') cur.deleted = true;
    } else if (line.startsWith('@@')) {
      const m = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      hunk = m ? { a: +m[1], b: m[2] === undefined ? 1 : +m[2], c: +m[3], d: m[4] === undefined ? 1 : +m[4],
        added: [], addedSet: new Set(), removed: [], removedLines: [], context: new Map(), delAt: null } : null;
      if (!hunk) continue;
      cur.hunks.push(hunk);
      // With a count of 0, git's start is the line before the change.
      oldN = hunk.b > 0 ? hunk.a : hunk.a + 1;
      newN = hunk.d > 0 ? hunk.c : hunk.c + 1;
      oldLeft = hunk.b; newLeft = hunk.d;
    }
  }
  return files;
}

// Whether head line L was added, and if not, its line number on the base.
export function locate(hunks, L) {
  let shift = 0;
  for (const h of hunks) {
    if (h.addedSet.has(L)) return { added: true, hunk: h };
    if (h.context.has(L)) return { added: false, baseLine: h.context.get(L) };
    const end = h.d > 0 ? h.c + h.d - 1 : h.c;
    if (end < L) shift += h.b - h.d;
  }
  return { added: false, baseLine: L + shift };
}

// Why a changed file's lines cannot be placed, or null: git showed it as binary, or with no hunk while its
// content differs (a rename or a mode change keeps the content; a change of line endings alone is what
// --ignore-cr-at-eol hides).
export function lineDiffGap(entry, baseText, headText) {
  const norm = (t) => (t === null || t === undefined ? null : t.replace(/\r\n/g, '\n'));
  // No entry is no change only when the two versions hold the same text: never trust the absence alone.
  if (!entry) return baseText != null && headText != null && norm(baseText) !== norm(headText) ? 'the file changed, and the diff has no entry for it' : null;
  if (entry.binary) return 'git shows the file as binary';
  if (entry.hunks.length) return null;
  if (norm(baseText) === norm(headText)) return null;
  return 'the file changed, and git shows no line of it';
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
// quoted text, a template, or a pattern is not, and neither is spacing that joins or splits a word or an operator.
// Files where spacing outside quotes can change meaning (Ruby and Swift operators, JSX text, markup,
// selectors, SQL, Markdown) are not on the list, so a change inside one of their lines needs judgment.
// A .js file that holds a tag is read as JSX (JS_FILE below).
const TOKEN_CODE = /\.(m?js|cjs|ts|mts|cts|java|kts?|scala|go|rs|c|h|cc|cpp|cxx|hpp|hh|cs|php|dart|json|jsonc|groovy|gradle)$/i;
// Where indentation can carry meaning without being syntax: Markdown, a plain text mail (.txt, .text.erb), and
// any file type this helper knows no strings of (INDENT_FORMAT has the others).
const INDENT_MEANING = /\.(md|mdx|markdown|rst|te?xt)(\.(erb|ejs|hbs|handlebars|mustache|liquid|njk|j2|jinja2?|twig|tmpl|tpl))?$/i;
const INDENT_FORMAT = /\.(swift|mm?|proto|xml|svg|graphqls?|gql)$/i;
const indentMeans = (f) => INDENT_MEANING.test(f) || !(TOKEN_CODE.test(f) || TRAIL_FORMAT.test(f) || INDENT_FORMAT.test(f) || UNREAD_STRING.some(([ext]) => ext.test(f)));
// Where trailing spaces outside a multi-line string carry no meaning: code whose strings stringOpen guards.
// In any other file (Markdown, YAML block scalars, heredocs, Makefile values, SQL, CSV, markup) they may.
const TRAIL_FORMAT = /\.(jsx|tsx|py|pyi|css|scss|less)$/i;
// Multi-line strings that keep their indentation: backtick templates and raw strings, and triple quotes.
const BACKTICK_STRINGS = /\.(m?js|cjs|jsx|ts|mts|cts|tsx|vue|svelte|go)$/i;
const TRIPLE_STRINGS = /\.(java|kts?|scala|swift|dart|groovy|cs|exs?)$/i;
// Where ''' opens a multi-line string too.
const SINGLE_TRIPLE = /\.(dart|groovy|exs?)$/i;
// Whether a string literal of the text runs past its line, read by a small lexer of the language's comments
// and strings, so an apostrophe in a comment or a quote inside another string opens nothing. `o` says what
// the language has: line comment starts (`line`), `#` comments at a word start (`hashWord`), /* */
// comments (`block`), its quote characters (`quotes`), single quotes with no escapes (`rawSingle`, shell),
// char literals and lifetimes to step over (`char`), Rust raw strings r#"…"# (`rustRaw`), C# verbatim
// strings @"…" (`verbatim`), and C# raw """ strings, which the fence count reads (`tripleSkip`). A
// backslash before a newline inside a string counts as running past the line.
export function stringSpansLines(text, o) {
  const t = text || '';
  const n = t.length;
  for (let i = 0; i < n;) {
    const c = t[i];
    if (o.block && c === '/' && t[i + 1] === '*') { const e = t.indexOf('*/', i + 2); if (e < 0) return false; i = e + 2; continue; }
    if ((o.line || []).some((m) => t.startsWith(m, i)) || (o.hashWord && c === '#' && (i === 0 || /\s/.test(t[i - 1])))) {
      const e = t.indexOf('\n', i); if (e < 0) return false; i = e + 1; continue;
    }
    if (o.tripleSkip && t.startsWith('"""', i)) { const e = t.indexOf('"""', i + 3); i = e < 0 ? n : e + 3; continue; }
    if (o.rustRaw && /[rb]/.test(c) && (i === 0 || !/\w/.test(t[i - 1]))) {
      const m = /^b?r(#*)"/.exec(t.slice(i, i + 260));
      if (m) {
        const close = `"${m[1]}`;
        const from = i + m[0].length, e = t.indexOf(close, from);
        if (t.slice(from, e < 0 ? n : e).includes('\n')) return true;
        i = e < 0 ? n : e + close.length; continue;
      }
    }
    if (o.verbatim && (t.startsWith('@"', i) || t.startsWith('$@"', i) || t.startsWith('@$"', i))) {
      let j = t.indexOf('"', i) + 1;
      while (j < n) {
        if (t[j] === '"' && t[j + 1] === '"') { j += 2; continue; }
        if (t[j] === '"') break;
        if (t[j] === '\n') return true;
        j++;
      }
      i = j + 1; continue;
    }
    if (o.char && c === "'") {
      if (t[i + 1] === '\\') { const e = t.indexOf("'", i + 2); if (e > 0 && e - i <= 12 && !t.slice(i, e).includes('\n')) { i = e + 1; continue; } }
      else if (t[i + 2] === "'" && t[i + 1] !== '\n') { i += 3; continue; }
      i++; continue; // a lifetime, or a quote this reading cannot place
    }
    if ((o.quotes || '').includes(c)) {
      const raw = o.rawSingle && c === "'";
      let j = i + 1;
      for (; j < n; j++) {
        if (!raw && t[j] === '\\') { if (t[j + 1] === '\n') return true; j++; continue; }
        if (t[j] === c) break;
        if (t[j] === '\n') return true;
      }
      i = j + 1; continue;
    }
    i++;
  }
  return false;
}

// Multi-line strings the fence count does not read, by file type: a heredoc or nowdoc (PHP, Ruby, shell,
// Perl, a Dockerfile), a C++ raw string or a Lua long string that runs past its line, and a quoted string
// that runs past its line (stringSpansLines). In a file that holds one, on either side, a whitespace-only
// change needs judgment, whatever the line; a file of those types that holds none is read as any other.
// A shell or Perl heredoc: <<, <<- or <<~, then the delimiter, maybe after a space, quoted or after a
// backslash (<< EOF, <<-'EOF', <<\EOF, <<~EOT); never a here-string (<<<).
const SHELL_HEREDOC = /(?<!<)<<(?!<)[-~]?\s*\\?(['"]?)[A-Za-z_]\w*\1/;
const RUBY_HEREDOC = /<<[-~]?(['"`]?)[A-Za-z_]\w*\1/;
// Whether a string an opener starts (a C++ raw string, a Lua long string) runs past its line: from the opener to its close, or to the end when it has none.
const opensPast = (t, opener, closeOf) => [...t.matchAll(opener)].some((m) => {
  const e = t.indexOf(closeOf(m), m.index + m[0].length);
  return t.slice(m.index, e < 0 ? t.length : e).includes('\n');
});
// Whether a Ruby %q(…) or a Perl q{…} quote runs past its line. It closes at the bracket's pair, counting
// nested pairs (%q(count(*))), or at the next same character; a backslash escapes the next one.
const PAIRS = { '(': ')', '[': ']', '{': '}', '<': '>' };
const quoteSpans = (t, opener) => [...t.matchAll(opener)].some((m) => {
  const open = m[1], close = PAIRS[open] || open;
  let depth = 1;
  for (let j = m.index + m[0].length; j < t.length; j++) {
    const c = t[j];
    if (c === '\\') { if (t[j + 1] === '\n') return true; j++; continue; }
    if (c === '\n') return true;
    if (c === close) { if (--depth === 0) return false; }
    else if (c === open) depth++;
  }
  return false;
});
const UNREAD_STRING = [
  [/\.php$/i, (t) => /<<</.test(t) || stringSpansLines(t, { line: ['//', '#'], block: true, quotes: `'"` })],
  [/\.(rb|rake|gemspec|ru)$|(^|\/)(Rakefile|Gemfile)$/i, (t) => RUBY_HEREDOC.test(t) || quoteSpans(t, /%[qQwWiIrsx]?([([{<|!\/])/g) || stringSpansLines(t, { line: ['#'], quotes: `'"` })],
  [/\.(sh|bash|zsh|ksh)$/i, (t) => SHELL_HEREDOC.test(t) || stringSpansLines(t, { hashWord: true, quotes: `'"`, rawSingle: true })],
  [/\.(pl|pm)$/i, (t) => SHELL_HEREDOC.test(t) || quoteSpans(t, /\bq[qwrx]?\s*([([{<|!\/#])/g) || stringSpansLines(t, { hashWord: true, quotes: `'"` })],
  [/(^|\/)Dockerfile$|\.dockerfile$/i, (t) => SHELL_HEREDOC.test(t)],
  [/\.(cc|cpp|cxx|hpp|hh|h)$/i, (t) => opensPast(t, /\bR"([^(\s]*)\(/g, (m) => `)${m[1]}"`)],
  [/\.lua$/i, (t) => opensPast(t, /\[(=*)\[/g, (m) => `]${m[1]}]`)],
  [/\.cs$/i, (t) => stringSpansLines(t, { line: ['//'], block: true, quotes: '"', char: true, verbatim: true, tripleSkip: true })],
  [/\.rs$/i, (t) => stringSpansLines(t, { line: ['//'], block: true, quotes: '"', char: true, rustRaw: true })],
  [/\.sql$/i, (t) => stringSpansLines(t, { line: ['--'], block: true, quotes: "'" })],
  [/\.exs?$/i, (t) => stringSpansLines(t, { line: ['#'], quotes: '"', tripleSkip: true })],
  [/\.(tf|hcl)$/i, (t) => SHELL_HEREDOC.test(t)],
  // Markup keeps the text of <pre> and <textarea> as it is written; elsewhere re-indenting a tag is formatting.
  [/\.(html?|xhtml|vue|svelte|astro|erb|ejs|hbs|handlebars|mustache|twig|liquid|njk|jinja2?|cshtml|razor|jsp)$/i, (t) => /<(?:pre|textarea)\b/i.test(t)],
];
const unreadString = (f, text) => text != null && UNREAD_STRING.some(([ext, test]) => ext.test(f) && test(text));
// JSX in a .js file (a tag or a fragment outside comments and quoted text, jsCode): text between tags is
// shown as written, so spacing in it is not formatting.
const JS_FILE = /\.(m?js|cjs)$/i;
const PY_STRINGS = /\.(py|pyi)$/i;
const TAG = /<\/?[A-Za-z][\w.:-]*(?:\s[^<>]*)?\/?>/;
// A JSX tag in code (its comments and quoted text left out): never right after a name, as a type's <T> is.
const JSX_TAG = new RegExp(`(?<![\\w$])(?:${TAG.source}|<\\/?>)`);
// The code of a JS file with its comments and the bodies of its strings, templates and pattern literals
// blanked, in one pass from the left, so a /* inside a pattern (/\/*$/), a string or a // comment starts no
// comment. A / starts a pattern where an expression starts (PATTERN_START's rule), else it is a division.
// Quoted text ends at its line's end at the latest (JSX text may hold a lone apostrophe).
export function jsCode(text) {
  const t = text || '';
  let out = '', i = 0, prev = '';
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  while (i < t.length) {
    const c = t[i];
    if (c === '/' && t[i + 1] === '/') { const e = t.indexOf('\n', i); const end = e < 0 ? t.length : e; out += blank(t.slice(i, end)); i = end; continue; }
    if (c === '/' && t[i + 1] === '*') { const e = t.indexOf('*/', i + 2); const end = e < 0 ? t.length : e + 2; out += blank(t.slice(i, end)); i = end; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      for (; j < t.length; j++) {
        if (t[j] === '\\') { j++; continue; }
        if (t[j] === c || (c !== '`' && t[j] === '\n')) break;
      }
      const closed = j < t.length && t[j] === c;
      out += c + blank(t.slice(i + 1, Math.min(j, t.length))) + (closed ? c : '');
      i = closed ? j + 1 : j; prev = 'x'; continue;
    }
    // Never after a <: that is a closing tag (</p>).
    if (c === '/' && (prev === '' || /[=(,:[!&|?{};+\-*%>~^]$/.test(prev) || /\b(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/.test(prev))) {
      let j = i + 1, cls = false;
      for (; j < t.length && t[j] !== '\n'; j++) {
        if (t[j] === '\\') { j++; continue; }
        if (t[j] === '[') cls = true; else if (t[j] === ']') cls = false;
        else if (t[j] === '/' && !cls) break;
      }
      if (t[j] === '/') { out += '/' + blank(t.slice(i + 1, j)) + '/'; i = j + 1; prev = 'x'; continue; }
    }
    out += c;
    if (!/\s/.test(c)) prev = /[\w$]/.test(c) ? (/[\w$]$/.test(prev) ? prev + c : c) : c;
    i++;
  }
  return out;
}
// Literal text, read by a small lexer that follows interpolation holes: a template's ${…}, a Kotlin, Groovy or
// Dart string's ${…}, a Scala s"…${…}…", a C# $"…{…}…", a PHP "{$…}". A quote inside a hole opens a string of
// its own, while the flat reading (STRING) pairs quotes in order, so it reads the text of `${`${a} ${b}`}`'s inner
// template, of Kotlin's "${if (x) "a, b" else ""}" or of a raw string with a quote in it as code. `o` is a row of
// LITERAL_LEX: its comments (`line`, `block`), its strings by opener (`quotes`; each with its `close`, `esc` for
// backslash escapes, `eol` when it ends at its line's end, `dbl` when a doubled close is one quote, `hole` and
// `hole2` its holes' openers, `id` when only an identifier right before it opens the holes), char literals and
// lifetimes (`char`), raw strings with a delimiter (`rustRaw`, `cppRaw`) and pattern literals (`regex`, as jsCode
// reads them). Returns one flag a character (1: the text of a string, template, char or pattern literal, at any
// depth). A string that does not close runs to the end, so a text this cannot place reads as literal, never as code.
export function lexLiterals(text, o) {
  const t = text || '';
  const n = t.length;
  const mask = new Uint8Array(n);
  const st = []; // open strings ({ close, ... }) and holes ({ depth }), innermost last
  let i = 0, prev = '';
  const lit = (a, b) => mask.fill(1, a, Math.min(b, n));
  const openers = Object.keys(o.quotes).sort((a, b) => b.length - a.length);
  while (i < n) {
    const f = st[st.length - 1];
    if (f && f.close) {
      if (f.dbl && t.startsWith(f.close + f.close, i)) { lit(i, i + 2 * f.close.length); i += 2 * f.close.length; continue; }
      if (t.startsWith(f.close, i)) { i += f.close.length; st.pop(); prev = 'x'; continue; }
      if (f.esc && t[i] === '\\') { lit(i, i + 2); i += 2; continue; }
      if (f.eol && t[i] === '\n') { st.pop(); continue; }
      const h = [f.hole, f.hole2].find((x) => x && t.startsWith(x, i));
      if (h === '{' && t[i + 1] === '{') { lit(i, i + 2); i += 2; continue; } // C#'s {{ is a brace of the text
      if (h) { i += h.length; st.push({ depth: 0 }); prev = '{'; continue; }
      lit(i, i + 1); i++; continue;
    }
    const c = t[i];
    if ((o.line || []).some((m) => t.startsWith(m, i))) { const e = t.indexOf('\n', i); i = e < 0 ? n : e; continue; }
    if (o.block && c === '/' && t[i + 1] === '*') { const e = t.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    const word = /[\w$]/.test(t[i - 1] || '');
    let m = null;
    if (o.rustRaw && !word && (m = /^b?r(#*)"/.exec(t.slice(i, i + 260)))) { i += m[0].length; st.push({ close: `"${m[1]}` }); continue; }
    if (o.cppRaw && !word && (m = /^(?:u8|[uUL])?R"([^()\\\s]{0,16})\(/.exec(t.slice(i, i + 24)))) { i += m[0].length; st.push({ close: `)${m[1]}"` }); continue; }
    const q = openers.find((x) => t.startsWith(x, i) && !(word && /^[A-Za-z]/.test(x)));
    if (q) {
      const r = o.quotes[q];
      const close = r.close || q[q.length - 1].repeat(/^(.)\1\1$/.test(q.slice(-3)) ? 3 : 1);
      i += q.length;
      st.push({ ...r, close, hole: r.id && !word ? null : r.hole, hole2: r.id && !word ? null : r.hole2 });
      continue;
    }
    if (o.char && c === "'") {
      const e = t[i + 1] === '\\' ? t.indexOf("'", i + 3) : t[i + 2] === "'" && t[i + 1] !== '\n' ? i + 2 : -1;
      if (e > i && e - i <= 12 && !t.slice(i, e).includes('\n')) { lit(i + 1, e); i = e + 1; prev = 'x'; continue; }
    }
    if (f && f.depth !== undefined) {
      if (c === '{') f.depth++;
      else if (c === '}') { if (f.depth === 0) { i++; st.pop(); prev = 'x'; continue; } f.depth--; }
    }
    if (o.regex && c === '/' && (prev === '' || /[=(,:[!&|?{};+\-*%>~^]$/.test(prev) || /\b(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/.test(prev))) {
      let j = i + 1, cls = false;
      for (; j < n && t[j] !== '\n'; j++) {
        if (t[j] === '\\') { j++; continue; }
        if (t[j] === '[') cls = true; else if (t[j] === ']') cls = false;
        else if (t[j] === '/' && !cls) break;
      }
      if (t[j] === '/') { lit(i + 1, j); i = j + 1; prev = 'x'; continue; }
    }
    if (!/\s/.test(c)) prev = /[\w$]/.test(c) && /[\w$]/.test(t[i - 1] || '') ? prev + c : c;
    i++;
  }
  return mask;
}
// The languages lexLiterals reads, by file type. `file`: read from the top of the file (a template runs past its
// line); the others a line at a time, from code, and never a line that starts inside a multi-line string, since
// such a string is the fence count's (stringOpen) or a file-wide judgment (UNREAD_STRING). Python has pyLines; Java
// and Go are left to the flat reading, since their quotes cannot nest.
const ONE_LINE = { esc: true, eol: true };
const LEX_JS = { file: true, line: ['//'], block: true, regex: true, quotes: { "'": ONE_LINE, '"': ONE_LINE, '`': { esc: true, hole: '${' } } };
const LITERAL_LEX = [
  [/\.(m?js|cjs|jsx|ts|mts|cts|tsx)$/i, LEX_JS],
  [/\.(vue|svelte)$/i, { ...LEX_JS, scripts: true }],
  [/\.kts?$/i, { line: ['//'], block: true, char: true, quotes: { '"': { ...ONE_LINE, hole: '${' }, '"""': { hole: '${' } } }],
  [/\.(groovy|gradle)$/i, { line: ['//'], block: true, quotes: { "'": ONE_LINE, '"': { ...ONE_LINE, hole: '${' }, "'''": { esc: true }, '"""': { esc: true, hole: '${' } } }],
  [/\.scala$/i, { line: ['//'], block: true, char: true, quotes: { '"': { ...ONE_LINE, hole: '${', id: true }, '"""': { hole: '${', id: true } } }],
  [/\.dart$/i, { line: ['//'], block: true, quotes: { "'": { ...ONE_LINE, hole: '${' }, '"': { ...ONE_LINE, hole: '${' }, "'''": { esc: true, hole: '${' }, '"""': { esc: true, hole: '${' },
    "r'": { eol: true, close: "'" }, 'r"': { eol: true, close: '"' }, "r'''": { close: "'''" }, 'r"""': { close: '"""' } } }],
  [/\.cs$/i, { line: ['//'], block: true, char: true, quotes: { '"': ONE_LINE, '$"': { ...ONE_LINE, hole: '{', close: '"' }, '@"': { dbl: true, close: '"' },
    '$@"': { dbl: true, hole: '{', close: '"' }, '@$"': { dbl: true, hole: '{', close: '"' }, '"""': {}, '$"""': { hole: '{', close: '"""' } } }],
  [/\.php$/i, { line: ['//', '#'], block: true, quotes: { "'": { esc: true }, '"': { esc: true, hole: '{$', hole2: '${' } } }],
  [/\.rs$/i, { line: ['//'], block: true, char: true, rustRaw: true, quotes: { '"': { esc: true } } }],
  [/\.(c|h|cc|cpp|cxx|hpp|hh)$/i, { line: ['//'], block: true, char: true, cppRaw: true, quotes: { '"': ONE_LINE } }],
];
const lexOf = (f) => (LITERAL_LEX.find(([ext]) => ext.test(f)) || [])[1] || null;
// A whole file's literal flags: from the top, and in a .vue or .svelte file inside its <script> blocks alone.
function fileLiterals(text, o) {
  const t = text || '';
  if (!o.scripts) return lexLiterals(t, o);
  const mask = new Uint8Array(t.length);
  for (const m of t.matchAll(/(<script\b[^>]*>)([^]*?)(?:<\/script\s*>|$)/gi)) mask.set(lexLiterals(m[2], o), m.index + m[1].length);
  return mask;
}
// Whether a whitespace-only change touches literal text: each run of whitespace that differs between the head
// line and the base line, read in each line's flags (`hm` and `bm`, from where `ho` and `bo` say each line
// starts). 'lead' when it is the line's indentation, 'in' when it is inside the line, null when it touches none.
export function spacingInLiteral(head, base, hm, ho, bm, bo) {
  let i = 0, j = 0;
  while (i < head.length || j < base.length) {
    const hs = /\s/.test(head[i] || ''), bs = /\s/.test(base[j] || '');
    if (!hs && !bs) { i++; j++; continue; }
    const i0 = i, j0 = j;
    while (/\s/.test(head[i] || '')) i++;
    while (/\s/.test(base[j] || '')) j++;
    if (head.slice(i0, i) === base.slice(j0, j)) continue;
    let hit = false;
    for (let k = i0; k < i && !hit; k++) hit = hm[ho + k] === 1;
    for (let k = j0; k < j && !hit; k++) hit = bm[bo + k] === 1;
    if (hit) return i0 === 0 && j0 === 0 ? 'lead' : 'in';
  }
  return null;
}
const lineStarts = (t) => { const s = [0]; for (let k = (t || '').indexOf('\n'); k >= 0; k = t.indexOf('\n', k + 1)) s.push(k + 1); return s; };
// A slash where an expression starts reads as a pattern literal (/a b/), not a division.
const PATTERN_START = /(?:^|[=(,:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await))\s*\/(?![/*])/;
// Whether a whitespace edit sits between two slashes of the code (quoted text blanked, a trailing // comment
// cut): inside what may be a pattern literal, whatever comes before it. A division keeps its spacing free.
function editBetweenSlashes(head, base) {
  const blank = head.replace(STRING, (m) => 'x'.repeat(m.length));
  const cut = blank.search(/(?<![:\/])\/\/(?![^/]*\/)/);
  const slashes = [...(cut >= 0 ? blank.slice(0, cut) : blank).matchAll(/\/(?![*])/g)].map((m) => m.index);
  if (slashes.length < 2) return false;
  let i = 0, j = 0;
  while (i < head.length || j < base.length) {
    const hs = /\s/.test(head[i] || ''), bs = /\s/.test(base[j] || '');
    if (!hs && !bs) { i++; j++; continue; }
    const i0 = i, j0 = j;
    while (/\s/.test(head[i] || '')) i++;
    while (/\s/.test(base[j] || '')) j++;
    if (head.slice(i0, i) !== base.slice(j0, j)) {
      const before = slashes.filter((x) => x < i0).length;
      if (before % 2 === 1 && slashes.some((x) => x >= i)) return true;
    }
  }
  return false;
}
// Tokens by maximal munch, as a lexer reads them: a number with its dots and exponent (never a range's
// `..`), a word, the longest
// operator of the languages in TOKEN_CODE first, then any other character. So `a + ++b` and `a++ + b`, or
// `a & &b` and `a && b`, or `1 . 2` and `1.2`, are different tokens, while spacing between tokens is not.
// An operator missing from this list could only make two spacings read the same; one that a language
// lacks only splits differently, which sends the line to judgment.
const OPS = ['>>>=', '...?', '<<=', '>>=', '**=', '...', '===', '!==', '>>>', '<=>', '??=', '&&=', '||=', '&^=', '//=', '->*', '?->', '..=', '..<', '==~', '?..',
  '->', '=>', '::', '++', '--', '&&', '||', '??', '?.', '?:', '?[', '!!', '**', '==', '!=', '<=', '>=', '<<', '>>', '<>', '<-', '..', '.*', '.=', '.@', '.&', '*.',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', ':=', '@=', '=~', '~/', '&^', '##', '//', '/*', '*/']
  .sort((a, b) => b.length - a.length).map((o) => o.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|');
const TOKEN = new RegExp(`\\.?\\d(?:[eE][+-]?\\d|\\.(?!\\.)|\\w)*|[\\p{L}\\p{Nl}_$][\\p{L}\\p{N}\\p{Mn}\\p{Mc}\\p{Pc}_$]*|${OPS}|\\S`, 'gu');
export const tokensOf = (t) => (code(t).match(TOKEN) || []).join('\u0000');
const quotedOf = (t) => (t.match(STRING) || []).join('\n');

// The fence of a multi-line string that keeps its spacing, by file type: backtick templates and raw
// strings, and triple quotes.
const fenceOf = (f) => (BACKTICK_STRINGS.test(f) ? /(?<!\\)`/g : SINGLE_TRIPLE.test(f) ? /"""|'''/g : TRIPLE_STRINGS.test(f) ? /"""/g : null);

// The lines a fence is counted on a second time: a backtick inside a comment, a quoted string or a pattern opens
// no template, so those are blanked (jsCode keeps every line and column); elsewhere only comment lines are.
const fenceLines = (f, text) => (BACKTICK_STRINGS.test(f) ? jsCode(text) : text).split('\n');

// Whether a multi-line string is open where a head line starts and where it ends: an odd number of
// unescaped backticks (or of triple quotes) above it, and through it. They are counted twice, on the lines as
// they are and with comments (and, for backticks, quoted text) left out: where the two disagree, a lone fence
// above may be text or may be code, so the line is `unsure`, never read as outside a string.
function stringOpen(f, lines, fenced, L) {
  const fence = fenceOf(f);
  if (!fence) return { atStart: false, atEnd: false };
  const count = (line) => ((line || '').match(fence) || []).length;
  let n = 0, m = 0;
  for (let i = 0; i < L - 1; i++) {
    n += count(lines[i]);
    if (m % 2 === 1 || !isComment((fenced[i] || '').trim())) m += count(fenced[i]);
  }
  return { atStart: n % 2 === 1, atEnd: (n + count(lines[L - 1])) % 2 === 1, unsure: n % 2 !== m % 2 };
}

// Python's strings and comments, read from the top as Python does: a string with its prefix, its triple quotes before
// single ones, and a backslash taking the next character, in a raw string too. PY_FIELDS is an f-string whose
// braces all close before its end and hold only plain strings with no brace of their own: any other may hold its own
// quote inside a brace (Python 3.12), so where it ends is not known.
const PY_STRING = /#.*|(?:(?<!\w)[rbfut]{1,2})?(?:"""(?:[^\\]|\\[^])*?"""|'''(?:[^\\]|\\[^])*?'''|"(?!"")(?:[^"\\\n]|\\[^])*"|'(?!'')(?:[^'\\\n]|\\[^])*'|["'])/gi;
const PY_FIELDS = /^(?:[^{}]|\{\{|\}\}|\{(?!\{)(?:[^{}'"\\#]|#(?![^]*\n)|'[^'{}\\]*'(?!')|"[^"{}\\]*"(?!")|\{[^{}'"\\#]*\})*\})*$/;
// Each line of a Python file as what no formatting changes: `same`, its strings as written and the tokens between
// them; `free`, whether its indentation says nothing (it starts inside brackets or after a backslash); `string`,
// whether it starts inside a string; and `unsure`, from the first quote, f-string or bracket it cannot place.
export function pyLines(text) {
  const lines = [];
  let depth = 0, unsure = false, last = '', i = 0;
  const open = (string) => lines.push({ same: '', string, free: !string && (depth > 0 || /\\\r?$/.test(last)), unsure });
  const put = (part, string) => part.split('\n').forEach((p, k) => {
    if (k) open(string);
    last = p.startsWith('#') ? '' : p;
    const tokens = string ? [] : p.match(TOKEN) || [];
    if (!string && !p.startsWith('#')) for (const c of tokens) { if (/^[([{]$/.test(c)) depth++; else if (/^[)\]}]$/.test(c)) depth--; }
    if (depth < 0) unsure = true;
    const line = lines[lines.length - 1];
    line.unsure = unsure;
    line.same += (string ? [`s${p.replace(/\r$/, '')}`] : tokens).map((x) => `${x}\u0000`).join('');
  });
  open(false);
  for (const m of text.matchAll(PY_STRING)) {
    put(text.slice(i, m.index), false);
    const [, prefix, body] = /^(\w*)([^]*)$/.exec(m[0]);
    if (/^["']$/.test(body) || (/[ft]/i.test(prefix) && !PY_FIELDS.test(body))) { unsure = true; i = m.index; break; }
    put(m[0], body[0] !== '#');
    i = m.index + m[0].length;
  }
  put(text.slice(i), unsure);
  return lines;
}

// A quoted string continued with a backslash at its line's end (JS, C, CSS): whether line L may start
// inside one (`continued`: the run of lines above it that each end in a backslash holds a quote), and whether it
// may open or carry one into the next line (`continues`). A continued command or macro with a quote in it looks
// the same; that only ever sends a line to judgment.
const CONTINUED = /(?:^|[^\\])(?:\\\\)*\\\r?$/;
export function backslashString(lines, L) {
  let a = L - 1;
  while (a > 0 && CONTINUED.test(lines[a - 1] || '')) a--;
  const quote = /["']/;
  return { continued: a < L - 1 && quote.test(lines.slice(a, L - 1).join('')), continues: CONTINUED.test(lines[L - 1] || '') && quote.test(lines[L - 1]) };
}

// A line cut where a multi-line string open at its start closes, and where one open at its end opens:
// the string part before, the code between, and the string part after.
function stringSplit(f, line, { atStart, atEnd }) {
  const fence = fenceOf(f);
  const hits = fence ? [...line.matchAll(fence)] : [];
  const a = atStart ? (hits.length ? hits[0].index + hits[0][0].length : line.length) : 0;
  const z = Math.max(a, atEnd ? (hits.length ? hits[hits.length - 1].index : 0) : line.length);
  return { pre: line.slice(0, a), mid: line.slice(a, z), post: line.slice(z) };
}

const leadOf = (t) => t.match(/^\s*/)[0];
const trailOf = (t) => t.match(/\s*$/)[0];

// Why a whitespace-only change on a line may carry meaning, or null when it is formatting. `open` says
// whether a multi-line string is open where the head line starts and where it ends (stringOpen): spacing
// inside that string's part of the line carries meaning, and the code between is judged on its own.
export function whitespaceMeaning(f, head, base, open = {}) {
  if (head === base) return null;
  if (open.py) {
    const { h, b } = open.py;
    if (h.unsure || b.unsure) return 'spacing below or beside a quote this helper cannot place';
    if (h.same !== b.same) return 'spacing inside a string, or that joins or splits words or operators';
    return trailOf(head) !== trailOf(base) && /\\$/.test(head.trimEnd()) ? 'trailing spaces after a line continuation' : null;
  }
  if (open.unread) return 'spacing in a file with a multi-line string this helper does not read';
  if (open.unsure) return 'indentation or spacing that may be inside a multi-line string';
  if (open.continued) return 'indentation or spacing inside a string a backslash may continue';
  if (open.atStart || open.atEnd) {
    const h = stringSplit(f, head, open), b = stringSplit(f, base, open);
    if (h.pre !== b.pre) return 'indentation or spacing inside a multi-line string';
    if (h.post !== b.post) return 'spacing inside a multi-line string';
    // The cut holds only when the code between has whole quoted strings: a fence inside one ("a ` mark")
    // is no fence, so the line is read as inside a multi-line string, as a whole.
    const balanced = (t) => ['"', "'"].every((q) => (t.replace(/\\./g, '').split(q).length - 1) % 2 === 0);
    if (!balanced(h.mid) || !balanced(b.mid)) return open.atStart ? 'indentation or spacing inside a multi-line string' : 'spacing inside a multi-line string';
    return whitespaceMeaning(f, h.mid, b.mid, { jsx: open.jsx, continues: open.continues });
  }
  const inner = head.trim() !== base.trim();
  const leadChanged = leadOf(head) !== leadOf(base);
  if (trailOf(head) !== trailOf(base)) {
    if (/\\$/.test(head.trimEnd()) || /\\$/.test(base.trimEnd())) return 'trailing spaces after a line continuation';
    if (!TOKEN_CODE.test(f) && !TRAIL_FORMAT.test(f)) return 'trailing spaces in a file where they can carry meaning';
  }
  if (!inner) return leadChanged && indentMeans(f) ? 'indentation in a file where it can carry meaning' : null;
  if (open.continues) return 'spacing in a line whose string a backslash may continue';
  if (quotedOf(head) !== quotedOf(base)) return 'spacing inside quoted text';
  if (!TOKEN_CODE.test(f) || open.jsx) return 'spacing inside the line, in a file where it can carry meaning';
  if (TAG.test(head) || TAG.test(base)) return 'spacing in a line with markup, where it can carry meaning';
  if (PATTERN_START.test(code(head)) || PATTERN_START.test(code(base)) || editBetweenSlashes(head, base)) return 'spacing in a line with a pattern literal';
  if (/^\s*#\s*define\b/.test(head)) return 'spacing in a macro definition';
  if (tokensOf(head) !== tokensOf(base)) return 'spacing that joins or splits words or operators';
  return null;
}

// A file git shows as binary is read again as text when it is a cause's file. For the moved-code test, a
// changed or deleted one (a new file has no removed lines) is read again too, while the sizes of those
// read so far stay under this total; the rest are left out of the test, and a note says how many.
const TEXT_CAP = 8 * 1024 * 1024;

// Lockfiles: generated, never a source of moved code, and often marked -diff.
const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Gemfile\.lock|Cargo\.lock|composer\.lock|poetry\.lock|Pipfile\.lock|uv\.lock|go\.sum|mix\.lock|pubspec\.lock|Podfile\.lock|packages\.lock\.json|flake\.lock|gradle\.lockfile)$/;

// The blobs, of those given, with no NUL byte in their first 8000 bytes: git's own test for text. Read with
// `git cat-file --batch` in groups of at most 16 MiB; a blob over 32 MiB is taken as not text.
function startsAsText(top, ids, sizes) {
  const ok = new Set();
  const todo = ids.filter((id) => (sizes.get(id) ?? Infinity) <= 32 * 1048576);
  for (let i = 0; i < todo.length;) {
    const group = [];
    let total = 0;
    while (i < todo.length && (!group.length || total + sizes.get(todo[i]) <= 16 * 1048576)) { total += sizes.get(todo[i]); group.push(todo[i++]); }
    const buf = execFileSync('git', ['-C', top, 'cat-file', '--batch'], { env: gitEnv(), input: group.join('\n') + '\n', maxBuffer: total + 128 * group.length + 1024 });
    let p = 0;
    while (p < buf.length) {
      const nl = buf.indexOf(10, p);
      if (nl < 0) break;
      const [id, type, n] = buf.toString('utf8', p, nl).split(' ');
      p = nl + 1;
      if (type === 'missing' || n === undefined) continue;
      if (!buf.subarray(p, p + Math.min(+n, 8000)).includes(0)) ok.add(id);
      p += +n + 1;
    }
  }
  return ok;
}

// A copy of the index, in a temp folder, that also lists the causes git does not track, entered with the empty
// blob's id, which no stat matches, so git diff reads each from the working tree. When the diff shows a file of
// the base gone (`gone`), any untracked file may be its new name, as for git once all are staged: those of a
// size git could pair (half to twice a gone file's) are entered too, so a cause's file never takes a pairing
// that is another's. Past RENAME_CAP files or TEXT_CAP bytes of them, tooMany says so. Nothing is written to
// the user's index, its folder or the object store, and no hook runs.
const RENAME_CAP = 1000;
const tmpDirs = new Set();
process.on('exit', () => { for (const d of tmpDirs) rmSync(d, { recursive: true, force: true }); }); // git() may exit
function untrackedIndex(top, base, causes, gone) {
  const enter = new Set(causes);
  let tooMany = null;
  if (gone.length) {
    const sizes = git(top, ['cat-file', '--batch-check=%(objectsize)'], { input: gone.filter((f) => !f.includes('\n')).map((f) => `${base}:${f}`).join('\n') + '\n' }).split('\n').map(Number).filter((n) => n > 0);
    const back = new Set(gone);
    let total = 0;
    for (const f of git(top, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')) {
      if (!f || f.endsWith('/') || enter.has(f)) continue; // a nested repository
      const n = lstatSync(path.join(top, f), { throwIfNoEntry: false })?.size ?? 0;
      // A file of the base the index lost is its own, whatever its size.
      if (!back.has(f) && !sizes.some((g) => n >= g / 2 && n <= g * 2)) continue;
      enter.add(f); total += n;
      if (enter.size > RENAME_CAP || total > TEXT_CAP) { tooMany = 'too many other untracked files to tell'; break; }
    }
  }
  const index = path.resolve(top, git(top, ['rev-parse', '--git-path', 'index']).trim());
  let dir, copy;
  try {
    dir = mkdtempSync(path.join(tmpdir(), 'attribute-index-'));
    tmpDirs.add(dir);
    copy = path.join(dir, 'index');
    if (existsSync(index)) {
      copyFileSync(index, copy);
      // git re-reads a file changed as late as the index was written; a newer copy would hide that, so it keeps the time.
      const at = Math.floor(statSync(index).mtimeMs / 1000);
      utimesSync(copy, at, at);
    }
  } catch (e) {
    console.error(`attribute: the index cannot be copied to the temp folder ${tmpdir()}: ${e.message}`);
    process.exit(2);
  }
  const env = { GIT_INDEX_FILE: copy };
  const empty = git(top, ['hash-object', '--stdin'], { input: '' }).trim();
  // No split index (its shared half would land in the user's git folder) and no post-index-change hook.
  git(top, ['-c', 'core.splitIndex=false', '-c', 'core.hooksPath=/dev/null', 'update-index', '--add', '--replace', '-z', '--index-info'],
    { env, input: [...(tooMany ? causes : enter)].map((f) => `100644 ${empty}\t${f}\0`).join('') });
  return { dir, env, tooMany };
}

export function attribute({ repo, base, head, worktree, causes, baseUncertain = false, textCap = TEXT_CAP }) {
  const top = git(repo, ['rev-parse', '--show-toplevel']).trim();
  // The causes first, so the diff knows which files must be read line by line whatever git calls them.
  const parsed = causes.map((given) => {
    // A cause copied from prose may carry a parenthesis, bracket, quote, or a trailing comma or stop.
    const raw = given.trim().replace(/^[(\[`'"]+/, '').replace(/[)\]`'",.;]+$/, '');
    const m = raw.match(/^(.*):(\d+)(?:-(\d+))?$/);
    if (!m) usage(`not a <file>:<line> cause: ${raw}`);
    let f = m[1];
    if (path.isAbsolute(f)) f = path.relative(top, f);
    f = f.replace(/^\.\//, '');
    const from = +m[2], to = m[3] ? +m[3] : +m[2];
    if (to < from) usage(`range ends before it starts: ${raw}`);
    return { f, from, to, label: `${f}:${from}${to !== from ? '-' + to : ''}` };
  });
  // A file on the base: a folder of that name there is none.
  const baseHas = new Map();
  const onBase = (f) => {
    if (!baseHas.has(f)) baseHas.set(f, (git(top, ['cat-file', '-t', `${base}:${f}`], { allowFail: true }) || '').trim() === 'blob');
    return baseHas.get(f);
  };
  const causeFiles = new Set(parsed.map((c) => c.f));
  let tmpIndex = null; // set below when a cause's file is not tracked
  const diffArgs = (ws, text) => ['diff', '--raw', '-z', '--no-abbrev', '-U0', '--inter-hunk-context=0', '-M', '-l1000', ws, '--no-color', '--no-ext-diff', '--no-textconv',
    '--diff-algorithm=myers', '--indent-heuristic', '--submodule=short', '-O/dev/null', '--full-index', '--src-prefix=a/', '--dst-prefix=b/', ...(text ? ['--text'] : []),
    base, ...(worktree ? [] : [head]), '--'];
  // The size of one side of a binary entry: from the object store, else (a working tree file) from disk.
  const sizeOf = (sizes, id, file) => {
    if (!id || /^0+$/.test(id)) return worktree && file && existsSync(path.join(top, file)) ? statSync(path.join(top, file)).size : 0;
    if (sizes.has(id)) return sizes.get(id);
    return worktree && file && existsSync(path.join(top, file)) ? statSync(path.join(top, file)).size : Infinity;
  };
  const notes = [];
  // Files left out of the moved-code test that only an attribute or a diff driver made binary.
  let textLeftOut = 0;
  // pool: this diff feeds the moved-code test, so changed binaries are read again under the cap.
  const diffFor = (ws, pool) => {
    const first = splitRaw(git(top, diffArgs(ws, false), { env: tmpIndex?.env }));
    const files = parseDiff(first.patch, first.names);
    if (files.unreadable) return files;
    const bins = [...files.values()].filter((e) => e.binary);
    if (!bins.length) return files;
    // Files git showed as binary (by a NUL byte, an attribute or a diff driver), read again with --text,
    // a rename's two paths together.
    const again = bins.filter((e) => causeFiles.has(e.headPath));
    const rest = pool ? bins.filter((e) => !causeFiles.has(e.headPath) && !e.isNew && e.blobs) : [];
    if (rest.length) {
      const ids = rest.flatMap((e) => e.blobs).filter((id) => !/^0+$/.test(id));
      const sizes = new Map();
      if (ids.length) {
        const out = git(top, ['cat-file', '--batch-check=%(objectname) %(objectsize)'], { input: ids.join('\n') + '\n' });
        for (const l of out.split('\n')) { const [id, n] = l.split(' '); if (/^\d+$/.test(n || '')) sizes.set(id, +n); }
      }
      // Text a config hid: binary by an attribute or a diff driver (-diff, diff=<driver>), not declared
      // binary (-text, the binary macro), not a lockfile, and with no NUL byte in the first 8000 bytes of
      // its base version, git's own test. Only these can hold moved code: they are read first, then the
      // rest, each smallest first.
      const attrs = git(top, ['check-attr', '-z', '--stdin', 'diff', 'text'], { input: rest.map((e) => e.headPath).join('\0') + '\0' }).split('\0');
      const diffSet = new Set(), textUnset = new Set();
      for (let i = 0; i + 2 < attrs.length; i += 3) {
        if (attrs[i + 1] === 'diff' && attrs[i + 2] !== 'unspecified') diffSet.add(attrs[i]);
        if (attrs[i + 1] === 'text' && attrs[i + 2] === 'unset') textUnset.add(attrs[i]);
      }
      const maybe = rest.filter((e) => diffSet.has(e.headPath) && !textUnset.has(e.headPath) && !LOCKFILE.test(e.headPath));
      const texts = startsAsText(top, maybe.map((e) => e.blobs[0]), sizes);
      const byConfig = new Set(maybe.filter((e) => texts.has(e.blobs[0])).map((e) => e.headPath));
      const size = (e) => sizeOf(sizes, e.blobs[0], null) + sizeOf(sizes, e.blobs[1], e.headPath);
      rest.sort((a, b) => (byConfig.has(b.headPath) - byConfig.has(a.headPath)) || size(a) - size(b));
      let used = 0, left = 0;
      for (const e of rest) {
        const n = size(e);
        if (used + n <= textCap) { used += n; again.push(e); } else { left++; if (byConfig.has(e.headPath)) textLeftOut++; }
      }
      const cap = textCap >= 1048576 ? `${Math.round(textCap / 1048576)} MiB` : `${Math.round(textCap / 1024)} KiB`;
      if (left) notes.push(`${left} changed file${left === 1 ? '' : 's'} git shows as binary, past ${cap} in all, ${left === 1 ? 'was' : 'were'} not read for the moved-code test`);
    }
    const units = again.map((e) => [...new Set([e.headPath, e.basePath])]);
    for (let i = 0; i < units.length; i += 200) {
      const chunk = units.slice(i, i + 200);
      const again = splitRaw(git(top, [...diffArgs(ws, true), ...chunk.flat()], { env: tmpIndex?.env }));
      const read = parseDiff(again.patch, again.names);
      if (read.unreadable) { files.unreadable = true; return files; }
      // A file the text diff leaves out has no change this diff sees (a whitespace-only one, with -w).
      for (const [p] of chunk) if (!read.has(p)) files.delete(p);
      for (const [k, v] of read) files.set(k, v);
    }
    return files;
  };
  let filesE = diffFor('--ignore-cr-at-eol', true);      // every space counts; only a carriage return before a newline is ignored
  // Causes git does not track: on disk, and the diff has no entry for them (or shows them gone, for a file of the
  // base the index lost). The diff then runs again on a copy of the index that lists them, so git pairs each with
  // the file it was renamed or split from, as it does once staged; the user's own index is only read. On a disk
  // that ignores case, a name that differs from a tracked one only by case is that file: it takes git's name.
  const untracked = new Set();
  if (worktree && !filesE.unreadable) {
    let indexNames = null, renamed = false;
    for (const c of parsed) {
      const e = filesE.get(c.f), disk = path.join(top, c.f);
      if ((e && !e.deleted) || !statSync(disk, { throwIfNoEntry: false })?.isFile()) continue;
      if (!e && (onBase(c.f) || git(top, ['ls-files', '-z', '--', c.f]) !== '')) continue;
      const fold = (n) => n.normalize('NFC').toLowerCase();
      indexNames ??= git(top, ['ls-files', '-z']).split('\0').filter(Boolean);
      const same = indexNames.find((n) => fold(n) === fold(c.f) && statSync(path.join(top, n), { throwIfNoEntry: false })?.ino === statSync(disk).ino);
      if (same) { c.f = same; causeFiles.add(same); renamed = true; } else untracked.add(c.f);
    }
    if (untracked.size) {
      const gone = [...filesE.values()].filter((e) => e.deleted || (e.basePath !== e.headPath && !e.isNew)).map((e) => e.basePath);
      tmpIndex = untrackedIndex(top, base, [...untracked], gone);
    }
    if (untracked.size || renamed) { notes.length = 0; textLeftOut = 0; filesE = diffFor('--ignore-cr-at-eol', true); }
  }
  const filesW = diffFor('-w', false);                  // whitespace ignored
  if (tmpIndex) { rmSync(tmpIndex.dir, { recursive: true, force: true }); tmpDirs.delete(tmpIndex.dir); }
  // Every removed line of the diff, with where it was removed, for the moved-code test.
  const removedAt = new Map();
  for (const [f, e] of filesE) e.hunks.forEach((h, i) => h.removed.forEach((t) => { if (!removedAt.has(t)) removedAt.set(t, []); removedAt.get(t).push(`${f}#${i}`); }));
  const headText = new Map();
  const readHead = (f) => {
    if (headText.has(f)) return headText.get(f);
    let t = null;
    if (worktree) t = existsSync(path.join(top, f)) ? readFileSync(path.join(top, f), 'utf8') : null;
    else t = git(top, ['cat-file', 'blob', `${head}:${f}`], { allowFail: true });
    headText.set(f, t);
    return t;
  };
  // Whether head's f holds the same blob as the base's b (hash-object writes nothing without -w).
  const sameBlob = (b, f) => {
    const id = (args) => (git(top, args, { allowFail: true }) || '').trim() || null;
    const was = id(['rev-parse', '-q', '--verify', `${base}:${b}`]);
    const now = worktree ? (existsSync(path.join(top, f)) ? id(['hash-object', `--path=${f}`, '--', f]) : null)
      : id(['rev-parse', '-q', '--verify', `${head}:${f}`]);
    return was !== null && was === now;
  };
  const baseRaw = new Map();
  const baseTextOf = (f) => {
    if (!baseRaw.has(f)) baseRaw.set(f, git(top, ['cat-file', 'blob', `${base}:${f}`], { allowFail: true }));
    return baseRaw.get(f);
  };
  const baseText = new Map();
  const baseLineOf = (f, n) => {
    if (!baseText.has(f)) {
      const t = baseTextOf(f);
      baseText.set(f, t === null ? null : t.split('\n'));
    }
    const ls = baseText.get(f);
    return ls ? ls[n - 1] ?? null : null;
  };

  const out = [];
  let anyIntroduced = false, anyMissing = false;
  const judge = new Set();
  for (const { f, from, to, label } of parsed) {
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
    if (filesW.unreadable || filesE.unreadable) {
      out.push(`${label} | no line diff | the diff's files and sections did not pair up, so no line can be placed`);
      judge.add('no line diff');
      continue;
    }
    const eW = filesW.get(f), eE = filesE.get(f);
    const isUntracked = untracked.has(f);
    if (isUntracked && tmpIndex.tooMany) {
      out.push(`${label} | no line diff | the file is not tracked, and it may be a renamed one: ${tmpIndex.tooMany}`);
      judge.add('no line diff');
      continue;
    }
    if (!eW && !eE && !onBase(f)) {
      // On the head side, missing from the base, and in no diff: the diff was not read for it.
      out.push(`${label} | no line diff | the file is not on the base and the diff has no entry for it`);
      judge.add('no line diff');
      continue;
    }
    const basePath = (eW || eE || {}).basePath || f;
    // A changed file whose lines git does not show: no line can be placed, never "unchanged". A file in no
    // diff is unchanged only when its blob is the base's (the working tree's hashed through its filters, as
    // git diff reads it), or when its text differs from the base's only by line endings.
    const gap = !eE && sameBlob(basePath, f) ? null
      : lineDiffGap(eE, baseTextOf(basePath), text) || (eW && eW.binary ? lineDiffGap(eW) : null)
        // A new link: git shows its target's name, not the text read here.
        || (eE?.isNew && worktree && lstatSync(path.join(top, f)).isSymbolicLink() ? 'the path is a link, so give the cause in the file it points at' : null);
    if (gap) {
      out.push(`${label} | no line diff | ${gap}`);
      judge.add('no line diff');
      continue;
    }
    const indentSyntax = INDENT_SYNTAX.test(f);
    // What the whole file holds, read once and only for a whitespace-only change: a tag outside its quoted
    // text (JSX in a .js file), and a multi-line string this helper does not read, on either side.
    let strs = null;
    const fileStrings = () => (strs ??= {
      jsx: JS_FILE.test(f) && JSX_TAG.test(jsCode(text)),
      unread: unreadString(f, text) || unreadString(f, baseTextOf(basePath)),
    });
    // Spacing in literal text that the reading above took for formatting: a nested template's or string's
    // (lexLiterals), read from the top of both versions where a template runs past its line, else a line at a time.
    const lex = lexOf(f);
    let lits = null;
    const literalSpacing = (L, bL, now, was, open) => {
      if (!lex) return null;
      let at;
      now = now.replace(/\r$/, ''); was = was.replace(/\r$/, ''); // git's diff here ignores a carriage return at a line's end
      if (lex.file || lex.scripts) {
        const bt = baseTextOf(basePath);
        lits ??= { h: fileLiterals(text, lex), hs: lineStarts(text), b: fileLiterals(bt, lex), bs: lineStarts(bt) };
        at = spacingInLiteral(now, was, lits.h, lits.hs[L - 1], lits.b, lits.bs[bL - 1]);
      } else {
        // A line that starts inside a multi-line string is read from its closing fence on, as whitespaceMeaning cuts it.
        const [h, b] = [now, was].map((l) => (open?.atStart ? l.slice(stringSplit(f, l, { atStart: true }).pre.length) : l));
        at = spacingInLiteral(h, b, lexLiterals(h, lex), 0, lexLiterals(b, lex), 0) && 'in';
      }
      return at === 'lead' ? 'indentation or spacing inside a multi-line string' : at ? 'spacing inside quoted text' : null;
    };
    let fenced = null, pyHead = null, pyBase = null;
    const added = [];
    const wsMeaning = [];
    let firstBase = null, wsOnly = false;
    for (let L = from; L <= to; L++) {
      const rW = eW ? locate(eW.hunks, L) : { added: false, baseLine: L };
      const rE = eE ? locate(eE.hunks, L) : { added: false };
      // The same line on the base, as the whitespace-blind diff pairs them; null when it cannot be read.
      const was = rW.added ? null : baseLineOf(basePath, rW.baseLine);
      const now = lines[L - 1] || '';
      const open = !rW.added && rE.added ? (() => {
        if (PY_STRINGS.test(f) && was !== null) {
          const h = (pyHead ??= pyLines(text))[L - 1], b = (pyBase ??= pyLines(baseTextOf(basePath)))[rW.baseLine - 1];
          return { py: { h, b }, atStart: h.string || b.string, unsure: h.unsure || b.unsure, continued: h.free && b.free };
        }
        fenced ??= fenceLines(f, text);
        const h = backslashString(lines, L), b = was === null ? h : backslashString(baseText.get(basePath), rW.baseLine);
        return { ...stringOpen(f, lines, fenced, L), continued: h.continued || b.continued, continues: h.continues || b.continues };
      })() : null;
      if (rW.added) added.push({ L, hunk: rE.added ? rE.hunk : rW.hunk });
      // Where indentation is syntax, only a change of it counts: not spacing after it, a blank line, or a line inside a string.
      else if (open && indentSyntax && (was === null || (leadOf(now) !== leadOf(was) && now.trim() && !open.atStart && !open.unsure && !open.continued))) added.push({ L, hunk: rE.hunk, indent: true });
      else {
        if (rE.added) {
          wsOnly = true;
          // A base line it cannot read is never taken as formatting.
          const why = was === null ? 'the base line could not be read'
            : whitespaceMeaning(f, now, was, { ...open, ...fileStrings() }) || literalSpacing(L, rW.baseLine, now, was, open);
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
      // Lines deleted right at the cause: a hunk that only deletes, after head line c, with c in [from-1, to].
      const del = (eE ? eE.hunks : []).find((h) => !h.added.length && h.removedLines.length && h.delAt >= from - 1 && h.delAt <= to);
      if (del) {
        const ns = del.removedLines.map((r) => r.n);
        notes.push(`lines deleted right at it (base lines ${ns[0]}-${ns[ns.length - 1]})`);
        judge.add('lines deleted at the cause');
      }
      out.push(`${label} | unchanged | base ${basePath}:${firstBase}${notes.length ? '; ' + notes.join('; ') : ''}`);
      continue;
    }
    // Moved code: most meaningful lines of the cause's hunk are removed elsewhere in the diff
    // (not in this same hunk, where a re-indented or rewritten line would match itself).
    const first = added[0];
    const h = first.hunk;
    const own = `${f}#${(eE || eW).hunks.indexOf(h)}`;
    const movedElsewhere = (t) => (removedAt.get(t) || []).some((at) => at !== own);
    const hunkLines = h.added.map((L) => (lines[L - 1] || '').trim());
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
      out.push(isUntracked && (eE || eW).isNew ? `${label} | introduced | new file, not tracked`
        : `${label} | introduced | ${first.indent ? 'indentation change in a file where indentation is syntax, ' : ''}hunk +${h.c},${h.d}${(eE || eW).isNew ? ' (new file)' : ''}`);
      anyIntroduced = true;
    }
  }
  // An introduced line may be code moved from a file left out of the moved-code test.
  const incomplete = anyIntroduced && textLeftOut
    ? [`moved-code test incomplete: ${textLeftOut} file${textLeftOut === 1 ? '' : 's'} left out`] : [];
  const reasons = [...(baseUncertain ? ['base uncertain'] : []), ...judge, ...incomplete];
  const result = anyMissing && !anyIntroduced ? 'error'
    : baseUncertain || incomplete.length || (!anyIntroduced && reasons.length) ? `needs judgment (${reasons.join(', ')})`
      : anyIntroduced ? 'introduced' : 'unchanged since base';
  out.push(`RESULT: ${result}`);
  return { lines: out, result, notes };
}

// sync: leave out from here
function selfTest() {
  const scratch = mkdtempSync(path.join(tmpdir(), 'attribute-test-'));
  const dir = path.join(scratch, 'repo');
  mkdirSync(dir);
  // The fixture is built, and the first round runs, with an empty git config; the second round runs every
  // check again under a hostile one.
  const savedEnv = { ...process.env };
  const clean = path.join(scratch, 'clean-gitconfig');
  writeFileSync(clean, '');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: clean, GIT_CONFIG_NOSYSTEM: '1' });
  for (const k of ['GIT_DIFF_OPTS', 'GIT_EXTERNAL_DIFF', 'GIT_CONFIG_PARAMETERS', 'GIT_DIR', 'GIT_WORK_TREE']) delete process.env[k];
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const w = (f, s) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), s); };
  const Q = '"""', same = 'unchanged since base';
  const PY_ROWS = [ // file, base, head, line, result (judgment when null), name
    ['py/json.py', `P = ${Q}{"status": "open"}${Q}\n`, `P = ${Q}{"status": " open"}${Q}\n`, 1, null, 'a quote inside a one-line triple-quoted string'],
    ['py/sql.py', `run(${Q}UPDATE t SET note = "a b" WHERE id = 1${Q})\n`, `run(${Q}UPDATE t SET note = "a  b" WHERE id = 1${Q})\n`, 1, null, '   a longer run of spaces in it'],
    ['py/ident.py', `run(${Q}SELECT "user" FROM t${Q})\n`, `run(${Q}SELECT "user " FROM t${Q})\n`, 1, null, '   a space at its end'],
    ['py/nest.py', `S = ${Q}\nexec('''\nname = 'New York'\n''')\n${Q}\n`, `S = ${Q}\nexec('''\nname =   'New York'\n''')\n${Q}\n`, 3, null, "a ''' block inside a triple-quoted string"],
    ['py/yaml.py', `S = ${Q}\ndoc: '''\nkey: value\n'''\n${Q}\n`, `S = ${Q}\ndoc: '''\nkey:   value\n'''\n${Q}\n`, 3, null, '   the same with no quote on the line'],
    ['py/f312.py', 'v = f"{d["key"]}"\n', 'v = f"{d[" key"]}"\n', 1, null, "an f-string's own quote inside its braces"],
    ['py/f312b.py', `v = f"{'}' + d["key"]}"\n`, `v = f"{'}' + d["k ey"]}"\n`, 1, null, '   past a brace in quotes'],
    ['py/f312c.py', 'v = f"{\n  a} two words {b\n}"\n', 'v = f"{\n  a} two  words {b\n}"\n', 2, null, '   and a brace that runs past its line'],
    ['py/bytes.py', "x = X(b'#' * 5)\n", "x = X(b '#' * 5)\n", 1, null, 'a prefix split from its string'],
    ['py/fence.py', `def f():\n    ${Q}\n    doc\n    ${Q}\n`, `def f():\n    "" "\n    doc\n    ${Q}\n`, 2, null, 'a triple quote split in two'],
    ['py/fmt.py', `x = f"{d['key']:>{w}}"+g(a,b) # don't\n`, `x = f"{d['key']:>{w}}" + g(a, b)  # don't\n`, 1, same, 'spacing beside an f-string with other quotes in its braces is formatting'],
    ['py/doc.py', `def f(a,b): ${Q}it's "a" doc${Q}\n`, `def f(a, b):  ${Q}it's "a" doc${Q}\n`, 1, same, '   and beside a triple-quoted string'],
    ['py/wrap.py', "x = f(a, # (\n      ')',\n      b)\n", "x = f(a, # (\n    ')',\n    b)\n", 3, same, 'indentation inside brackets is formatting'],
    ['py/after.py', "if a: # \\\n    f(')')\n    g(a)\n", "if a: # \\\n    f(')')\ng(a)\n", 3, 'introduced', 'a dedent below brackets in quotes, and a comment that ends in a backslash, is introduced'],
  ];
  let failed = 0;
  let round = '';
  const expect = (name, got, want) => {
    const ok = got === want;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${round}${name}${ok ? '' : `: got "${got}", want "${want}"`}`);
  };
  // A textconv that adds a line at the top, so its line numbers are one off the file's.
  const shift = path.join(scratch, 'shift.sh');
  writeFileSync(shift, '#!/bin/sh\necho "// a line the textconv adds"\ncat "$1"\n');
  chmodSync(shift, 0o755);
  const fib = (head) => (head
    ? ['#include <stdio.h>', '', 'int fib(int n)', '{', '    if(n > 2)', '    {', '        return fib(n-1) + fib(n-2);', '    }', '    return 1;', '}', '',
      '// Frobs foo heartily', 'int frobnitz(int foo)', '{', '    int i;', '    for(i = 0; i < 10; i++)', '    {', '        printf("%d\\n", foo);', '    }', '}', '',
      'int main(int argc, char **argv)', '{', '    frobnitz(fib(10));', '}', '']
    : ['#include <stdio.h>', '', '// Frobs foo heartily', 'int frobnitz(int foo)', '{', '    int i;', '    for(i = 0; i < 10; i++)', '    {', '        printf("Your answer is: ");',
      '        printf("%d\\n", foo);', '    }', '}', '', 'int fact(int n)', '{', '    if(n > 1)', '    {', '        return fact(n-1) * n;', '    }', '    return 1;', '}', '',
      'int main(int argc, char **argv)', '{', '    frobnitz(fact(10));', '}', '']).join('\n');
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
    // What git config, attributes and the environment could change: hunks git may fuse, files it may
    // call binary or show through a textconv, a NUL byte, and the algorithm.
    w('.gitattributes', ['bin/edited.js -diff', 'gen/** -diff', 'src/tc.js diff=shift', '*.png binary', 'package-lock.json -diff', 'data/*.dat -diff', '*.up filter=up', ''].join('\n'));
    g('config', 'diff.shift.textconv', shift);
    w('src/hunk.js', ['export const a = load(1);', 'export const cause = compute(total);', 'export const b = load(2);', ''].join('\n'));
    w('bin/edited.js', ['export function f() {', '  return price * 0.1;', '}', ''].join('\n'));
    w('src/tc.js', ['export function f() {', '  return price * 0.1;', '  // untouched', '}', ''].join('\n'));
    w('src/nul.js', ['export const sep = "a";', 'export const v = 1;', ''].join('\n'));
    w('src/m.c', fib(false));
    w('src/old-name.js', ['export function renamed(value) {', '  const doubled = value * 2;', '  return doubled;', '}', ''].join('\n'));
    w('src/crlf.js', ['export const one = 1;', 'export const two = 2;', ''].join('\n'));
    // Spacing that changes tokens, and spacing that only formats.
    w('src/tok.js', ['export function g(a, b) {', '  return a + ++b;', '}', ''].join('\n'));
    w('src/tok.c', ['int g(int a, int *b) {', '  return a & &b == 0;', '}', ''].join('\n'));
    w('src/tok.php', ['<?php', '$v = 1 . 2;', ''].join('\n'));
    w('src/fmt.js', ['export const f = (x)=>x;', 'export const big = 1e-5*n;', ''].join('\n'));
    // Trailing spaces: a Markdown hard break, inside a template, and at the end of a code line.
    w('docs/trail.md', ['Line one', 'Line two', ''].join('\n'));
    w('src/trail.js', ['export const t = `first', 'second', '`;', 'export const z = 1;', ''].join('\n'));
    // Formatter output: trailing spaces stripped, spacing on the code side of a line that opens a
    // template, and a range.
    w('src/view.tsx', ['export const V = () => <p>Hi</p>;  ', ''].join('\n'));
    w('tool2.py', ['def f():  ', '    return 1', ''].join('\n'));
    w('src/site.css', ['.a { color: red; }  ', ''].join('\n'));
    w('src/sql.js', ['export const q = prefix+`', 'SELECT  id', '`;', ''].join('\n'));
    w('src/range.rs', ['fn r(n: u32) { for i in 0 .. n { use_it(i); } }', ''].join('\n'));
    // Trailing spaces in files not listed as code, and a backtick inside an ordinary string.
    w('ci.yaml', ['script: |', '  echo "a  b"', ''].join('\n'));
    w('Makefile', ['SEP := ,', 'all:', ''].join('\n'));
    w('src/help.js', ['const tip = "Wrap code in a ` mark";', ''].join('\n'));
    // Templates and strings nested in a hole: the flat reading pairs their quotes in order.
    w('src/nest.js', ['export const k = (a, b, c) => `${a}-${`${b} ${c}`}`;', 'export const z = f(`${a}-${`${b} c`}`,y);', ''].join('\n'));
    w('src/nest2.js', ['export const h = (xs) => `<ul>${xs.map((i) => `', '  <li>${i}</li>', "`).join('')}</ul>`;", ''].join('\n'));
    w('src/Nest.kt', ['val k = "${a}-${"${b} ${c}"}"', 'val s = "${if (x) "a, b" else ""}"', 'val t = """', '  a b', '""".trimIndent(); val z = f(a,b)', 'val u = """', '  c', '""" + "${if (x) "a, b" else ""}"', ''].join('\n'));
    w('src/rawq.rs', ['let s = r#"say "hi, you" now"#;', ''].join('\n'));
    // File names a diff header quotes or splits wrongly, each edited on line 2, and renamed ones.
    const named = (id, v) => [`export function f() {`, `  return ${v};`, '}', `export const origin = ${JSON.stringify(`first written as ${id}, with text to pair it`)};`, ''].join('\n');
    const NAMES = ['app/dashboard "a".js', 'src/Area b/thing.js', 'src/tab\there.js', 'src/back\\slash.js', 'src/ctl\u0001\u007f.js'];
    for (const n of NAMES) w(n, named(n, 10));
    w('src/old"q".js', named('src/old"q".js', 10)); w('src/del"q".js', named('src/del"q".js', 10)); w('src/Plan b/old.js', named('src/Plan b/old.js', 10));
    // Spacing that changes a pattern after an arrow or a +, JSX text in a .js file, and indentation inside a
    // Dart ''' string and a PHP heredoc.
    w('src/re.js', ['export const f = (x) => /a b/.test(x);', "export const s = '' + /a b/;", 'export const d = (a, b) => a/b;',
      'export const c = (s) => { switch (true) { case /a b/.test(s): return 1; default: return 0; } };', 'export function* y() { yield /a b/; }',
      "export const q = (x) => /it's a/.test(x);", ''].join('\n'));
    // Indentation inside a Ruby heredoc, a Rust string and a PHP single-quoted string that run past their line.
    w('lib/h.rb', ['SQL = <<-SQL', 'SELECT id', 'SQL', ''].join('\n'));
    w('src/s.rs', ['const S: &str = "first', 'second";', ''].join('\n'));
    w('src/q2.php', ['<?php', "$s = 'first", "second';", ''].join('\n'));
    // Heredocs in a shell script: with a space after <<, with a tab-stripping and quoted delimiter; a here-string
    // is no multi-line string.
    w('gen.sh', ['cat << EOF > out.yaml', 'root:', '  child: 1', 'EOF', ''].join('\n'));
    w('gen2.sh', ["cat <<-'EOF'", 'root:', '  child: 1', 'EOF', ''].join('\n'));
    w('here.sh', ['if true; then', 'grep -q x <<< "a b"', 'fi', ''].join('\n'));
    w('bs.sh', ['cat <<\\EOF > out.yaml', 'root:', '  child: 1', 'EOF', ''].join('\n'));
    w('bs2.sh', ['cat <<- \\EOF > out.yaml', 'root:', '  child: 1', 'EOF', ''].join('\n'));
    w('t.pl', ['print <<~EOT;', '  root:', '    child: 1', '  EOT', ''].join('\n'));
    w('q.pl', ['my $s = q{root:', '  child: 1};', ''].join('\n'));
    w('lib/pq.rb', ['S = %q(root:', '  child: 1)', ''].join('\n'));
    w('lib/nest.rb', ['S = %q(SELECT count(*)', '  FROM t)', ''].join('\n'));
    w('nest.pl', ['my $s = q{a {b} c', '  d};', ''].join('\n'));
    // JSX in a .js file read past a pattern that holds /* and a later doc comment, and JSX made of fragments only.
    w('src/a7.js', ["const trim = (s) => s.replace(/\\/*$/, '');", 'export const A = ({ name }) => (', '  <p>', '    Hello {name}', '  </p>', ');', '/** a doc */', 'export const t = trim;', ''].join('\n'));
    w('src/frag.js', ['export const F = ({ name }) => (', '  <>', '    Hello {name}', '  </>', ');', ''].join('\n'));
    // A .js file whose only angle brackets are a JSDoc type: no JSX.
    w('src/doc.js', ['/** @returns {Promise<void>} */', "export const steps = ['registered','changeLocation'];", ''].join('\n'));
    // Files of those types with no multi-line string: re-indenting a line is formatting.
    w('src/User.php', ['<?php', '/** Show the user\'s profile. */', 'function show() {', 'return 1;', '}', ''].join('\n'));
    w('src/Repo.cs', ['class Repo {', 'const string Q = @"SELECT 1";', '}', ''].join('\n'));
    w('src/lib.rs', ["fn quote() -> char { '\"' }", 'fn one() -> u8 {', '1', '}', ''].join('\n'));
    w('src/V.cs', ['class V {', 'const string Q = @"SELECT id', 'FROM t";', '}', ''].join('\n'));
    w('src/raw.rs', ['const Q: &str = r#"SELECT id', 'FROM t"#;', ''].join('\n'));
    w('src/long.lua', ['local q = [[SELECT id', 'FROM t]]', ''].join('\n'));
    w('lib/doc.ex', ['@doc """', 'Says hi', '"""', ''].join('\n'));
    // Python spacing after the indentation, strings a backslash continues, a template below a lone backtick, and
    // file types whose strings run past their line or are not known here.
    w('fmt.py', ['def f(a, b):', '    return a*7/100/b', 'x = "New York"', 'def g():', '    q = \"\"\"', '  select 1', '    \"\"\"', ''].join('\n'));
    w('src/cont.js', ['export const c = s.replace(/"/g, "New\\', 'York");', 'export const d = "a', '  b";', ''].join('\n').replace('"a\n', '"a\\\n'));
    w('src/cont.c', ['#define A(x) \\', 'foo(x)', 'char *c = "New\\', 'York";', ''].join('\n'));
    w('src/tick.ts', ['const r = 1; // a ` mark', 'const t = /[`]x/.test("`");', 'export const q = `', 'root', '`;', ''].join('\n'));
    w('db/seed.sql', ["insert into t values ('New", "York');", ''].join('\n'));
    w('db/view.sql', ["select 'a' from t", 'where id = 1;', ''].join('\n'));
    w('mail.txt', ['Hello', 'World', ''].join('\n'));
    w('src/page.html', ['<div>', '<p>a</p>', '</div>', ''].join('\n'));
    w('conf.yaml', ['key:   v', ''].join('\n'));
    // Python strings whose value a space changes, read past other quotes, prefixes and f-string braces, and formatting beside them.
    for (const [f, b] of PY_ROWS) w(f, b);
    // A .js file with markup in a string only: no JSX, so spacing between tokens is formatting.
    w('src/mail.js', ["export const body = 'Hello<br/>there';", "export const steps = ['registered','changeLocation'];", ''].join('\n'));
    // A submodule and a file that becomes a link.
    w('cfg.json', ['{ "a": 1 }', ''].join('\n'));
    // A file a clean filter rewrites: the working tree's text is not the blob's, and the diff has no entry.
    g('config', 'filter.up.clean', 'tr a-z A-Z'); g('config', 'filter.up.smudge', 'cat');
    w('notes.up', ['first line', 'second line', ''].join('\n'));
    w('src/Hello.js', ['export const H = ({ name }) => (', '  <p>', '    Hello {name}', '  </p>', ');', ''].join('\n'));
    w('lib/q.dart', ["const sql = '''", 'SELECT id', "FROM t''';", ''].join('\n'));
    w('src/q.php', ['<?php', '$sql = <<<SQL', 'SELECT id', 'SQL;', ''].join('\n'));
    // Binaries: changed ones feed the moved-code test under a cap, new ones never do.
    const blob = (k, v) => Array.from({ length: 200 }, (_, i) => `row ${k} ${i} ${v}\u0000 ${'x'.repeat(40)}`).join('\n') + '\n';
    for (let k = 0; k < 5; k++) w(`assets/b${k}.bin`, blob(k, 'old'));
    // Images under the binary macro and a lockfile under -diff: binary by an attribute, never moved code.
    const png = (k, v) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]), Buffer.from(blob(k, v))]);
    for (let k = 0; k < 3; k++) w(`assets/shot${k}.png`, png(k, 'old'));
    const lock = (v) => JSON.stringify({ name: 'app', lockfileVersion: 3, packages: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`node_modules/p${i}`, { version: i === 7 ? v : '1.0.0' }])) }, null, 2) + '\n';
    w('package-lock.json', lock('1.0.0'));
    w('data/x.dat', blob(9, 'old'));
    g('add', '.'); g('update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},vendor/sub`); g('commit', '-q', '-m', 'base');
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
    w('src/hunk.js', ['export const a = load(10);', 'export const cause = compute(total);', 'export const b = load(20);', ''].join('\n'));
    w('bin/edited.js', ['export function f() {', '  return price * 10;', '}', ''].join('\n'));
    w('gen/added.js', ['export const brandNew = compute(1);', ''].join('\n'));
    w('src/tc.js', ['export function f() {', '  return price * 10;', '  // untouched', '}', ''].join('\n'));
    w('src/nul.js', ['export const sep = "a\u0000";', 'export const v = 2;', ''].join('\n'));
    w('src/m.c', fib(true));
    g('mv', 'src/old-name.js', 'src/new-name.js');
    w('src/new-name.js', ['export function renamed(value) {', '  const doubled = value * 3;', '  return doubled;', '}', ''].join('\n'));
    w('src/crlf.js', ['export const one = 1;', 'export const two = 2;', ''].join('\r\n'));
    w('src/tok.js', ['export function g(a, b) {', '  return a++ + b;', '}', ''].join('\n'));
    w('src/tok.c', ['int g(int a, int *b) {', '  return a && b == 0;', '}', ''].join('\n'));
    w('src/tok.php', ['<?php', '$v = 1.2;', ''].join('\n'));
    w('src/fmt.js', ['export const f = (x) => x;', 'export const big = 1e-5 * n;', ''].join('\n'));
    w('docs/trail.md', ['Line one  ', 'Line two', ''].join('\n'));
    w('src/trail.js', ['export const t = `first  ', 'second', '`;', 'export const z = 1;  ', ''].join('\n'));
    w('src/view.tsx', ['export const V = () => <p>Hi</p>;', ''].join('\n'));
    w('tool2.py', ['def f():', '    return 1', ''].join('\n'));
    w('src/site.css', ['.a { color: red; }', ''].join('\n'));
    w('src/sql.js', ['export const q = prefix + `', 'SELECT  id', '`;', ''].join('\n'));
    w('src/range.rs', ['fn r(n: u32) { for i in 0..n { use_it(i); } }', ''].join('\n'));
    w('ci.yaml', ['script: |', '  echo "a  b"  ', ''].join('\n'));
    w('Makefile', ['SEP := ,  ', 'all:', ''].join('\n'));
    w('src/help.js', ['const tip = "Wrap code  in a ` mark";', ''].join('\n'));
    w('src/nest.js', ['export const k = (a, b, c) => `${a}-${`${b}${c}`}`;', 'export const z = f(`${a}-${`${b} c`}`, y);', ''].join('\n'));
    w('src/nest2.js', ['export const h = (xs) => `<ul>${xs.map((i) => `', '    <li>${i}</li>', "`).join('')}</ul>`;", ''].join('\n'));
    w('src/Nest.kt', ['val k = "${a}-${"${b}${c}"}"', 'val s = "${if (x) "a,b" else ""}"', 'val t = """', '  a b', '""".trimIndent(); val z = f(a, b)', 'val u = """', '  c', '""" + "${if (x) "a,b" else ""}"', ''].join('\n'));
    w('src/rawq.rs', ['let s = r#"say "hi,you" now"#;', ''].join('\n'));
    for (const n of NAMES) w(n, named(n, 20));
    g('mv', 'src/old"q".js', 'src/new"q".js'); w('src/new"q".js', named('src/old"q".js', 20));
    g('rm', '-q', 'src/del"q".js');
    mkdirSync(path.join(dir, 'src/plan'), { recursive: true }); g('mv', 'src/Plan b/old.js', 'src/plan/new.js'); w('src/plan/new.js', named('src/Plan b/old.js', 20));
    w('src/re.js', ['export const f = (x) => /a  b/.test(x);', "export const s = '' + /a  b/;", 'export const d = (a, b) => a / b;',
      'export const c = (s) => { switch (true) { case /a  b/.test(s): return 1; default: return 0; } };', 'export function* y() { yield /a  b/; }',
      "export const q = (x) => /it's  a/.test(x);", ''].join('\n'));
    w('lib/h.rb', ['SQL = <<-SQL', '  SELECT id', 'SQL', ''].join('\n'));
    w('src/s.rs', ['const S: &str = "first', '  second";', ''].join('\n'));
    w('src/q2.php', ['<?php', "$s = 'first", "  second';", ''].join('\n'));
    w('gen.sh', ['cat << EOF > out.yaml', 'root:', 'child: 1', 'EOF', ''].join('\n'));
    w('gen2.sh', ["cat <<-'EOF'", 'root:', 'child: 1', 'EOF', ''].join('\n'));
    w('here.sh', ['if true; then', '  grep -q x <<< "a b"', 'fi', ''].join('\n'));
    w('bs.sh', ['cat <<\\EOF > out.yaml', 'root:', 'child: 1', 'EOF', ''].join('\n'));
    w('bs2.sh', ['cat <<- \\EOF > out.yaml', 'root:', 'child: 1', 'EOF', ''].join('\n'));
    w('t.pl', ['print <<~EOT;', '  root:', '  child: 1', '  EOT', ''].join('\n'));
    w('q.pl', ['my $s = q{root:', 'child: 1};', ''].join('\n'));
    w('lib/pq.rb', ['S = %q(root:', 'child: 1)', ''].join('\n'));
    w('lib/nest.rb', ['S = %q(SELECT count(*)', 'FROM t)', ''].join('\n'));
    w('nest.pl', ['my $s = q{a {b} c', 'd};', ''].join('\n'));
    w('src/a7.js', ["const trim = (s) => s.replace(/\\/*$/, '');", 'export const A = ({ name }) => (', '  <p>', '    Hello{name}', '  </p>', ');', '/** a doc */', 'export const t = trim;', ''].join('\n'));
    w('src/frag.js', ['export const F = ({ name }) => (', '  <>', '    Hello{name}', '  </>', ');', ''].join('\n'));
    w('src/doc.js', ['/** @returns {Promise<void>} */', "export const steps = ['registered', 'changeLocation'];", ''].join('\n'));
    w('src/User.php', ['<?php', '/** Show the user\'s profile. */', 'function show() {', '    return 1;', '}', ''].join('\n'));
    w('src/Repo.cs', ['class Repo {', '    const string Q = @"SELECT 1";', '}', ''].join('\n'));
    w('src/lib.rs', ["fn quote() -> char { '\"' }", 'fn one() -> u8 {', '    1', '}', ''].join('\n'));
    w('src/V.cs', ['class V {', 'const string Q = @"SELECT id', '  FROM t";', '}', ''].join('\n'));
    w('src/raw.rs', ['const Q: &str = r#"SELECT id', '  FROM t"#;', ''].join('\n'));
    w('src/long.lua', ['local q = [[SELECT id', '  FROM t]]', ''].join('\n'));
    w('lib/doc.ex', ['@doc """', '  Says hi', '"""', ''].join('\n'));
    w('src/mail.js', ["export const body = 'Hello<br/>there';", "export const steps = ['registered', 'changeLocation'];", ''].join('\n'));
    rmSync(path.join(dir, 'cfg.json')); symlinkSync('src/b.js', path.join(dir, 'cfg.json'));
    w('src/Hello.js', ['export const H = ({ name }) => (', '  <p>', '    Hello{name}', '  </p>', ');', ''].join('\n'));
    w('lib/q.dart', ["const sql = '''", '  SELECT id', "FROM t''';", ''].join('\n'));
    w('src/q.php', ['<?php', '$sql = <<<SQL', '  SELECT id', 'SQL;', ''].join('\n'));
    for (let k = 0; k < 5; k++) w(`assets/b${k}.bin`, blob(k, 'new'));
    for (let k = 0; k < 3; k++) w(`assets/shot${k}.png`, png(k, 'new'));
    w('package-lock.json', lock('1.0.1'));
    w('data/x.dat', blob(9, 'new'));
    for (let k = 0; k < 3; k++) w(`assets/n${k}.bin`, blob(k, 'added'));
    w('fmt.py', ['def f(a, b):', '    return a * 7 / 100 / b', 'x = "New  York"', 'def g():', '    q = \"\"\"', '    select 1', '    \"\"\"', ''].join('\n'));
    for (const [f, , h] of PY_ROWS) w(f, h);
    w('src/cont.js', ['export const c = s.replace(/"/g, "New\\', ' York");', 'export const d = "a \\', '  b";', ''].join('\n'));
    w('src/cont.c', ['#define A(x) \\', '  foo(x)', 'char *c = "New\\', ' York";', ''].join('\n'));
    w('src/tick.ts', ['const r = 1; // a ` mark', 'const t = /[`]x/.test("`");', 'export const q = `', '  root', '`;', ''].join('\n'));
    w('db/seed.sql', ["insert into t values ('New", " York');", ''].join('\n'));
    w('db/view.sql', ["select 'a' from t", '  where id = 1;', ''].join('\n'));
    w('mail.txt', ['Hello', '  World', ''].join('\n'));
    w('src/page.html', ['<div>', '  <p>a</p>', '</div>', ''].join('\n'));
    w('conf.yaml', ['key: v', ''].join('\n'));
    g('add', '.'); g('update-index', '--add', '--cacheinfo', `160000,${'2'.repeat(40)},vendor/sub`); g('commit', '-q', '-m', 'feature');
    const head = g('rev-parse', 'HEAD').trim();
    // A user's git config must not change what the helper reads.
    g('config', 'diff.noprefix', 'true');
    g('config', 'diff.mnemonicPrefix', 'true');
    g('config', 'core.quotePath', 'true');
    const wsJudge = 'needs judgment (whitespace that may carry meaning)';
    const one = (cause, opts = {}) => attribute({ repo: dir, base, head, worktree: false, causes: [cause], ...opts });
    const checks = () => {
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
    expect('Python: spaces around operators, two divisions included, are formatting', one('fmt.py:2').result, 'unchanged since base');
    expect('Python: spacing inside a string needs judgment', one('fmt.py:3').result, wsJudge);
    expect('Python: indentation inside a triple-quoted string needs judgment', one('fmt.py:6').result, wsJudge);
    for (const [f, , , L, want, name] of PY_ROWS) expect(`Python: ${name}`, one(`${f}:${L}`).result, want || wsJudge);
    expect('YAML: spacing after the key needs judgment, never an indentation change', one('conf.yaml:1').result, wsJudge);
    expect('indentation inside a string a backslash continues needs judgment, past a pattern with a quote', one('src/cont.js:2').result, wsJudge);
    expect('   and spacing before that backslash', one('src/cont.js:3').result, wsJudge);
    expect('C: a continued string needs judgment', one('src/cont.c:4').result, wsJudge);
    expect('C: a continued macro with no quote is formatting', one('src/cont.c:2').result, 'unchanged since base');
    expect('a template below lone backticks in a comment, a pattern and a string needs judgment', one('src/tick.ts:4').result, wsJudge);
    expect('SQL: indentation inside a string that runs past its line needs judgment', one('db/seed.sql:2').result, wsJudge);
    expect('SQL: a re-indented clause is formatting', one('db/view.sql:2').result, 'unchanged since base');
    expect('indentation in a file type with no strings known here needs judgment', one('mail.txt:2').result, wsJudge);
    expect('HTML: a re-indented tag is formatting', one('src/page.html:2').result, 'unchanged since base');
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
    // CRLF in the working tree, against the base's LF: the carriage return at a line's end is no spacing of a template.
    w('src/nest2.js', ['  export const h = (xs) => `<ul>${xs.map((i) => `', '  <li>${i}</li>', "`).join('')}</ul>`;", ''].join('\r\n'));
    expect('worktree: re-indenting, with CRLF, a line that ends inside a nested template is formatting', attribute({ repo: dir, base, head: null, worktree: true, causes: ['src/nest2.js:1'] }).result, 'unchanged since base');
    // A rename git was not told of reads as it does once staged, and the user's index stays as it was.
    const wt = (...causes) => attribute({ repo: dir, base, head: null, worktree: true, causes });
    renameSync(path.join(dir, 'src/short.js'), path.join(dir, 'src/brief.js'));
    const indexWas = readFileSync(path.join(dir, '.git/index'));
    const before = ['src/brief.js:1', 'src/brief.js:2', 'src/brief.js:5'].map((c) => wt(c).result).join('|');
    expect('   the index is not written', readFileSync(path.join(dir, '.git/index')).equals(indexWas), true);
    expect('   its lines map to the old path', wt('src/brief.js:1').lines[0], 'src/brief.js:1 | unchanged | base src/short.js:1');
    g('add', '-A', 'src/short.js', 'src/brief.js');
    expect('   and read the same once staged', ['src/brief.js:1', 'src/brief.js:2', 'src/brief.js:5'].map((c) => wt(c).result).join('|'), before);
    g('reset', '-q', '--', 'src/short.js', 'src/brief.js'); renameSync(path.join(dir, 'src/brief.js'), path.join(dir, 'src/short.js'));
    // A file of the base the index lost (git rm --cached) is still the base's, and a touched file writes no index.
    g('rm', '-q', '--cached', 'src/short.js');
    w('src/short.js', `// a first line\n${readFileSync(path.join(dir, 'src/short.js'), 'utf8')}`);
    expect('a base file out of the index: its old line is unchanged', wt('src/short.js:2').lines[0], 'src/short.js:2 | unchanged | base src/short.js:1');
    expect('   and its new line introduced', wt('src/short.js:1').result, 'introduced');
    g('reset', '-q', '--', 'src/short.js'); g('checkout', '-q', '--', 'src/short.js');
    g('update-index', '-q', '--refresh'); utimesSync(path.join(dir, 'src/short.js'), 1600000000, 1600000000);
    const touched = readFileSync(path.join(dir, '.git/index'));
    expect('a touched file is unchanged', wt('src/short.js:1').result, 'unchanged since base');
    expect('   and the index is not written', readFileSync(path.join(dir, '.git/index')).equals(touched), true);
    // The copy of the index: a split one stays whole, and the user's hook does not run.
    g('update-index', '--split-index');
    mkdirSync(path.join(dir, '.git/hooks'), { recursive: true });
    writeFileSync(path.join(dir, '.git/hooks/post-index-change'), '#!/bin/sh\ntouch .git/hook-ran\n'); chmodSync(path.join(dir, '.git/hooks/post-index-change'), 0o755);
    const gitDir = () => readdirSync(path.join(dir, '.git')).sort().join(' ');
    rmSync(path.join(dir, '.git/hook-ran'), { force: true });
    const gitWas = gitDir();
    expect('an untracked cause over a split index', wt('src/untracked.js:1').lines[0], 'src/untracked.js:1 | introduced | new file, not tracked');
    expect('   leaves the git folder as it was, and no hook ran', gitDir(), gitWas);
    rmSync(path.join(dir, '.git/hooks/post-index-change')); g('update-index', '--no-split-index');
    // Too many untracked files that could be the gone file's new name: no pairing is trusted.
    rmSync(path.join(dir, 'src/short.js'));
    const shortText = g('show', `${base}:src/short.js`);
    for (let k = 0; k <= 1000; k++) w(`many/f${k}.js`, shortText);
    expect('over 1000 candidates for a gone file: needs judgment', wt('src/untracked.js:1').result, 'needs judgment (no line diff)');
    rmSync(path.join(dir, 'many'), { recursive: true }); g('checkout', '-q', '--', 'src/short.js');
    symlinkSync('untracked.js', path.join(dir, 'src/link.js'));
    expect('a cause given through a new link needs judgment', wt('src/link.js:1').result, 'needs judgment (no line diff)');
    rmSync(path.join(dir, 'src/link.js'));
    if (existsSync(path.join(dir, 'SRC/C.JS'))) expect("a tracked file's name in another case, on a disk that ignores it", wt('src/C.js:2').result, 'introduced');
    expect('   and an unchanged line of it', wt(existsSync(path.join(dir, 'SRC/C.JS')) ? 'src/Short.js:1' : 'src/short.js:1').result, 'unchanged since base');
    expect('untracked file is introduced', attribute({ repo: dir, base, head: null, worktree: true, causes: ['src/untracked.js:1'] }).result, 'introduced');
    w('app/dashboard "a".js', named('app/dashboard "a".js', 30));
    expect('worktree edit of a file with a quote in its name is introduced', attribute({ repo: dir, base, head: null, worktree: true, causes: ['app/dashboard "a".js:2'] }).result, 'introduced');
    w('app/dashboard "a".js', named('app/dashboard "a".js', 20));
    expect('worktree: a file a clean filter rewrites, unchanged, is unchanged (its blob is the base\'s)', attribute({ repo: dir, base, head: null, worktree: true, causes: ['notes.up:1'] }).result, 'unchanged since base');
    // Hunks git could fuse: an untouched line between two edited ones.
    expect('an untouched line between two edits is unchanged', one('src/hunk.js:2').lines[0], 'src/hunk.js:2 | unchanged | base src/hunk.js:2');
    // Files git could show as binary or through a textconv.
    expect('an edited line in a -diff file is introduced', one('bin/edited.js:2').result, 'introduced');
    expect('an untouched line in a -diff file is unchanged', one('bin/edited.js:1').result, 'unchanged since base');
    expect('a new file under a -diff rule is introduced', one('gen/added.js:1').lines[0], 'gen/added.js:1 | introduced | hunk +1,1 (new file)');
    expect('an edited line under a textconv that adds a line is introduced', one('src/tc.js:2').result, 'introduced');
    expect('an untouched line under that textconv is unchanged', one('src/tc.js:3').lines[0], 'src/tc.js:3 | unchanged | base src/tc.js:3');
    expect('an edited line in a file with a NUL byte is introduced', one('src/nul.js:2').result, 'introduced');
    expect('a line of a renamed and edited file maps to its old path', one('src/new-name.js:3').lines[0], 'src/new-name.js:3 | unchanged | base src/old-name.js:3');
    expect('a change of line endings alone is unchanged', one('src/crlf.js:1').result, 'unchanged since base');
    // The algorithm: myers, whatever diff.algorithm or a diff driver says.
    expect('fib/frobnitz: the brace git pairs with the old one is unchanged', one('src/m.c:4').lines[0], 'src/m.c:4 | unchanged | base src/m.c:5');
    expect('fib/frobnitz: the new condition is introduced', one('src/m.c:5').lines[0], 'src/m.c:5 | introduced | hunk +5,1');
    expect('fib/frobnitz: the new base case is introduced', one('src/m.c:9').lines[0], 'src/m.c:9 | introduced | hunk +9,1');
    // Tokens by maximal munch.
    expect('a + ++b to a++ + b needs judgment', one('src/tok.js:2').lines[0], `src/tok.js:2 | whitespace changed | base src/tok.js:2; spacing that joins or splits words or operators`);
    expect('a & &b to a && b needs judgment', one('src/tok.c:2').result, wsJudge);
    expect('1 . 2 to 1.2 needs judgment', one('src/tok.php:2').result, wsJudge);
    expect('spacing around an arrow is formatting', one('src/fmt.js:1').result, 'unchanged since base');
    expect('spacing around a number with an exponent is formatting', one('src/fmt.js:2').result, 'unchanged since base');
    // Trailing spaces.
    expect('a trailing double space in Markdown needs judgment', one('docs/trail.md:1').lines[0], 'docs/trail.md:1 | whitespace changed | base docs/trail.md:1; trailing spaces in a file where they can carry meaning');
    expect('trailing spaces inside a template needs judgment', one('src/trail.js:1').lines[0], 'src/trail.js:1 | whitespace changed | base src/trail.js:1; spacing inside a multi-line string');
    expect('trailing spaces after a code line are formatting', one('src/trail.js:4').result, 'unchanged since base');
    expect('trailing spaces stripped in a .tsx file are formatting', one('src/view.tsx:1').result, 'unchanged since base');
    expect('trailing spaces stripped in a .py file are formatting', one('tool2.py:1').result, 'unchanged since base');
    expect('trailing spaces stripped in a .css file are formatting', one('src/site.css:1').result, 'unchanged since base');
    expect('spacing on the code side of a line that opens a template is formatting', one('src/sql.js:1').result, 'unchanged since base');
    expect('a range written 0..n is formatting', one('src/range.rs:1').result, 'unchanged since base');
    expect('trailing spaces in a YAML block scalar need judgment', one('ci.yaml:2').result, wsJudge);
    expect('trailing spaces in a Makefile value need judgment', one('Makefile:1').result, wsJudge);
    expect('a backtick inside an ordinary string is no template fence', one('src/help.js:1').result, wsJudge);
    expect('spacing inside a template nested in a hole needs judgment', one('src/nest.js:1').lines[0], 'src/nest.js:1 | whitespace changed | base src/nest.js:1; spacing inside quoted text');
    expect('   spacing beside one is formatting', one('src/nest.js:2').result, 'unchanged since base');
    expect('   re-indenting a line of a multi-line template nested in a hole needs judgment', one('src/nest2.js:2').lines[0], 'src/nest2.js:2 | whitespace changed | base src/nest2.js:2; indentation or spacing inside a multi-line string');
    expect('spacing inside a Kotlin string nested in a template needs judgment', one('src/Nest.kt:1').result, wsJudge);
    expect('   and inside a string in a hole', one('src/Nest.kt:2').result, wsJudge);
    expect('   formatting after a closing triple quote is formatting', one('src/Nest.kt:5').result, 'unchanged since base');
    expect('   spacing inside a string nested in a hole after a closing triple quote needs judgment', one('src/Nest.kt:8').result, wsJudge);
    const pat = 'if (a) x();\nelse return /a b/;';
    expect('the lexer reads a pattern after two words, as `else return /a b/`', lexLiterals(pat, LEX_JS)[pat.indexOf('a b') + 1], 1);
    expect('spacing inside a Rust raw string, past a quote in it, needs judgment', one('src/rawq.rs:1').result, wsJudge);
    // File names: never read from the diff header.
    for (const n of NAMES) expect(`an edit in ${JSON.stringify(n)} is introduced`, one(`${n}:2`).result, 'introduced');
    expect('a renamed file with a quote in its name: an edited line is introduced', one('src/new"q".js:2').result, 'introduced');
    expect('   and an untouched line maps to its old path', one('src/new"q".js:4').lines[0], 'src/new"q".js:4 | unchanged | base src/old"q".js:4');
    expect('a deleted file with a quote in its name is deleted by the branch', one('src/del"q".js:2').result, 'needs judgment (file deleted by the branch)');
    expect('a rename out of a folder whose name ends in " b" maps to its old path', one('src/plan/new.js:1').lines[0], 'src/plan/new.js:1 | unchanged | base src/Plan b/old.js:1');
    // Spacing inside a pattern, whatever comes before it; around a division it is formatting.
    expect('spacing inside a pattern after an arrow needs judgment', one('src/re.js:1').result, wsJudge);
    expect('spacing inside a pattern after a + needs judgment', one('src/re.js:2').result, wsJudge);
    expect('spacing around a division is formatting', one('src/re.js:3').result, 'unchanged since base');
    expect('spacing inside a pattern after case needs judgment', one('src/re.js:4').result, wsJudge);
    expect('spacing inside a pattern after yield needs judgment', one('src/re.js:5').result, wsJudge);
    expect('spacing inside a pattern with a quote in it needs judgment', one('src/re.js:6').result, wsJudge);
    expect('indentation inside a Ruby heredoc needs judgment', one('lib/h.rb:2').result, wsJudge);
    expect('indentation inside a Rust string that runs past its line needs judgment', one('src/s.rs:2').result, wsJudge);
    expect('indentation inside a PHP single-quoted string that runs past its line needs judgment', one('src/q2.php:3').result, wsJudge);
    expect('a file a clean filter rewrites, unchanged, is unchanged', one('notes.up:1').result, 'unchanged since base');
    expect('de-indent inside a shell heredoc written << EOF needs judgment', one('gen.sh:3').result, wsJudge);
    expect("de-indent inside a <<-'EOF' heredoc needs judgment", one('gen2.sh:3').result, wsJudge);
    expect('re-indenting a line of a shell script with a one-line here-string is formatting', one('here.sh:2').result, 'unchanged since base');
    expect('de-indent inside a shell heredoc written <<\\EOF needs judgment', one('bs.sh:3').result, wsJudge);
    expect('de-indent inside a shell heredoc written <<- \\EOF needs judgment', one('bs2.sh:3').result, wsJudge);
    expect('de-indent inside a Perl <<~EOT heredoc needs judgment', one('t.pl:3').result, wsJudge);
    expect('de-indent inside a Perl q{} quote that runs past its line needs judgment', one('q.pl:2').result, wsJudge);
    expect('de-indent inside a Ruby %q() quote that runs past its line needs judgment', one('lib/pq.rb:2').result, wsJudge);
    expect('a .js file whose only angle brackets are a JSDoc type: spacing between tokens is formatting', one('src/doc.js:2').result, 'unchanged since base');
    expect('de-indent inside a Ruby %q() quote with nested parentheses needs judgment', one('lib/nest.rb:2').result, wsJudge);
    expect('de-indent inside a Perl q{} quote with nested braces needs judgment', one('nest.pl:2').result, wsJudge);
    expect('JSX text after a pattern holding /* and before a doc comment needs judgment', one('src/a7.js:4').result, wsJudge);
    expect('JSX text inside fragments only needs judgment', one('src/frag.js:3').result, wsJudge);
    expect('re-indenting a line of a PHP file with an apostrophe in a comment is formatting', one('src/User.php:4').result, 'unchanged since base');
    expect('re-indenting a line of a C# file with a one-line verbatim string is formatting', one('src/Repo.cs:2').result, 'unchanged since base');
    expect('re-indenting a line of a Rust file with a quote char literal is formatting', one('src/lib.rs:3').result, 'unchanged since base');
    expect('indentation inside a C# verbatim string that runs past its line needs judgment', one('src/V.cs:3').result, wsJudge);
    expect('indentation inside a Rust raw string that runs past its line needs judgment', one('src/raw.rs:2').result, wsJudge);
    expect('indentation inside a Lua long string needs judgment', one('src/long.lua:2').result, wsJudge);
    expect('indentation inside an Elixir heredoc needs judgment', one('lib/doc.ex:2').result, wsJudge);
    expect('a .js file with markup only in a string: spacing between tokens is formatting', one('src/mail.js:2').result, 'unchanged since base');
    expect('a changed submodule and a file turned into a link leave the rest of the diff readable', one('src/a.js:4').result, 'introduced');
    expect('JSX text that loses a space in a .js file needs judgment', one('src/Hello.js:3').result, wsJudge);
    expect("indentation inside a Dart ''' string needs judgment", one('lib/q.dart:2').result, wsJudge);
    expect('indentation inside a PHP heredoc needs judgment', one('src/q.php:3').result, wsJudge);
    // Binaries read again as text stay under the cap; the ones past it are counted in a note.
    const capped = one('src/a.js:4', { textCap: 30000 });
    // Text files an attribute made binary are read first, smallest first, so only content binaries are left out.
    expect('past the cap, with only content binaries left out: the result stands', capped.result, 'introduced');
    // (Under the hostile config every .js file is binary by an attribute too, so more are left out.)
    const tiny = one('src/a.js:4', { textCap: 10 }).result;
    if (round) expect('past the cap, with -diff files left out: introduced needs judgment', /^needs judgment \(moved-code test incomplete: \d+ files left out\)$/.test(tiny), true);
    else expect('past the cap, with a -diff text file left out: introduced needs judgment, the images and the lockfile not counted', tiny, 'needs judgment (moved-code test incomplete: 1 file left out)');
    if (!round) expect('past the cap, with only images under binary, a -diff lockfile and a -diff file with NUL bytes left out: introduced', one('src/a.js:4', { textCap: 200 }).result, 'introduced');
    expect('past the cap: an unchanged line stays unchanged', one('src/c.js:2', { textCap: 10 }).result, 'unchanged since base');
    const capNote = capped.notes.join('|');
    if (round) expect('past the cap: a note counts the changed binaries left out', /^\d+ changed files git shows as binary, past 29 KiB in all, were not read for the moved-code test$/.test(capNote), true);
    else expect('past the cap: a note counts the changed binaries left out, never the new ones', capNote, '8 changed files git shows as binary, past 29 KiB in all, were not read for the moved-code test');
    expect('under the cap: no note', one('src/a.js:4').notes.length, 0);
    // A base that may be too old: never a definite result.
    expect('base uncertain: an introduced line needs judgment', one('src/a.js:4', { baseUncertain: true }).result, 'needs judgment (base uncertain)');
    expect('base uncertain: its line still says what git shows', one('src/a.js:4', { baseUncertain: true }).lines[0], 'src/a.js:4 | introduced | hunk +4,1');
    expect('base uncertain: an unchanged line needs judgment', one('src/c.js:2', { baseUncertain: true }).result, 'needs judgment (base uncertain)');
    expect('base uncertain: other reasons follow', one('src/d.js:2', { baseUncertain: true }).result, 'needs judgment (base uncertain, moved code)');
    expect('base uncertain: a missing cause is still an error', one('src/zzz.js:1', { baseUncertain: true }).result, 'error');
    };
    checks();
    // The same checks under a hostile git config and environment.
    const attrs = path.join(scratch, 'hostile-attributes');
    writeFileSync(attrs, ['*.js -diff', '*.c diff=hostile', '*.php diff=hostile', '*.md diff=hostile', ''].join('\n'));
    const hostile = path.join(scratch, 'hostile-gitconfig');
    writeFileSync(hostile, ['[diff]', '\tinterHunkContext = 3', '\talgorithm = histogram', '\tindentHeuristic = false', '\tcontext = 5', '\tnoprefix = true',
      '\tmnemonicPrefix = true', '\trenames = false', '\trenameLimit = 1', '\tsuppressBlankEmpty = true', '\trelative = true', '\texternal = /usr/bin/false',
      '\tcolorMoved = zebra', '\tsubmodule = log', `\torderFile = ${path.join(scratch, 'no-such-order-file')}`, '[diff "hostile"]', `\ttextconv = ${shift}`, '\talgorithm = patience', '[diff "shift"]', '\tbinary = true',
      '[color]', '\tui = always', '\tdiff = always', '[core]', '\tquotePath = true', `\tattributesFile = ${attrs}`, '\tpager = cat', ''].join('\n'));
    Object.assign(process.env, { GIT_CONFIG_GLOBAL: hostile, GIT_DIFF_OPTS: '--unified=3', GIT_EXTERNAL_DIFF: '/usr/bin/false' });
    round = '[hostile git config] ';
    checks();
    round = '';
    // What the walk of a hunk reads, whatever git prints.
    const ctx = parseDiff(['diff --git a/x.js b/x.js', 'index 1111111..2222222 100644', '--- a/x.js', '+++ b/x.js', '@@ -1,4 +1,4 @@', ' one', '-two', '+TWO', '', ' four'].join('\n')).get('x.js');
    expect('a context line of a hunk is not added', JSON.stringify([1, 2, 3, 4].map((L) => locate(ctx.hunks, L))
      .map((r) => (r.added ? 'added' : `base ${r.baseLine}`))), JSON.stringify(['base 1', 'added', 'base 3', 'base 4']));
    const bin = parseDiff(['diff --git a/x.png b/x.png', 'index 1111111..2222222 100644', 'Binary files a/x.png and b/x.png differ'].join('\n')).get('x.png');
    expect('a Binary files line is no line diff', lineDiffGap(bin, 'a', 'b'), 'git shows the file as binary');
    const patch = parseDiff(['diff --git a/x.bin b/x.bin', 'index 1111111..2222222 100644', 'GIT binary patch', 'literal 3', 'Kc${NkKmY&$0RR600'].join('\n')).get('x.bin');
    expect('a GIT binary patch is no line diff', lineDiffGap(patch, 'a', 'b'), 'git shows the file as binary');
    const none = parseDiff(['diff --git a/y.js b/y.js', 'index 1111111..2222222 100644'].join('\n')).get('y.js');
    expect('a changed file with no hunk is no line diff', lineDiffGap(none, 'a\n', 'b\n'), 'the file changed, and git shows no line of it');
    expect('a file with no hunk whose line endings alone changed has a line diff', lineDiffGap(none, 'a\n', 'a\r\n'), null);
    expect('no entry for a file whose text differs is no line diff', lineDiffGap(undefined, 'a\n', 'b\n'), 'the file changed, and the diff has no entry for it');
    expect('no entry for a file whose text is the same is no gap', lineDiffGap(undefined, 'a\n', 'a\r\n'), null);
    const raw = splitRaw([':100644 100644 1111111 2222222 M', 'src/Area b/thing.js', ':100644 100644 3333333 4444444 R091', 'src/o"q".js', 'src/n"q".js', '',
      ['diff --git a/src/Area b/thing.js b/src/Area b/thing.js', '@@ -1 +1 @@', '-a', '+b', 'diff --git "a/src/o\\"q\\".js" "b/src/n\\"q\\".js"', 'rename from "src/o\\"q\\".js"', 'rename to "src/n\\"q\\".js"', ''].join('\n')].join('\0'));
    const byRaw = parseDiff(raw.patch, raw.names);
    expect('paths come from the raw part, never the header', JSON.stringify([...byRaw.keys()].map((k) => [k, byRaw.get(k).basePath])), JSON.stringify([['src/Area b/thing.js', 'src/Area b/thing.js'], ['src/n"q".js', 'src/o"q".js']]));
    expect('a section with no raw entry marks the diff unreadable', parseDiff(raw.patch + 'diff --git a/x b/x\n', raw.names).unreadable, true);
    expect('   and the entries and sections paired: readable', byRaw.unreadable, undefined);
    // git before 2.51.1 lists a whitespace-only file under -w with no section: the next section is still paired
    // with its own file.
    const oldGit = splitRaw([':100644 100644 1111111 2222222 M', 'src/one.js', ':100644 100644 3333333 4444444 M', 'src/two.js', '',
      ['diff --git a/src/two.js b/src/two.js', '@@ -1 +1 @@', '-a', '+b', ''].join('\n')].join('\0'));
    const og = parseDiff(oldGit.patch, oldGit.names);
    expect('a file with no section (old git, -w) is left out, the rest stays readable', `${[...og.keys()]}|${og.unreadable}|${og.get('src/two.js').hunks.length}`, 'src/two.js|undefined|1');
    expect('a section that matches no file marks the diff unreadable', parseDiff(oldGit.patch + 'diff --git a/src/three.js b/src/three.js\n', oldGit.names).unreadable, true);
    const tc = splitRaw([':100644 120000 1111111 2222222 T', 'cfg.json', ':100644 100644 3333333 4444444 M', 'src/two.js', '',
      ['diff --git a/cfg.json b/cfg.json', 'deleted file mode 100644', '@@ -1 +0,0 @@', '-{}', 'diff --git a/cfg.json b/cfg.json', 'new file mode 120000', '@@ -0,0 +1 @@', '+x',
        'diff --git a/src/two.js b/src/two.js', '@@ -1 +1 @@', '-a', '+b', ''].join('\n')].join('\0'));
    const tcd = parseDiff(tc.patch, tc.names);
    expect('a type change prints two sections for one file: the head side wins, the rest stays readable', `${[...tcd.keys()]}|${tcd.unreadable}|${tcd.get('cfg.json').isNew}`, 'cfg.json,src/two.js|undefined|true');
    const unmerged = splitRaw([':000000 000000 0000000 0000000 U', 'src/u.js', ':100644 100644 1111111 2222222 M', 'src/m.js', '',
      ['* Unmerged path src/u.js', 'diff --git a/src/m.js b/src/m.js', '@@ -1 +1 @@', '-a', '+b', ''].join('\n')].join('\0'));
    const um = parseDiff(unmerged.patch, unmerged.names);
    expect('an unmerged path with no section is skipped', `${[...um.keys()]}|${um.unreadable}`, 'src/m.js|undefined');
    expect('the JS code reader blanks comments, strings and patterns in one pass', jsCode("a = /\\/*$/; // x /* y\nb = '/*'; <p/> /* z */ c / d / e"),
      `a = /    /;${' '.repeat(10)}\nb = '  '; <p/>         c / d / e`);
    expect('a header quotes a path as git does', headerPath('a/x\u0001"\\\t\u007fé y.js'), '"a/x\\001\\"\\\\\\t\\177é y.js"');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    for (const k of Object.keys(process.env)) if (!(k in savedEnv)) delete process.env[k];
    Object.assign(process.env, savedEnv);
  }
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
}
// sync: leave out to here

function isMain() {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (isMain()) {
  const args = process.argv.slice(2);
  // sync: leave out from here
  if (args[0] === '--self-test') selfTest();
  // sync: leave out to here
  let repo = process.cwd(), base = null, head = null, worktree = false, baseUncertain = false;
  const causes = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--repo') repo = args[++i];
    else if (a === '--base') base = args[++i];
    else if (a === '--head') head = args[++i];
    else if (a === '--worktree') worktree = true;
    else if (a === '--base-uncertain') baseUncertain = true;
    else if (a.startsWith('--')) usage(`unknown option ${a}`);
    else causes.push(a);
  }
  if (!repo || !base || (!head && !worktree) || (head && worktree) || !causes.length) usage();
  const { lines, result, notes } = attribute({ repo, base, head, worktree, causes, baseUncertain });
  for (const n of notes) console.error(`attribute: ${n}`);
  console.log(lines.join('\n'));
  process.exit(result === 'error' ? 3 : 0);
}
