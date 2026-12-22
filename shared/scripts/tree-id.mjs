#!/usr/bin/env node
// The content identity of a working tree, clean or dirty: HEAD, and which uncommitted source files the app
// serves with what each one holds, so a check can tell that the code under test changed even when the branch
// and HEAD did not (someone edited a file during the run and did not commit).
//
//   node tree-id.mjs record <repo root> [<path> ...]            print the identity: HEAD, then one line per path
//   node tree-id.mjs compare <repo root> <identity file>        exit 0 when the tree still matches the identity
//   node tree-id.mjs skip <repo root> <identity file> <path> ... leave these paths out of every later compare
//   node tree-id.mjs renew <repo root> <identity file>          the tree as it is now is the code under test
// sync: leave out from here
//   node tree-id.mjs --self-test
// sync: leave out to here
//
// record takes a snapshot of the working tree: every path
// `git status --porcelain -z --untracked-files=all --no-renames` lists (never a path .gitignore covers; a
// rename or a copy, staged or not, as its two paths, so staging or unstaging one never changes the
// snapshot), except what the app, a tool or an editor writes on its own:
// lockfiles, logs, databases and their journals (*.db, *.sqlite*, *-journal, *-wal, *-shm), editor files
// (*.swp, *~, .#*, .DS_Store) and the generated files a dev server rewrites (next-env.d.ts,
// routeTree.gen.ts, *.tsbuildinfo). An untracked file counts unless it is empty, binary (a NUL byte in its
// first 8 KB, a UTF-16 or UTF-32 text aside), or in a folder an app writes into as it runs (APP_WRITES:
// uploads/, media/, storage/, tmp/, log/, logs/, coverage/) without a source code extension (a route
// file such as app/logs/page.tsx still counts): a deny-list, so a new route of any framework counts
// (a .md page, a .yaml route file, a template, a .sql migration). Paths named after the repo root are added to it and never
// shrink it. Its output is `HEAD <sha>`, then `<hash> <path>` per path, sorted (a path that holds a
// newline or a carriage return, or starts with a double quote, is written as a JSON string, so each line
// holds one path, and compare names it the same way): the hash git would give
// the file as it is now (`git hash-object --no-filters`, which writes nothing; for a link, the hash of the
// path it holds, as git stores a link), `deleted`, or, for a submodule, the commit checked out in it. The files a
// listed submodule tracks and that are edited in it get a line each, by the same rules, a submodule of it too
// (`<hash> lib/widget.js`); what git does not track in a submodule, its build output, never counts. `folder` is any
// other folder, and a submodule in an identity an older version wrote: its edits are then not seen, as before. A
// repository inside this one that is no submodule is never looked into. On a clean tree the output is the HEAD line
// alone.
//
// compare takes the snapshot again and diffs the two. It prints one line per difference and exits 1:
// `HEAD moved: <old> to <new>`; `changed: <path>` (a recorded path holds other bytes, or is gone, or a
// path recorded as deleted is back); `new since: <path>` (an untracked file that was not there, such as a
// new route file of a file-system router); `edited since: <path>` (a tracked file that was clean);
// `deleted since: <path>` (a tracked file that was clean and is gone). Otherwise it prints `same`, and
// exits 0. A difference, or a git error, is looked
// at once more after a second and only what both looks show counts, so a temp file that came and went is no
// difference. The same content counts as the same, whatever the file's time, so a rebuild to the same bytes
// is no change, and neither is a file mode alone. A file the snapshot leaves out never counts; any other
// tracked file a tool rewrites during the run does, until `skip` names it.
//
// skip is for files compare named that cannot change what the app does (local-qa.md, The served code). A file
// gets a `skip:<hash> <path>` line, the bytes it has now: it counts again once they change, so no later edit of
// it is hidden. A path that ends in `/` gets `skip <path>` and covers its folder, the files still to come
// included; a folder in which HEAD tracks any file, or the identity records one, is refused, so it is only for
// a folder the app alone fills. No other line changes, so an edit to any other file still counts. Paths are read as record reads them: from the
// repo root, absolute, or with `./`. A path that compare does not name, and that is not left out already, is
// refused. A refusal is exit 2, and then nothing is written.
//
// What is left out is printed by compare, after `same` or on a line of its own: `(left out: <paths>)`, with
// `; code: <paths>` in it for source that is no test: code, markup, templates, styles, SQL, GraphQL and YAML.
//
// renew keeps the identity file as <name>-<n>.txt beside it and writes a new record in its place. A path left
// out stays so, unless it is clean now, has changed since, or is a folder skip would refuse now: those are
// recorded like any other.
//
// Read-only on the repo and on git: git rev-parse, ls-tree, status and hash-object. skip and renew
// write the identity file.
// Exit 2 on a usage or git error.
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, closeSync, existsSync, lstatSync, mkdtempSync, openSync, readFileSync, readSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Gemfile\.lock|poetry\.lock|Pipfile\.lock|uv\.lock|Cargo\.lock|composer\.lock|go\.sum|mix\.lock|pubspec\.lock|Podfile\.lock|packages\.lock\.json)$/;
// Tracked files a dev server or a build rewrites by itself, derived from files the snapshot already holds.
const GENERATED = /(^|\/)(next-env\.d\.ts|routeTree\.gen\.ts|[^/]*\.tsbuildinfo)$/;
// What the app writes as it runs (a database and its journals) and what an editor or the system leaves
// beside a file (a swap file, a backup, a lock, Finder's folder file), tracked or not.
const WRITTEN = /(^|\/)(?:[^/]+\.(?:db|sqlite\d?|sqlite\d?-\w+)|[^/]+-(?:journal|wal|shm)|[^/]*\.sw[a-p]|[^/]+~|\.#[^/]*|\.DS_Store)$/i;
const noise = (p) => LOCKFILE.test(p) || /\.log$/i.test(p) || GENERATED.test(p) || WRITTEN.test(p);
// Folders an app writes into as it runs (an upload, a cache, a log, a coverage report): an untracked file
// there never counts.
const APP_WRITES = /(^|\/)(?:uploads|media|storage|tmp|log|logs|coverage)\//i;
// Source code, which an app never writes into those folders as it runs, though a route of that name holds it.
const CODE_EXT = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|rb|py|php|erb|go|java|kt|scala|cs|exs?|rs|swift|dart|lua|elm)$/i;

