#!/usr/bin/env node
// Generated from shared/scripts/base-sha.mjs by tools/sync.mjs. Edit the source, not this copy.
// The base sha of a QA run: the commit the branch's diff is measured from and the base code every
// attribution reads, by one rule, also once the branch is already merged into its base.
//
//   node base-sha.mjs [--repo <dir>] <base ref> [--head <rev>] [--first <sha>] [--stale | --guess]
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


function isMain() {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
}

if (isMain()) {
  const args = process.argv.slice(2);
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
