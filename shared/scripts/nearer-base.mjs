#!/usr/bin/env node
// Names the branches merged into the branch under test that lie nearer to it than the base. Each may be the branch this
// one was cut from, and then the base is the wrong one, or one cut from this branch and merged back, and then the base is
// right: git holds the same history for both. So this only tells the user, and the base never moves.
//
//   node nearer-base.mjs <remote> <base ref> <base sha> [--head <rev>]
// sync: leave out from here
//   node nearer-base.mjs --self-test
// sync: leave out to here
//
// <base ref> is what base-ref.sh printed, <base sha> what base-sha.mjs printed for it; --head is the commit under test
// (default HEAD). With a merge in <base sha>..<head>, it fetches <remote> once (base-ref.sh --fetch, a minute at most; a
// fetch that fails leaves the refs as they stand), then reads the subject of each merge for names that have a ref under
// <remote>, leaving out the base, the branch under test (--head's when it is a remote branch, else the one checked out)
// and a name no command may hold. It names those whose commits up to <head>, from their own base
// (base-sha.mjs), are at most half of the base's: the nearest first, three at most. Prints nothing, or one line to show
// the user as it reads:
//
//   Base: main, source files 32, changed lines 1183. Also merged into this branch: release/2.4, source files 2, changed
//   lines 13. If this branch was cut from it, run again with "base release/2.4".
//
// Exit 0, with a line or without one; 2: a usage or git error. Run it from inside the repo. It fetches and reads: no
// branch, no working tree and no config changes.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const run = (cmd, ...args) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const git = (...args) => {
  const r = run('git', ...args);
  if (r.status !== 0) { console.error(`nearer-base: git ${args.join(' ')} failed: ${(r.stderr || '').trim().split('\n')[0]}`); process.exit(2); }
  return r.stdout.trim();
};

// One fetch, in a process group of its own so that the bound stops git and its ssh too.
const fetchOnce = (remote) => new Promise((done) => {
  const p = spawn('sh', [path.join(here, 'base-ref.sh'), '--fetch', remote], { stdio: 'ignore', detached: true });
  const bound = setTimeout(() => process.kill(-p.pid), Number(process.env.QA_FETCH_MS) || 60000); // QA_FETCH_MS: the self-test's
  p.on('close', () => { clearTimeout(bound); done(); });
});

