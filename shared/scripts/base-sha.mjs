#!/usr/bin/env node
// The base sha of a QA run: the commit the branch's diff is measured from and the base code every
// attribution reads, by one rule, also once the branch is already merged into its base.
//
//   node base-sha.mjs [--repo <dir>] <base ref> [--head <rev>] [--first <sha>] [--stale | --guess]
// sync: leave out from here
//   node base-sha.mjs --self-test
// sync: leave out to here
//
// <base ref> is what base-ref.sh printed (origin/main), or another <remote>/<branch>: it is read as the
// remote branch even when a tag or a local branch has that same name. --head is the commit under test (default HEAD).
// --stale: base-ref.sh exited 3, so the ref is as some earlier fetch left it (rule 1). --guess: it exited 4, so the
// ref is another branch, standing in for a base that is not here: the rules below give a guess, and the exit is 3
// unless --first settles it as in rule 1.
// --first is the PR's first commit, as the code host lists it, only when the PR was read: it is needed
// only when HEAD sits on the base ref's own line, or with --stale or --guess, and it is never fetched here.
//
// The rule, with no call to a code host. "The merge base" of two commits is read with `--all`: when git
// finds two or more equally good ones (a criss-cross, where each side merged the other's earlier work),
// they count as one when their trees are the same, or when there are two and both sides joined them with
// merges whose trees are the same (then the base is HEAD's side's merge of them, never HEAD itself, and the
// note names both bases and that merge). Otherwise no rule tells which one holds the base's work: git's own pick is printed
// as a guess, and the exit is 3, here and wherever a merge base is taken below.
//   1. The merge base of the base ref and HEAD, when it is not HEAD itself: the branch is not merged.
//      With --stale the ref may lack base work HEAD holds. With no merge of other work since the parent of the
//      PR's first commit, --first settles it: that parent is the base, when it holds the merge base. Without
//      --first, a HEAD that lacks the ref's own tip keeps the merge base: the branch left the base before that tip,
//      so newer base commits change nothing, except another branch this one was cut from or merged that landed in
//      the base since the last fetch, which then reads as this one's. A HEAD that holds the tip may hold newer base
//      work too (a branch cut from, or merged with, a base newer than the last fetch), so the tip is a guess and the
//      exit is 3. The note then gives the user's way out: the fetch to run.
//   2. Otherwise HEAD is already inside the base ref. M is the oldest commit on the base ref's
//      first-parent line that holds HEAD. When HEAD came into M through a parent other than its first,
//      that parent's own first-parent line is searched the same way, and so on down. With one such
//      merge, the PR's merge commit, the base is the merge base of its first parent and HEAD: the base
//      the PR had when it merged, never older, so work the branch merged in from the base before it
//      landed stays on the base side. With two or more (a pushed `git pull` of a local base branch after
//      the PR merged, a stacked branch, or a `git pull` merge on the branch after the tested head), no
//      rule tells which one is the PR's: the outermost one's base is printed, never inside the branch
//      but maybe older than the true base, and the exit is 3.
//   3. Otherwise HEAD is on the base ref's own first-parent line: a fast-forward, or HEAD is the merge
//      commit itself. With --first: when HEAD is a merge commit and the first commit came in through a
//      parent other than its first, HEAD is the PR's merge commit and the base is its first parent; when
//      no merge between the first commit's parent and HEAD has a parent that lacks the first commit (a
//      `git pull` of the branch's own remote has none), the base is that parent. With such a merge
//      there (the branch merged its base in, then landed by a fast-forward), no rule tells
//      the branch's own commits from the base's: the parent of the first commit is printed as the best
//      guess, which may be older than work the branch merged in, and the exit is 3.
//
// Prints the base sha, the full 40 characters, on stdout. A note goes to stderr, one line, when the
// branch is already merged (how the base was found), when a criss-cross was settled by the merges that
// joined it, and on every exit but 0.
// Exit 0: the base is known. 3: base uncertain, the printed sha is a guess; a run then applies no
// migration on its own, and the attribution helper takes --base-uncertain, so no cause reads as a
// definite "introduced" or "unchanged since base". 4: nothing printed, there is no base: HEAD is on the
// base ref's own line and no usable --first was given. 2: a usage or git error, or no shared history.
//
// Run it from inside the repo, or name it with --repo. Read-only: rev-parse, rev-list, merge-base, log; it
// never builds a virtual merge base (merge-tree would write objects, and a tree is no commit to diff from).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

class Exit extends Error {
  constructor(code, note, sha = null) { super(note); this.code = code; this.note = note; this.sha = sha; }
}

