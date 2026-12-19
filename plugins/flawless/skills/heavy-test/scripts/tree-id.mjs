#!/usr/bin/env node
// Generated from shared/scripts/tree-id.mjs by tools/sync.mjs. Edit the source, not this copy.
// The content identity of a working tree, clean or dirty: HEAD, and which uncommitted source files the app
// serves with what each one holds, so a check can tell that the code under test changed even when the branch
// and HEAD did not (someone edited a file during the run and did not commit).
//
//   node tree-id.mjs record <repo root> [<path> ...]      print the identity: HEAD, then one line per path
//   node tree-id.mjs compare <repo root> <identity file>  exit 0 when the tree still matches the identity
//   node tree-id.mjs skip <identity file> <path> ...      leave these paths out of every later compare
//   node tree-id.mjs --self-test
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
// path it holds, as git stores a link), `folder` for a folder, or `deleted`. On a clean tree it is the HEAD
// line alone.
//
// compare takes the snapshot again and diffs the two. It prints one line per difference and exits 1:
// `HEAD moved: <old> to <new>`; `changed: <path>` (a recorded path holds other bytes, or is gone, or a
// path recorded as deleted is back); `new since: <path>` (an untracked file that was not there, such as a
// new route file of a file-system router); `edited since: <path>` (a tracked file that was clean);
// `deleted since: <path>` (a tracked file that was clean and is gone). Otherwise it prints `same` and
// exits 0. The same content counts as the same, whatever the file's time, so a rebuild to the same bytes
// is no change. A file the snapshot leaves out never counts; any other tracked file a tool rewrites
// during the run does, until `skip` names it.
//
// skip is for a file compare named that a tool or the app wrote (build output, a data file the app saves
// to): it puts `skip <path>` in the identity file in place of the path's own line, and changes no other line,
// so an edit to any other file since the record still counts. Paths are from the repo root, as compare prints
// them. A new record starts with none.
//
// Read-only on the repo and on git: git rev-parse, status and hash-object. skip writes the identity file.
// Exit 2 on a usage or git error.
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, lstatSync, mkdtempSync, openSync, readFileSync, readSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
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

const topOf = (repo) => git(repo, ['rev-parse', '--show-toplevel']).trim();
const headOf = (top) => git(top, ['rev-parse', 'HEAD']).trim();

// Every path `git status` lists, with its two-letter code. With --no-renames a rename or a copy lists as a
// deletion and an addition, staged or not, so staging, unstaging or re-pairing one changes no path of the
// snapshot; an R or C in either column (none should come) still skips its old path.
function statusPaths(top) {
  const parts = git(top, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames']).split('\0');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (!e) continue;
    const code = e.slice(0, 2);
    out.push({ code, path: e.slice(3) });
    if (/[RC]/.test(code)) i++;
  }
  return out;
}

const kindOf = (f) => { try { const s = lstatSync(f); return s.isSymbolicLink() ? 'link' : s.isFile() ? 'file' : s.isDirectory() ? 'folder' : 'other'; } catch { return null; } };

// The hash of each path as it is now: a file's by git, a link's of the path it holds (never followed, so
// a link to a folder or a broken one hashes too), `folder`, `other`, or `deleted`.
function hashes(top, paths) {
  const map = new Map();
  const files = [];
  for (const p of paths) {
    const abs = path.join(top, p);
    const kind = kindOf(abs);
    if (kind === 'file') files.push(p);
    else if (kind === 'link') map.set(p, git(top, ['hash-object', '--stdin'], readlinkSync(abs)).trim());
    else map.set(p, kind || 'deleted');
  }
  // --stdin-paths reads one path per line, drops a carriage return at its end, and reads a line that starts
  // with a double quote as a C-quoted one: such a name, or one with a newline, is hashed on its own.
  const alone = (p) => /[\n\r]/.test(p) || p.startsWith('"');
  const listed = files.filter((p) => !alone(p));
  const got = listed.length ? git(top, ['hash-object', '--no-filters', '--stdin-paths'], listed.join('\n') + '\n').trim().split('\n') : [];
  listed.forEach((p, i) => map.set(p, got[i]));
  for (const p of files) if (alone(p)) map.set(p, git(top, ['hash-object', '--no-filters', '--', p]).trim());
  return new Map(paths.map((p) => [p, map.get(p)]));
}

// An untracked file that may be source: a link, or a regular file outside the app's write folders that is
// not empty and not binary. A file that starts with a UTF-16 or UTF-32 byte order mark is text, NULs and all.
function mayBeSource(rel, abs) {
  if (APP_WRITES.test(rel) && !CODE_EXT.test(rel)) return false;
  const kind = kindOf(abs);
  if (kind === 'link') return true;
  if (kind !== 'file' || lstatSync(abs).size === 0) return false;
  const buf = Buffer.alloc(8192);
  const fd = openSync(abs, 'r');
  let head;
  try { head = buf.subarray(0, readSync(fd, buf, 0, 8192, 0)); } finally { closeSync(fd); }
  const bom = (...b) => b.every((x, i) => head[i] === x);
  if (bom(0xff, 0xfe) || bom(0xfe, 0xff) || bom(0x00, 0x00, 0xfe, 0xff)) return true;
  return !head.includes(0);
}

