#!/usr/bin/env node
// One scope for "the migrations a branch adds" (references/config.md, app.migrate): setup's recipe for
// app.migrate.pending, setup's own proof of it, the heavy audit's attribution of a failing migration and
// lite-test's cases all name the same two git commands, the working tree's added files (committed, staged,
// unstaged) and its untracked ones, never the committed-only `<base> HEAD` form.
//
//   node tools/tests/migrate-scope.mjs --self-test
//
// It reads the sources only (the sync check proves the copies equal them), then runs the two commands as
// config.md writes them on a scratch repo with a glob pathspec for the migration files: committed, staged and
// untracked migrations count; an editor's swap, backup and lock files, a file in a subfolder, a migration the
// working tree deleted, the old name of one it renumbered and a base migration the index lost do not, and a name
// with accents or spaces prints as it is. Last, the base those migrations are read against: every document that
// runs base-ref.sh and base-sha.mjs says what base-ref.sh's exits 3 and 4 change, and the base check of lite-test
// and test fetches the branch it names. Prints ok <case> / FAIL <case>: ... per line, exit 1 on any.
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
const commands = (text) => [...flat(text).matchAll(/`(git (?:-c core\.quotePath=false )?(?:diff|ls-files) [^`]+)`/g)].map((m) => m[1].replace(/"(?:\$QA_BASE|<sha>):\$f"/g, '"BASE:$f"').replace(/"\$QA_BASE"|<base sha>|<sha>/g, 'BASE'));
const DIFF = "git -c core.quotePath=false diff --no-renames --name-only --diff-filter=A BASE -- '<the migration files>'";
const UNTRACKED = "git -c core.quotePath=false ls-files --others --exclude-standard -- '<the migration files>' | while IFS= read -r f; do git cat-file -e \"BASE:$f\" 2>/dev/null || echo \"$f\"; done";
const bare = (c) => c.replace(/ -- '<the migration files>'.*$/, '').replace('-c core.quotePath=false ', '');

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
  const cmds = p.plain ? [DIFF, UNTRACKED].filter((c) => flat(p.text).replace(/"\$QA_BASE:\$f"/g, '"BASE:$f"').replace(/"\$QA_BASE"/g, 'BASE').includes(c)) : commands(p.text);
  const want = p.full ? [DIFF, UNTRACKED] : [bare(DIFF), bare(UNTRACKED)];
  const missing = want.filter((c) => !cmds.includes(c));
  const committedOnly = /--diff-filter=A\s+("\$QA_BASE"|<base sha>|<sha>)\s+HEAD/.test(p.text);
  if (!p.full) check(`${p.name} leaves out a file the base holds`, /never a file the base holds/.test(flat(p.text)), 'the clause is gone');
  check(`${p.name} names the working tree's two commands`, p.text && !missing.length && !committedOnly,
    !p.text ? 'the text was not found: update this check to the new wording' : committedOnly ? 'it still names the committed-only <base> HEAD form' : `missing ${missing.join(' and ')}; found ${cmds.join(' | ') || 'none'}`);
}
// base-ref.sh's exit 3 or 4 (a base it could not confirm) reaches base-sha.mjs in every document that runs both.
const docs = (dir) => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? docs(`${dir}/${e.name}`) : e.name.endsWith('.md') ? [`${dir}/${e.name}`] : []));
const both = [...docs('shared/references'), ...docs('plugins/flawless/skills')].filter((f) => { const s = read(f); return !/Generated from shared\//.test(s) && s.includes('base-ref.sh') && s.includes('base-sha.mjs'); });
check('the documents that run both base scripts are found', both.length >= 9, both.join(' '));
const tied = (s, n, flag) => new RegExp(`\\b${n}\\b.{0,160}\`${flag}\`|\`${flag}\`.{0,60}exited ${n}\\b`).test(s);
for (const f of both) {
  const s = flat(read(f));
  // A re-test reads step 0's own rule: it names where that is.
  const by = /retest\.md$/.test(f) ? /`base-sha\.mjs`[^.]*(?:hosts\.md, The base sha|as item 4 reads)/.test(s) : tied(s, 3, '--stale') && tied(s, 4, '--guess');
  check(`${f} passes base-ref.sh's exit 3 and 4 to base-sha.mjs`, by, 'no sentence ties exit 3 to --stale and exit 4 to --guess');
}
for (const f of ['plugins/flawless/skills/lite-test/SKILL.md', 'plugins/flawless/skills/test/SKILL.md']) {
  const s = flat(read(f)), i = s.indexOf('**The base check**'), part = s.slice(i, s.indexOf('git rev-list --count <its sha>', i));
  check(`${f}: the base check fetches <x> before it reads its base`, i >= 0 && /base-ref\.sh" <remote> '<x>'.*base-sha\.mjs" '<the ref it printed>'.*--stale/.test(part), 'the base check reads a branch nothing fetched');
}
check("setup asks with the scope and writes it above pending", /committed or not, since a run tests the working tree as it is/.test(setup.join('\n')) && /comment above `pending`/.test(gen), 'question 8 or step 4 lost the scope line');

// The definition at work, with a pattern as config.md describes it.
const tmp = mkdtempSync(path.join(os.tmpdir(), 'migrate-scope-'));
try {
  const g = (...a) => spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=selftest', '-c', 'user.email=selftest@example.test', ...a], { cwd: tmp, encoding: 'utf8' });
  const put = (f, t = 'x\n') => { mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); writeFileSync(path.join(tmp, f), t); };
  g('init', '-q');
  put('db/migrate/001_base.rb');
  put('db/migrate/002_gone.rb');
  put('db/migrate/000_unindexed.rb');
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
  put('db/migrate/009_preço médio.rb'); // printed as it is, never in git's quotes
  renameSync(path.join(tmp, 'db/migrate/004_renumbered.rb'), path.join(tmp, 'db/migrate/007_renumbered.rb'));
  rmSync(path.join(tmp, 'db/migrate/002_gone.rb'));
  put('db/migrate/010_ação.rb');
  g('add', 'db/migrate/010_ação.rb');
  g('rm', '-q', '--cached', 'db/migrate/000_unindexed.rb'); // the base's, out of the index and still on disk
  for (const junk of ['.006_untracked.rb.swp', '006_untracked.rb~', '006_untracked.rb.orig', '.#006_untracked.rb', 'notes.txt', '9sub/helper.rb']) put(`db/migrate/${junk}`);
  put('.gitignore', 'db/migrate/*.ignored.rb\n');
  put('db/migrate/008_local.ignored.rb');
  const files = ':(glob)db/migrate/[0-9]*.rb';
  const run = (c) => spawnSync('sh', ['-c', c.replaceAll('BASE', base).replace("'<the migration files>'", `'${files}'`)], { cwd: tmp, encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean);
  const got = [...run(DIFF), ...run(UNTRACKED)].map((f) => path.basename(f)).sort();
  const want = ['003_committed.rb', '005_staged.rb', '006_untracked.rb', '007_renumbered.rb', '009_preço médio.rb', '010_ação.rb'];
  check('the two commands list the committed, staged and untracked migrations, and nothing else', JSON.stringify(got) === JSON.stringify(want), `got ${got.join(' ')}; want ${want.join(' ')}`);
  check('each migration comes once', new Set(got).size === got.length, `got ${got.join(' ')}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(good ? 'SELFTEST: ok' : 'SELFTEST: FAILED');
process.exit(good ? 0 : 1);