function makeGit(repo) {
  const run = (args) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
  const out = (args) => {
    const r = run(args);
    if (r.status !== 0) throw new Exit(2, `git ${args.join(' ')} failed: ${(r.stderr || r.error?.message || '').trim().split('\n')[0]}`);
    return r.stdout.trim();
  };
  const commit = (r) => {
    const x = run(['rev-parse', '--verify', '-q', `${r}^{commit}`]);
    return x.status === 0 ? x.stdout.trim() : null;
  };
  // A base ref: <remote>/<branch> is the remote branch, whatever tag or local branch shares that name.
  const baseRef = (r) => (r.includes('/') && commit(`refs/remotes/${r}`)) || commit(r);
  // The command that brings the base ref up to date, for the user's own terminal; null for a local base. It names
  // the ref it fills, since a clone's own refspec may not cover that branch, and no other (--refmap=).
  const fetchOf = (r) => {
    const name = r.replace(/^(?:refs\/)?remotes\//, '');
    const remote = run(['remote']).stdout.split('\n').filter((x) => x && name.startsWith(`${x}/`)).sort((x, y) => y.length - x.length)[0];
    if (!remote || !commit(`refs/remotes/${name}`)) return null;
    const b = name.slice(remote.length + 1);
    return `git fetch --refmap= --no-tags ${remote} +refs/heads/${b}:refs/remotes/${name}`;
  };
  // Whether a is an ancestor of b (or b itself).
  const holds = (b, a) => {
    const r = run(['merge-base', '--is-ancestor', a, b]);
    if (r.status === 0) return true;
    if (r.status === 1) return false;
    throw new Exit(2, `git merge-base --is-ancestor ${a} ${b} failed: ${(r.stderr || '').trim().split('\n')[0]}`);
  };
  const parents = (c) => out(['rev-list', '--parents', '-n', '1', c]).split(' ').slice(1);
  const short = (c) => out(['rev-parse', '--short', c]);
  const subject = (c) => out(['log', '-1', '--format=%s', c]);
  // The best common ancestors of a and b, as one answer. Two or more (a criss-cross: each side merged the
  // other's earlier work) are equally good, and `git merge-base` names one of them by commit date alone.
  // They are one base when they hold the same tree, since every diff and every `git show <base>:<file>` then
  // reads the same. Two with different trees are one base too when each side holds a merge of exactly those
  // two and the two merges hold the same tree (both sides joined the same work the same way): b's merge is
  // then the base, since everything in it is also in a's, unless that merge is b itself. Otherwise (merges that differ, no join, three
  // bases or more) the tie stands, with git's own pick as the guess.
  // Returns { sha, all, tie, join }: sha null when a and b share no history.
  const tree = (c) => out(['rev-parse', `${c}^{tree}`]);
  const joinsOf = (tip, pair) => {
    const want = [...pair].sort().join(' ');
    return out(['rev-list', '--merges', '--parents', '--ancestry-path', tip, ...pair.map((c) => `^${c}`)]).split('\n').filter(Boolean)
      .map((l) => l.split(' ')).filter((p) => p.slice(1).sort().join(' ') === want).map((p) => p[0]);
  };
  const best = (a, b) => {
    const r = run(['merge-base', '--all', a, b]);
    const all = r.status === 0 ? r.stdout.split('\n').filter(Boolean) : [];
    if (new Set(all.map(tree)).size <= 1) return { sha: all[0] || null, all, tie: false, join: null };
    if (all.length === 2) {
      const onA = new Set(joinsOf(a, all).map(tree));
      // Never b itself: the base of a commit is never that commit (its diff would be empty).
      const join = joinsOf(b, all).find((x) => x !== b && onA.has(tree(x)));
      if (join) return { sha: join, all, tie: false, join };
    }
    return { sha: out(['merge-base', a, b]), all, tie: true, join: null };
  };
  return { run, out, commit, baseRef, fetchOf, holds, parents, short, subject, best };
}

// Returns { sha, code, note }: code 0, 3 or 4 as the header says; a usage or git error throws Exit(2).
export function baseSha({ repo = process.cwd(), ref, head = 'HEAD', first = null, stale = false, guess = false }) {
  const g = makeGit(repo);
  const R = g.baseRef(ref);
  if (!R) throw new Exit(2, `${ref} is not a commit here`);
  const H = g.commit(head);
  if (!H) throw new Exit(2, `${head} is not a commit here`);
  const mb = g.best(R, H);
  if (!mb.sha) throw new Exit(2, `${ref} and ${head} share no history`);
  // The notes of a criss-cross (best, in makeGit): the tie that stands, and the join that settles it.
  const shas = (b) => b.all.map((x) => g.short(x)).join(', ');
  const tied = (b, of, lead = '') => `Base uncertain: ${lead}${of} have ${b.all.length} equally good merge bases (${shas(b)}: a criss-cross, where each side merged the other's earlier work, not joined the same way on both sides), so work one side holds may read as the branch's. Using ${g.short(b.sha)}, git's own pick, as a guess.`;
  const joined = (b, of) => `${of} have 2 equally good merge bases (${shas(b)}: a criss-cross), which both sides merged the same way: the base is ${head}'s merge of them, ${g.short(b.join)}.`;
  // The branch's own line, from the PR's first commit F: its parent, and the merges since that bring other
  // work in. A merge whose parents all hold F joins two copies of the branch (a `git pull` of its own
  // remote) and brings in no base work; one with a parent that lacks it may. Null when F is not HEAD's, or has no parent.
  const ownLine = (f) => {
    const F = g.commit(f);
    if (!F || !g.holds(H, F)) return null;
    const pF = g.parents(F)[0];
    return pF ? { F, pF, merges: g.out(['rev-list', '--merges', `${pF}..${H}`]).split('\n').filter(Boolean).filter((x) => g.parents(x).some((p) => !g.holds(p, F))) } : null;
  };
  // The parent of the PR's first commit, when it settles a base ref that was not confirmed: it holds the merge
  // base, and no merge since brought other work in.
  const own = (stale || guess) && first ? ownLine(first) : null;
  const settled = own && !own.merges.length && (guess || g.holds(own.pF, mb.sha)) ? own.pF : null;
  const byFirst = (why) => ({ sha: settled, code: 0, note: `${why}: the base is the parent of the pull request's first commit, ${g.short(settled)}, with no merge of other work between them.` });
  if (guess) {
    if (settled) return byFirst(`The base could not be fetched and is not here`);
    const { sha } = baseSha({ repo, ref, head, first });
    return { sha, code: 3, note: `Base uncertain: the base could not be fetched and is not here, so ${ref} stands in for it, and work of the true base may read as the branch's. Using ${g.short(sha)} as a guess. To settle it, fetch the base in your own terminal, then start again.` };
  }
  // 1. Not merged yet.
  if (!mb.all.includes(H)) {
    if (mb.tie) return { sha: mb.sha, code: 3, note: tied(mb, `${ref} and ${head}`) };
    if (stale) {
      const cmd = g.fetchOf(ref);
      const why = `${ref} ${cmd ? 'could not be fetched' : 'is a local branch that may be behind its remote'}`;
      if (settled && (settled !== mb.sha || settled === R)) return byFirst(why);
      if (mb.all.includes(R)) return { sha: mb.sha, code: 3, note: `Base uncertain: ${why}, and ${head} holds all of it, so ${head} may hold newer base work too, which would read as the branch's. Using ${g.short(mb.sha)}, ${ref} as it stands, as a guess. To settle it, ${cmd ? `run \`${cmd}\` in your own terminal` : "set git.remote in the project's config to the remote that has the base branch"}, then start again.` };
    }
    return { sha: mb.sha, code: 0, note: mb.join ? joined(mb, `${ref} and ${head}`) : null };
  }

  // 2. HEAD is inside the base ref. The oldest commit of a first-parent line that holds HEAD: the line,
  // newest first, down to the commits HEAD holds, has the ones that hold HEAD first, so it is found by halving.
  const oldestHolding = (top) => {
    const line = g.out(['rev-list', '--first-parent', top, `^${H}`]).split('\n').filter(Boolean);
    let lo = -1, hi = line.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (g.holds(line[mid], H)) lo = mid; else hi = mid;
    }
    return lo >= 0 ? line[lo] : null;
  };
  // Step down into the parent that brought HEAD in, while it is not HEAD itself, collecting every merge
  // where HEAD came in through a parent other than the first.
  let M = oldestHolding(R);
  const entries = [];
  while (M && g.parents(M)[0] !== H) {
    entries.push(M);
    const P = g.parents(M).slice(1).find((p) => g.holds(p, H));
    if (!P || P === H) break;
    M = oldestHolding(P);
  }
  if (entries.length === 1) {
    const [m] = entries;
    const b = g.best(g.parents(m)[0], H);
    const by = `${head} is already in ${ref}, merged by ${g.short(m)} ("${g.subject(m)}")`;
    if (b.tie) return { sha: b.sha, code: 3, note: tied(b, `its first parent and ${head}`, `${by}, and `) };
    if (b.join) return { sha: b.sha, code: 0, note: `${by}. ${joined(b, `Its first parent and ${head}`)}` };
    return { sha: b.sha, code: 0, note: `${by}: the base is the merge base of its first parent and ${head}, ${g.short(b.sha)}.` };
  }
  if (entries.length > 1) {
    // Two merges or more: the PR's, and one that brought it in later (a pushed `git pull` of a local base
    // branch, a stacked branch), or a `git pull` merge on the branch after the tested head, then the PR's.
    // The two have the same shape with the roles swapped, so the outermost one gives the base: never
    // inside the branch, maybe older than the true base.
    const [m] = entries;
    const b = g.best(g.parents(m)[0], H);
    const sha = b.sha;
    const cross = b.tie ? ` That first parent and ${head} also have ${b.all.length} equally good merge bases (${shas(b)}: a criss-cross).` : '';
    return {
      sha, code: 3,
      note: `Base uncertain: ${head} came into ${ref} through ${entries.length} merges (${entries.map((x) => g.short(x)).join(', ')}), so which one merged the pull request is not known. Using ${g.short(sha)}, the merge base of the first one's first parent and ${head}, which may be older than the true base.${cross}`,
    };
  }

  // 3. HEAD is on the base ref's own line.
  const where = `${head} is on ${ref}'s own line (a fast-forward, or the merge commit itself)`;
  if (!first) throw new Exit(4, `${where}, and no first commit of the pull request was given: there is no base to compare against.`);
  const F = g.commit(first);
  if (!F || !g.holds(H, F)) throw new Exit(4, `${where}, and the pull request's first commit ${first} is not in its history here: there is no base to compare against.`);
  const pF = g.parents(F)[0];
  if (!pF) throw new Exit(4, `${where}, and the pull request's first commit ${g.short(F)} has no parent: there is no base to compare against.`);
  const pH = g.parents(H);
  if (pH.length > 1 && !g.holds(pH[0], F) && pH.slice(1).some((p) => g.holds(p, F))) {
    return { sha: pH[0], code: 0, note: `${head} is the pull request's merge commit (its first commit ${g.short(F)} came in through a second parent): the base is its first parent, ${g.short(pH[0])}.` };
  }
  const { merges } = ownLine(first);
  if (!merges.length) {
    return { sha: pF, code: 0, note: `${where}: the base is the parent of the pull request's first commit, ${g.short(pF)}, with no merge of other work between them.` };
  }
  const m = merges[merges.length - 1];
  return {
    sha: pF, code: 3,
    note: `Base uncertain: ${where}, and ${g.short(m)} ("${g.subject(m)}") merges another line into it, so the base may be older than work the branch merged in from ${ref}. Using ${g.short(pF)}, the parent of the pull request's first commit, as a guess.`,
  };
}

function usage(msg) {
  if (msg) console.error(`base-sha: ${msg}`);
  console.error('usage: node base-sha.mjs [--repo <dir>] <base ref> [--head <rev>] [--first <sha>] [--stale | --guess]');
  process.exit(2);
}

// sync: leave out from here
function selfTest() {
  const tmp = mkdtempSync(path.join(tmpdir(), 'base-sha-test-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.test' };
  writeFileSync(env.GIT_CONFIG_GLOBAL, '');
  let t = 1700000000;
  let failed = 0;
  const expect = (name, got, want) => {
    const ok = got === want;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got "${got}", want "${want}"`}`);
  };
  // A fixed clock, so every run builds the same commits.
  const mk = (dir) => {
    const g = (...a) => {
      t += 100;
      return execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, GIT_AUTHOR_DATE: `@${t} +0000`, GIT_COMMITTER_DATE: `@${t} +0000` } }).trim();
    };
    const w = (f, s) => writeFileSync(path.join(dir, f), s);
    return { g, w, sha: (r) => g('rev-parse', r) };
  };
  // M0 on main, F1 on feature, U on main, then the feature catches up (merge, rebase or not at all), then F2.
  const build = (name, catchUp) => {
    const dir = path.join(tmp, name);
    execFileSync('git', ['init', '-q', '-b', 'main', dir], { env });
    const r = mk(dir);
    r.w('app.js', 'export const tax = (x) => x * 0.1;\n'); r.g('add', '.'); r.g('commit', '-qm', 'M0');
    r.g('checkout', '-qb', 'feature'); r.w('feature.js', 'export const f = 1;\n'); r.g('add', '.'); r.g('commit', '-qm', 'F1');
    r.g('checkout', '-q', 'main'); r.w('app.js', 'export const tax = (x) => x * 10;\n'); r.g('add', '.'); r.g('commit', '-qm', 'U');
    r.g('checkout', '-q', 'feature');
    if (catchUp === 'merge') r.g('merge', '-q', '--no-edit', 'main');
    if (catchUp === 'rebase') r.g('rebase', '-q', 'main');
    r.w('feature2.js', 'export const g = 2;\n'); r.g('add', '.'); r.g('commit', '-qm', 'F2');
    const s = { M0: r.sha(':/^M0'), U: r.sha('main'), F2: r.sha('feature') };
    s.F1 = r.g('rev-list', '--reverse', `${s.U}..${s.F2}`).split('\n')[0]; // the PR's first commit, as a host lists it
    return { dir, ...r, s };
  };
  const run = (x, ref, opts = {}) => {
    try {
      const r = baseSha({ repo: x.dir, ref, ...opts });
      return { code: r.code, sha: r.sha, note: r.note };
    } catch (e) {
      if (!(e instanceof Exit)) throw e;
      return { code: e.code, sha: null, note: e.note };
    }
  };
  const name = (x, sha) => (sha === null ? 'none' : Object.entries(x.s).find(([, v]) => v === sha)?.[0] || sha.slice(0, 7));
  const row = (label, x, opts, wantCode, wantBase) => {
    const r = run(x, 'main', opts);
    expect(label, `${name(x, r.sha)} (exit ${r.code})`, `${wantBase} (exit ${wantCode})`);
    return r;
  };
  try {
    // The seven topologies of the audit, each with and without the PR's first commit.
    let x = build('mergecommit', 'merge');
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-ff', '--no-edit', 'feature'); x.s.M = x.sha('main'); x.g('checkout', '-q', 'feature');
    const merged = x;
    let r = row('1. main merged in, PR merged with a merge commit, HEAD = PR head: U', x, {}, 0, 'U');
    expect('   and its note names the merge commit', /merged by \w+ \("Merge branch 'feature'"\)/.test(r.note || ''), true);
    row('   the same with the first commit', x, { first: x.s.F1 }, 0, 'U');
    row('   HEAD = F1, older than the catch-up: M0', x, { head: x.s.F1 }, 0, 'M0');
    row('2. the same, HEAD = the merge commit, no first commit: no base', x, { head: x.s.M }, 4, 'none');
    r = row('   with the first commit: the merge commit\'s first parent, U', x, { head: x.s.M, first: x.s.F1 }, 0, 'U');
    expect('   and its note says it is the merge commit', /the pull request's merge commit/.test(r.note || ''), true);
    x = build('ff', 'merge');
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--ff-only', 'feature'); x.g('checkout', '-q', 'feature');
    row('3. main merged in, PR fast-forwarded, no first commit: no base', x, {}, 4, 'none');
    r = row('   with the first commit: base uncertain, M0 as a guess', x, { first: x.s.F1 }, 3, 'M0');
    expect('   and its note starts with Base uncertain', (r.note || '').startsWith('Base uncertain:'), true);
    x = build('squash', 'merge');
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--squash', 'feature'); x.g('commit', '-qm', 'S'); x.g('checkout', '-q', 'feature');
    row('4. main merged in, PR squash-merged: U', x, {}, 0, 'U');
    r = row('   with the first commit: U, and no note', x, { first: x.s.F1 }, 0, 'U');
    expect('   (no note for a branch that is not merged)', r.note, null);
    x = build('rebasemerge', 'merge');
    x.g('checkout', '-q', '-b', 'tmp', 'feature'); x.g('rebase', '-q', 'main'); x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--ff-only', 'tmp'); x.g('checkout', '-q', 'feature');
    row('5. main merged in, PR rebase-merged with new shas: U', x, {}, 0, 'U');
    x = build('linear', 'none');
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-ff', '--no-edit', 'feature'); x.g('checkout', '-q', 'feature');
    row('6. no catch-up, PR merged with a merge commit: M0', x, {}, 0, 'M0');
    row('   the same with the first commit', x, { first: x.s.F1 }, 0, 'M0');
    x = build('rebased', 'rebase');
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-ff', '--no-edit', 'feature'); x.g('checkout', '-q', 'feature');
    row('7. feature rebased on main, PR merged with a merge commit: U', x, {}, 0, 'U');
    // Beyond the seven.
    x = build('moved', 'merge');
    x.g('checkout', '-q', 'main'); x.w('later.js', 'export const v = 1;\n'); x.g('add', '.'); x.g('commit', '-qm', 'V'); x.s.V = x.sha('main');
    x.g('merge', '-q', '--no-ff', '--no-edit', 'feature'); x.w('after.js', 'export const w = 1;\n'); x.g('add', '.'); x.g('commit', '-qm', 'W'); x.g('checkout', '-q', 'feature');
    row('main moved on (V) before the merge and after it: U, not V', x, {}, 0, 'U');
    x = build('linearff', 'none');
    x.g('checkout', '-q', 'main'); x.g('reset', '-q', '--hard', x.s.M0); x.g('merge', '-q', '--ff-only', 'feature'); x.g('checkout', '-q', 'feature');
    x.s.F1 = x.g('rev-list', '--reverse', `${x.s.M0}..${x.s.F2}`).split('\n')[0];
    row('a linear branch fast-forwarded, with the first commit: M0', x, { first: x.s.F1 }, 0, 'M0');
    row('   without it: no base', x, {}, 4, 'none');
    row('   a first commit that is not in the history: no base', x, { first: x.s.U }, 4, 'none');
    // A foxtrot merge: after the PR's merge, someone pushes a local main made by `git pull`, so the base's
    // first-parent line runs through their own work and the PR's merge sits on a second parent.
    x = build('foxtrot', 'merge');
    x.g('checkout', '-q', 'main'); x.w('later.js', 'export const v = 1;\n'); x.g('add', '.'); x.g('commit', '-qm', 'U2'); x.s.U2 = x.sha('main');
    x.g('checkout', '-q', 'feature'); x.g('merge', '-q', '--no-edit', 'main'); x.w('f3.js', 'export const h = 3;\n'); x.g('add', '.'); x.g('commit', '-qm', 'F3');
    x.s.F3 = x.sha('feature');
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-ff', '--no-edit', 'feature');
    x.g('checkout', '-q', '-b', 'local', x.s.M0); x.w('local.js', 'export const l = 1;\n'); x.g('add', '.'); x.g('commit', '-qm', 'L');
    x.g('merge', '-q', '--no-edit', 'main'); x.g('branch', '-qf', 'main', 'local'); x.g('checkout', '-q', 'feature');
    r = row('a foxtrot merge on the base after the PR merged: base uncertain, M0 as a guess', x, { head: x.s.F3 }, 3, 'M0');
    expect('   and its note names the two merges', /came into main through 2 merges/.test(r.note || ''), true);
    // A `git pull` merge on the branch after the tested head T: a second developer's local commit L merged
    // with T, then the PR merged. The same shape as a foxtrot, with the roles swapped.
    x = build('pullmerge', 'none');
    x.w('t.js', 'export const t = 1;\n'); x.g('add', '.'); x.g('commit', '-qm', 'T'); x.s.T = x.sha('feature');
    x.g('checkout', '-q', '-b', 'local', 'feature~1'); x.w('l.js', 'export const l = 1;\n'); x.g('add', '.'); x.g('commit', '-qm', 'L');
    x.g('merge', '-q', '--no-edit', 'feature', '-m', "Merge branch 'feature' of origin into feature");
    x.g('checkout', '-q', 'feature'); x.g('reset', '-q', '--hard', 'local');
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-ff', '--no-edit', 'feature', '-m', 'Merge pull request #1'); x.g('checkout', '-q', 'feature');
    row('a pull merge on the branch after the tested head: base uncertain, M0, never F1', x, { head: x.s.T }, 3, 'M0');
    // A branch fast-forwarded whose only merges are `git pull` merges of its own remote: no base work.
    x = build('pullff', 'none');
    x.g('checkout', '-q', '-b', 'other', 'feature'); x.w('o.js', 'export const o = 1;\n'); x.g('add', '.'); x.g('commit', '-qm', 'O');
    x.g('checkout', '-q', 'feature'); x.w('p.js', 'export const p = 1;\n'); x.g('add', '.'); x.g('commit', '-qm', 'P');
    x.g('merge', '-q', '--no-edit', 'other', '-m', "Merge branch 'feature' of origin into feature"); x.s.F2 = x.sha('feature');
    x.g('checkout', '-q', 'main'); x.g('reset', '-q', '--hard', x.s.M0); x.g('merge', '-q', '--ff-only', 'feature'); x.g('checkout', '-q', 'feature');
    x.s.F1 = x.g('rev-list', '--reverse', `${x.s.M0}..${x.s.F2}`).split('\n')[0];
    row('a fast-forward whose only merge is a pull of its own remote: M0', x, { first: x.s.F1 }, 0, 'M0');
    // A criss-cross: main merges the branch's F1 while the branch merges main's U, then F2. Both U and F1 are
    // best merge bases, with different trees: git names one by date, and the other side's work reads as new.
    const criss = (name, tieTrees) => {
      const c = build(name, 'none');
      c.g('checkout', '-q', 'feature'); c.g('reset', '-q', '--hard', c.s.F1);
      c.g('checkout', '-q', 'main'); c.g('merge', '-q', '--no-ff', '--no-edit', c.s.F1, '-m', 'main merges F1'); c.s.WM = c.sha('main');
      c.g('checkout', '-q', 'feature'); c.g('merge', '-q', '--no-edit', c.s.U, '-m', 'feature merges U'); c.s.EM = c.sha('feature');
      if (tieTrees) {
        // One level up the two best bases are WM and EM, the same tree: every diff reads the same.
        c.g('checkout', '-q', 'main'); c.g('merge', '-q', '--no-edit', c.s.EM, '-m', 'main merges EM'); c.w('later.js', 'export const v = 1;\n'); c.g('add', '.'); c.g('commit', '-qm', 'V');
        c.g('checkout', '-q', 'feature'); c.g('merge', '-q', '--no-edit', c.s.WM, '-m', 'feature merges WM');
      }
      c.w('feature2.js', 'export const g = 2;\n'); c.g('add', '.'); c.g('commit', '-qm', 'F2'); c.s.F2 = c.sha('feature');
      return c;
    };
    x = criss('criss', false);
    r = row('a criss-cross both sides merged the same way: the branch\'s merge of the two bases, EM', x, {}, 0, 'EM');
    const crissNote = (c, n) => [c.s.U, c.s.F1, c.s.EM].every((v) => (n || '').includes(c.g('rev-parse', '--short', v))) && /2 equally good merge bases/.test(n || '');
    expect('   and its note names both bases and the merge', crissNote(x, r.note), true);
    const crissOpen = x;
    r = row('   HEAD = the branch\'s own merge of the two bases (EM): never itself, base uncertain', x, { head: x.s.EM }, 3, x.g('merge-base', 'main', x.s.EM) === x.s.U ? 'U' : 'F1');
    expect('   and its note names both bases', /2 equally good merge bases/.test(r.note || ''), true);
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-ff', '--no-edit', 'feature', '-m', 'Merge pull request #2'); x.s.M = x.sha('main'); x.g('checkout', '-q', 'feature');
    r = row('   merged with a merge commit: EM', x, {}, 0, 'EM');
    expect('   and its note names the merge commit, both bases and the join', /merged by/.test(r.note || '') && crissNote(x, r.note), true);
    // The same, with main's merge of F1 holding an edit of its own: the two merges differ, so the tie stands.
    x = criss('crissevil', false);
    x.g('checkout', '-q', 'main'); x.g('reset', '-q', '--hard', 'HEAD~1');
    x.g('merge', '-q', '--no-ff', '--no-commit', x.s.F1); x.w('app.js', 'export const tax = (x) => x * 11;\n'); x.g('add', '.'); x.g('commit', '-qm', 'main merges F1, with an edit'); x.s.WM = x.sha('main'); x.g('checkout', '-q', 'feature');
    r = row('a criss-cross whose two merges differ: base uncertain, one of the two bases as a guess', x, {}, 3, x.g('merge-base', 'main', 'feature') === x.s.U ? 'U' : 'F1');
    expect('   and its note names both bases', /2 equally good merge bases/.test(r.note || ''), true);
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-ff', '--no-edit', 'feature', '-m', 'Merge pull request #2'); x.s.M = x.sha('main'); x.g('checkout', '-q', 'feature');
    row('   merged with a merge commit: base uncertain', x, {}, 3, x.g('merge-base', `${x.s.M}^1`, x.s.F2) === x.s.U ? 'U' : 'F1');
    x = criss('crissm', false);
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-ff', '--no-edit', 'feature', '-m', 'Merge pull request #2'); x.s.M = x.sha('main'); x.g('checkout', '-q', 'feature');
    const crissFirst = x.g('rev-list', '--reverse', `${x.s.M}^1..${x.s.M}^2`).split('\n')[0];
    row('   HEAD = that merge commit, with the first commit: its first parent, which holds both sides', x, { head: x.s.M, first: crissFirst }, 0, 'WM');
    x = criss('crisstie', true);
    row('a criss-cross whose two best bases hold the same tree: the base is known', x, {}, 0, x.g('merge-base', 'main', 'feature') === x.s.WM ? 'WM' : 'EM');
    // Three best bases: main and the branch each merged the other's work and a third line's G1.
    x = build('criss3', 'none');
    x.g('checkout', '-q', '-b', 'side', x.s.M0); x.w('side.js', 'export const s = 1;\n'); x.g('add', '.'); x.g('commit', '-qm', 'G1'); x.s.G1 = x.sha('side');
    x.g('checkout', '-q', 'feature'); x.g('reset', '-q', '--hard', x.s.F1);
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-edit', x.s.F1, '-m', 'main merges F1'); x.g('merge', '-q', '--no-edit', x.s.G1, '-m', 'main merges G1');
    x.g('checkout', '-q', 'feature'); x.g('merge', '-q', '--no-edit', x.s.U, '-m', 'feature merges U'); x.g('merge', '-q', '--no-edit', x.s.G1, '-m', 'feature merges G1');
    x.w('feature2.js', 'export const g = 2;\n'); x.g('add', '.'); x.g('commit', '-qm', 'F2');
    expect('three best merge bases (U, F1, G1)', x.g('merge-base', '--all', 'main', 'feature').split('\n').length, 3);
    const pick = x.g('merge-base', 'main', 'feature');
    r = row('   base uncertain, git\'s own pick as a guess', x, {}, 3, Object.entries(x.s).find(([, v]) => v === pick)?.[0]);
    expect('   and its note names the three', /3 equally good merge bases/.test(r.note || ''), true);
    x = build('open', 'merge');
    row('a branch not merged yet: its merge base, U', x, {}, 0, 'U');
    // --stale: the ref could not be fetched. HEAD holding its tip may hold newer base work too.
    r = row('   the ref not fetched (--stale), HEAD holds its tip: base uncertain, the tip as a guess', x, { stale: true }, 3, 'U');
    expect('   and its note starts with Base uncertain', /^Base uncertain: main /.test(r.note || ''), true);
    expect('   and a local base names the config as the way out', /main is a local branch .* set git\.remote /.test(r.note || ''), true);
    row('   the same with the first commit, main merged in since: still uncertain', x, { stale: true, first: x.s.F1 }, 3, 'U');
    x = build('stalecut', 'rebase');
    x.g('branch', 'old', x.s.M0);
    const old = (opts) => { const o = run(x, 'old', opts); return `${name(x, o.sha)} (exit ${o.code})`; };
    expect('a branch cut from a base newer than the last fetch: without --stale, the old tip', old({}), 'M0 (exit 0)');
    expect('   --stale: base uncertain', old({ stale: true }), 'M0 (exit 3)');
    expect('   --stale with the first commit: its parent, U, is the base', old({ stale: true, first: x.s.F1 }), 'U (exit 0)');
    x = build('staleahead', 'none');
    row('--stale, and HEAD lacks the tip: the fork point stands', x, { stale: true }, 0, 'M0');
    row('   with the first commit too', x, { stale: true, first: x.s.F1 }, 0, 'M0');
    // Cut from another branch B, which landed in main since the last fetch: HEAD lacks the stale tip U.
    x = build('stacked', 'none');
    x.g('checkout', '-q', '-b', 'stack', 'feature'); x.w('s.js', 's\n'); x.g('add', '.'); x.g('commit', '-qm', 'S1'); x.s.S1 = x.sha('stack');
    row('--stale, cut from another branch that landed since: without the first commit, the fork point', x, { stale: true }, 0, 'M0');
    row("   with it, its parent, that branch's tip", x, { stale: true, first: x.s.S1 }, 0, 'F2');
    x.g('checkout', '-q', '-b', 'stack2', x.s.U); x.g('merge', '-q', '--no-edit', 'stack'); x.s.S2 = x.sha('stack2');
    row('   a merge of other work since it: not settled, HEAD holds the tip', x, { stale: true, first: x.s.S1 }, 3, 'U');
    x = build('guessmerged', 'none');
    x.g('checkout', '-q', 'main'); x.g('merge', '-q', '--no-ff', '--no-edit', 'feature'); x.g('checkout', '-q', 'feature');
    row('--guess, and the branch is already in the stand-in: the base its merge gives, uncertain', x, { guess: true }, 3, 'M0');
    row('   on its own line with no first commit: no base', x, { guess: true, head: x.sha('main') }, 4, 'none');
    x = build('staleahead2', 'none');
    // --guess: another branch stands in for a base that is not here, so no merge base with it is certain.
    r = row('--guess, the same branch: base uncertain', x, { guess: true }, 3, 'M0');
    expect('   and its note says what stands in', /^Base uncertain: the base could not be fetched and is not here, so main stands in for it/.test(r.note || ''), true);
    row('   with the first commit: its parent', x, { guess: true, first: x.s.F1 }, 0, 'M0');
    // Another ref with the base ref's name never stands in for the remote branch.
    x.g('update-ref', 'refs/remotes/origin/main', x.s.U); x.g('checkout', '-q', '-b', 'onU', x.s.U); x.w('u.js', 'u\n'); x.g('add', '.'); x.g('commit', '-qm', 'onU');
    for (const kind of ['tag', 'branch']) {
      x.g(kind, 'origin/main', x.s.M0);
      const o = run(x, 'origin/main');
      expect(`a ${kind} named origin/main: the remote branch is read`, `${name(x, o.sha)} (exit ${o.code})`, 'U (exit 0)');
      x.g(kind, kind === 'tag' ? '-d' : '-D', 'origin/main');
    }
    // The way out a stale remote base names: the fetch.
    x.g('remote', 'add', 'origin', path.join(tmp, 'gone'));
    const wayOut = (ref) => /run `([^`]+)` in your own terminal, then start again/.exec(run(x, ref, { stale: true }).note || '')?.[1];
    expect('--stale: the note gives the fetch to run, with the ref it fills', wayOut('origin/main'), 'git fetch --refmap= --no-tags origin +refs/heads/main:refs/remotes/origin/main');
    expect('   for the long form of the ref too', wayOut('remotes/origin/main'), 'git fetch --refmap= --no-tags origin +refs/heads/main:refs/remotes/origin/main');
    const lone = path.join(tmp, 'lone');
    execFileSync('git', ['init', '-q', '-b', 'other', lone], { env });
    const l = mk(lone); l.w('x', 'x\n'); l.g('add', '.'); l.g('commit', '-qm', 'lone');
    x.g('fetch', '-q', lone, 'other:refs/heads/other');
    row('a ref with no shared history: an error', x, { ref: 'other' }, 2, 'none');
    expect('a ref that does not exist: an error', run(x, 'nope').code, 2);
    // The command line prints the sha alone on stdout, the note on stderr, and exits with the code.
    const cli = (dir, ...a) => spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--repo', dir, ...a], { encoding: 'utf8', env });
    let c = cli(merged.dir, 'main');
    expect('the command line: the sha alone on stdout, exit 0', `${c.status}|${c.stdout}`, `0|${merged.s.U}\n`);
    expect('   and the note on stderr, one line', c.stderr.trim().split('\n').length === 1 && /merged by/.test(c.stderr), true);
    c = cli(crissOpen.dir, 'main', '--head', crissOpen.s.F2);
    expect('the command line: a settled criss-cross, the sha on stdout, the note on stderr, exit 0', `${c.status}|${c.stdout}|${c.stderr.trim().split('\n').length}`, `0|${crissOpen.s.EM}\n|1`);
    c = cli(path.join(tmp, 'crissevil'), 'main', '--head', 'feature');
    expect('the command line: a merged criss-cross that stands exits 3 with a Base uncertain note', `${c.status}|${c.stderr.includes('Base uncertain:')}`, '3|true');
    c = cli(path.join(tmp, 'ff'), 'main');
    expect('the command line: exit 4 with nothing on stdout', `${c.status}|${c.stdout}`, '4|');
    c = cli(path.join(tmp, 'open'), '--stale', 'main');
    expect('the command line: --stale, exit 3 with the guess on stdout', `${c.status}|${c.stdout.length}`, '3|41');
    c = cli(path.join(tmp, 'staleahead'), 'main', '--head', 'feature', '--guess');
    expect('   and --guess', `${c.status}|${c.stdout.length}`, '3|41');
    c = cli(merged.dir, 'main', '--first');
    expect('the command line: --first with no value is a usage error', c.status, 2);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
}
// sync: leave out to here

function isMain() {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (isMain()) {
  const args = process.argv.slice(2);
  // sync: leave out from here
  if (args[0] === '--self-test') selfTest();
  // sync: leave out to here
  let repo = process.cwd(), ref = null, head = 'HEAD', first = null, stale = false, guess = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--repo') repo = args[++i];
    else if (a === '--head') head = args[++i];
    else if (a === '--first') first = args[++i];
    else if (a === '--stale') stale = true;
    else if (a === '--guess') guess = true;
    else if (a.startsWith('-')) usage(`unknown option ${a}`);
    else if (ref === null) ref = a;
    else usage(`one base ref only: ${a}`);
  }
  if (!ref || !repo || !head || (args.includes('--first') && !first)) usage();
  try {
    const r = baseSha({ repo, ref, head, first, stale, guess });
    if (r.note) console.error(r.note);
    console.log(r.sha);
    process.exit(r.code);
  } catch (e) {
    if (!(e instanceof Exit)) throw e;
    console.error(e.code === 2 ? `base-sha: ${e.note}` : e.note);
    process.exit(e.code);
  }
}