// The paths a snapshot holds: every status path but the noise, and of the untracked ones those that may be
// source.
function snapshotPaths(top) {
  return statusPaths(top)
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

export function record(repo, named = []) {
  const top = topOf(repo);
  const extra = named.map((p) => (path.isAbsolute(p) ? path.relative(top, p) : p).replace(/^\.\//, ''));
  const paths = [...new Set([...snapshotPaths(top), ...extra])].sort();
  const map = hashes(top, paths);
  return [`HEAD ${headOf(top)}`, ...paths.map((p) => `${map.get(p)} ${encodePath(p)}`)].join('\n') + '\n';
}

export function compare(repo, identityText) {
  const top = topOf(repo);
  const lines = identityText.split('\n').filter(Boolean);
  if (!lines.length || !lines[0].startsWith('HEAD ')) throw new Usage('the identity file does not start with a HEAD line (write it with: tree-id.mjs record)');
  const was = lines[0].slice(5).trim();
  const recorded = new Map(lines.slice(1).map((l) => { const i = l.indexOf(' '); return [decodePath(l.slice(i + 1)), l.slice(0, i)]; }));
  const diffs = [];
  const now = headOf(top);
  if (now !== was) diffs.push(`HEAD moved: ${was} to ${now}`);
  const status = new Map(statusPaths(top).map(({ code, path: p }) => [p, code]));
  const added = snapshotPaths(top).filter((p) => !recorded.has(p));
  const current = hashes(top, [...new Set([...recorded.keys(), ...added])]);
  const found = [];
  for (const [p, h] of recorded) if (h !== 'skip' && current.get(p) !== h) found.push([p, `changed: ${encodePath(p)}`]);
  for (const p of added) {
    const gone = current.get(p) === 'deleted';
    const kind = status.get(p) === '??' ? 'new since' : gone ? 'deleted since' : 'edited since';
    found.push([p, `${kind}: ${encodePath(p)}`]);
  }
  found.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return [...diffs, ...found.map(([, l]) => l)];
}

// The identity text with these paths left out: each one's line becomes `skip <path>`, the rest stays.
export function skip(identityText, paths) {
  const lines = identityText.split('\n').filter(Boolean);
  if (!lines.length || !lines[0].startsWith('HEAD ')) throw new Usage('the identity file does not start with a HEAD line (write it with: tree-id.mjs record)');
  const out = new Set(paths.map((p) => decodePath(p)));
  const kept = lines.slice(1).filter((l) => !out.has(decodePath(l.slice(l.indexOf(' ') + 1))));
  return [lines[0], ...kept, ...[...out].map((p) => `skip ${encodePath(p)}`)].join('\n') + '\n';
}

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
    // A path left out: the app's own data file or a rebuilt bundle, however often it changes; nothing else is.
    w('dist/bundle.js', 'var a=4;\n');
    const left = skip(clean, ['dist/bundle.js']);
    w('dist/bundle.js', 'var a=5;\n');
    expect('a path left out no longer counts, the edits beside it still do', compare(dir, left), ['new since: app/late/page.tsx', 'edited since: src/app.js', 'deleted since: src/other.js']);
    const dirty = record(dir);
    const left2 = skip(skip(dirty, ['dist/bundle.js']), ['dist/bundle.js']);
    w('dist/bundle.js', 'var a=6;\n');
    expect('a recorded path left out, twice, no longer counts', [compare(dir, left2), left2.split('\n').filter((l) => l.includes('dist/bundle.js'))], [[], ['skip dist/bundle.js']]);
    w('src/app.js', 'export const a = 100;\n');
    expect('   and an edit to another recorded file does', compare(dir, left2), ['changed: src/app.js']);
    const idFile = path.join(dir, '.git', 'id.txt');
    writeFileSync(idFile, dirty);
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), 'skip', idFile, 'dist/bundle.js', 'src/app.js'], { stdio: 'ignore' });
    expect('   the command writes it to the identity file', compare(dir, readFileSync(idFile, 'utf8')), []);
    let threw = false;
    try { compare(dir, 'not an identity\n'); } catch (e) { threw = e instanceof Usage; }
    expect('an identity file without its HEAD line is a usage error', threw, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? `${failed} failed` : 'all passed');
  return failed ? 1 : 0;
}

function isMain() {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (isMain()) {
  const [cmd, repo, ...rest] = process.argv.slice(2);
  const usage = 'usage: node tree-id.mjs record <repo root> [<path> ...] | compare <repo root> <identity file> | skip <identity file> <path> ... | --self-test';
  try {
    if (cmd === '--self-test') process.exitCode = selfTest();
    else if (cmd === 'record' && repo) process.stdout.write(record(repo, rest));
    else if (cmd === 'compare' && repo && rest.length === 1) {
      if (!existsSync(rest[0])) throw new Usage(`no identity file at ${rest[0]}`);
      const diffs = compare(repo, readFileSync(rest[0], 'utf8'));
      console.log(diffs.length ? diffs.join('\n') : 'same');
      process.exitCode = diffs.length ? 1 : 0;
    } else if (cmd === 'skip' && repo && rest.length) {
      if (!existsSync(repo)) throw new Usage(`no identity file at ${repo}`);
      const text = skip(readFileSync(repo, 'utf8'), rest);
      // Renamed into place: a compare that reads at the same moment never finds half a file.
      writeFileSync(`${repo}.tmp`, text);
      renameSync(`${repo}.tmp`, repo);
      console.log(`left out of every later compare: ${rest.join(', ')}`);
    } else throw new Usage(usage);
  } catch (e) {
    console.error(`tree-id: ${e.message}`);
    process.exitCode = 2;
  }
}
