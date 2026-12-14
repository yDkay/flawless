#!/usr/bin/env node
// Generated from shared/scripts/tree-id.mjs by tools/sync.mjs. Edit the source, not this copy.
// The content identity of a dirty working tree: which uncommitted source files the app serves, and what
// each one holds, so a check can tell that the code under test changed even when the branch and HEAD did
// not (someone kept editing an uncommitted file during the run).
//
//   node tree-id.mjs record <repo root> [<path> ...]      print the identity: HEAD, then one line per path
//   node tree-id.mjs compare <repo root> <identity file>  exit 0 when the tree still matches the identity
//   node tree-id.mjs --self-test
//
// record takes the dirty source files the run counted (repo-relative paths). With none named, it takes
// every path `git status` lists except lockfiles, *.log files and empty untracked files. Its output is
// `HEAD <sha>`, then `<hash> <path>` per path, sorted: the hash git would give the file as it is now
// (`git hash-object --no-filters`, which writes nothing), or `deleted`.
//
// compare re-reads HEAD and each recorded path, and also counts a tracked file that differs from HEAD now
// and was not recorded (an edit made since; lockfiles and *.log aside). A new untracked file alone is not
// counted: the app may write one, and new source the app serves is reached through an edit to a file
// already counted. It prints one line per difference (`HEAD moved: <old> to <new>`, `changed: <path>`,
// `edited since: <path>`) and exits 1, or prints `same` and exits 0. The same content counts as the same,
// whatever the file's time.
//
// Read-only: git rev-parse, status, diff --name-only and hash-object, never a write to the repo or to git.
// Exit 2 on a usage or git error.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Gemfile\.lock|poetry\.lock|Pipfile\.lock|uv\.lock|Cargo\.lock|composer\.lock|go\.sum|mix\.lock|pubspec\.lock|Podfile\.lock|packages\.lock\.json)$/;
const noise = (p) => LOCKFILE.test(p) || /\.log$/i.test(p);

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

// Every path `git status` lists, with its two-letter code. A rename lists the new path only.
function statusPaths(top) {
  const parts = git(top, ['status', '--porcelain=v1', '-z', '--untracked-files=all']).split('\0');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (!e) continue;
    const code = e.slice(0, 2);
    out.push({ code, path: e.slice(3) });
    if (code[0] === 'R' || code[0] === 'C') i++;
  }
  return out;
}

const isFile = (f) => { try { const s = lstatSync(f); return s.isFile() || s.isSymbolicLink(); } catch { return false; } };

// The hash of each path as it is now, or 'deleted'.
function hashes(top, paths) {
  const present = paths.filter((p) => isFile(path.join(top, p)));
  const got = present.length ? git(top, ['hash-object', '--no-filters', '--stdin-paths'], present.join('\n') + '\n').trim().split('\n') : [];
  const map = new Map(paths.map((p) => [p, 'deleted']));
  present.forEach((p, i) => map.set(p, got[i]));
  return map;
}

export function record(repo, named = []) {
  const top = topOf(repo);
  let paths = named.map((p) => (path.isAbsolute(p) ? path.relative(top, p) : p).replace(/^\.\//, ''));
  if (!paths.length) {
    paths = statusPaths(top)
      .filter(({ code, path: p }) => !noise(p) && !(code === '??' && isFile(path.join(top, p)) && lstatSync(path.join(top, p)).size === 0))
      .map(({ path: p }) => p);
  }
  paths = [...new Set(paths)].sort();
  const map = hashes(top, paths);
  return [`HEAD ${headOf(top)}`, ...paths.map((p) => `${map.get(p)} ${p}`)].join('\n') + '\n';
}

export function compare(repo, identityText) {
  const top = topOf(repo);
  const lines = identityText.split('\n').filter(Boolean);
  if (!lines.length || !lines[0].startsWith('HEAD ')) throw new Usage('the identity file does not start with a HEAD line (write it with: tree-id.mjs record)');
  const was = lines[0].slice(5).trim();
  const recorded = new Map(lines.slice(1).map((l) => { const i = l.indexOf(' '); return [l.slice(i + 1), l.slice(0, i)]; }));
  const diffs = [];
  const now = headOf(top);
  if (now !== was) diffs.push(`HEAD moved: ${was} to ${now}`);
  const current = hashes(top, [...recorded.keys()]);
  for (const [p, h] of recorded) if (current.get(p) !== h) diffs.push(`changed: ${p}`);
  const edited = git(top, ['diff', '--name-only', '-z', 'HEAD']).split('\0').filter(Boolean);
  for (const p of [...new Set(edited)].sort()) if (!recorded.has(p) && !noise(p)) diffs.push(`edited since: ${p}`);
  return diffs;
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
    const id = record(dir);
    const listed = id.trim().split('\n').slice(1).map((l) => l.slice(l.indexOf(' ') + 1));
    expect('record lists the source files only', listed, ['src/app.js', 'src/gone.js', 'src/new file é.js', 'src/other.js']);
    expect('a deleted file is recorded as deleted', id.includes('deleted src/gone.js'), true);
    expect('an untouched tree matches', compare(dir, id), []);
    w('server.log', 'more lines\n'); w('package-lock.json', '{"again":true}\n'); w('src/written-by-app.json', '{}\n');
    expect('a log, a lockfile and a new untracked file do not count', compare(dir, id), []);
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
    w('README.md', 'edited\n'); g('add', 'README.md'); g('commit', '-q', '-m', 'readme', '--', 'README.md');
    expect('a commit moves HEAD and counts', compare(dir, id).filter((l) => l.startsWith('HEAD moved')).length, 1);
    w('src/untouched.js', 'export const e = 5;\n'); g('add', 'src/untouched.js'); g('commit', '-q', '-m', 'add', '--', 'src/untouched.js');
    const id3 = record(dir);
    w('src/untouched.js', 'export const e = 6;\n');
    expect('an edit to a file that was clean counts', compare(dir, id3), ['edited since: src/untouched.js']);
    expect('record with named paths lists only those', record(dir, ['src/app.js']).trim().split('\n').length, 2);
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
  const usage = 'usage: node tree-id.mjs record <repo root> [<path> ...] | compare <repo root> <identity file> | --self-test';
  try {
    if (cmd === '--self-test') process.exitCode = selfTest();
    else if (cmd === 'record' && repo) process.stdout.write(record(repo, rest));
    else if (cmd === 'compare' && repo && rest.length === 1) {
      if (!existsSync(rest[0])) throw new Usage(`no identity file at ${rest[0]}`);
      const diffs = compare(repo, readFileSync(rest[0], 'utf8'));
      console.log(diffs.length ? diffs.join('\n') : 'same');
      process.exitCode = diffs.length ? 1 : 0;
    } else throw new Usage(usage);
  } catch (e) {
    console.error(`tree-id: ${e.message}`);
    process.exitCode = 2;
  }
}
