#!/usr/bin/env node
// One scope for "the migrations a branch adds" (references/config.md, app.migrate): setup's recipe for
// app.migrate.pending, setup's own proof of it, the heavy audit's attribution of a failing migration and
// lite-test's cases all name the same two git commands, the working tree's added files (committed, staged,
// unstaged) and its untracked ones, never the committed-only `<base> HEAD` form. And every `migrate <base sha>`
// command a run's text gives passes --head, the commit the run recorded, so a run never migrates another branch.
//
//   node tools/tests/migrate-scope.mjs --self-test
//
// It reads the sources only (the sync check proves each copy is its source without the marked blocks), then runs the two commands as
// config.md writes them on a scratch repo with a glob pathspec for the migration files: committed, staged and
// untracked migrations count; an editor's swap, backup and lock files, a file in a subfolder, a migration the
// working tree deleted, the old name of one it renumbered and a base migration the index lost do not, and a name
// with accents or spaces prints as it is. Last, the base those migrations are read against: every document that
// runs base-ref.sh says its exits 3 and 4 go on, every one that then runs base-sha.mjs says what they change, the
// base check of all three runs never moves the base, and no other fetch a run makes can empty the record
// of the user's own (FETCH_HEAD), which base-ref.sh reads. Prints ok <case> / FAIL <case>: ... per line, exit 1 on any.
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
// base-ref.sh's exit 3 or 4 (a base it could not confirm) is no stop in any document that runs it, and reaches
// base-sha.mjs in every one that runs both: its flags are named there, or hosts.md's rule or step 0's is.
const docs = (dir) => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? docs(`${dir}/${e.name}`) : e.name.endsWith('.md') ? [`${dir}/${e.name}`] : []));
const own = [...docs('shared/references'), ...docs('plugins/flawless/skills')].filter((f) => !/Generated from shared\//.test(read(f)));
const runs = own.filter((f) => /sh "[^"]*scripts\/base-ref\.sh" (?!--fetch)/.test(flat(read(f))));
check('the documents that run base-ref.sh are found', runs.length >= 9, runs.join(' '));
for (const f of runs) check(`${f} goes on after base-ref.sh's exits 3 and 4`, /\b[Ee]xits? 3\b.{0,60}\b4\b.{0,60}\b(?:go(?:es)? on|print)|Two exits are no stop.{0,120}\b3\b.{0,160}; 4\b/.test(flat(read(f))), 'no sentence says both go on');
const both = own.filter((f) => { const s = read(f); return s.includes('base-ref.sh') && s.includes('base-sha.mjs'); });
check('the documents that run both base scripts are found', both.length >= 9, both.join(' '));
const FLAGS = /\b3\b.{0,160}`--stale`.{0,160}`--guess`/;
for (const f of both) check(`${f} passes base-ref.sh's exits 3 and 4 to base-sha.mjs`, FLAGS.test(flat(read(f))) || (f.includes('/heavy-test/') && /hosts\.md, The base sha/.test(flat(read(f)))) || (/lite-test\/references\/retest/.test(f) && /as item 4 reads/.test(flat(read(f)))), 'it names neither the two flags nor the rule in hosts.md or step 0');
// A failed plain fetch empties FETCH_HEAD, and with it the record of the fetch the user made to settle the base.
// So the fetches that come before the base is read go through base-ref.sh --fetch, which a git before 2.29 can run too.
for (const f of own) for (const m of flat(read(f)).matchAll(/`git fetch -q [^`]*`|`[^`]*--no-write-fetch-head[^`]*`/g)) check(`${f}: ${m[0]} goes through base-ref.sh --fetch`, false, 'a failed plain fetch loses the record, and an old git refuses the option');
// The audit fetches the branch alone, after the base was read: --fetch records what came in, so a later offline base
// is never certain and wrong.
check('the audit fetches the branch through base-ref.sh --fetch', flat(read('shared/references/phase-3-audit.md')).includes(`scripts/base-ref.sh" --fetch <remote> 'refs/heads/<branch>'\``), 'its fetch is gone or written another way');
for (const f of ['onboarding/SKILL.md', 'test/SKILL.md']) check(`${f} fetches through base-ref.sh --fetch`, read(`plugins/flawless/skills/${f}`).includes('scripts/base-ref.sh" --fetch <remote>'), 'its fetch is gone or written another way');
for (const k of ['heavy', 'lite']) {
  const s = flat(read(`plugins/flawless/skills/${k}-test/references/retest.md`));
  check(`${k} retest fetches through base-ref.sh --fetch`, s.includes('scripts/base-ref.sh" --fetch <remote>`'), 'its fetch is gone or written another way');
  check(`${k} retest: the base is read again after a fetch the user made`, /fetch[^.]{0,120}`base-ref\.sh`[^.]{0,30}(?:again|once more)|`base-ref\.sh` and `base-sha\.mjs` again/.test(s), 'a resumed round keeps an uncertain base');
}
for (const f of ['plugins/flawless/skills/lite-test/SKILL.md', 'plugins/flawless/skills/test/SKILL.md', 'shared/references/hosts.md']) {
  const s = flat(read(f));
  check(`${f}: the base is the one the user names, else the PR's, else the config's`, /names \(`base <x>`.{0,40}\), else the PR's base(?: branch)?, else .{0,30}git\.base/.test(s) && /`--named` before `<remote>`/.test(s), 'the order is gone, or a named base can be stood in for');
  check(`${f}: a nearer branch is named and never becomes the base`, /nearer-base\.mjs" <remote> .{0,400}The base never moves for it/.test(s) && !/base becomes|never counts as hit/.test(s), 'the base check moves the base again, or is gone');
}
check("setup asks with the scope and writes it above pending", /committed or not, since a run tests the working tree as it is/.test(setup.join('\n')) && /comment above `pending`/.test(gen), 'question 8 or step 4 lost the scope line');

// Setup's proof is a dry run on whatever is checked out; every other text is a run's.
const texts = readdirSync(path.join(root, 'plugins/flawless/skills'), { recursive: true }).filter((f) => f.endsWith('.md') && !/(?:^|\/)config\.md$/.test(f));
const calls = texts.flatMap((f) => [...flat(read(path.join('plugins/flawless/skills', f))).matchAll(/`([^`]*\bmigrate <base sha>[^`]*)`/g)].map((m) => ({ f, c: m[1] }))).filter((x) => !x.c.includes('--dry-run'));
const bareCalls = calls.filter((x) => !/migrate <base sha> --head </.test(x.c));
check("every migrate command of a run passes the run's commit", ['heavy-test/references/step-0.md', 'heavy-test/references/retest.md', 'lite-test/SKILL.md', 'lite-test/references/stack.md'].every((f) => calls.some((x) => x.f === f)) && !bareCalls.length, bareCalls.length ? bareCalls.map((x) => `${x.f}: ${x.c}`).join('; ') : `a text that gave the command gives none now: ${[...new Set(calls.map((x) => x.f))].join(', ')}`);
// Lite's re-test has no command of its own: it reads stack.md's, after a fast-forward may have moved HEAD.
check("lite's re-test migrates the head under test", /`<sha>` is the sha under test: step 0 item 3's, in a re-test `<head sha>`/.test(flat(read('plugins/flawless/skills/lite-test/references/stack.md'))), 'stack.md (Migrations) no longer says which sha a re-test passes');
// What the database holds is in doubt: both texts that read migrate's lines take the line and its later note as one
// case, never the branch's. The words are the loader's own.
const loaderText = read('shared/scripts/qa-config.mjs');
for (const f of ['heavy-test/references/step-0.md', 'lite-test/references/stack.md']) {
  const s = flat(read(path.join('plugins/flawless/skills', f))), i = s.indexOf('`UNKNOWN what the database holds`'), part = s.slice(i, i + 700);
  check(`${f}: a migration whose file changed under apply is never the branch's`, i >= 0 && loaderText.includes('`UNKNOWN what the database holds of ') && loaderText.includes('while its file was written again') && loaderText.includes('from another text than its file holds now') && loaderText.includes("so the database may hold another text than the branch's") && /, or a `note:` \(exit 0 too\) that the database may hold another text than the branch's, is never the branch's\./.test(part) && /are ⬜ with the line/.test(part) && /the same, it counts as applied; run the `--settle` command the line gives for it \(the (?:final message's )?On your behalf (?:line )?names it\), then `migrate` again\./.test(part) && loaderText.includes('--settle ${sh(n)}'), 'the line or its note lost its reading');
}
// A migration file edited during a run: the database keeps the text it applied, so both runs migrate again first.
check('lite-test/references/stack.md: an edit to a migration during the run migrates again before a case runs on it', /- An edit to a migration file the branch adds is taken in as below, and before any case runs on it, `migrate` runs again \(Migrations\): its line decides the cases that need it\./.test(flat(read('plugins/flawless/skills/lite-test/references/stack.md'))), 'Edits during the run no longer runs migrate for an edited migration');
check('heavy-test/references/local-qa.md: kept edits to a migration migrate again first', /When the new commits or a file still named change a migration the branch adds, `migrate` runs again first \(`references\/step-0\.md`\), and its line decides the items that need it\./.test(flat(read('plugins/flawless/skills/heavy-test/references/local-qa.md'))), 'a HOLD answered with edits kept no longer runs migrate for an edited migration');
check('heavy-test/SKILL.md: an edit during step 1 meets migrate before the step 2 lead', /and `migrate` once more whenever step 0 ran it \(an edit to a migration since then shows only there\), not only after an environment failure\./.test(flat(read('plugins/flawless/skills/heavy-test/SKILL.md'))), 'heavy migrates again before the step 2 lead only after an environment failure');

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
