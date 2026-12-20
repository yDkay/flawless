#!/usr/bin/env node
// Generated from shared/scripts/nearer-base.mjs by tools/sync.mjs. Edit the source, not this copy.
// Names a branch that was merged into the branch under test and lies nearer to it than the base. It may be the branch
// this one was cut from, and then the base is the wrong one, or one cut from this branch and merged back, and then the
// base is right: git holds the same history for both. So this only tells the user, and the base never moves.
//
//   node nearer-base.mjs <remote> <base ref> <base sha> [--head <rev>]
//   node nearer-base.mjs --self-test
//
// <base ref> is what base-ref.sh printed, <base sha> what base-sha.mjs printed for it; --head is the commit under test
// (default HEAD). It reads the subject of each merge in <base sha>..<head> for names that have a ref under <remote>
// here, leaving out the base, the branch under test (--head's when it is a remote branch, else the one checked out), and
// a name with a character other than a letter, a digit, `.`, `_`, `-` or `/`. Each one left is fetched (base-ref.sh) and
// its base sha read (base-sha.mjs). The one with the fewest commits up to <head> is named when those are at most half of
// the base's. Prints nothing, or one line to show the user as it reads:
//
//   Base: main. release/2.4 was merged into this branch. If this branch was cut from release/2.4, run again with
//   "base release/2.4". Against main: <size line>. Against release/2.4: <size line>.
//
// Exit 0, with a line or without one; 2: a usage or git error. Run it from inside the repo. It fetches and reads: no
// branch, no working tree and no config changes.
import { execFileSync, spawnSync } from 'node:child_process';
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

