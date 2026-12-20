#!/usr/bin/env node
// The git commands a re-test runs or hands to the user, taken from the two retest.md files as they are written and run
// on scratch repos, with every placeholder filled: the fetches, the run's own and the one a pause hands over, bring the
// branch under test into refs/remotes/<remote>/<branch> in a clone whose own refspec does not cover it.
//
//   node tools/tests/retest-git.mjs --self-test      prints ok / FAIL per case, exit 1 on any FAIL
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (process.argv[2] !== '--self-test') { console.error('usage: node tools/tests/retest-git.mjs --self-test'); process.exit(2); }
const tmp = mkdtempSync(path.join(os.tmpdir(), 'retest-git-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const env = { ...process.env, HOME: tmp, LC_ALL: 'C', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'qa', GIT_AUTHOR_EMAIL: 'qa@example.test', GIT_COMMITTER_NAME: 'qa', GIT_COMMITTER_EMAIL: 'qa@example.test' };
let good = true, n = 0;
const check = (name, ok, why = '') => { if (!ok) good = false; console.log(ok ? `ok ${name}` : `FAIL ${name}: ${why}`); };
const g = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const put = (d, f, t) => { mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); writeFileSync(path.join(d, f), t); };
const FETCH = ['fetch', '-q', 'origin', '+refs/heads/feature:refs/remotes/origin/feature'];
// feature at A in the clone, and at B on the remote, which no fetch brought yet. B changes app.js and adds `adds`.
function repo({ clone = [], adds = 'local.json' } = {}) {
  const d = path.join(tmp, String(++n)), up = path.join(d, 'up'), cl = path.join(d, 'cl');
  mkdirSync(up, { recursive: true }); g(up, 'init', '-q', '-b', 'main'); put(up, '.gitignore', 'local.json\nvendor\n'); put(up, 'app.js', '1\n'); g(up, 'add', '-A'); g(up, 'commit', '-qm', 'base');
  g(up, 'checkout', '-q', '-b', 'feature'); g(up, 'commit', '-q', '--allow-empty', '-m', 'A'); g(up, 'checkout', '-q', 'main');
  g(d, 'clone', '-q', ...clone, `file://${up}`, cl); g(cl, ...FETCH); g(cl, 'checkout', '-q', '--no-track', '-b', 'feature', 'refs/remotes/origin/feature');
  g(up, 'checkout', '-q', 'feature'); put(up, 'app.js', '2\n'); put(up, adds, 'the branch\n'); g(up, 'add', '-Af'); g(up, 'commit', '-qm', 'B'); g(up, 'checkout', '-q', 'main');
  return { up, cl, head: g(up, 'rev-parse', '--short', 'feature') };
}
for (const k of ['lite', 'heavy']) {
  const skill = path.join(root, `plugins/flawless/skills/${k}-test`), text = readFileSync(path.join(skill, 'references/retest.md'), 'utf8').replace(/```[\s\S]*?```/g, '').replace(/\s+/g, ' ');
  const spans = [...new Set(text.split('`').filter((_, i) => i % 2))];
  const run = (r, c) => spawnSync('sh', ['-c', c.replace(/<skill(?: dir)?>/g, skill).replace(/<remote>/g, 'origin').replace(/<branch>/g, 'feature').replace(/<base>/g, 'main').replace(/<head sha>/g, r.head)], { cwd: r.cl, env, encoding: 'utf8' });
  const ours = spans.filter((c) => /base-ref\.sh" --fetch /.test(c)), theirs = spans.filter((c) => /^git fetch .*<remote> /.test(c));
  for (const [who, list] of [["the run's fetches", ours], ['the fetch a pause hands over', theirs]]) {
    const r = repo({ clone: ['--single-branch'] }); for (const c of list) run(r, c);
    check(`${k}: ${who} bring the branch in a single-branch clone`, list.length > 0 && g(r.cl, 'rev-parse', '--short', 'refs/remotes/origin/feature') === r.head, list.join(' | ') || 'none in the text');
  }
}
console.log(good ? 'SELFTEST: ok' : 'SELFTEST: FAILED');
process.exit(good ? 0 : 1);