async function nearer(remote, ref, sha, head) {
  const subjects = git('log', '--merges', '--format=%s', `${sha}..${head}`).split('\n').filter(Boolean);
  if (!subjects.length) return '';
  await fetchOnce(remote);
  const bare = (r) => r.replace(/^(?:refs\/)?(?:remotes|heads)\//, '').replace(`${remote}/`, (p, at) => (at === 0 ? '' : p));
  const refs = new Set(git('for-each-ref', '--format=%(refname)', `refs/remotes/${remote}/`).split('\n').map(bare).filter((b) => b !== 'HEAD' && !/^-|['"`$;&|()<>!]/.test(b)));
  const base = bare(ref);
  const self = refs.has(bare(head)) ? bare(head) : git('branch', '--show-current'); // never its upstream, which may be the parent
  const names = new Set();
  for (const subject of subjects) for (const word of subject.split(/\s+/).map((w) => w.replace(/^['"(]+|['"),.;:]+$/g, ''))) {
    // As written, after <remote>/, and after the owner in GitHub's "Merge pull request #7 from acme/payments".
    for (const b of [word, bare(word), /^Merge pull request #/.test(subject) ? word.slice(word.indexOf('/') + 1) : '']) if (refs.has(b) && b !== base && b !== self) names.add(b);
  }
  const count = (from) => Number(git('rev-list', '--count', `${from}..${head}`));
  const size = (from) => run('bash', path.join(here, 'diff-size.sh'), `${from}...${head}`).stdout.split(' (')[0];
  const near = [...names].map((name) => ({ name, sha: run(process.execPath, path.join(here, 'base-sha.mjs'), `${remote}/${name}`, '--head', head).stdout.trim() }))
    .filter((x) => x.sha).map((x) => ({ ...x, n: count(x.sha) })).filter((x) => x.n && x.n * 2 <= count(sha)).sort((x, y) => x.n - y.n).slice(0, 3);
  if (!near.length) return '';
  const [it, way] = near.length > 1 ? ['one of these', '"base " and its name'] : ['it', `"base ${near[0].name}"`];
  return `Base: ${base}, ${size(sha)}. Also merged into this branch: ${near.map((x) => `${x.name}, ${size(x.sha)}`).join('; ')}. If this branch was cut from ${it}, run again with ${way}.`;
}

// sync: leave out from here
function selfTest() {
  const tmp = mkdtempSync(path.join(tmpdir(), 'nearer-base-'));
  for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.test' };
  let failed = 0, n = 0;
  const check = (name, ok, got) => { if (!ok) failed++; console.log(ok ? `ok   ${name}` : `FAIL ${name}: got "${got}"`); };
  const g = (dir, ...a) => execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (dir, ...files) => { for (const f of files) { writeFileSync(path.join(dir, f), `${f}\n`); g(dir, 'add', '-A'); g(dir, 'commit', '-qm', f); } };
  const call = (dir, ref, ...more) => {
    const sha = g(dir, 'merge-base', ref, more[1] || 'HEAD'), r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'origin', ref, sha, ...more], { cwd: dir, env, encoding: 'utf8' });
    return `${r.stdout}${r.stderr}${r.status ? `exit ${r.status}` : ''}`.trim();
  };
  // Three commits on `first`, `second` cut from it, one commit on `under`, two on the other, which is then merged in.
  const history = (first, second, under, subject) => {
    const d = path.join(tmp, String(++n)), up = path.join(d, 'up'), dev = path.join(d, 'dev'), other = under === first ? second : first;
    mkdirSync(d); g(d, 'init', '-q', '--bare', up); g(up, 'symbolic-ref', 'HEAD', 'refs/heads/main'); g(d, 'clone', '-q', up, dev); g(dev, 'checkout', '-q', '-B', 'main');
    commit(dev, 'm0'); g(dev, 'push', '-q', 'origin', 'main'); g(dev, 'checkout', '-q', '-b', first); commit(dev, 'a1', 'a2', 'a3');
    g(dev, 'checkout', '-q', '-b', second); g(dev, 'checkout', '-q', other); commit(dev, 'o1', 'o2'); g(dev, 'checkout', '-q', under); commit(dev, 't1');
    g(dev, 'merge', '-q', '--no-ff', ...(subject ? ['-m', subject] : ['--no-edit']), other); g(dev, 'push', '-q', 'origin', first, second);
    return { up, dev };
  };
  const line = (far, ...near) => `Base: main, source files ${far}, changed lines ${far}. Also merged into this branch: ${near.map(([x, k]) => `${x}, source files ${k}, changed lines ${k}`).join('; ')}. If this branch was cut from ${near.length > 1 ? 'one of these, run again with "base " and its name' : `it, run again with "base ${near[0][0]}"`}.`;
  try {
    let h = history('release/2.4', 'gift', 'gift'), got = call(h.dev, 'origin/main');
    check('the branch this one was cut from, merged in again, is named with both sizes', got === line(6, ['release/2.4', 1]), got);
    const t0 = Date.now(); g(h.dev, 'remote', 'set-url', 'origin', 'ssh://127.0.0.1/x');
    env.GIT_SSH_COMMAND = 'sleep 30;:'; env.QA_FETCH_MS = '500'; got = call(h.dev, 'origin/main'); delete env.GIT_SSH_COMMAND; delete env.QA_FETCH_MS;
    check('   and a remote that does not answer is given up on, with the refs as they stand', got === line(6, ['release/2.4', 1]) && Date.now() - t0 < 15000, `${Date.now() - t0} ms, ${got}`);
    h = history('pay', 'pay-form', 'pay'); got = call(h.dev, 'origin/main');
    check('one cut from this one and merged back is named in the same words', got === line(6, ['pay-form', 1]), got);
    g(h.dev, 'checkout', '-q', 'main'); got = call(h.dev, 'origin/main', '--head', 'origin/pay');
    check('   and with another branch checked out', got === line(6, ['pay-form', 1]), got);
    g(h.dev, 'checkout', '-q', 'pay'); g(h.dev, 'tag', 'origin/main'); got = call(h.dev, 'remotes/origin/main');
    check('   and with the base ref written out', got === line(6, ['pay-form', 1]), got);
    g(h.up, 'branch', '-D', 'pay-form'); got = call(h.dev, 'remotes/origin/main');
    check('   and no more once the remote deleted it', got === '', got);
    for (const [x, subject] of [['pay-form', 'Merge pull request #7 from acme/pay-form'], ['pay-form', "Merge remote-tracking branch 'origin/pay-form' into pay"], ['pay-form', 'Merged in pay-form (pull request #7)'], ['pay-form', 'bring pay-form in'], ['fix#7+a@b-\u00e9', "Merge branches 'fix#7+a@b-\u00e9', 'x'"]]) {
      h = history('pay', x, 'pay', subject); got = call(h.dev, 'origin/main'); check(`   and from the subject: ${subject}`, got === line(6, [x, 1]), got);
    }
    h = history('release/2.4', 'gift', 'gift'); g(h.dev, 'update-ref', 'refs/remotes/origin/release/2.4', 'refs/remotes/origin/main'); got = call(h.dev, 'origin/main');
    check('a ref that is behind is fetched before it is read', got === line(6, ['release/2.4', 1]), got);
    h = history('pay', 'pay-form', 'pay', "Merge branch 'pay' of example.test:acme/shop"); got = call(h.dev, 'origin/main');
    check("a pull of the branch's own remote copy names nothing", got === '', got);
    g(h.dev, 'checkout', '-q', '-b', 'mine', '--track', 'origin/pay'); commit(h.dev, 'own'); got = call(h.dev, 'origin/main');
    check('   and one under another name is named: git cannot tell it from a parent', got === line(7, ['pay', 1]), got);
    h = history('release/2.4', 'gift', 'gift'); g(h.dev, 'checkout', '-q', '-b', 'x', 'origin/release/2.4'); commit(h.dev, 'x1'); g(h.dev, 'checkout', '-q', 'release/2.4'); commit(h.dev, 'r9'); g(h.dev, 'push', '-q', 'origin', 'release/2.4'); g(h.dev, 'checkout', '-q', 'x'); g(h.dev, 'merge', '-q', '--no-edit', 'origin/release/2.4'); got = call(h.dev, 'origin/main');
    check('a parent that is the upstream, as git checkout -b x origin/release/2.4 makes it, is named', got === line(7, ['release/2.4', 1]), got);
    // Cut from release/2.4 and merged with it again, then its own child merged back: both are named, the nearest first.
    h = history('release/2.4', 'pay', 'pay'); g(h.dev, 'checkout', '-q', '-b', 'pay-form'); commit(h.dev, 'p1'); g(h.dev, 'checkout', '-q', 'pay'); g(h.dev, 'merge', '-q', '--no-ff', '--no-edit', 'pay-form'); g(h.dev, 'push', '-q', 'origin', 'pay-form'); commit(h.dev, 'last'); got = call(h.dev, 'origin/main');
    check('a child merged back never hides the true parent', got === line(8, ['pay-form', 1], ['release/2.4', 3]), got);
    h = history('pay', 'tiny', 'pay'); g(h.dev, 'checkout', '-q', '-b', 'late', 'main'); commit(h.dev, 'l1'); g(h.dev, 'push', '-q', 'origin', 'late'); g(h.dev, 'checkout', '-q', '-b', 'wide', 'main'); commit(h.dev, 'w1', 'w2', 'w3'); g(h.dev, 'merge', '-q', '--no-ff', '--no-edit', 'late'); got = call(h.dev, 'origin/main');
    check('one with more than half of the commits names nothing', got === '', got);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
}
// sync: leave out to here

const args = process.argv.slice(2);
// sync: leave out from here
if (args[0] === '--self-test') selfTest();
// sync: leave out to here
const at = args.indexOf('--head'), head = at < 0 ? 'HEAD' : args.splice(at, 2)[1];
if (args.length !== 3 || !head) { console.error('usage: node nearer-base.mjs <remote> <base ref> <base sha> [--head <rev>]'); process.exit(2); }
const said = await nearer(...args, head);
if (said) console.log(said);
