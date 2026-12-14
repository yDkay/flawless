# Phase 1: the QA digest

This file is read by the step 1 lead of a `heavy-test` run, the subagent
the orchestrator sends after pipeline step 0 (the preflight and the
state file in `SKILL.md`). You read
`<skill dir>/references/lead-brief.md` first, then follow this file to
its end without stopping. Where a line below says to publish, flip a
STEP line, or read the next phase's file, the lead brief's table says
what you do instead. Every subagent below goes out as the brief's "How
your subagents go out" says (in one message, or through its rolling
queue).
This phase is the first of four: the digest it ends with is the input
of the run phase (`references/phase-2-run.md`), whose lead the
orchestrator sends in the turn it publishes the digest.

Names used below, all from your dispatch: `<skill dir>` (the
`SKILL DIR:` line), `<repo root>` (`REPO:`), `<run folder>`
(`RUN FOLDER:`), `<remote>` and `<base>` (`REMOTE:`, `BASE:`),
`<base sha>` (the merge base on the `BASE:` line,
`references/hosts.md`, The base sha), and `<sha>`, the HEAD sha step 1
records. `<ticket folder>` is `<project home>/tickets/<TICKET>/`
(`<project home>`: the `PROJECT HOME:` line), and `<loader>` is
`"<skill dir>/scripts/qa-config.mjs"` (an executable Node script), run
from inside the checkout.