class Usage extends Error {}

function git(repo, args, input) {
  try {
    return execFileSync('git', ['-c', 'core.quotePath=false', '-C', repo, ...args], {
      encoding: 'utf8', input, maxBuffer: 1 << 28, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
  } catch (e) {
    throw new Usage(`git ${args[0]} failed: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
  }
}

const tops = new Map();
const topOf = (repo) => tops.get(repo) ?? tops.set(repo, git(repo, ['rev-parse', '--show-toplevel']).trim()).get(repo);
const headOf = (top) => git(top, ['rev-parse', 'HEAD']).trim();

// The submodule checked out at a path: its own git, with a commit. null for any other folder, one not initialised
// (git would answer for the repo around it) included.
const subHead = (dir) => { if (!existsSync(path.join(dir, '.git'))) return null; try { return headOf(dir); } catch { return null; } };

// Every path `git status` lists, with its two-letter code. With --no-renames a rename or a copy lists as a
// deletion and an addition, staged or not, so staging, unstaging or re-pairing one changes no path of the
// snapshot; an R or C in either column (none should come) still skips its old path. A submodule it lists is
// followed by the tracked files edited in it, read the same way. A clean one is not listed, and costs nothing.
function statusPaths(top, untracked = 'all') {
  // Build output inside a submodule is not this repo's code; an edit to a file it tracks still lists it.
  const parts = git(top, ['status', '--porcelain=v1', '-z', `--untracked-files=${untracked}`, '--no-renames', '--ignore-submodules=untracked']).split('\0');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (!e) continue;
    const code = e.slice(0, 2);
    const p = e.slice(3);
    out.push({ code, path: p });
    if (/[RC]/.test(code)) i++;
    const dir = path.join(top, p);
    if (code !== '??' && kindOf(dir) === 'folder' && subHead(dir)) for (const x of statusPaths(dir, 'no')) out.push({ code: x.code, path: `${p}/${x.path}` });
  }
  return out;
}

const kindOf = (f) => { try { const s = lstatSync(f); return s.isSymbolicLink() ? 'link' : s.isFile() ? 'file' : s.isDirectory() ? 'folder' : 'other'; } catch { return null; } };

// The hash of each path as it is now: a file's by git, a link's of the path it holds (never followed, so
// a link to a folder or a broken one hashes too), a submodule's commit, `folder`, `other`, or `deleted`.
function hashes(top, paths) {
  const map = new Map();
  const files = [];
  for (const p of paths) {
    const abs = path.join(top, p);
    const kind = kindOf(abs);
    if (kind === 'file') files.push(p);
    else if (kind === 'link') map.set(p, git(top, ['hash-object', '--stdin'], readlinkSync(abs)).trim());
    else map.set(p, (kind === 'folder' && subHead(abs)) || kind || 'deleted');
  }
  // --stdin-paths reads one path per line, drops a carriage return at its end, and reads a line that starts
  // with a double quote as a C-quoted one: such a name, or one with a newline, is hashed on its own.
  const alone = (p) => /[\n\r]/.test(p) || p.startsWith('"');
  const listed = files.filter((p) => !alone(p));
  // A file that went since `git status` listed it is deleted, not an error.
  const one = (p) => {
    try { return git(top, ['hash-object', '--no-filters', '--', p]).trim(); } catch (e) { if (kindOf(path.join(top, p)) === null) return 'deleted'; throw e; }
  };
  let got = null;
  try { if (listed.length) got = git(top, ['hash-object', '--no-filters', '--stdin-paths'], listed.join('\n') + '\n').trim().split('\n'); } catch { /* one by one, below */ }
  listed.forEach((p, i) => map.set(p, got ? got[i] : one(p)));
  for (const p of files) if (alone(p)) map.set(p, one(p));
  return new Map(paths.map((p) => [p, map.get(p)]));
}

// An untracked file that may be source: a link, or a regular file outside the app's write folders that is
// not empty and not binary. A file that starts with a UTF-16 or UTF-32 byte order mark is text, NULs and all.
function mayBeSource(rel, abs) {
  if (APP_WRITES.test(rel) && !CODE_EXT.test(rel)) return false;
  const kind = kindOf(abs);
  if (kind === 'link') return true;
  if (kind !== 'file') return false;
  const buf = Buffer.alloc(8192);
  let fd;
  try { fd = openSync(abs, 'r'); } catch (e) { if (kindOf(abs) === null) return false; throw e; }
  let head;
  try { head = buf.subarray(0, readSync(fd, buf, 0, 8192, 0)); } finally { closeSync(fd); }
  if (!head.length) return false;
  const bom = (...b) => b.every((x, i) => head[i] === x);
  if (bom(0xff, 0xfe) || bom(0xfe, 0xff) || bom(0x00, 0x00, 0xfe, 0xff)) return true;
  return !head.includes(0);
}

// The paths a snapshot holds: every status path but the noise, and of the untracked ones those that may be
// source.
function snapshotPaths(top, listed = statusPaths(top)) {
  return listed
    .filter(({ code, path: p }) => !noise(p) && (code !== '??' || mayBeSource(p, path.join(top, p))))
    .map(({ path: p }) => p);
}

// One identity line per path: a name with a newline or a carriage return, or one that starts with a quote, is
// written as a JSON string, so every line still holds one path. compare names such a path the same way.
const encodePath = (p) => (/[\n\r]/.test(p) || p.startsWith('"') ? JSON.stringify(p) : p);
// An identity written before that rule holds such a name as it is: what does not parse as a JSON string is read
// as it is.
const decodePath = (t) => {
  if (!t.startsWith('"')) return t;
  try { const p = JSON.parse(t); return typeof p === 'string' ? p : t; } catch { return t; }
};

// A named path from the repo root, however it was written; a `/` at its end stays.
const fromRoot = (top, p) => {
  if (!path.isAbsolute(p)) return p.replace(/^(?:\.\/)+/, '');
  let dir = path.dirname(p);
  try { dir = realpathSync(dir); } catch { /* a folder that is gone: as it was written */ }
  return path.relative(top, path.join(dir, path.basename(p))) + (p.endsWith('/') ? '/' : '');
};

export function record(repo, named = []) {
  const top = topOf(repo);
  const extra = named.map((p) => fromRoot(top, p));
  const paths = [...new Set([...snapshotPaths(top), ...extra])].sort();
  const map = hashes(top, paths);
  return [`HEAD ${headOf(top)}`, ...paths.map((p) => `${map.get(p)} ${encodePath(p)}`)].join('\n') + '\n';
}

export function compare(repo, identityText) {
  const top = topOf(repo);
  const lines = linesOf(identityText);
  const was = lines[0].slice(5).trim();
  const recorded = new Map(lines.slice(1).map((l) => { const i = l.indexOf(' '); return [decodePath(l.slice(i + 1)), l.slice(0, i)]; }));
  const diffs = [];
  const now = headOf(top);
  if (now !== was) diffs.push(`HEAD moved: ${was} to ${now}`);
  const listed = statusPaths(top);
  const status = new Map(listed.map(({ code, path: p }) => [p, code]));
  const added = snapshotPaths(top, listed).filter((p) => !recorded.has(p));
  const current = hashes(top, [...new Set([...recorded.keys(), ...added])]);
  const found = [];
  const out = [...recorded.keys()].filter((p) => recorded.get(p) === 'skip' && p.endsWith('/')); // the folders
  // A submodule an older identity holds as `folder`: nothing in it was recorded, so nothing in it can differ.
  const plain = [...recorded].filter(([p, h]) => /^(?:skip:)?folder$/.test(h) && kindOf(path.join(top, p)) === 'folder' && subHead(path.join(top, p))).map(([p]) => p);
  out.push(...plain, ...plain.map((p) => `${p}/`));
  for (const [p, h] of recorded) if (current.get(p) !== h.replace(/^skip:/, '') && !covered(p, out)) found.push([p, `changed: ${encodePath(p)}`]);
  const same = modeOnly(top, added.filter((p) => status.get(p) !== '??'), current);
  for (const p of added) {
    if (covered(p, out) || same.has(p)) continue;
    const gone = current.get(p) === 'deleted';
    if (gone && status.get(p) === '??') continue;
    const kind = status.get(p) === '??' ? 'new since' : gone ? 'deleted since' : 'edited since';
    found.push([p, `${kind}: ${encodePath(p)}`]);
  }
  found.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return [...diffs, ...found.map(([, l]) => l)];
}

// Is a path one of those given, or in a folder that is (written with a `/` at its end)?
const covered = (p, out) => out.some((s) => p === s || (s.endsWith('/') && p.startsWith(s)));

// Every path HEAD tracks, with its blob, or the commit of a submodule; and, with subs, every path each submodule
// checked out here tracks at its own commit. No path goes on the command line, which a large change would overflow.
const headTree = (top, subs = () => true) => new Map(git(top, ['ls-tree', '-r', '-z', 'HEAD']).split('\0').filter(Boolean).flatMap((l) => {
  const i = l.indexOf('\t');
  const p = l.slice(i + 1);
  const [, type, id] = l.slice(0, i).split(' ');
  const inside = type === 'commit' && subs(p) && subHead(path.join(top, p)) ? [...headTree(path.join(top, p), (q) => subs(`${p}/${q}`))].map(([q, h]) => [`${p}/${q}`, h]) : [];
  return [[p, id], ...inside];
}));

// Of tracked paths that were clean when the identity was recorded, those whose bytes are still HEAD's: only the
// file mode changed.
function modeOnly(top, paths, current) {
  if (!paths.length) return new Set();
  const inHead = headTree(top, (s) => paths.some((p) => p.startsWith(`${s}/`)));
  return new Set(paths.filter((p) => inHead.get(p) === current.get(p)));
}

const heldIn = (folder, paths) => paths.find((p) => p.startsWith(folder));
// What the app may serve beside code: markup, templates, styles, SQL, GraphQL and YAML.
const MARKUP_EXT = /\.(?:x?html?|mdx|hbs|handlebars|mustache|ejs|pug|jade|haml|slim|twig|liquid|j2|jinja2?|njk|cshtml|razor|jsp|ftl|[lh]?eex|s?css|sass|less|styl|sql|graphqls?|gql|ya?ml)$/i;
const TEST = /(^|\/)(?:__tests__|__mocks__|tests?|specs?|e2e|cypress)\/|[._-](?:test|spec|cy|e2e)s?\.[^/]+$|(^|\/)test_[^/]+$/i;

const linesOf = (identityText) => {
  const lines = identityText.split('\n').filter(Boolean);
  if (!lines.length || !lines[0].startsWith('HEAD ')) throw new Usage('the identity file does not start with a HEAD line (write it with: tree-id.mjs record)');
  return lines;
};
const diffPath = (l) => decodePath(l.slice(l.indexOf(': ') + 2)); // of a line compare prints
const pathOf = (line) => decodePath(line.slice(line.indexOf(' ') + 1));
const isSkip = (line) => /^skip(?::\S+)? /.test(line);
export const leftOut = (identityText) => linesOf(identityText).slice(1).filter(isSkip).map(pathOf);

// The identity text with these skip lines in it, in place of the lines of the paths they cover.
function leave(identityText, skips) {
  const lines = linesOf(identityText);
  const out = skips.map(pathOf);
  const rest = lines.slice(1).filter((l) => !covered(pathOf(l), out));
  return [lines[0], ...rest, ...skips.filter((l, i) => !covered(pathOf(l), out.filter((o, j) => j !== i)))].join('\n') + '\n';
}

// The skip lines of the named paths, each one checked.
export function skipLines(repo, identityText, named) {
  const top = topOf(repo);
  const paths = [...new Set(named.map((n) => fromRoot(top, decodePath(n))))];
  const already = leftOut(identityText);
  const differs = compare(repo, identityText).filter((l) => !l.startsWith('HEAD ')).map(diffPath);
  const stray = paths.filter((p) => !p || (!covered(p, already) && !differs.some((d) => covered(d, [p]))));
  if (stray.length) throw new Usage(`compare names no such path, nothing left out: ${stray.map((p) => p || './').join(', ')} (it names ${differs.join(', ') || 'none'}; end a folder with /)`);
  const asked = paths.filter((p) => p.endsWith('/'));
  const known = asked.length ? [...headTree(top).keys(), ...linesOf(identityText).slice(1).filter((l) => !isSkip(l)).map(pathOf)] : [];
  for (const p of asked) {
    const held = heldIn(p, known);
    if (held) throw new Usage(`${p} holds files that are not the app's alone (${held}), nothing left out: an edit to one would go unseen; name the files instead`);
  }
  const folders = already.filter((p) => p.endsWith('/'));
  const fresh = paths.filter((p) => !covered(p, folders));
  const now = hashes(top, fresh.filter((p) => !p.endsWith('/')));
  return fresh.map((p) => (p.endsWith('/') ? `skip ${encodePath(p)}` : `skip:${now.get(p)} ${encodePath(p)}`));
}
export const skip = (repo, identityText, named) => leave(identityText, skipLines(repo, identityText, named));

export function renew(repo, identityText) {
  const top = topOf(repo);
  const fresh = record(repo);
  const now = new Map(linesOf(fresh).slice(1).map((l) => [pathOf(l), l.slice(0, l.indexOf(' '))]));
  const inHead = [...headTree(top).keys()];
  return leave(fresh, linesOf(identityText).slice(1).filter(isSkip).filter((l) => {
    const p = pathOf(l);
    return p.endsWith('/') ? !heldIn(p, inHead) : l.startsWith(`skip:${now.get(p)} `);
  }));
}

// `(left out: <paths>; code: <paths>)`, or nothing. A folder is code when source lies in it now. A file that
// counts again, among the differences, is not left out.
function leftOutNote(repo, identityText, diffs = []) {
  const again = diffs.map(diffPath);
  const out = leftOut(identityText).filter((p) => !again.includes(p));
  if (!out.length) return '';
  const top = topOf(repo);
  const isCode = (p) => (CODE_EXT.test(p) || MARKUP_EXT.test(p)) && !TEST.test(p);
  const here = out.some((p) => p.endsWith('/')) ? statusPaths(top).map((e) => e.path) : [];
  const code = out.filter((p) => (p.endsWith('/') ? here.some((h) => h.startsWith(p) && isCode(h)) : isCode(p)));
  return `(left out: ${out.map(encodePath).join(', ')}${code.length ? `; code: ${code.map(encodePath).join(', ')}` : ''})`;
}

// What two looks a second apart both show: a file that came and went, or that changed under a look, is none.
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function compareTwice(repo, read, wait = () => pause(1000)) {
  let first = null;
  try { first = compare(repo, read()); } catch { /* looked at again */ }
  if (first && !first.length) return first;
  wait();
  const second = compare(repo, read());
  const named = first && new Set(first.map(diffPath));
  return first ? second.filter((l) => l.startsWith('HEAD ') || named.has(diffPath(l))) : second;
}

// sync: leave out from here
function selfTest() {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'tree-id-test-')));
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', `core.hooksPath=${path.join(dir, 'no-hooks')}`, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const w = (f, s) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), s); };
  let failed = 0;
  const expect = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
  };
  try {
    g('init', '-q', '-b', 'main');
    w('src/app.js', 'export const a = 1;\n');
    w('src/other.js', 'export const b = 2;\n');
    w('src/gone.js', 'export const c = 3;\n');
    w('package-lock.json', '{}\n');
    g('add', '.'); g('commit', '-q', '-m', 'base');
    // The dirty start: an edit, a staged edit, a deletion, a new file with a space and an accent in its
    // name, plus a lockfile, a log and an empty untracked file that are not source.
    w('src/app.js', 'export const a = 10;\n');
    w('src/other.js', 'export const b = 20;\n'); g('add', 'src/other.js');
    unlinkSync(path.join(dir, 'src/gone.js'));
    w('src/new file é.js', 'export const d = 4;\n');
    w('package-lock.json', '{"changed":true}\n');
    w('server.log', 'line\n');
    w('empty.txt', '');
    w('.gitignore', '.next/\n');
    mkdirSync(path.join(dir, '.next'), { recursive: true }); w('.next/out.js', 'built\n');
    const id = record(dir);
    const listed = id.trim().split('\n').slice(1).map((l) => l.slice(l.indexOf(' ') + 1));
    expect('record lists every changed path but the noise', listed, ['.gitignore', 'src/app.js', 'src/gone.js', 'src/new file é.js', 'src/other.js']);
    expect('a deleted file is recorded as deleted', id.includes('deleted src/gone.js'), true);
    expect('an untouched tree matches', compare(dir, id), []);
    w('server.log', 'more lines\n'); w('package-lock.json', '{"again":true}\n'); w('.next/out.js', 'built again\n'); w('.next/more.js', 'x\n'); w('new-empty.txt', '');
    expect('a log, a lockfile, an ignored build folder and an empty new file do not count', compare(dir, id), []);
    w('src/app.js', 'export const a = 11;\n');
    expect('an edit to a dirty file counts', compare(dir, id), ['changed: src/app.js']);
    w('src/app.js', 'export const a = 10;\n');
    expect('the same content again matches, whatever its time', compare(dir, id), []);
    w('src/new file é.js', 'export const d = 5;\n');
    expect('an edit to a new file counts', compare(dir, id), ['changed: src/new file é.js']);
    w('src/new file é.js', 'export const d = 4;\n');
    w('src/gone.js', 'export const c = 3;\n');
    expect('a deleted file put back counts', compare(dir, id), ['changed: src/gone.js']);
    unlinkSync(path.join(dir, 'src/gone.js'));
    g('add', 'src/app.js');
    expect('staging the same content does not count', compare(dir, id), []);
    w('app/status/page.tsx', 'export default () => "status";\n');
    expect('a new untracked route counts', compare(dir, id), ['new since: app/status/page.tsx']);
    rmSync(path.join(dir, 'app'), { recursive: true });
    unlinkSync(path.join(dir, 'src/new file é.js'));
    expect('an untracked file there at the start and then deleted counts', compare(dir, id), ['changed: src/new file é.js']);
    w('src/new file é.js', 'export const d = 4;\n');
    w('README.md', 'edited\n'); g('add', 'README.md'); g('commit', '-q', '-m', 'readme', '--', 'README.md');
    expect('a commit moves HEAD and counts', compare(dir, id).filter((l) => l.startsWith('HEAD moved')).length, 1);
    w('src/untouched.js', 'export const e = 5;\n'); w('next-env.d.ts', 'ref 1\n');
    g('add', 'src/untouched.js', 'next-env.d.ts'); g('commit', '-q', '-m', 'add', '--', 'src/untouched.js', 'next-env.d.ts');
    // A dirty start that holds a rebuilt tracked bundle: recording the source only still snapshots it.
    w('dist/bundle.js', 'var a=1;\n'); g('add', 'dist/bundle.js'); g('commit', '-q', '-m', 'bundle', '--', 'dist/bundle.js');
    w('dist/bundle.js', 'var a=2;\n');
    const id3 = record(dir, ['src/app.js']);
    expect('a dirty tracked bundle not named is still recorded', id3.includes(' dist/bundle.js'), true);
    expect('a dirty start with a tracked bundle matches', compare(dir, id3), []);
    w('dist/bundle.js', 'var a=2;\n');
    expect('a rebuild to the same bytes matches', compare(dir, id3), []);
    w('dist/bundle.js', 'var a=3;\n');
    expect('a rebuild to other bytes counts', compare(dir, id3), ['changed: dist/bundle.js']);
    w('dist/bundle.js', 'var a=2;\n');
    w('next-env.d.ts', 'ref 2\n');
    expect('a generated file the dev server rewrites does not count', compare(dir, id3), []);
    w('src/untouched.js', 'export const e = 6;\n');
    expect('an edit to a file that was clean counts', compare(dir, id3), ['edited since: src/untouched.js']);
    w('src/untouched.js', 'export const e = 5;\n');
    unlinkSync(path.join(dir, 'src/untouched.js'));
    expect('deleting a tracked file that was clean counts', compare(dir, id3), ['deleted since: src/untouched.js']);
    w('src/untouched.js', 'export const e = 5;\n');
    // What the app and an editor write as a run goes on: a database and its journal, an upload, a swap
    // file, a lock link, Finder's file, a binary and a text file with no source extension.
    w('prisma/dev.db', 'SQLite format 3\0'); g('add', 'prisma/dev.db'); g('commit', '-q', '-m', 'db', '--', 'prisma/dev.db');
    const id4 = record(dir);
    w('prisma/dev.db', 'SQLite format 3\0 more rows'); w('prisma/dev.db-journal', 'j'); w('data/app.sqlite3-wal', 'w');
    w('public/uploads/avatar-1.png', '\x89PNG\0'); w('src/.app.js.swp', 'b0VIM'); w('src/app.js~', 'old');
    w('.DS_Store', 'x'); w('public/uploads/note.txt', 'hello'); w('storage/cache/page.html', '<p>'); w('tmp/x.json', '{}'); w('src/blob.js', 'a\0b');
    symlinkSync('user@host.1234:1', path.join(dir, 'src/.#app.js'));
    expect("a database, its journals, uploads, the app's write folders, editor files and binaries do not count", compare(dir, id4), []);
    w('app/beta/page.tsx', 'export default () => "beta";\n');
    expect('while a new route still does', compare(dir, id4), ['new since: app/beta/page.tsx']);
    rmSync(path.join(dir, 'app'), { recursive: true });
    // New source of any framework counts, whatever its extension: a Markdown page, a YAML route file, a
    // template, a migration, a schema, a locale, and a UTF-16 view.
    const kinds = ['src/pages/about.md', 'config/routes/admin.yaml', 'templates/base.html.twig', 'db/migrate/001_add.sql', 'prisma/schema/user.prisma', 'config/locales/en.yml'];
    for (const f of kinds) w(f, 'new source\n');
    w('Views/Home.cshtml', Buffer.from('\ufeff<h1>Home</h1>', 'utf16le'));
    expect('a new file of any source kind counts, a UTF-16 one too', compare(dir, id4), [...kinds, 'Views/Home.cshtml'].sort().map((f) => `new since: ${f}`));
    for (const f of [...kinds, 'Views/Home.cshtml']) unlinkSync(path.join(dir, f));
    // A route whose folder has an app-write name still counts; data the app writes there does not.
    const routes = ['app/api/uploads/route.ts', 'app/logs/page.tsx', 'src/lib/storage/s3.ts', 'app/coverage/page.tsx'];
    for (const f of routes) w(f, 'export default 1;\n');
    w('media/import.csv', 'a,b\n'); w('uploads/avatar.png', '\x89PNG\0');
    expect('source in a folder named like an app-write folder counts, the data in media/ and uploads/ does not', compare(dir, id4), [...routes].sort().map((f) => `new since: ${f}`));
    for (const f of routes) unlinkSync(path.join(dir, f));
    // Links: one to a folder (a linked node_modules) and a broken one, at the start and changed later.
    mkdirSync(path.join(dir, 'shared-mods'));
    symlinkSync(path.join(dir, 'shared-mods'), path.join(dir, 'linked.js'));
    symlinkSync('nowhere.js', path.join(dir, 'src/broken.js'));
    const id5 = record(dir);
    expect('a link to a folder and a broken link are recorded by what they hold', [id5.includes(' linked.js'), id5.includes(' src/broken.js')], [true, true]);
    expect('and compare as the same', compare(dir, id5), []);
    unlinkSync(path.join(dir, 'src/broken.js')); symlinkSync('elsewhere.js', path.join(dir, 'src/broken.js'));
    expect('a link pointed elsewhere counts', compare(dir, id5), ['changed: src/broken.js']);
    unlinkSync(path.join(dir, 'src/broken.js')); unlinkSync(path.join(dir, 'linked.js'));
    // The index alone never counts: a rename staged, then unstaged, re-paired, or added with intent to add.
    g('mv', 'src/untouched.js', 'src/moved.js');
    const id6 = record(dir);
    g('restore', '--staged', 'src/untouched.js', 'src/moved.js');
    expect('a staged rename unstaged, no byte or name changed, matches', compare(dir, id6), []);
    g('add', '-A', 'src/untouched.js', 'src/moved.js');
    expect('and staged again matches', compare(dir, id6), []);
    g('restore', '--staged', 'src/moved.js');
    expect('the new path alone unstaged matches', compare(dir, id6), []);
    g('reset', '-q', '--', 'src/untouched.js', 'src/moved.js'); g('add', '-N', 'src/moved.js');
    expect('an intent-to-add rename records no stray path', record(dir).includes(' /untouched.js'), false);
    expect('and matches', compare(dir, id6), []);
    g('reset', '-q', '--', 'src/moved.js');
    w('src/moved.js', 'export const e = 50;\n');
    expect('an edit to the renamed file counts', compare(dir, id6), ['changed: src/moved.js']);
    unlinkSync(path.join(dir, 'src/moved.js')); g('reset', '-q', '--', 'src/untouched.js'); g('checkout', '-q', '--', 'src/untouched.js');
    // A name with a newline is recorded and read back as one path.
    w('src/new\nline.js', 'export const n = 1;\n');
    const id7 = record(dir);
    expect('a name with a newline is recorded', compare(dir, id7), []);
    w('src/new\nline.js', 'export const n = 2;\n');
    expect('and an edit to it counts, named on one line', compare(dir, id7), ['changed: "src/new\\nline.js"']);
    unlinkSync(path.join(dir, 'src/new\nline.js'));
    w('src/cr.js\r', 'export const r = 1;\n');
    const idCr = record(dir);
    expect('a name that ends in a carriage return is recorded', compare(dir, idCr), []);
    w('src/cr.js\r', 'export const r = 2;\n');
    expect('   and an edit to it counts', compare(dir, idCr), ['changed: "src/cr.js\\r"']);
    unlinkSync(path.join(dir, 'src/cr.js\r'));
    // A name that starts with a quote is written as a JSON string too; one an older identity holds as it is
    // is still read as it is.
    w('"quoted".js', 'export const q = 1;\n');
    const id8 = record(dir);
    expect('a name that starts with a quote is recorded as a JSON string', id8.includes(' "\\"quoted\\".js"\n'), true);
    expect('   and matches', compare(dir, id8), []);
    const legacy = id8.replace(' "\\"quoted\\".js"\n', ' "quoted".js\n');
    expect('   an identity that holds it as it is still matches', compare(dir, legacy), []);
    unlinkSync(path.join(dir, '"quoted".js'));
    expect('named paths add to the snapshot', record(dir, ['README.md']).includes(' README.md'), true);
    expect('named paths never shrink it', record(dir, ['src/app.js']), record(dir));
    // A clean start: the record is the HEAD line alone, and an edit, a new file and a deletion after it count.
    g('add', '-A'); g('commit', '-q', '-m', 'all');
    const clean = record(dir);
    expect('a clean tree is recorded as its HEAD line alone', clean, `HEAD ${g('rev-parse', 'HEAD').trim()}\n`);
    expect('   and matches', compare(dir, clean), []);
    w('src/app.js', 'export const a = 99;\n'); w('app/late/page.tsx', 'export default 1;\n'); unlinkSync(path.join(dir, 'src/other.js'));
    expect('   an edit, a new file and a deletion after it count', compare(dir, clean), ['new since: app/late/page.tsx', 'edited since: src/app.js', 'deleted since: src/other.js']);
    g('checkout', '-q', '--', '.'); rmSync(path.join(dir, 'app/late'), { recursive: true });
    chmodSync(path.join(dir, 'src/app.js'), 0o755);
    expect('a file mode alone does not count', compare(dir, clean), []);
    chmodSync(path.join(dir, 'src/app.js'), 0o644);
    // A file left out: its bytes of now. Once they change it counts again, so no later edit of it is hidden.
    w('dist/bundle.js', 'var a=4;\n'); w('src/app.js', 'export const a = 99;\n'); w('content/posts/a.md', 'a\n');
    const left = skip(dir, clean, ['./dist/bundle.js', `${dir}/content/posts/`]);
    w('content/posts/b.md', 'b\n'); w('content/postscript.md', 'c\n');
    expect('a file and a folder left out do not count, the edits beside them do', compare(dir, left), ['new since: content/postscript.md', 'edited since: src/app.js']);
    const judged = skip(dir, left, ['src/app.js']);
    expect('a source file left out does not count', compare(dir, judged), ['new since: content/postscript.md']);
    w('src/app.js', 'export const a = 98;\n');
    expect('   and counts again at its next edit', compare(dir, judged), ['new since: content/postscript.md', 'changed: src/app.js']);
    expect('   renew takes that edit in as any other, and leaves it out no more', [compare(dir, renew(dir, judged)), leftOut(renew(dir, judged))], [[], ['dist/bundle.js', 'content/posts/']]);
    const refused = (...p) => { try { skip(dir, left, p); return null; } catch (e) { return e instanceof Usage ? e.message.split(':')[0] : String(e); } };
    const stray = 'compare names no such path, nothing left out';
    expect('a path compare does not name is refused', [refused('src/nope.js'), refused('src'), refused('/'), refused('./'), refused('src/app.js', 'src/nope.js')], [stray, stray, stray, stray, stray]);
    expect('   one left out already is not', [refused('dist/bundle.js'), refused('content/posts/b.md')], [null, null]);
    const holds = (f, p) => `${f} holds files that are not the app's alone (${p}), nothing left out`;
    expect('a folder in which HEAD tracks a file is refused', refused('src/'), holds('src/', 'src/.#app.js'));
    const folderLast = skip(dir, skip(dir, clean, ['content/posts/a.md']), ['content/']);
    expect('a folder takes in the files left out in it', leftOut(folderLast), ['content/']);
    // So is one of templates, styles or YAML routes, and one that held uncommitted work at the record.
    w('templates/base.html', '1\n'); g('add', 'templates'); g('commit', '-q', '-m', 'templates', '--', 'templates/base.html'); w('feature/page.tsx', '1\n');
    const start = record(dir);
    const from = (f) => { try { skip(dir, start, [f]); return null; } catch (e) { return e.message.split(':')[0]; } };
    w('templates/base.html', '2\n'); w('templates/new.html', '1\n'); w('feature/new.tsx', '1\n'); w('gen/out.txt', '1\n');
    expect('a folder of tracked templates, or of uncommitted work, is refused', [from('templates/'), from('feature/')], [holds('templates/', 'templates/base.html'), holds('feature/', 'feature/page.tsx')]);
    const gen = skip(dir, start, ['gen/', 'templates/base.html', 'templates/new.html', 'feature/new.tsx']);
    expect('   its files are left out one by one', compare(dir, gen), []);
    w('gen/more.txt', '1\n'); g('add', 'gen/more.txt'); g('commit', '-q', '-m', 'gen', '--', 'gen/more.txt');
    expect('renew drops a folder in which HEAD now tracks a file', leftOut(renew(dir, gen)), ['templates/base.html', 'templates/new.html', 'feature/new.tsx']);
    for (const f of ['gen/out.txt', 'templates/new.html', 'feature']) rmSync(path.join(dir, f), { recursive: true });
    g('checkout', '-q', '--', 'templates');
    rmSync(path.join(dir, 'content/postscript.md'));
    // renew: the tree as it is now, a newer HEAD included, with what was left out still left out.
    const id9 = skip(dir, renew(dir, left), ['dist/bundle.js']);
    expect('a new identity after kept edits matches, and keeps what was left out', [compare(dir, id9), leftOut(id9)], [[], ['content/posts/', 'dist/bundle.js']]);
    g('commit', '-q', '-m', 'mid-run', '--', 'src/app.js');
    expect('a commit moves HEAD', compare(dir, id9).map((l) => l.slice(0, 10)), ['HEAD moved']);
    const idFile = path.join(dir, '.git', 'tree-id.txt');
    const cli = (...a) => { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...a], { encoding: 'utf8' }); return [r.status, (r.stdout + r.stderr).trim()]; };
    writeFileSync(idFile, id9);
    cli('renew', dir, idFile);
    expect('   and the renewed file matches it, saying what is left out and which of it is code', cli('compare', dir, idFile), [0, 'same (left out: content/posts/, dist/bundle.js; code: dist/bundle.js)']);
    expect('   with the old one kept', readFileSync(path.join(dir, '.git', 'tree-id-1.txt'), 'utf8'), id9);
    w('data/db.json', '[1]\n'); w('src/app.test.js', 'x\n'); w('src/extra.js', 'x\n');
    cli('skip', dir, idFile, 'data/db.json', 'src/app.test.js');
    expect('skip is exit 2 on a path compare does not name', cli('skip', dir, idFile, 'data/other.json')[0], 2);
    w('data/db.json', '[1,2]\n');
    const idNow = readFileSync(idFile, 'utf8'); const again = compare(dir, idNow);
    expect('a difference is printed with what is left out: a test is not code, a file that counts again is not in it', [...again, leftOutNote(dir, idNow, again)].join('\n'), 'changed: data/db.json\nnew since: src/extra.js\n(left out: content/posts/, dist/bundle.js, src/app.test.js; code: dist/bundle.js)');
    cli('skip', dir, idFile, 'data/db.json');
    rmSync(path.join(dir, 'src/extra.js'));
    w('markup/checkout.html', '1\n'); w('markup/app.scss', '1\n'); w('markup/notes.txt', '1\n');
    expect('templates and styles left out are marked as code', cli('skip', dir, idFile, 'markup/checkout.html', 'markup/app.scss', 'markup/notes.txt')[1].split('; code: ')[1], 'dist/bundle.js, markup/checkout.html, markup/app.scss)');
    // Skips at the same moment: each one's file is in the identity at the end.
    const names = ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => `notes-${n}.txt`);
    for (const n of names) w(n, 'x\n');
    execFileSync('/bin/sh', ['-c', `${names.map((n) => `"$0" "$1" skip "$2" "$3" ${n} >/dev/null &`).join(' ')} wait`, process.execPath, fileURLToPath(import.meta.url), dir, idFile]);
    expect('skips at the same moment all stay', names.filter((n) => !leftOut(readFileSync(idFile, 'utf8')).includes(n)), []);
    // A second look: what is gone by then was no edit, what is still there was one.
    const looks = (before) => { let n = 0; return compareTwice(dir, () => readFileSync(idFile, 'utf8'), () => { n++; before(); }).concat(n); };
    w('src/tmp-1.js', 'x\n');
    expect('a temp file gone at the second look is no difference', looks(() => { rmSync(path.join(dir, 'src/tmp-1.js')); w('src/tmp-2.js', 'x\n'); }), [1]);
    rmSync(path.join(dir, 'src/tmp-2.js'));
    w('src/app.js', 'export const a = 101;\n');
    expect('an edit still there is', looks(() => {}), ['edited since: src/app.js', 1]);
    g('checkout', '-q', '--', 'src/app.js');
    expect('a matching tree is looked at once', looks(() => {}), [0]);
    // A change larger than one command line holds (1 MB on macOS): long paths, so few files do.
    const deep = path.join('many', ...'defg'.split('').map((c) => c.repeat(200))); const many = 1400;
    mkdirSync(path.join(dir, deep), { recursive: true });
    for (let i = 0; i < many; i++) writeFileSync(path.join(dir, deep, `${i}.js`), '1\n');
    g('add', '-A'); g('commit', '-q', '-m', 'many');
    const wide = record(dir);
    for (let i = 0; i < many; i++) writeFileSync(path.join(dir, deep, `${i}.js`), '2\n');
    expect('an edit of 1 MB of paths is compared, not an error', compare(dir, wide).length, many);
    // A submodule, with one of its own: an edit in it counts each time, its build output and new files never do.
    const inSub = (d, ...a) => execFileSync('git', ['-C', path.join(dir, d), '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', `core.hooksPath=${path.join(dir, 'no-hooks')}`, '-c', 'protocol.file.allow=always', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const madeIn = (d, f) => { inSub('.', 'init', '-q', '-b', 'main', d); for (const [n, t] of Object.entries(f)) w(`${d}/${n}`, t); inSub(d, 'add', '.'); inSub(d, 'commit', '-q', '-m', 'one'); };
    w('.git/info/exclude', 'sources/\n');
    madeIn('sources/deep', { 'd.js': '1\n' }); madeIn('sources/lib', { 'widget.js': '1\n', 'other.js': '1\n', 'yarn.lock': '1\n', '.gitignore': 'out/\n' });
    inSub('sources/lib', 'submodule', '--quiet', 'add', path.join(dir, 'sources/deep'), 'deep'); inSub('sources/lib', 'commit', '-q', '-m', 'deep');
    g('reset', '-q', '--hard');
    g('-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', path.join(dir, 'sources/lib'), 'lib');
    g('-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'update', '--init', '--recursive'); g('commit', '-q', '-m', 'lib', '--', 'lib', '.gitmodules');
    const subClean = record(dir);
    w('lib/widget.js', '2\n');
    expect('an edit in a submodule that was clean counts, by its file', compare(dir, subClean), ['edited since: lib/widget.js']);
    expect('   a folder of it is refused to skip', (() => { try { skip(dir, subClean, ['lib/']); return null; } catch (e) { return e.message.split(':')[0]; } })(), holds('lib/', 'lib/.gitignore'));
    expect('   its file is left out until it changes', [compare(dir, skip(dir, subClean, ['lib/widget.js']))], [[]]);
    const subDirty = record(dir);
    w('lib/out/b.js', 'x\n'); w('lib/new.js', 'x\n'); w('lib/yarn.lock', '2\n');
    expect('a submodule edited at the record matches, whatever is built or added in it', compare(dir, subDirty), []);
    w('lib/widget.js', '3\n'); w('lib/other.js', '2\n');
    expect('   and a further edit in it counts, in another file too', compare(dir, subDirty), ['edited since: lib/other.js', 'changed: lib/widget.js']);
    const older = `${subDirty.split('\n')[0]}\nfolder lib\n`;
    expect('   an identity of an older version, which holds it as a folder, still matches', compare(dir, older), []);
    expect('   while a folder of its own named at the record hides no edit in it', (() => { const named = record(dir, ['src']); w('src/app.js', 'export const a = 7;\n'); const got = compare(dir, named); g('checkout', '-q', '--', 'src/app.js'); return got; })(), ['edited since: src/app.js']);
    inSub('lib', 'checkout', '-q', '--', '.');
    expect('   and so does the edit undone', compare(dir, subDirty), ['changed: lib/widget.js']);
    inSub('lib', 'commit', '-q', '--allow-empty', '-m', 'two');
    expect('a commit in a submodule counts', compare(dir, subClean), ['edited since: lib']);
    const subMoved = record(dir);
    expect('   and matches once recorded', compare(dir, subMoved), []);
    w('lib/widget.js', '2\n');
    expect('   an edit in it then counts', compare(dir, subMoved), ['edited since: lib/widget.js']);
    inSub('lib', 'checkout', '-q', '--', '.'); w('lib/deep/d.js', '2\n');
    expect('   and one in a submodule of it', compare(dir, subMoved), ['edited since: lib/deep/d.js']);
    inSub('lib/deep', 'checkout', '-q', '--', '.'); chmodSync(path.join(dir, 'lib/widget.js'), 0o755);
    expect('   a file mode alone in it does not', compare(dir, subMoved), []);
    g('submodule', '--quiet', 'deinit', '-f', 'lib');
    expect('a submodule not checked out is no change of its own', record(dir), `HEAD ${g('rev-parse', 'HEAD').trim()}\n`);
    let threw = false;
    try { compare(dir, 'not an identity\n'); } catch (e) { threw = e instanceof Usage; }
    expect('an identity file without its HEAD line is a usage error', threw, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? `${failed} failed` : 'all passed');
  return failed ? 1 : 0;
}
// sync: leave out to here

function isMain() {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (isMain()) {
  const [cmd, repo, ...rest] = process.argv.slice(2);
  const usage = 'usage: node tree-id.mjs record <repo root> [<path> ...] | compare <repo root> <identity file> | skip <repo root> <identity file> <path> ... | renew <repo root> <identity file>';
  try {
    if (cmd === 'record' && repo) process.stdout.write(record(repo, rest));
    else if (cmd === 'compare' && repo && rest.length === 1) {
      if (!existsSync(rest[0])) throw new Usage(`no identity file at ${rest[0]}`);
      const read = () => readFileSync(rest[0], 'utf8');
      const diffs = compareTwice(repo, read);
      const note = leftOutNote(repo, read(), diffs);
      console.log(diffs.length ? [...diffs, note].filter(Boolean).join('\n') : `same ${note}`.trim());
      process.exitCode = diffs.length ? 1 : 0;
    } else if ((cmd === 'skip' && repo && rest.length > 1) || (cmd === 'renew' && repo && rest.length === 1)) {
      const [file, ...paths] = rest;
      if (!existsSync(file)) throw new Usage(`no identity file at ${file}`);
      const old = readFileSync(file, 'utf8');
      // Renamed into place: a compare that reads at the same moment never finds half a file.
      const put = (text) => { writeFileSync(`${file}.${process.pid}`, text); renameSync(`${file}.${process.pid}`, file); };
      let kept = '';
      if (cmd === 'renew') {
        let n = 1;
        do kept = file.replace(/(\.[^./]*)?$/, (e) => `-${n}${e}`); while (existsSync(kept) && n++);
        writeFileSync(kept, old);
      }
      if (kept) put(renew(repo, old));
      else {
        // Two skips at once each write the whole file: read it again until this one's lines are in it.
        const mine = skipLines(repo, old, paths);
        const now = () => readFileSync(file, 'utf8');
        const missing = () => { const out = leftOut(now()); return mine.some((l) => !covered(pathOf(l), out)); };
        while (mine.length) { put(leave(now(), mine)); pause(50); if (!missing()) break; }
      }
      console.log(`${kept ? `recorded again; the old one is ${kept}` : 'done'} ${leftOutNote(repo, readFileSync(file, 'utf8'))}`.trim());
    // sync: leave out from here
    } else if (cmd === '--self-test') {
      process.exitCode = selfTest();
    // sync: leave out to here
    } else throw new Usage(usage);
  } catch (e) {
    console.error(`tree-id: ${e.message}`);
    process.exitCode = 2;
  }
}
