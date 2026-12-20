#!/usr/bin/env node
// The git commands a re-test runs or hands to the user, taken from the two retest.md files as they are written and run
// on scratch repos, with every placeholder filled. The fast-forward and each command that moves HEAD keep a local file
// git ignores and a local edit, and land on the reviewed commit alone; the way out of a refused merge keeps the file
// too. The fetches, the run's own and the one a pause hands over, bring the branch under test into
// refs/remotes/<remote>/<branch> in a clone whose own refspec does not cover it. And no text of the plugin has git
// redo a merge.
//
//   node tools/tests/retest-git.mjs --self-test      prints ok / FAIL per case, exit 1 on any FAIL
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const MINE = 'only on this machine\n';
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
  const moves = spans.filter((c) => /^git\b.*<(?:branch|head sha)>/.test(c) && /\b(?:merge --ff-only|checkout|switch|reset|pull)\b/.test(c)), ff = moves.find((c) => c.includes('merge --ff-only'));
  check(`${k}: its fast-forward, its checkouts and no reset or pull`, ff && moves.some((c) => c.includes('checkout')) && !moves.some((c) => /\b(?:reset|pull)\b/.test(c)), moves.join(' | '));
  for (const c of moves) {
    // a plain checkout of the branch starts from main, with the branch at its remote head
    const back = !/<head sha>/.test(c), start = (r) => { g(r.cl, ...FETCH); if (back) { g(r.cl, 'merge', '-q', '--ff-only', 'refs/remotes/origin/feature'); g(r.cl, 'checkout', '-q', 'main'); } return r; };
    let r = start(repo()); put(r.cl, 'local.json', MINE); run(r, c);
    check(`${k}: \`${c}\` keeps a file git ignores`, readFileSync(path.join(r.cl, 'local.json'), 'utf8') === MINE, 'it wrote over it');
    r = start(repo()); g(r.cl, 'config', 'merge.autoStash', 'true'); put(r.cl, 'app.js', MINE); run(r, c);
    check(`${k}: \`${c}\` keeps a local edit in place`, readFileSync(path.join(r.cl, 'app.js'), 'utf8') === MINE && !g(r.cl, 'stash', 'list'), 'the edit moved');
    if (back) continue;
    r = start(repo()); g(r.up, 'checkout', '-q', 'feature'); g(r.up, 'commit', '-q', '--allow-empty', '-m', 'C'); g(r.cl, ...FETCH); const o = run(r, c);
    check(`${k}: \`${c}\` lands on the reviewed commit when the ref has moved on`, o.status === 0 && g(r.cl, 'log', '-1', '--format=%s') === 'B', `${o.stderr}${g(r.cl, 'log', '-1', '--format=%s')}`);
  }
  // The refused merge's way out, on the paths git names: the file is kept, outside the repo, and the merge then goes.
  const mv = spans.find((c) => /^mv -n '<path>'/.test(c)) || 'false';
  for (const [name, adds, mine] of [['a file', 'local.json', 'local.json'], ['a nested one', 'vendor/a/b.txt', 'vendor/a/b.txt'], ['a folder where a file arrives', 'vendor', 'vendor/x'], ['a file where a folder arrives', 'local.json/in', 'local.json']]) {
    const r = repo({ adds }); g(r.cl, ...FETCH); put(r.cl, mine, MINE);
    const said = run(r, ff).stderr, named = /untracked/.test(said) ? said.split('\n').filter((l) => l.startsWith('\t')).map((l) => l.trim()) : [], home = path.join(tmp, `home-${n}`);
    mkdirSync(home);
    for (const p of named) spawnSync('sh', ['-c', mv.replace('<path>', p).replace(/<a name[^>]*>/, p.replaceAll('/', '-')).replace(/<head sha>/g, r.head)], { cwd: r.cl, env: { ...env, HOME: home } });
    const kept = readdirSync(home, { recursive: true, withFileTypes: true }).some((e) => e.isFile() && readFileSync(path.join(e.parentPath ?? e.path, e.name), 'utf8') === MINE), o = run(r, ff);
    check(`${k}: a refused merge, ${name}: the file is moved out and the merge goes`, named.length && kept && o.status === 0, `git named ${named.join(', ') || 'nothing'}; kept ${kept}; ${o.stderr}`);
  }
  const ours = spans.filter((c) => /base-ref\.sh" --fetch /.test(c)), theirs = spans.filter((c) => /^git fetch .*<remote> /.test(c));
  for (const [who, list] of [["the run's fetches", ours], ['the fetch a pause hands over', theirs]]) {
    const r = repo({ clone: ['--single-branch'] }); for (const c of list) run(r, c);
    check(`${k}: ${who} bring the branch in a single-branch clone`, list.length > 0 && g(r.cl, 'rev-parse', '--short', 'refs/remotes/origin/feature') === r.head, list.join(' | ') || 'none in the text');
  }
}
// Git redoes a merge with the user's own merge drivers, which may write to the checkout: diff-size.sh alone does it, safely.
const texts = ['shared', 'plugins/flawless/skills'].flatMap((d) => readdirSync(path.join(root, d), { recursive: true }).filter((f) => f.endsWith('.md')).map((f) => path.join(d, f)));
const redo = texts.filter((f) => /--diff-merges|--remerge-diff/.test(readFileSync(path.join(root, f), 'utf8')));
check('no text names an option that redoes merges', texts.length > 50 && !redo.length, redo.join(', '));
console.log(good ? 'SELFTEST: ok' : 'SELFTEST: FAILED');
process.exit(good ? 0 : 1);
