#!/usr/bin/env node
// Generated from shared/scripts/tree-id.mjs by tools/sync.mjs. Edit the source, not this copy.
// The content identity of a working tree, clean or dirty: HEAD, and which uncommitted source files the app
// serves with what each one holds, so a check can tell that the code under test changed even when the branch
// and HEAD did not (someone edited a file during the run and did not commit).
//
//   node tree-id.mjs record <repo root> [<path> ...]            print the identity: HEAD, then one line per path
//   node tree-id.mjs compare <repo root> <identity file>        exit 0 when the tree still matches the identity
//   node tree-id.mjs skip <repo root> <identity file> <path> ... leave these paths out of every later compare
//   node tree-id.mjs renew <repo root> <identity file>          the tree as it is now is the code under test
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
    } else throw new Usage(usage);
  } catch (e) {
    console.error(`tree-id: ${e.message}`);
    process.exitCode = 2;
  }
}
