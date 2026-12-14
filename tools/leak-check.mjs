#!/usr/bin/env node
// Refuse any text that names a private company, person, ticket, host, route or key.
// The word list is NOT in this repo (a list of the names it protects would itself leak them).
// It is read from $QA_LEAK_WORDS, else ~/qa/.leak-words. Without it the check fails closed.
//
// Word list format: one JavaScript regex per line, case-insensitive unless the line starts with "cs:".
// After a TAB, an optional comma-separated list of path globs where that match is allowed.
// Lines starting with # and blank lines are ignored.
//
//   node tools/leak-check.mjs --staged         the files staged for the next commit (pre-commit hook)
//   node tools/leak-check.mjs --message <file> a commit message (commit-msg hook)
//   node tools/leak-check.mjs --all            every tracked file as it is now
//   node tools/leak-check.mjs --history        every file version, commit message and author in the history
//   node tools/leak-check.mjs --dir <path>     every file under a folder, tracked or not (for work in progress)
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import path from 'node:path';

const listPath = process.env.QA_LEAK_WORDS || path.join(homedir(), 'qa', '.leak-words');
if (!existsSync(listPath)) {
  console.error(`leak check: word list not found at ${listPath}. Refusing to pass without it.`);
  process.exit(2);
}

function globToRe(glob) {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
  return new RegExp(`^${esc}$`);
}

const rules = [];
for (const raw of readFileSync(listPath, 'utf8').split('\n')) {
  if (!raw.trim() || raw.trimStart().startsWith('#')) continue;
  const [pat, allow] = raw.split('\t');
  const cs = pat.startsWith('cs:');
  const src = cs ? pat.slice(3) : pat;
  rules.push({ re: new RegExp(src, cs ? 'g' : 'gi'), allow: (allow || '').split(',').filter(Boolean).map(globToRe), label: src });
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 30 });
const hits = [];

function scan(where, filePath, text) {
  if (text.includes('\u0000')) return; // binary
  const lines = text.split('\n');
  for (const r of rules) {
    if (filePath && r.allow.some((g) => g.test(filePath))) continue;
    for (let i = 0; i < lines.length; i++) {
      r.re.lastIndex = 0;
      const m = r.re.exec(lines[i]);
      if (m) hits.push(`${where}:${i + 1}: "${m[0]}" (rule ${r.label})`);
    }
  }
}

const mode = process.argv[2] || '--staged';
if (mode === '--staged') {
  const files = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean);
  for (const f of files) scan(f, f, git('show', `:${f}`));
  scan('(staged file names)', null, files.join('\n'));
} else if (mode === '--message') {
  const f = process.argv[3];
  const text = readFileSync(f, 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n');
  scan('(commit message)', null, text);
} else if (mode === '--all') {
  const files = git('ls-files', '-z').split('\0').filter(Boolean);
  for (const f of files) if (existsSync(f)) scan(f, f, readFileSync(f, 'utf8'));
  scan('(file names)', null, files.join('\n'));
} else if (mode === '--dir') {
  const base = path.resolve(process.argv[3] || '.');
  const walk = (d) => readdirSync(d).flatMap((e) => {
    if (e === '.git' || e === 'node_modules') return [];
    const full = path.join(d, e);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
  for (const f of walk(base)) {
    const rel = path.relative(process.cwd(), f);
    scan(rel, rel, readFileSync(f, 'utf8'));
    scan('(file name)', null, rel);
  }
} else if (mode === '--history') {
  const seen = new Set();
  const objects = git('rev-list', '--all', '--objects').split('\n').filter(Boolean);
  for (const line of objects) {
    const sp = line.indexOf(' ');
    if (sp < 0) continue;
    const sha = line.slice(0, sp);
    const name = line.slice(sp + 1);
    if (seen.has(sha)) continue;
    seen.add(sha);
    if (git('cat-file', '-t', sha).trim() !== 'blob') continue;
    scan(`${name}@${sha.slice(0, 8)}`, name, git('cat-file', '-p', sha));
    scan('(path in history)', null, name);
  }
  scan('(commit messages)', null, git('log', '--all', '--format=%B'));
  // Author and committer identities: allow-list them with the pseudo-path "(authors)" in the word list.
  scan('(authors)', '(authors)', git('log', '--all', '--format=%an <%ae>%n%cn <%ce>'));
} else {
  console.error(`unknown mode ${mode}`);
  process.exit(2);
}

if (hits.length) {
  console.error(`leak check FAILED (${hits.length}):\n  ` + hits.slice(0, 200).join('\n  '));
  process.exit(1);
}
console.log(`leak check passed (${mode})`);