function nearer(remote, ref, sha, head) {
  const bare = (r) => r.replace(/^(?:refs\/)?(?:remotes|heads)\//, '').replace(`${remote}/`, (p, at) => (at === 0 ? '' : p));
  const refs = new Set(git('for-each-ref', '--format=%(refname)', `refs/remotes/${remote}/`).split('\n').map((r) => r.slice(`refs/remotes/${remote}/`.length)).filter((b) => /^[\w.][\w./-]*$/.test(b) && b !== 'HEAD'));
  const base = bare(ref), self = refs.has(bare(head)) ? bare(head) : git('branch', '--show-current');
  const names = new Set();
  for (const subject of git('log', '--merges', '--format=%s', `${sha}..${head}`).split('\n')) {
    for (const word of subject.split(/[\s'"`,;:()]+/)) {
      // As written, after <remote>/, and after the owner in GitHub's "Merge pull request #7 from acme/payments".
      for (const b of [word, bare(word), /^Merge pull request #/.test(subject) ? word.slice(word.indexOf('/') + 1) : '']) if (refs.has(b) && b !== base && b !== self) names.add(b);
    }
  }
  const count = (from) => Number(git('rev-list', '--count', `${from}..${head}`));
  const found = [];
  for (const name of names) {
    const r = run('sh', path.join(here, 'base-ref.sh'), '--named', remote, name);
    if (r.status !== 0 && r.status !== 3) continue;
    const s = run(process.execPath, path.join(here, 'base-sha.mjs'), r.stdout.trim(), '--head', head, ...(r.status === 3 ? ['--stale'] : []));
    if (s.status === 0 || s.status === 3) found.push({ name, sha: s.stdout.trim(), n: count(s.stdout.trim()), unsure: s.status === 3 });
  }
  const least = Math.min(...found.map((f) => f.n)), first = found.find((f) => f.n === least);
  if (!first || least === 0 || least * 2 > count(sha)) return '';
  const tied = found.filter((f) => f.sha === first.sha).map((f) => f.name), x = tied.join(' and ');
  const size = (from) => run('bash', path.join(here, 'diff-size.sh'), `${from}...${head}`).stdout.trim();
  return `Base: ${base}. ${x} ${tied.length > 1 ? 'were' : 'was'} merged into this branch. If this branch was cut from ${tied.join(' or ')}, run again with "base ${first.name}". Against ${base}: ${size(sha)}. Against ${x}: ${size(first.sha)}${first.unsure ? ' (its base is uncertain)' : ''}.`;
}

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
  const line = (x, far, near) => `Base: main. ${x} was merged into this branch. If this branch was cut from ${x}, run again with "base ${x}". Against main: source files ${far}, changed lines ${far} (+${far} -0); left out 0 files. Against ${x}: source files ${near}, changed lines ${near} (+${near} -0); left out 0 files.`;
  try {
    let h = history('release/2.4', 'gift', 'gift'), got = call(h.dev, 'origin/main');
    check('the branch this one was cut from, merged in again, is named with both sizes', got === line('release/2.4', 6, 1), got);
    h = history('pay', 'pay-form', 'pay'); got = call(h.dev, 'origin/main');
    check('so is one cut from this one and merged back, in the same words', got === line('pay-form', 6, 1), got);
    g(h.dev, 'checkout', '-q', 'main'); got = call(h.dev, 'origin/main', '--head', 'origin/pay');
    check('   and with another branch checked out', got === line('pay-form', 6, 1), got);
    g(h.dev, 'checkout', '-q', 'pay'); g(h.dev, 'tag', 'origin/main'); got = call(h.dev, 'remotes/origin/main');
    check('   and with the base ref written out', got === line('pay-form', 6, 1), got);
    for (const [s, what] of [['Merge pull request #7 from acme/pay-form', "GitHub's subject"], ["Merge remote-tracking branch 'origin/pay-form' into pay", 'a remote branch'], ['Merged in pay-form (pull request #7)', "Bitbucket's subject"], ['bring pay-form in', 'free text']]) {
      h = history('pay', 'pay-form', 'pay', s); got = call(h.dev, 'origin/main'); check(`   and named by ${what}`, got === line('pay-form', 6, 1), got);
    }
    h = history('release/2.4', 'gift', 'gift'); g(h.dev, 'update-ref', 'refs/remotes/origin/release/2.4', 'refs/remotes/origin/main'); got = call(h.dev, 'origin/main');
    check('a ref that is behind is fetched before it is read', got === line('release/2.4', 6, 1), got);
    h = history('pay', 'pay-form', 'pay', "Merge branch 'pay' of example.test:acme/shop"); got = call(h.dev, 'origin/main');
    check("a pull of the branch's own remote copy names nothing", got === '', got);
    h = history('pay', 'pay-form', 'pay'); g(h.dev, 'update-ref', '-d', 'refs/remotes/origin/pay-form'); got = call(h.dev, 'origin/main');
    check('a branch with no remote ref here names nothing', got === '', got);
    h = history('pay', 'pay-form', 'pay'); commit(h.dev, ...'bcdefghi'); g(h.dev, 'push', '-q', 'origin', 'pay'); g(h.dev, 'checkout', '-q', '-b', 'small', 'main'); commit(h.dev, 'p1', 'p2', 'p3'); g(h.dev, 'merge', '-q', '--no-ff', '--no-edit', 'pay'); got = call(h.dev, 'origin/main');
    check('one far nearer by its own commits is named', /^Base: main\. pay was merged/.test(got), got);
    h = history('pay', 'tiny', 'pay'); g(h.dev, 'checkout', '-q', '-b', 'late', 'main'); commit(h.dev, 'l1'); g(h.dev, 'push', '-q', 'origin', 'late'); g(h.dev, 'checkout', '-q', '-b', 'wide', 'main'); commit(h.dev, 'w1', 'w2', 'w3'); g(h.dev, 'merge', '-q', '--no-ff', '--no-edit', 'late'); got = call(h.dev, 'origin/main');
    check('one with more than half of the commits names nothing', got === '', got);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
}

const args = process.argv.slice(2);
if (args[0] === '--self-test') selfTest();
const at = args.indexOf('--head'), head = at < 0 ? 'HEAD' : args.splice(at, 2)[1];
if (args.length !== 3 || !head) { console.error('usage: node nearer-base.mjs <remote> <base ref> <base sha> [--head <rev>]'); process.exit(2); }
const said = nearer(...args, head);
if (said) console.log(said);