Produce the full-context QA digest for the checked-out branch (or the PR
the skill's argument names). Every behavior the change touches gets
found, every item gets verified against the code (except the variants
step 7b keeps unverified, which rest on their finder's file:line), and
no claim survives on plausibility alone. The output contract: this
digest keeps, with each bullet, the context that lets the run phase
execute and judge the test without re-deriving it from the diff.

**Who reads this digest.** Its consumer is the run phase's lead
(phase-2-run.md), which runs the digest at pipeline step 2; the
orchestrator publishes the digest as one fenced block when this step
ends. In the `dev` audience it is written for the run phase, never for
a person to act on, since the user reads the report phase's output, not
this digest. In the `qa` audience the user, a tester, also reads it as
it is published, and its Mismatch and Watch out lines are for them
(step 8). In either it is never the version to paste into a ticket or
send to a developer: those are the report phase's comments.

Four failure modes come with this digest, and the pipeline exists to
prevent all four:

1. **A wrong item**: it tests behavior the branch doesn't change, names a
   button that doesn't exist, or expects an outcome the code never
   produces. The run phase tests the wrong thing and reports a false
   result.
2. **A missing item**: the change alters a behavior the list never
   mentions. The change gets greenlit untested.
3. **A context-free item**: the item is right, but it drops the
   mechanism, a precondition, or the evidence source. The run phase
   re-derives them from scratch, or tests the surface shallowly and
   calls it a pass.
4. **A digest published more than once**: the list goes out before the
   pipeline is done, then gets corrected in public. The user cannot tell
   which version to trust, and every correction teaches them to doubt
   the whole list. See "Publish once" below.

No saving of time or tokens is worth one of these four. Within that,
spend where it buys accuracy: in subagents, whose transcripts never
enter this context, batched where one reader serves several items of
one surface (step 6); the reading discipline in step 3 protects your
context.

Some items below carry an **origin marker**, and the header carries a
**provenance line**. They are instrumentation: they let the person
tuning this skill tell which mechanism produced which item. They never
change what gets tested, and the run phase, the audit, and the pass
write-up ignore them.

## Hard constraints

This phase exists to produce a digest, not to act.
`references/rules.md` applies to this phase in full; on top of that
file:

- Do not edit, create, or delete any file in the repo.
- Do not change git state: no commit, push, checkout, stash, rebase, merge.
- Do not touch the PR or the ticket: no comments, labels, reviews,
  approvals, status changes, or edits. Only read them, as
  `references/hosts.md` says for your `CODE HOST:` and `TRACKER:` kinds.
- Do not review the code for errors, style, or quality.
- Do not propose changes, with one narrow exception: something **breaking**
  (a migration that loses data, a removed/renamed public API or route, an
  env var missing in prod, a silent behavior change for existing users) or a
  **security** concern (missing auth check, secrets in the diff, data
  exposed across permission boundaries). Flag it in one `**Watch out:**`
  line (step 8). Everything else you spot (nits, refactor ideas) is out
  of scope; leave it out. A bug you suspect in a hunk is not a note: it
  is an item that tests that behavior, with its expected result from
  the ticket, the PR, code intent, or a published standard
  (`references/comment-formats.md` 4.5).

## Publish once

The digest is one block, written once, to the step's output file, at the
end of this step (step 9); the orchestrator publishes it as one fenced
block. Nothing about the pipeline reaches the user before it.

- **Wait for every subagent.** Steps 4, 6, 7 and 7b all send subagents,
  and their results routinely contradict the draft. Do not begin writing
  while any of them is still out: they go out as the lead brief says
  (in one message, or the rolling queue), a result reaches you only
  between your tool calls, and a verdict you never waited for is one the user
  would see corrected in public.
- **No drafts, no previews.** Never write a "preliminary", "initial", or
  "working" list to the output file, and never one with a promise to
  refine it. A list the user might act on is the deliverable, whatever
  you label it.
- **No running commentary.** Nobody reads your text between tool calls;
  the orchestrator reads only your return. Write nothing between tool
  calls, and wait for a subagent only as the lead brief's "How your
  subagents go out" says.

## Steps

### 1. Find the PR

Pipeline step 0 (`SKILL.md`) already fetched the base and settled the
merge base, and your dispatch's `BASE:` line carries the merge base:
`<base sha>` is the commit every diff below starts from and every read
of the base is made at. Do not fetch again, and never compute the merge
base yourself: every lead of the run reads the same `<base sha>`, so
the digest, the run, and the audit measure the branch from one commit.
Never the tip of `<remote>/<base>`: once a PR is merged, the tip
already holds the branch's own code.

When the `BASE:` line says the fetch failed (`fetch failed, base may be
stale`), the remote-tracking refs stand as they are: still produce the
digest from them, and put one header line under the `HEAD:` line,
`Base may be stale (git fetch failed)` (step 8). When it says the base
is local (`local branch, base may be stale`), the header line is
`Base may be stale (local branch)`. Neither is ever a hold.

Record the sha now: your dispatch's `HEAD:` sha is `<sha>` for the
whole digest, the commit every read below is made at (step 4, "Reads at
the recorded sha"), and it becomes the `HEAD:` line in step 8. The
`HEAD:` line holds the short sha and nothing else on that line: the run
phase's stale guard prefix-matches it against
`git rev-parse --short HEAD`. Check the branch:
`git -C <repo root> branch --show-current` must still print your
`BRANCH:` line. When it does not, the branch changed under the run
before the digest began: return `STATUS: hold` with the reason
`branch changed` and an ASK that says what you saw, as step 4's
`BRANCH CHANGED` rule words it. HEAD moving on the same branch is no
hold for a clean tree: you read at `<sha>`, and step 8 notes the move.
With a dirty tree, a moved HEAD is a hold, by that same rule, since the
dirty files sit on top of whatever HEAD is now, and so is a tree that no
longer matches its identity file (the one your `WORKING TREE:` line
names): `node "<skill dir>/scripts/tree-id.mjs" compare <repo root> <identity file>`
exits 1 and names the files edited since the run started.

When your dispatch says `WORKING TREE: dirty`, check the branch, HEAD
and the identity file as step 4's rule says, then run
`git -C <repo root> status --short`. Source files changed there
(modified, staged, or untracked `??`; not lockfiles, not build output)
are what the app serves right now, so they are part of the change under
test: take them into the scope through `git -C <repo root> diff <sha>`
and `git -C <repo root> diff <sha> --stat`, read each untracked source
file as new code, and keep their paths, the **dirty files**, in your
scratch folder: every dispatch of steps 4 to 7b gets them. The digest
carries one extra header line under the `HEAD:` line,
`Working tree: dirty`, whenever your dispatch says dirty.

Then the PR. Your dispatch's `PR:` line names the PR pipeline step 0
found (the argument's, or the branch's), or `none`. When it names one,
read it as `references/hosts.md` says for your `CODE HOST:` kind (The
PR for this branch, by number): title, body, url, state, base and head
branch, and the author when the code host gives one. A merged or closed
PR still gets a digest; note its state in the header line.

When the `PR:` line says `none` and your code host is connected, there
is no PR yet, the normal case before code review. Put one header line
under the `HEAD:` line, `No PR yet` (step 8). Never diff against a
local base branch: it may be weeks behind and would attribute unrelated
merged work to this branch. Work from the branch's commits and the diff
from the merge base:

```bash
git -C <repo root> log --oneline <base sha>..<sha>
git -C <repo root> diff <base sha>...<sha>
```

When your `CODE HOST:` kind is `none`, there is no PR to read: work the
same way, with no header line. When it is another kind that is not
connected, the PR could not be looked for: put the header line
`PR: not read (<code host kind> not connected)` in place of
`No PR yet`, and work the same way. A missing PR is never a hold.

When pipeline step 0 found no ticket id (your `TICKET:` line is the
branch name, every `/` turned into `-`) and the PR or its comments name
one by the tracker's pattern (`references/config.md`, Ticket id),
that is the ticket you read at step 2, and its id is the `TICKET:` of
your return (step 9).

### 2. Gather every source

Collect every source before forming any opinion:

- The **full diff** from the merge base,
  `git -C <repo root> diff <base sha>...<sha>`, plus the dirty files of
  step 1, and the changed-file list
  (`git -C <repo root> diff --name-only <base sha>...<sha>`, plus the
  dirty files). Skip generated files (lockfiles, build output,
  snapshots).
- When a PR exists, the **PR description, its comments, and its review
  threads** (`references/hosts.md`, Comments, reviews, and the PR's
  media): review threads record what changed mid-review, which the
  description rarely catches up with.
- The **ticket** your dispatch's `TICKET:` line names, which pipeline
  step 0 settled (on a child ticket when the line says
  `(child of <parent>)`), or the one step 1 found, when your `TRACKER:`
  line says connected. Read it as `references/hosts.md` says for its
  kind (Reading a ticket): its description **and every comment, in
  order**. When pipeline step 0 settled on a child, read the parent's
  description and comments too, as background; the child's acceptance
  criteria are the spec. The description states what was *asked for*;
  the comments record how the direction evolved: scope cuts, "we went
  with X instead", edge cases settled in discussion, testing hints,
  follow-ups explicitly punted. When comments contradict the
  description, the latest comment wins. When the ticket names another
  ticket as the source of its criteria, read that one too, and put one
  header line under the `HEAD:` line,
  `Criteria from <that id>, named by <TICKET>`. When the tracker's kind
  is not `none` and it is not connected, proceed without the ticket and
  add one header line under the `HEAD:` line, `Ticket: not read (<tracker kind> not connected)`,
  so the final message can say so. When the tracker's kind is `none`, or
  no ticket id was found, there is no ticket: work from the PR and the
  commits, with no header line. With no PR either, the branch's own
  words are the sources of intent: read the full messages of its own
  commits,
  `git -C <repo root> log --no-merges --format='== %h%n%B' <base sha>..<sha>`,
  and, in full, each document the diff adds or changes that states a
  goal, requirements, or acceptance criteria (a spec or a goal note).
  A plan or criteria in them count as a ticket's would.
- The **media** on the ticket and the PR: read every screenshot and
  image yourself: they are small files, and reading them is part of
  reading the ticket and the PR (`references/hosts.md`, Media on the
  ticket, and the PR's media: the tracker tool's image reader when it
  has one, else fetched to `<ticket folder>/media/` with
  `scripts/fetch-media.mjs`, as that file says: never a `curl` or CLI
  command with a link in it). It fetches only from the code host's own
  hosts and the tracker's upload host; a link it answers `ask` for (any
  other host) or deletes as not an image is not yours to fetch, and goes
  under `NOTES` like a video. Videos and recordings need a download,
  which is never yours (`references/lead-brief.md`): the orchestrator's
  media reader does it.
  When your dispatch's `INPUTS` name the media reader's notes with
  `(read it when it exists)` (the download waits on the user's OK), read
  the notes at step 5 when they exist, and again before step 8 when
  they did not exist at step 5. A demo posted on the ticket or the PR
  shows the behavior that was asked for, a source like the thread
  itself, and may show a behavior no inventory listed. Otherwise, and
  for any such file the notes do not cover, list it under `NOTES` in
  your return (who posted it, when, its name and size when shown), so
  the orchestrator can ask the user.

### 3. Read the change like its author

Do not stop at hunks. For every non-generated changed file, read enough
surrounding code to answer what the change does to that file's
behavior: which functions changed meaning, what renders differently,
which gates sit around the new code (permission checks, feature flags,
plan limits, locale switches, empty states). Note every user-visible
string the change adds or edits: those exact strings are what items
will quote.

Read the project's facts once, here: `<notes>` (your `NOTES:` line:
App quirks, Words, Stakes, External services, Screens) and the seeded users,
`<loader> get users` (each `id`, `role`, and `note`). They say which
roles the run can sign in as, where the main screens are and which
roles reach them, the product's words for what the change
touches, which areas carry the most cost when a verdict is wrong, and
the outside services the stack reaches and whether a run may call each. No fact about the app comes from
anywhere but these, the code, the ticket, and the PR. With a
what-matters page (`references/lead-brief.md`), read it and its notes
here too: they feed step 7's fourth critic and step 7b's order, and
nothing before step 7, so the inventories stay blind to them.

Read at the recorded sha, by step 4's rule ("Reads at the recorded
sha"), which applies to your reading as much as to the subagents'. Read
in small pieces: line ranges around each hunk, never whole files, and
never re-read what this session already read. Pipe anything verbose
through `head` or `grep` in the same call. Depth of understanding is
the goal, not output volume.

Write what this reading gives you (the states, the roles, the gates,
the "what happens when" questions) into a list of **open questions**,
in your scratch folder (`references/lead-brief.md`), each written as a
user would ask it, without file names or code identifiers: the intent
inventory must not learn the diff from them. That list has one use: it
is handed to the inventories of step 4 and to the coverage critic of
step 7 as a *second pass*, after each subagent has written its own
list. The most-informed reader of the change is also the most
anchored one, and a subagent that reads your questions first finds your
answers.

### 4. Four blind inventories, in parallel

Every subagent of this phase writes to `<run folder>/agents/`, outside
the repo (`mkdir -p <run folder>/agents` when it is missing). Every
dispatch in steps 4 to 7b carries: its agents file,
`<run folder>/agents/<label>.md`, by full path; `<skill dir>` written
out when the subagent runs one of the skill's scripts; the fields it
returns (given with each dispatch below); and the subagent's rules of
this paragraph, in your words or in its kind's shared header
(`references/lead-brief.md`), since no brief file carries them in this
phase. The rules: what it writes, what it returns and how, what it does
when the write is refused, the helper rule (`SKILL.md`, Subagent
returns: a helper subagent it sends never gets `run_in_background:
true`, and one that comes back as a launch notice is waited for between
tool calls, with `bash "<skill dir>/scripts/qa-wait.sh" --idle 60`
(Bash timeout 90000) when there is nothing else to do, before the
return block, the marker, or the end of its turn), and
that its last action is to touch
`<run folder>/agents/<label>.done`. The subagent writes its evidence
there (for each item, what it read or ran: file:line, quoted code, each
command and its output, and what that showed). Its return is only
those fields, each list field written `none` when empty, ending with
the line `FILE: <that path>`; `none` fields plus the `FILE:` line are a
complete return. It writes the return at the end of the agents file,
after a line that reads exactly `RETURN`, touches the marker, and
replies with only its `FILE:` line; you read the block with
`returns.sh` (`SKILL.md`, Subagent returns). The labels
are `digest-inv-behavior`, `digest-inv-intent`, `digest-inv-blast`,
`digest-inv-data`, `digest-verify-b<j>` (a verifier batch),
`digest-verify-<k>` (one item sent alone) and `digest-verify-<k>-second`
(step 6), `digest-critic-coverage`, `-filewalk`, `-premortem`
(step 7), and `digest-variants-b<j>` (step 7b). A label never contains
the words `report`, `summary`, `findings`, or `analysis`: Claude Code
keeps names that start with one for the main session. A
subagent whose write of its agents file is refused anyway touches the
marker, replies with its whole return inline, says so in one line, and
never writes the file some other way. A dispatch never writes a path an
earlier dispatch wrote: a re-dispatch adds `-r<j>`
(`digest-verify-7-r2`). A reply that is only the platform's refusal
notice, or is empty, is checked on disk first, and a return with a
named field missing, or an empty one with no complete block on disk,
is re-dispatched, as `SKILL.md`'s "Subagent returns" says; a refused
one with no complete block never is. When that re-dispatch fails too,
or a refusal left no block, the step goes on without it, by kind: an inventory's list is
missing, and your return names it under `BLOCKED`
(`Inventory failed every retry: <label> (its list is missing)`); a
first verifier counts as a verdict without an artifact (step 6); a
second verifier counts as no second opinion, so the drop is not applied
and the item stays with `Digest verification: none.`; a critic counts
as `PROPOSALS: none` (step 7); a variant finder's parent with no block
gets no variants (step 7b). You open an agents file only when a rule
below needs what it holds, and then only that part.

**Reads at the recorded sha.** Every dispatch in steps 4 to 7b that
reads code (all but the intent inventory) carries the repo root, the
branch, `<sha>`, `<base sha>`, and the dirty files when there are any,
and the subagent reads the code at `<sha>`, never
the working tree, so a branch switch or an edit in another terminal
cannot change what it reads: `git -C <repo root> diff <base sha>...<sha>`
for the change, `git -C <repo root> show <sha>:<file>` for a file on the
branch, `git -C <repo root> show <base sha>:<file>` for the base,
`git -C <repo root> grep -n -F '<string>' <sha>` for a literal, and
`git -C <repo root> ls-tree -r --name-only <sha>` to find a file (each
with `-C`, since a subagent's working directory does not carry over
between Bash calls). Never a checkout. The one exception is a dirty
file of step 1: it is in scope as it stands in the working tree. A
subagent that needs one first checks that
`git -C <repo root> branch --show-current` and
`git -C <repo root> rev-parse --short HEAD` still give the recorded
branch and `<sha>`, and that `node "<skill dir>/scripts/tree-id.mjs" compare <repo root> <identity file>`
prints `same`, then reads that file from the working tree
(`<repo root>/<file>`), and on a mismatch stops and returns
`BRANCH CHANGED: <what it saw>` in place of its fields. Every other file
it reads at `<sha>`. On a `BRANCH CHANGED` return, send nothing new and
let what is in flight return. Then return `STATUS: hold` with the
reason `branch changed` and an ASK that says what the subagent saw and
gives the user two choices: check out the recorded branch again, so
HEAD is `<sha>` with their uncommitted edits as they were, and say
"continue"; or say "abandon" to drop this run and start `/flawless:heavy-test` again
on what is checked out now. When your `RESUME:` brings their answer, a
checkout that gives the recorded branch and `<sha>` back (and the
dirty files as the identity file has them) gets the
subagent re-dispatched with `-r<j>`; anything else is the same HOLD
again, with what you now see, since this run's digest is the digest of
`<sha>`.

Send four fresh subagents (the Agent tool, four calls in one message),
each an inventory dispatch. Each sees only
its own slice; that blindness is the point: it stops one narrative from
anchoring all four. The four differ in *procedure*, not only in input:
readers who walk a different procedure find different things.

- **Behavior inventory**: gets the diff and repo access, but no ticket
  or PR narrative. Lists every user-visible behavior this change adds,
  alters, or removes. For every hunk that reaches a user it writes one
  **before/after pair**: `before:` what the base does (read with
  `git -C <repo root> show <base sha>:<file>`, never a checkout),
  `after:` what the branch does, `who notices:` existing users, new
  users, or a role. A hunk with no user-visible before is labeled
  `new`. The pairs are the raw material for the silent-change rule in
  step 5: a reader that only describes the code as it now stands
  describes the feature, not the change, and behavior changes for
  existing users are what checklists most often miss.
- **Intent inventory**: gets the ticket thread when it was read, the PR
  description and comments when there is a PR, the branch's commit
  messages, and, with neither a ticket nor a PR, the full text of each
  document step 2 read as a source of intent, but no other part of the
  diff. Lists everything that was promised, everything
  cut or punted, each case of a test plan, with where it sits and who
  wrote it when a comment shows that, and any testing hints or edge
  cases settled in discussion.
- **Blast radius**: gets the changed-file list and repo access. Its
  first move is the history script, run after `cd <repo root> &&` in
  the same Bash call (the script finds the repo from its working
  directory, and a subagent's working directory does not carry over
  between calls), with the merge base and the changed files passed as
  arguments:
  `cd <repo root> && bash "<skill dir>/scripts/change-history.sh" <base sha> <file> ...`,
  the files being those of
  `git -C <repo root> diff --name-only <base sha>...<sha>` without the
  generated ones (lockfiles, build output, snapshots), plus the dirty
  files. Passing the files keeps the list at the recorded sha; passing
  `<base sha>`, never `<remote>/<base>`, keeps the history the base's:
  once a PR is merged, the tip of the base holds the branch's own
  commits, which would count as churn.
  The script prints, per changed file, the commits on the base in the
  14 and 56 days before the base commit, the distinct authors in the 90
  days before it, the fix/bug/revert commits in the 180 days before it,
  the days from the file's last change to the base commit, and the five
  files that most often change together with it. Then the
  subagent maps what else shares the changed code: callers, importers,
  shared components, altered queries or endpoints and their other
  consumers. For each candidate flow it counts the **dependency
  distance**: the import hops from a changed file up to the entry point
  the user reaches (a route, a page, a top-level component, an API
  endpoint, a scheduled job), following imports upward, as a range when
  unsure. The lower bound decides the ranking and the cutoff. It ranks
  the pre-existing flows at risk by distance first (two hops or fewer
  at the top), then commits in 56 days, then fix commits, then three or
  more authors in 90 days (the script's `authors90`) as a tie-breaker,
  and drops candidates whose lower bound is beyond ten hops: that far
  out, things hardly ever break. It returns the ranked list with the
  numbers and the entry path of each flow, plus the **co-changed files
  the branch leaves untouched**: a file that usually changes together
  with a changed one and did not this time is a candidate for a missed
  update.
- **Data, state and users inventory**: gets the behavior inventory's
  inputs (diff and repo access, no narrative) and walks a fixed
  procedure per hunk that reaches a user, in this order: (1)
  **cardinality**: zero, one, many, the maximum, and records created
  before this change existed; (2) **lifecycle**: create, edit, delete,
  cancel midway, undo, retry and double-submit; (3) **actors**: two
  users of the same role on different objects, a lower role, the actor's
  own object against another's; (4) **time**: time zone, DST, scheduled
  jobs, expired or timed-out state; (5) **sibling consistency**: which
  existing feature does the same thing, and whether it now behaves
  differently. It returns only items that name the hunk they trace to,
  each as a test with an expected result, and it returns nothing for a
  walk step that finds no hunk-bound case: an empty step is a fine
  result. These are the angles the code never makes explicit, which is
  why a reader that starts from the code's branches misses them.

Every inventory dispatch has two parts, in this order: the mission with
its inputs, its agents file, and the fields of its return, then a heading
`Also check, after your own list is written` with every step 3 open
question; the subagent skips the ones outside its slice. The subagent
writes its list first and only then works the questions, adding what
they turn up as separate items.

Each inventory returns its list, one line per item: the behavior
inventory its `before / after / who notices` pair with file:line; the
intent inventory each promise, cut, test plan case, and testing hint; the blast radius
each flow with its distance, commits in 56 days, fix commits, authors
in 90 days, and entry path, then the co-changed files the branch left
untouched; the data, state and users inventory each test with its
expected result and its hunk. Items the `Also check` questions turned
up are marked as such, and an empty list is written `none`.

### 5. Reconcile into a draft

Merge the inventories. Each combination means something different:

- **A test plan** (a list that says what to test, from anyone on the
  team, in the ticket, its comments, the PR, or the branch's own words,
  headed "Test plan", "How to test", "QA", "Testing", "Steps to test",
  or plainly written as one; the latest wins when there are several,
  unless a later one says it adds to the earlier) → number its cases in
  order, its Regression and Optional lines included, and give every case
  at least one core item, tagged as step 8 says. The case says what must
  be covered, and the item is yours, written like any other: the real
  labels, sharper inputs, split or merged as the test needs. Who wrote a
  case changes nothing. Only a later comment that cuts a case takes it
  off the list. A case the code does differently stays an item under
  the mismatch rule of step 6, with its **Mismatch:** line, and a case
  whose surface does not exist leaves the list only through step 6.
  Acceptance criteria alone are not a plan: they are promises.
- **Promised and implemented** → core items.
- **Implemented but never mentioned** in ticket or PR → items too.
  Undocumented changes are prime QA targets, and a *silent* behavior
  change for existing users is also a **Watch out:** candidate. The
  behavior inventory's pairs make these mechanical: every pair whose
  `before` differs from its `after`, whose `who notices:` names existing
  users, and that no ticket or PR mention covers, is a silent change.
- **Promised but absent from the diff** → never an item (it would fail
  for the wrong reason). Write it as a **Mismatch:** line instead; it is
  what the change's author needs to hear.
  **Promised and implemented differently** is not this case: it stays
  an item with the ticket's or the PR's expectation under the mismatch
  rule of step 6, is expected to fail at run time, and gets its
  **Mismatch:** line as well.
- **Cut or punted** per the comments → stays off the list.
- **Blast radius, top-ranked** → the one **Regression:** bullet; the
  next candidates become **Optional:** bullets when worth a look. A
  co-changed file the branch left untouched becomes an Optional bullet
  on the flow it serves, or feeds the **Mismatch:** line when the
  ticket promised the behavior that file carries.
- **Data, state and users items** → items, on the same footing as
  behavior items, tagged `data-state-users` (the origin marker of step 8).

Then two passes over the draft, before any item goes to a verifier:

1. **Redundancy and combinations.** Items that differ only in the value
   of one variable collapse into one item that lists the values worth
   trying: the boundary and the zero, one, many cases. A combination of
   three or more variables stays only when a hunk names that
   combination; otherwise it goes to **Optional:**. Failures live in one
   variable or in a pair far more often than in triples, and the run
   pays for every triple it carries. When a merge joins items from
   different mechanisms, the merged item counts for, and carries the
   marker of, the earliest mechanism in the provenance line's order.
2. **Credibility.** An **Optional:** bullet no stakeholder would raise
   if it failed is cut.

### 6. Verify every draft item adversarially

No item reaches the final digest unverified (except the variants step
7b keeps unverified), and you never verify your own draft. Group the
draft items into batches of up to six, items on the same surface
together, so one verifier reads that code once, and send one fresh
verifier per batch, side by side, each a verifier dispatch
(`references/models.md`). Each gets, per item, its number and exact
text, then, once, the repo root, the branch, `<sha>`, `<base sha>`, the
dirty files when there are any, the PR number when there is one with
the command that reads its body and comments for your code host kind
(`references/hosts.md`), the absolute path of
`<skill dir>/references/comment-formats.md` (its section 4.5 says what
counts as a standard, for a `Source: standard` claim), and its agents
file, `digest-verify-b<j>.md`
(`<j>` the batch's number), and none of your own conclusions. `<k>` is
an item's number: the draft items are numbered in order, and each
proposal a step 7 critic or a step 7b variant finder returns takes the
next free number, so no two items share one. The verifier's mission is
to **refute** each item on four axes:

1. Does the branch change what this item tests? Find the hunks.
2. Are the named surfaces real? Grep every quoted label, route, field
   name, and message as a literal string: "Click \"Export\"" is wrong if
   the code ships "Download".
3. Is the expected outcome what the code produces? Trace the logic,
   including permission/flag/empty-state gates; an item can be right for
   an admin and wrong for the tester's account.
4. Is it executable as written? Hidden preconditions (a role, seed data,
   an env var, a flag) get folded into the item's wording or the item is
   rewritten around them.

**Each item on its own, inside its batch.** A verifier that reads ten
items lets the first ones set its threshold for the rest, and the later
ones get the leniency the earlier ones earned. So a batch's verifier
settles each item on that item's own evidence before it reads the next:
its hunks, its greps, its artifact, never "as above" or "same as item
3". A batch is a way to read shared code once, never a shared verdict.

**Every verdict carries its artifact.** A keep quotes the hunk that
makes the item real, or, for a **Regression:** bullet, the shared path
(file:line) from a hunk to the flow. A correction quotes the grep output
or the file:line behind the new wording. A drop quotes the evidence that
the branch does not change what the item tests, or that the surface does
not exist. The artifact (the quoted hunk, the grep output) goes to the
verifier's agents file, under the item's number, and the verifier
returns one block per item, in the batch's order:
`NUMBER: <k>`;
`VERDICT: keep, corrected, drop, or mismatch`;
`ANCHOR: <the one file:line or grep line the artifact rests on, or none>`;
`ITEM: <final text>` when corrected or mismatch; and
`MISMATCH: <the ticket or PR says X; the code does Y at file:line>` for
mismatch. A batch whose return is missing an item's block is
re-dispatched once for those items, as one batch (`-r<j>` on its
label); when that fails too, each item still without a block goes out
alone (`digest-verify-<k>`), so one item that trips a failure does not
take its batch with it. `ANCHOR: none` is a verdict without an
artifact. A verdict without an artifact is not a verdict. Treat the
item as `keep, unverified` and re-dispatch it alone to a fresh
verifier, as `SKILL.md`'s "Subagent returns" says (`digest-verify-<k>`,
with the next `-r<j>` on a further re-dispatch). When the last one
returns no artifact either, keep the item and append the clause
`Digest verification: none.` to its execution context, before the
Source sentence. The audit phase strips context clauses and derives a
blind expectation for every item it re-checks: each ❌ and ⬜, each thin
✅, and each ✅ its pass-claim check takes, which always includes a ✅
whose item carries this clause (phase-3-audit.md step 6). So an
unverified item costs a re-check, not a false result. A verifier that keeps an item on its form alone
(confident mechanism prose, a file:line reference present) has checked
nothing: it must re-derive the file:line itself.

**A drop needs a second opinion.** A refuting verifier finds fault in
correct items often enough to matter, and a false drop is a missing
item, the failure this phase exists to prevent. A test plan case leaves
the list on one ground only, that the surface it names does not exist at
`<sha>`: a verifier's drop on any other ground reads as `keep`. No drop
is applied
on one verifier's word: send the item to a second fresh verifier,
with the inverted mission, "find the hunk and the surface that make this
item real, with file:line, or say that none exists" (for a test plan
case, the surface alone). The second
verifier's agents file is `digest-verify-<k>-second.md`, and its return
is `VERDICT: real or none`, `ANCHOR: <for real, the file:line of
the hunk; for none, the grep or search line that came up empty>`, and
`ITEM` when real; its `ANCHOR: none` is a verdict without an artifact,
re-dispatched as above; when the last re-dispatch returns none either,
the drop is not applied and the item keeps `Digest verification: none.`
Neither verifier sees the other, and neither sees your conclusions.
Decide on the two artifacts, never on the arguments: open the two agents
files, only the part that holds each artifact. When the second finds a
real hunk and surface, the item stays, with its wording corrected by
what it found; when it finds none, the item is dropped, and a test plan
case gets its **Mismatch:** line in step 8, so it is never lost. Record
each
drop in your scratch folder with both artifacts, naming by full path
the two agents files that hold them
(`<run folder>/agents/digest-verify-b<j>.md`, or
`digest-verify-<k>.md` when the item went alone, and
`<run folder>/agents/digest-verify-<k>-second.md`, with the `-r<j>` of a
re-dispatch when one wrote them); the provenance line counts the
confirmed ones as dropped and the reversed ones as rescued.

**The expectation is not the code's to rewrite.** When an item's source
is `ticket`, `PR` or `commit or doc` and the code produces something
else, the verifier may not correct the expected result toward what the
code does: that is a `mismatch` verdict. The item keeps the ticket's,
the PR's, or the commit's or document's expectation and its source,
and step 8 writes a **Mismatch:** line for
it ("the ticket says X; the code does Y at file:line"). The one way out
is the record, and you check it yourself when a `mismatch` verdict
comes back (the verifier has the PR, not the ticket): when the PR or a
later ticket comment documents the change of direction, rewrite the
expectation to it and set the source to the record that documents it,
`PR` or `ticket`. A `standard` source is not rewritten toward the code
either, and gets no **Mismatch:** line: when the code does otherwise,
the item runs as written and is expected to fail, unless the ticket,
the PR, or a comment at that code says this control departs from the
standard on purpose, naming it (`references/comment-formats.md` 4.5);
then the item takes that record's expectation and source. Only an item whose source is `code intent` or
`inferred` may have its expected result rewritten from the code, and
the rewrite cites the hunk. An expectation rewritten to match the
implementation is how a bug becomes the spec. So even for those, a
rewrite never makes the item accept what a person would call broken in
text the product's UI shows a reader: markup or code shown as text
(`<main>`, `<p id=`, raw JSON, escapes such as `&amp;`), a placeholder
value (`undefined`, `null`, `NaN`, `[object Object]`), or text lost or
garbled. An API, DB, or log read, and a view whose purpose is to show
code (a source or properties view, a code block, a JSON field), are not
such text. When the code produces such text, the item keeps the
readable result, and the verifier writes what the code does in its
artifact.

In this phase the verifiers also check the context clauses: a
mechanism claim ("the lookup does not strip the suffix"), a file:line
reference, or a "no test covers it" note is a claim like any other, and
a wrong one poisons the run phase's judgment. The expectation source is
a claim too: a bullet closing `Source: ticket.` must point at a
criterion that says it, a `Source: commit or doc.` names the commit or
the document and points at the line that says it, a
`Source: standard (<the standard and its rule>).` names a published
standard whose rule sets this result for this kind of control, with
nothing in the ticket, the PR, or a comment at the code saying this
control does it another way on purpose (`references/comment-formats.md` 4.5, What counts as a
standard; how other apps behave is not one), and an expectation
nothing backs closes
`Source: inferred.`, never `Source: code intent.` or a standard it
does not name. The verifier is told
three conventions: the **Regression:** bullet's `code intent` is the
base branch's behavior, the mismatch rule above, and the broken-text
rule above. Apply the verdicts: keep confirmed items, apply
corrections, drop what the second verifier could not rescue.

### 7. Run the completeness critics, once

Each critic is a fresh subagent with the full diff, the list with every
item kept so far, and one question. Anything it finds becomes an item
**only if it traces to a real hunk or a real shared code path**;
padding fails the user as surely as a gap does. Critics that share a
question and a list find the same things, so three framings run side by
side, each with its own question, one round only:

1. **Coverage**: *what user-visible change or at-risk flow does this
   list not cover, and which case of a test plan has no item that really
   tests it?* A plan case needs no hunk to become an item. The coverage
   critic also gets the test plan's cases and the step 3 open
   questions, under `Also check, after your own list is written`, the
   same way as step 4.
2. **File walk**: *for each changed file, list the flows that reach it
   and check that each has an item.*
3. **Pre-mortem**: *this branch shipped and broke an existing
   customer's flow; name the item that would have caught it, tied to a
   hunk.* This framing yields more candidates and more padding than the
   others; the hunk rule does the filtering.

**The rules check**, with a what-matters page, before the framings go
out (`references/what-matters.md` 6.9). For each `RULE` line of the
match output, of the page or of a note you read, that this change can
reach, write one line into `<run folder>/page-rules.md`: the rule with
who stated it and when, then `due` (the script's word, with its date),
`set aside: "<the record's words>" (<where>)` when the ticket, the
PR, the test plan, a commit message or a document of the branch says
otherwise for this change, or `stands`. A rule that is set aside is
tested by what the record says, never by the rule. With no rule the
change can reach, the file holds the one line `none`.

**With a what-matters page**, a fourth framing runs beside the three,
by the same rules (`references/what-matters.md` 6.2):

4. **Page**: *which of these lines can this change reach, with no item
   on the list that tests it?* Its dispatch carries, under
   `Also check, after your own list is written`, the page's Go deep
   here and Must hold lines and the What matters, Must hold and Where
   it broke before lines of the notes you read, each with its source. A proposal names the line
   it answers, quoted, beside its hunk or shared path, and passes the
   same rule as any other: no hunk or shared path, no item. Its agents
   file is `digest-critic-page.md`.

A kept proposal of this framing takes the source its expectation has
on the rungs, like any item: a page line is not a source, so one that
nothing else grounds is `inferred`. One exception: an item that tests
a Must hold rule which `page-rules.md` marks `stands` takes the source
`rule`, with the line and who stated it. Write each kept one into
`<run folder>/page-items.md`, one line: its flow name, then the page
line with its source. With `PAGE: none` there is no fourth framing and
no such file.

Send the framings at once, fresh subagents in one message, each a
critic dispatch (`references/models.md`), each reading the code at
`<sha>` by step 4's rule. Each dispatch names its agents file
(`digest-critic-coverage.md`, `digest-critic-filewalk.md`, or
`digest-critic-premortem.md`) and one field in its return:
`PROPOSALS:`, one line each with the hunk or the shared path's
file:line, or `PROPOSALS: none`. The critics in flight are a wait, as
step 4's inventories are: never end your turn while they run
(`references/lead-brief.md`, How your subagents go out).

A critic's proposals go through step 6 as soon as that critic returns,
without waiting for the other two: one verifier batch for them (more
than six split the way step 6 splits), and the second opinion on a
drop. A proposal that duplicates an item on the list is not verified
again. A proposal that matches another critic's proposal waits for that
proposal's verdict. When the matched proposal is kept, the new one is a
duplicate. When the matched proposal is dropped, compare the new one
with the drop's artifacts (its two agents files); one that names
another hunk or surface gets its own verifier. A kept proposal carries
the origin marker of the earliest framing that proposed it, in the
order coverage, file walk, pre-mortem, page, so the marker never depends
on which critic returned first, and an item marked `page` is one only
the page brought.

Step 7 is settled when every critic sent has returned and every
proposal is resolved. A failed critic is re-dispatched as `SKILL.md`'s
"Subagent returns" says, with `-r<j>` on its label; one whose last
re-dispatch fails too counts as `PROPOSALS: none` and is named under
`BLOCKED` in your return with its framing. There is no second round,
whatever the first finds: when one was measured, its items found
nothing, and it cost another round of critics and verifiers.

### 7b. Add variants

This step runs once step 7 is settled, on the list as it then stands.

A variant is an item reached another way. Re-tests keep finding defects
the first run had in front of it, reached by a way the run never took.
In each such case the item was on the list and passed, and the defect
sat on another side of the same code. Variants make the run take the
paths the user takes, and the data that takes the code's other branch,
not only the one the item names.

**Which items get variants.** An item is a parent when its source is
`ticket`, `PR`, `commit or doc`, `code intent`, or `standard`, and it is not an
**Optional:** bullet. An inferred item gets none: a failure there can only become a
question.

**The five kinds.**

1. **Input method**: the same action by mouse, by keyboard (Enter,
   Space, a shortcut), or by paste or drag, where the code handles that
   input on a path of its own (a key handler, a paste handler),
   including key handling inside a library component the hunk puts the
   control on (cite its file in the dependency folder, such as
   `node_modules`). A key the product never documents still counts
   when a standard gives it to the control (Space and Enter on a
   button, Escape on a modal dialog); its source then says so (the
   variant's source, below). Pick an action whose effect can be counted (an
   insert, a delete, a toggle) and state the count in the expected
   result ("exactly one row is added"): an action that runs twice
   shows only on a counted action.
2. **Way in**: the same action from another entry point: toolbar,
   context menu, menubar, mobile, an agent or API call, a second code
   path to the same result.
3. **Text**: the same action on text the changed code handles in its
   own way: non-ASCII (ß, Greek, accents, emoji), very long, empty or
   only spaces.
4. **Viewport**: the same action in the mobile layout or a narrow
   window, where the hunk has a mobile or responsive branch.
5. **Condition**: the same action with the data, role, count, or state
   that takes the other side of a check on the item's code path: an
   early return, a skip when nothing changed, a role, flag, or type
   test, a count of none or one, including a check inside an unchanged
   helper the hunk calls. An action whose result equals what is already
   there (the same value picked again, a new format that renders the
   same text, a save with no edit) is such a side. Never the other side
   of a check the parent exists to test (a gate, a refusal, a locked or
   empty state): there the parent's result is wrong by design, and that
   side is another item's.

**The finders.** Group the parents into batches of up to six on one
surface, as step 6 groups items, and send one fresh subagent per batch,
side by side in one message, each a variant-finder dispatch
(`references/models.md`). Each gets, per parent, its number and full
text; then, once, the repo root, the branch, `<sha>`, `<base sha>`, the
dirty files when there are any, the PR number when there is one with
the command that reads it, the five kinds as written above, the
absolute path of `<skill dir>/references/comment-formats.md` (its
section 4.5 says what counts as a standard, for a way in's source), its agents
file `digest-variants-b<j>.md`, and none of your own conclusions. It
reads the code at `<sha>` by step 4's rule. Its mission, per parent: find the other ways a user reaches the
behavior the item tests, among the five kinds, and propose at most two,
the two most likely to behave differently from the item as written (a
way in with a handler of its own before one that shares the item's
code; for a condition, a side of a check that the item's data never
reaches). Each proposal traces to a real hunk, or to a real shared code
path from a hunk (the critics' rule), and names the file:line of the
code that handles that input, way in, text, or layout, or of the check
a condition turns on. A way that runs exactly the item's code, on the
same side of every check, adds nothing and is not proposed. The next
three rules are the variant convention. **Its expected result is the
parent's.** A check in the code that makes this way behave differently
never sets it, since that difference is what the variant tests: only
the ticket, the PR, a commit message, a comment at the check, or a test
that pins that side makes a different result the expected one, and the
variant's test sentence then names that record. A record counts only
when it names this variant's way in or data; one that explains the same
branch for another reason (a commit that skips a write "when nothing
changed" for a field that was never filled) does not. **Its source**
has two halves, and the variant takes the weaker of them in the
ledger's rung order (ticket, PR, commit or doc, code intent, rule,
standard, inferred): the parent's source, for the result, and the way in's, for
why this way must give that result. The way in's source is the
parent's own when the variant changes only the data, the text, the
window size, or the condition the action meets (a condition's check is
not what the action is for, so the parent's result still holds);
`ticket`, `PR`, or `commit or doc` when that record names this way in;
`code intent` when the handler for this way in exists to produce that
result; `standard (<the standard and its rule>)` when a published
standard gives this way to the control (`references/comment-formats.md`
4.5: a button activates on Enter and on Space, a modal dialog closes on
Escape); and `inferred` otherwise. A part of the expected result the
parent does not state (no text cut off at 200% zoom) takes a
source of its own by the same rungs. So the arrow keys in a group of
radio buttons whose parent saves a choice by the PR close
`Source: standard (WAI-ARIA radio group pattern: the arrow keys move
the choice).`: the PR sets the result, and only the standard says the
arrow keys must reach it. A variant never borrows its parent's source
for a way the parent's record does not name. **Its test stands alone:** it states the action
in full, as a user does it from the variant's own starting state, the
data or user it needs included, never "the same action" or "as the
item above", since the audit re-runs it alone, in fresh browsers, from
its test sentences only. Each parent is settled on its own evidence, as
a verifier settles an item (step 6). The finder writes its evidence to
its agents file and returns, in its return block, per parent in the
batch's order,
`PARENT: <k>` and then up to two lines,
`VARIANT: <kind> | <the test: the action reached this way, then the expected result> | <file:line> | <source, in step 8's fixed form>`,
or `VARIANTS: none`, and ends with `FILE: <its agents file>`. A batch
missing a parent's block is re-dispatched for those parents, as one
batch (`-r<j>` on its label), as `SKILL.md`'s "Subagent returns" says,
with its retry count; a parent still without a block after
the last try gets no variants and is named under `BLOCKED` in your
return with its number, as a failed critic is.

**Duplicates first.** A proposal is a duplicate only when an item
already on the list checks this parent's expected result reached that
way or with that data (the parent itself already says "by keyboard", or
another item tests the same result through that way in); it is dropped.
An item that uses the same way in or the same data for another behavior
does not make it one: crossing two items' conditions is what a variant
is for, and two items that each pass can hide a defect where they
cross.

**Keep them on their evidence.** A parent keeps **one** variant. Settle
each proposal's source first: the one its finder returned, except that
you check a `ticket` or `commit or doc` source against the ticket, or
that commit or document, yourself, as you check a `mismatch` verdict,
since the finder has the PR and not the ticket, and a `standard`
source as step 6's verifiers check one (a published standard, named,
whose rule covers this kind of control).
When the ticket does not cover that way or that data, the source is
`code intent`, `standard`, or `inferred` by the finder's rule. Then the parent keeps
the first its finder listed that is not a duplicate and whose settled
source is not `inferred` (an inferred variant's failure can only become
a question, so it is a cost with no defect at the end). A run keeps at
most **40** variants in all: when its parents would keep more, the
variants of `ticket`, `PR` and `commit or doc` parents are kept first,
then those of `code intent` parents, then those of `standard` parents,
each in list order, until 40. With a what-matters page, inside each of
those three groups the variants of parents that step 7's page critic
brought, or whose files sit in an area the match output marks `deep`,
come first. A
kept one takes the next free number and is kept on its finder's file:line, with no
verifier, and the clause `Digest verification: none.` in its execution
context, before the Source sentence, as step 6 marks an unverified
item. A wrong variant costs a re-check, not a false defect: its ❌
reaches the audit, which re-derives the expectation blind
(`phase-3-audit.md`, phase 3 step 2), and its ✅ is kept as any ✅ is.
The limits are for the run's length: on a large digest, two variants
for every parent can more than double the items of a run phase that
already takes hours, and a verifier for every variant would add a batch
per six of them to every digest; the finder's file:line and the audit
are the check here.

**Write them.** A kept variant is a bullet of its own, placed right
after its parent, its flow name the parent's with the kind added,
`**<parent's flow name> (variant: <kind>):**`, the kind written
`input method`, `way in`, `text`, `viewport`, or `condition`. It is
written like any bullet (step 8's anatomy), with the origin marker
`Origin: variant, <kind>.` The run phase numbers it after its parent
(`7v1`) and runs it in its parent's group (`phase-2-run.md`, phase 2
step 3).

### 8. Write the digest

**Gate:** before writing a word of it, confirm that every subagent from
steps 4, 6, 7 and 7b has returned and that its verdicts are applied.
If one is still running, you are not at this step yet; wait.

Use this skeleton:

```markdown
**PR [#<number>](<url>): <title>** (<author> → <base branch>, <state, only when not open>)

**HEAD:** `<short sha>`

**Provenance:** <one line, see below>

**What it's for:** <1 to 2 sentences: the essence of what this change does
for the user.>

**How to test:**

- **<Flow name, 1 to 4 words>:** <the test, then its execution context;
  see the bullet anatomy below.>
- <...>
- **Regression:** <the nearest pre-existing behavior still works unchanged.>
- **Optional:** <secondary surfaces worth a quick look: mobile, PDF, etc.>
```

Header fallback: with no PR, lead with **`<branch>` → <base branch>** as
the title line; invent nothing. The `**HEAD:**` and `**Provenance:**`
labels are written exactly so: the orchestrator checks the output file
for both.

The `HEAD:` line is the stale guard's anchor: the run phase
(phase-2-run.md) compares the line's sha to the commit the run is on,
and the audit phase (phase-3-audit.md) reads the line to tell whether
the run re-verified the digest. It carries the sha recorded in step 1,
the commit the diff was taken from, not whatever HEAD is when you
write: a pipeline runs long enough for a fixup commit to land, and
stamping the newer sha would let the guard pass on code the digest
never saw. Run `git -C <repo root> rev-parse --short HEAD` once more
before writing; if it no longer matches, keep the step 1 sha and add
one line under it:
`HEAD moved during the pipeline (now <new sha>); the run phase must
re-verify.` The header's other one-liners also go under the `HEAD:`
line, inside the block, one line per case: `No PR yet` or
`PR: not read (<code host kind> not connected)` (step 1),
`Base may be stale (git fetch failed)` or
`Base may be stale (local branch)` (step 1), `Working tree: dirty`
(step 1), `Ticket: not read (<tracker kind> not connected)` (step 2),
`Criteria from <that id>, named by <TICKET>` (step 2), and
`Test plan: <where it sits, with who wrote it when a comment shows
that>, <n> cases` (step 5). Write the
`not read` and `Base may be stale` lines exactly in these forms: they
are blockers for the final message (`phase-4-report.md` names
`Ticket: not read`; `PR: not read` and `Base may be stale` are not
named there).

The `Provenance:` line is the digest's instrumentation, one line, in
this fixed form and order, counting the items that reached the final
list by the mechanism that first surfaced them, then the verification
counts (Regression and Optional bullets count as items; a merged item
counts once, for the earliest mechanism in this order):
`behavior <n>, intent <n>, blast radius <n>, data-state-users <n>,
critic <n> (coverage <n>, file walk <n>, pre-mortem <n>);
checked <n>: verified <n> (keeps with an artifact), unverified <n>,
corrected <n>, dropped <n> (drops a second verifier confirmed), rescued
<n> (drops a second verifier reversed), mismatches <n>`. `checked` is
every item and critic proposal a verifier judged, each counted once by
its last verdict, so the six counts after it add up to it. With a what-matters
page, the critic part ends `, pre-mortem <n>, page <n>)`. Right after the critic
part comes `variant <n> (input method <n>, way in <n>, text <n>,
viewport <n>, condition <n>)`: the variants step 7b kept, all of them
with no verifier. That count is the variants' own and never part of the
`unverified <n>` of step 6's items. A variant counts only as a variant.
The report phase copies the counts into the final message and the
report file; no other count of the digest pipeline's work appears
anywhere.

Bullet anatomy: the test first, the context after:

1. **The test.** The action and the expected result open the bullet, so
   a scan of first sentences still reads as a plain list in running
   order.
2. **The execution context.** Everything the run phase would otherwise
   re-derive: the mechanism the item guards (the internals that earned
   it its place, e.g. "the subtotal a discount applies to skips gift
   cards"), hidden preconditions (a role and which seeded user of the
   config has it, a flag, an env var, an external service `<notes>`
   says a run may not call), where the truth lives
   when the UI can't show it (route, table, background job), what
   counts as pass evidence, and coverage notes ("no test covers it")
   when a gap is why the item exists. `file:line` references are
   welcome. With `DATA WRITES: sandbox`, a step that writes below the
   UI (a row inserted to force a state the UI cannot reach) is written
   as the test needs it: the local database the config's `data` names
   is disposable, and restoring it afterwards is good practice, never a
   precondition. A real person's identity data is the exception
   (`references/rules.md`, Never a real person's identity data): a step
   that needs such a field in a given state names a person whose row
   already fits, one the run creates, or a made-up test person
   `<notes>` names. With `DATA WRITES: read-only`, below-UI evidence is a
   read only, and a state the UI cannot reach is a precondition the item
   names. No item waits for anyone's go-ahead (`references/rules.md`,
   Running is the yes): a setting or a role the item needs is turned on
   as its first step and put back as its last, whatever it costs to run
   (an AI pass, a paid lookup the app makes); a send goes to a made-up
   contact; an outside service `<notes>` does not allow is stood in for,
   saying what that leaves unproven. Never write "only on the user's
   go-ahead" or "ask before": the run never stops to ask.
3. **The expectation source.** Close every bullet with one sentence in a
   fixed form, `Source: ticket.`, `Source: PR.`, `Source: commit or
   doc.`, `Source: code intent.`,
   `Source: standard (<the standard and its rule>).`, or
   `Source: inferred.`, naming where
   the expected result comes from: `ticket` (an acceptance criterion or
   a test plan case there),
   `PR` (description or comments), `commit or doc` (a criterion or a
   plan in the branch's own commit message, or in a spec or goal
   document the diff adds or changes, read when there is no ticket and
   no PR), `code intent` (unambiguous from the diff), `standard` (a
   published standard for this kind of control, named with its rule,
   where the records and the code say nothing for it:
   `references/comment-formats.md` 4.5, as in
   `Source: standard (WCAG 2.4.7 Focus Visible, AA: the focused control
   shows it has focus).`), or `inferred`
   (your best reading, with no source backing it). A variant's source
   is the weaker of its result's and its way in's (step 7b). Be honest about
   `inferred`: it does not demote the item or shrink the list, but the
   audit phase (phase-3-audit.md) treats a failure there as
   question-grade until it is grounded. Hiding the inference behind a
   fake source manufactures a defect downstream. A **Regression:**
   bullet's expectation is the base branch's behavior, which the diff
   does not set out to change; that is `Source: code intent.`, never
   `inferred`, or a real regression reaches the audit phase as
   question-grade and loses its power to set the run's worst verdict
   (`Fix before review` under `verdict=review-gate`, `Return to author`
   under `verdict=greenlight`).
4. **The origin marker**, only on an item from the data-state-users
   inventory, a critic, or a variant finder: one more fixed-form
   sentence after the source, `Origin: data-state-users.`,
   `Origin: critic, coverage.`, `Origin: critic, file walk.`,
   `Origin: critic, pre-mortem.`, `Origin: critic, page.` (only with a
   what-matters page), or `Origin: variant, <kind>.`
   (step 7b). Items from the behavior, intent, and blast-radius
   inventories carry none. The run phase tests the item as written, the
   audit strips the marker with the source sentence before deriving its
   blind expectation, and the pass write-up never carries it.
5. **The plan tag**, only on an item that covers a test plan case: one
   more fixed-form sentence, last in the bullet, `Plan case: <n>.` or
   `Plan cases: <n>, <m>.` Step 6's corrections keep it, and a variant
   does not repeat its parent's. The audit strips it as it strips the
   source, no comment carries it, and phase 4 counts the plan's cases
   by it.

A complete bullet in this style:

- **Discount code:** a signed-in shopper applies a 10 percent code to a
  cart that holds a gift card and one other product, and the total drops
  by 10 percent of the other product's price only. The subtotal a
  discount applies to skips gift cards, and no test covers a mixed cart.
  Source: code intent.

Only when you spotted something breaking or a security concern (the
hard constraints), append one line after the list:
`**Watch out:** <one sentence>.` Omit the line otherwise; do not
write "none".

Only when something promised in the ticket or PR is not in the diff,
the sources disagree about intent, or a verifier returned `mismatch`
under step 6, append one line per case:
`**Mismatch:** <one or two sentences; the run phase may also need the
where and the why>.` Omit it otherwise. On a test plan case the line
opens `Plan case <n>, <where it came from, with who wrote it when a
comment shows that>:`, so the reader can weigh it.

Both lines stay inside the block in either audience, and the report
phase carries them into the final message as `phase-4-report.md` says.
In `qa` the user also reads them as the digest is published: a Mismatch
is what a tester reports back to the author.

There is no length cap: context earns this digest its length. But
every clause must earn its place in the run: no diff recaps, no
architecture essays, no restating the ticket. If a clause would not
change how the run phase runs or judges a test, cut it. Use the
product's words for what an item touches (`<notes>`, Words), except
inside a word-for-word quote of UI or ticket text. No em dash or en
dash anywhere in the digest: end the sentence or use a comma.

Group related bullets (a short subheading per group when the list is
long) and keep the 1 to 4 word flow names parallel and distinct.

### 9. Deliver

Write the finished digest, exactly as step 8 lays it out and without the
fence, to `<run folder>/step-1-digest.md` with the Write tool, and
nothing else in that file. Append this step's stage lines
(`references/lead-brief.md`, The stage ledger). Then return, as
`references/lead-brief.md`'s "Your return" says: `STATUS: done`, the
output path, the item count, and, when step 1 found a ticket id that
pipeline step 0 did not, that id. Under `BLOCKED`, name every dispatch
that failed its last re-dispatch (an inventory, a verifier, a critic, a
variant finder's parent); the digest has no such section. The
orchestrator publishes the digest as one fenced block, flips STEP 1,
and sends the step 2 lead.
