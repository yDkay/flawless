#!/usr/bin/env node
// One scope for "the migrations a branch adds" (references/config.md, app.migrate): setup's recipe for
// app.migrate.pending, setup's own proof of it, the heavy audit's attribution of a failing migration and
// lite-test's cases all name the same two git commands, the working tree's added files (committed, staged,
// unstaged) and its untracked ones, never the committed-only `<base> HEAD` form. And every `migrate <base sha>`
// command a run's text gives passes --head, the commit the run recorded, so a run never migrates another branch.
//
//   node tools/tests/migrate-scope.mjs --self-test
//
// It reads the sources only (the sync check proves the copies equal them), then runs the two commands as
// config.md writes them on a scratch repo with a glob pathspec for the migration files: committed, staged and
// untracked migrations count; an editor's swap, backup and lock files, a file in a subfolder, a migration the
// working tree deleted and the old name of one it renumbered do not. Prints ok <case> / FAIL <case>: ... per line, exit 1 on any.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (process.argv[2] !== '--self-test') {
  console.error('usage: node tools/tests/migrate-scope.mjs --self-test');
  process.exit(2);
}

let good = true;
const check = (name, ok, why) => { if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${why}`); } };
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const flat = (s) => s.replace(/\s+/g, ' ');
// The git commands in backticks of a text, with the base written one way.
const commands = (text) => [...flat(text).matchAll(/`(git (?:diff|ls-files) [^`]+)`/g)].map((m) => m[1].replace(/"\$QA_BASE"|<base sha>|<sha>/g, 'BASE'));
const DIFF = "git diff --no-renames --name-only --diff-filter=A BASE -- '<the migration files>'";
const UNTRACKED = "git ls-files --others --exclude-standard -- '<the migration files>'";
const bare = (c) => c.replace(/ -- '<the migration files>'$/, '');

const SETUP = 'plugins/flawless/skills/setup/SKILL.md';
const setup = read(SETUP).split('\n');
const gen = setup.find((l) => /`app\.migrate` only on its yes/.test(l)) || '';
const proof = setup.find((l) => /^\d+\.\s+With `app\.migrate`/.test(l)) || '';
const migrateComment = (() => {
  const s = read('shared/references/config.md');
  const i = s.indexOf('    migrate: null,');
  return i < 0 ? '' : s.slice(i, s.indexOf('\n  },', i)).replace(/^\s*\/\/ ?/gm, '').replace(/^ {4}migrate: null, +\/\/ ?/, '');
})();
const paragraph = (file, start) => {
  const s = read(file);
  const i = s.indexOf(start);
  return i < 0 ? '' : s.slice(i, s.indexOf('\n\n', i));
};
const places = [
  { name: "setup's recipe for pending", text: gen, full: true },
  { name: "setup's proof of pending", text: proof, full: true },
  { name: "config.md's app.migrate", text: migrateComment, full: true, plain: true },
  { name: "the heavy audit's migration that throws", text: paragraph('shared/references/phase-3-audit.md', '**A migration that throws.**') },
  { name: "lite-test's migrations and seeds", text: paragraph('plugins/flawless/skills/lite-test/SKILL.md', '**Migrations and seeds.**') },
];
for (const p of places) {
  // config.md writes the commands in a code comment, without backticks.
  const cmds = p.plain ? [DIFF, UNTRACKED].filter((c) => flat(p.text).replace(/"\$QA_BASE"/g, 'BASE').includes(c)) : commands(p.text);
  const want = p.full ? [DIFF, UNTRACKED] : [bare(DIFF), bare(UNTRACKED)];
  const missing = want.filter((c) => !cmds.includes(c));
  const committedOnly = /--diff-filter=A\s+("\$QA_BASE"|<base sha>|<sha>)\s+HEAD/.test(p.text);
  check(`${p.name} names the working tree's two commands`, p.text && !missing.length && !committedOnly,
    !p.text ? 'the text was not found: update this check to the new wording' : committedOnly ? 'it still names the committed-only <base> HEAD form' : `missing ${missing.join(' and ')}; found ${cmds.join(' | ') || 'none'}`);
}
check("setup asks with the scope and writes it above pending", /committed or not, since a run tests the working tree as it is/.test(setup.join('\n')) && /comment above `pending`/.test(gen), 'question 8 or step 4 lost the scope line');

// Setup's proof is a dry run on whatever is checked out; every other text is a run's.
const texts = readdirSync(path.join(root, 'plugins/flawless/skills'), { recursive: true }).filter((f) => f.endsWith('.md') && !/(?:^|\/)config\.md$/.test(f));
const calls = texts.flatMap((f) => [...flat(read(path.join('plugins/flawless/skills', f))).matchAll(/`([^`]*\bmigrate <base sha>[^`]*)`/g)].map((m) => ({ f, c: m[1] }))).filter((x) => !x.c.includes('--dry-run'));
const bareCalls = calls.filter((x) => !/migrate <base sha> --head </.test(x.c));
check("every migrate command of a run passes the run's commit", ['heavy-test/references/step-0.md', 'heavy-test/references/retest.md', 'lite-test/SKILL.md', 'lite-test/references/stack.md'].every((f) => calls.some((x) => x.f === f)) && !bareCalls.length, bareCalls.length ? bareCalls.map((x) => `${x.f}: ${x.c}`).join('; ') : `a text that gave the command gives none now: ${[...new Set(calls.map((x) => x.f))].join(', ')}`);
// Lite's re-test has no command of its own: it reads stack.md's, after a fast-forward may have moved HEAD.
check("lite's re-test migrates the head under test", /`<sha>` is the sha under test: step 0 item 3's, in a re-test `<head sha>`/.test(flat(read('plugins/flawless/skills/lite-test/references/stack.md'))), 'stack.md (Migrations) no longer says which sha a re-test passes');

// The definition at work, with a pattern as config.md describes it.
const tmp = mkdtempSync(path.join(os.tmpdir(), 'migrate-scope-'));
try {
  const g = (...a) => spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=selftest', '-c', 'user.email=selftest@example.test', ...a], { cwd: tmp, encoding: 'utf8' });
  const put = (f, t = 'x\n') => { mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); writeFileSync(path.join(tmp, f), t); };
  g('init', '-q');
  put('db/migrate/001_base.rb');
  put('db/migrate/002_gone.rb');
  g('add', '-A');
  g('commit', '-q', '-m', 'base');
  const base = g('rev-parse', 'HEAD').stdout.trim();
  put('db/migrate/003_committed.rb');
  put('db/migrate/004_renumbered.rb');
  g('add', '-A');
  g('commit', '-q', '-m', 'branch');
  put('db/migrate/005_staged.rb');
  g('add', 'db/migrate/005_staged.rb');
  put('db/migrate/006_untracked.rb');
  renameSync(path.join(tmp, 'db/migrate/004_renumbered.rb'), path.join(tmp, 'db/migrate/007_renumbered.rb'));
  rmSync(path.join(tmp, 'db/migrate/002_gone.rb'));
  for (const junk of ['.006_untracked.rb.swp', '006_untracked.rb~', '006_untracked.rb.orig', '.#006_untracked.rb', 'notes.txt', '9sub/helper.rb']) put(`db/migrate/${junk}`);
  put('.gitignore', 'db/migrate/*.ignored.rb\n');
  put('db/migrate/008_local.ignored.rb');
  const files = ':(glob)db/migrate/[0-9]*.rb';
  const run = (c) => spawnSync('sh', ['-c', c.replace('BASE', `'${base}'`).replace("'<the migration files>'", `'${files}'`)], { cwd: tmp, encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean);
  const got = [...run(DIFF), ...run(UNTRACKED)].map((f) => path.basename(f)).sort();
  const want = ['003_committed.rb', '005_staged.rb', '006_untracked.rb', '007_renumbered.rb'];
  check('the two commands list the committed, staged and untracked migrations, and nothing else', JSON.stringify(got) === JSON.stringify(want), `got ${got.join(' ')}; want ${want.join(' ')}`);
  check('each migration comes once', new Set(got).size === got.length, `got ${got.join(' ')}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(good ? 'SELFTEST: ok' : 'SELFTEST: FAILED');
process.exit(good ? 0 : 1);
