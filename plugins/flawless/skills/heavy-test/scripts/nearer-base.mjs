#!/usr/bin/env node
// Generated from shared/scripts/nearer-base.mjs by tools/sync.mjs. Edit the source, not this copy.
// Names the branches merged into the branch under test that lie nearer to it than the base. Each may be the branch this
// one was cut from, and then the base is the wrong one, or one cut from this branch and merged back, and then the base is
// right: git holds the same history for both. So this only tells the user, and the base never moves.
//
//   node nearer-base.mjs <remote> <base ref> <base sha> [--head <rev>]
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


const args = process.argv.slice(2);
const at = args.indexOf('--head'), head = at < 0 ? 'HEAD' : args.splice(at, 2)[1];
if (args.length !== 3 || !head) { console.error('usage: node nearer-base.mjs <remote> <base ref> <base sha> [--head <rev>]'); process.exit(2); }
const said = await nearer(...args, head);
if (said) console.log(said);
