<!-- Generated from shared/references/phase-3-audit.md by tools/sync.mjs. Edit the source, not this copy. -->
# Phase 3: audit the verdict list

Read in full by the step 3 lead of a `heavy-test` run, after
`references/lead-brief.md` and `references/local-qa.md`; the orchestrator
sends that lead right after publishing pipeline step 2's verdict list,
and the lead follows this file to its end without stopping. Where a
line below says to set a STEP line to HOLD and ask, to flip a STEP
line, to print or publish, to read the next phase's file, or to repair
the stack, the lead brief's table says what the lead does instead.
Subagents go out as the lead brief says (in one message, or through its
rolling queue).

Audit the QA run's results as another session's work, which they are:
the author of a verdict never grades it. Your dispatch's `AUDIENCE:`
line names the reader. In `dev` the user wrote the change and acts on
this audit before code review; in `qa` the user is a tester who pastes
the write-ups into the tracker under their own name. A false defect
wastes an afternoon or sends a healthy PR back; a false pass ships a
bug; an unproven claim sends the next session chasing a ghost and costs
the tester credibility with the developers. Precision in both
directions is the success criterion.

This step does not report less. It proves more, and it proves with
evidence, never with argument: a reproduction from a reset state, a line
of code at the recorded sha, the attribution helper's output, a quote
from the run record, the ticket, or the PR. Where two checks disagree,
the disagreement is labeled and goes to the user as a ruling; no extra
subagent is sent to break the tie, and nobody votes.

**Names used below.** `<skill dir>`, `<loader>`
(`"<skill dir>/scripts/qa-config.mjs"`, an executable Node script, run
from inside the checkout), `<run folder>`, `<ticket folder>`, `<project home>`, and
`<notes>` are SKILL.md's, from your dispatch's lines. `<base sha>` is
the merge base your dispatch's `BASE:` line names (`references/hosts.md`,
The base sha), read as the code-read rule below says, never the tip of
`<remote>/<base>`, which already holds the branch's code once a PR is
merged. `<sha>` is the recorded sha: your dispatch's `HEAD:` sha,
or the sha step 1 moves it to (a subset re-run, a pull). `<baseURL>` is
the config's `app.baseURL`. `<helper>` is
`node "<skill dir>/scripts/attribute.mjs"`, the attribution helper, with
`--base-uncertain` added when your dispatch's `BASE:` field says
`base uncertain` (`references/hosts.md`, The base sha). The
options are your dispatch's `OPTIONS:` line, and the data rule its
`DATA WRITES:` field; a rule that differs by option says so, and you
branch on the option, never on the audience word.

## What every audit does

The audit re-runs what the run failed or could not test (except the
identity rule's ⬜, step 3), what the run saw outside the checklist,
every thin ✅ (step 0), and, with `preexisting=rerun`, the list's
"Pre-existing, not this branch" entries, each against a blind
expectation (steps 2 and 3); one
attribution per reproduced ❌, the helper first (step 4); the bar
decides what is a defect (step 5); you write one claim sheet per
defect, check every question, and send one reviewer per Serious or
Blocker sheet (step 5b); and five ✅ get the pass-claim check, plus
every ✅ whose own expectation the digest could not verify, widened
to every ✅ when one of them is wrong (step 6). The other ✅ stand as
the run marked them. The Audit line (step 9) says
what was checked and what was not, so what an audit skipped is stated,
never implied.

## Hard constraints

- Do not edit, create, or delete any file in the repo. Do not change git
  state: no commit, push, pull, checkout, stash, branch. Reading code and
  read-only git commands (`git diff`, `git show <base sha>:<file>`, the
  stale guard's `git fetch`) are fine (`references/rules.md`).
- Never write to the ticket or the PR. Read-only lookups only, done as
  `references/hosts.md` says for the config's tracker and code host.
- **Never grade your own work.** Every code-side check runs in a
  fresh-context subagent that receives only the claim text, repo access,
  and the identifiers its step lists, and nothing of this session's own
  words. Every browser re-run compares against a blind expectation,
  never against the run's verdict wording. It runs in an audit re-run
  subagent whose dispatch carries none of the run's expected/got
  wording, its Observed line, or its verdict. Two exceptions: a ⬜'s
  reason line, the blocker to beat, is the one run line the re-run gets;
  and the one investigation of step 3 also reads the run's block, and
  returns a reason, never a verdict. The reviewer of step 5b and the
  question check get more than the claim text (the whole sheet; the
  dispatch of `<skill dir>/references/premise-check.md` or
  `<skill dir>/references/question-gate.md`), and still nothing of this
  session's own words.
- **Code is read at the recorded sha.** Every subagent of this phase that
  reads code gets the branch, `<sha>`, and `<base sha>`, and its
  dispatch carries this sentence, the code-read rule: "Read the
  branch's code only through `git show <sha>:<path>` and
  `git diff <base sha>...<sha>`, and the base's through
  `git show <base sha>:<path>`, never from the working tree, so a branch
  switch in another terminal cannot change what you read. When
  `git status --porcelain` shows a file you need modified and
  `git diff <sha> -- <path>` is not empty, the app no longer serves what
  was tested: return only `NOT RUN: BRANCH CHANGED` and your `FILE:`
  line." When your dispatch's `WORKING TREE:` reads `dirty` (the run
  served uncommitted changes), the sentence instead reads: "First check
  that `git branch --show-current` and `git rev-parse --short HEAD` in
  the repo root match the branch and sha above, and that
  `node "<skill dir>/scripts/tree-id.mjs" compare <repo root> <run folder>/tree-id.txt`
  prints `same`, then read the working
  tree; on a mismatch return only `NOT RUN: BRANCH CHANGED` and your
  `FILE:` line." A `NOT RUN: BRANCH CHANGED` from that check maps as
  step 3's does, and the helper then runs with `--worktree` in place of
  `--head <sha>`.
- **No verdict without evidence.** Confirmed means reproduced twice from
  a reset state, or traced to file:line. "Still looks right" is not a
  verdict.
- **Do not invent findings to look useful.** A verdict list that survives
  the audit intact is a real and valuable result; report the counts and
  say so.
- **The audit's browsers are driven by audit re-run subagents (steps 3,
  6, and 6b), never by this session**, each reading
  `<skill dir>/references/run-brief.md` in full and following it in its
  mode (`audit`, the investigation and the sweep's runs included). The reviewer drives
  its own browser through `browser.mjs`, as its brief says. This session
  never opens a browser and never writes or runs a re-run script. The
  stack is the user's local one at `<baseURL>`, and the orchestrator
  keeps it: a subagent that finds it down returns a code instead of
  repairing it (step 3). The audit's browsers are named as step 3 says,
  sign in with the sign-in line of `phase-2-run.md`'s browser section
  through the run's `pw` wrapper, and the run's browsers are left as
  they are. The users are the config's `users` (`<loader> get users`).
  **Localhost only.**
- **Data below the UI, by your `DATA WRITES:` line.** Through the UI the
  local app is a test environment at either value: a re-run creates its
  own data under its prefix, and changes and puts back settings as an
  item needs. `read-only`: below the UI, API calls and database reads
  only (the config's `data.dbRead`, when it sets one). `sandbox`: a
  re-run also writes below the UI as it requires, restores state
  afterwards as cleanup, never as a precondition, and a ⬜ justified by
  caution for that data is never accepted (step 3). At either value, a
  real person's identity data is never written, not even to put it back
  (`references/rules.md`, Never a real person's identity data), and a
  defect whose setup was made by hand is no defect until a screen or a
  product API reaches it (step 4's `REACH:` line, step 5's fourth leg).
- **Context discipline.** Browser work runs in subagents, so their
  scripts, snapshots, and traces never enter this context. SKILL.md's
  "Subagent returns" holds for every subagent of this phase; labels
  start with `audit-`. Filter Bash at the source (`head`, `tail`, `grep`
  in the same call; line ranges, never whole files). Never poll: wait as
  the lead brief's rolling queue says.
- No em dashes or en dashes anywhere in the output: a comma or a new
  sentence instead.

## The turn rule

Between locating the subject and writing the audited list you may not
stop. The audit's deliverable is the audited list and the settled
sheets, written to the step's output files; a partial audit that stops
reads as finished and gets acted on. Blocked pieces do not stop the
audit: record what could not be re-checked and why, and carry on.
Waiting for your subagents is not stopping (the lead brief says how
you wait). A step 0 with no list, or a subagent's code that maps to a
HOLD (step 3), is a HOLD returned to the orchestrator, not a stop. A
sign-in no seeded user gives is never one: the re-runs that need it are
⬜ under Blocked, however many they are.

## 0. Locate the subject and set the scope

The subject is this run's pipeline step 2 verdict list, the file your
dispatch names (`step-2-verdicts.md`), re-read from its text. Never audit
from memory and never invent a list. With no such file, raise
`HOLD (no verdict list from step 2)`.

**Item numbers.** Whether or not the verdict list's lines carry numbers
(some runs copy the checklist's), an item's number,
`<n>` in every rule below, is the one the run's numbered checklist
gives it: `<run folder>/checklist.md`, or after a subset re-run the
latest `checklist-<sha>.md` for the items it touched (phase 2, step 3).
Variants have ids like `7v1`, used as written. Never count the verdict
list's bullets for a number. An item that moves to or from
"Pre-existing, not this branch" keeps its id everywhere.

Scope: re-run every ❌ and ⬜ in the browser, except the identity rule's
⬜ (step 3); with `preexisting=rerun`, every entry of the list's
"Pre-existing, not this branch" section, re-run blind like a ❌ and attributed again at step 4;
every finding under "Found outside the checklist" (below); and every
**thin ✅**: one whose block in `run-record.md` has an Observed line
that is empty or generic, no exact value where the item expects one, or
no script and trace behind it. Step 6 runs the pass-claim check on five
✅ sourced from the ticket, the PR, a commit or doc, code intent, or a
standard, and on every ✅ whose own expectation the digest could not
verify (on every ✅, once one of them is wrong); every other ✅ keeps the
run's mark. With
`preexisting=note`, the section's entries stand as the run wrote them:
one-line notes, not re-run.

**Findings outside the checklist.** A line under "Found outside the
checklist" (`X1`, `X2`, ...) is something a run item's steps showed
going wrong that no item claims (`phase-2-run.md`, step 5); with
`preexisting=rerun`, an X line under "Pre-existing, not this branch" is
one the run attributed to the base, and it goes through the steps a
pre-existing entry does. The audit treats each run-born X line as a ❌:
a blind expectation, a re-run, an attribution, the bar, a claim
sheet. Wherever a rule below names an item's number `<n>`, a finding's
is its `X<k>` (`audit-item-X1.js`, `## audit X1. <first words>`), and its
run block is the one its line names (`block <heading>`). Its test
sentences are the line's text, whose `then check` clause names what to
look at; the re-run reproduces it when what that clause looks at
differs from the blind expectation. The item the X line was seen
during keeps its own mark. X lines take no pass-claim check, and an X
the audit flips to ✅ is still not a pass the write-up may state. X
lines the audit adds follow step 3's rule for audit-born sightings, not
this paragraph.

When your dispatch's `STACK:` says `ready page: <status> for <user>`
(one entry per user), every item that needs that user keeps the run's
mark with `not re-checked: ready page <status> for <user>` (or `not
re-checked: migration <name> not applied`, or, for an entry that ends
`: account`, `not re-checked: ready page <status> for <user>
(account)`), as `STACK: down` below does: none is re-run into a page
that cannot open. An entry that names no migration, is not an account,
and has no `(seen by the ground check)` X line
on the list (the page broke after step 2 had started) gets one now,
added as an audit-born X line in that form, its `Expected` and `Log:`
lines from the lines `alerts.log` holds for it; it takes its re-run
whatever step 3's rule for sightings says. The ready page's X line, this
one or the run's own `(seen by the ground check)`, is re-run by you, as
`<loader> smoke <user>` from the repo root, twice, never in a browser:
the same `answered <status>` both times reproduces it, and step 4
attributes it as any ❌, from the code its `Log:` line names.

When your dispatch says `STACK: down`, or
`PLAYWRIGHT CLI: missing, skipped by the user`, the re-runs this step
would make cannot happen. Each such item keeps the run's mark with the
line `not re-checked: <that reason>`, enters no write-up, counts as
still untestable in the Audit line, is named under Blocked (a ❌ is
a ruling too, step 7), and keeps the verdict off the plain pass word,
so no run-seen result reads as a confirmed one. In the verdict's count (step 7), such a ❌ or ⬜ is
untested and such a ✅ is tested, a pass not confirmed. The rest of the
audit goes on. When the stack is up but the run
folder has no `pw` wrapper, write it with
`bash "<skill dir>/scripts/make-pw.sh" "<run folder>"` before the first
re-run.

Note the time now (`date +%s`) in your agents file, for the stage
ledger.

## 1. Stale guard

Compare three things against the `Run on:` line the verdict list
carries: the branch, HEAD, and the branch's remote head. The remote head
is the PR's head sha when there is a PR (`references/hosts.md`, The PR
for this branch); otherwise it is `<remote>/<branch>` after one
`git fetch -q <remote> <branch>`. A branch that is not the one on
`Run on:` is `HOLD (branch changed)`, with the user's steps. A fetch
that fails leaves the remote head unknown: one line under Blocked, then
go on against the local HEAD. When your dispatch's `BASE:` line says the base
fetch failed, or that the base is a local branch, Blocked carries the
digest's header blocker, `Base may be stale (git fetch failed)` or
`Base may be stale (local branch)`, word for word.

If the digest is this run's and its `HEAD:` line is older than
`Run on:`, the run re-verified the checklist and the verdicts stand; a
digest with no `HEAD:` line is the same case. Only commits after
`Run on:` make verdicts stale, and, on every run, clean start or dirty,
edits to the working tree after its identity file was written
(`node "<skill dir>/scripts/tree-id.mjs" compare <repo root> <run folder>/tree-id.txt`
exits 1 and names the files; those a tool wrote go as local-qa.md, The
served code, says). Then: say so in one line under `NOTES`.
Send a fresh subagent to read what changed between the code the run
tested and the code now, and name the items whose code paths it
touches. For commits it reads the diff between the two trees,
`git diff <Run on sha> <HEAD sha>` (two shas, no dots, never the
working tree): it compares the tested tree with the current one
whatever the history did, so code a rebase, a reset or an amend took
away shows as removed, where a three-dot diff from their merge base
would hide it. When `git merge-base --is-ancestor <Run on sha> <HEAD sha>`
fails, the history was rewritten: say so in the `NOTES` line. When the
merge base with `<remote>/<base>` moved too (the base was merged in, or
the branch was rebased onto a newer base), the new merge base is
`<base sha>` for every later dispatch and attribution, and the `NOTES`
line names both. For edits in the tree it reads the files `compare`
named, as they are now. Its dispatch gives the path of
`<run folder>/checklist.md` and the agents file `agents/audit-stale.md`;
it returns `TOUCHED: <item ids>` with one clause each, or
`TOUCHED: none`. Those items run again (below); they are not audited.
After edits in the tree, once the touched items are known, write a
new identity file (`tree-id.mjs record`, no files named) and keep the
old one as `tree-id-<n>.txt`: the run is a dirty one from here on,
whatever your `WORKING TREE:` line says.

- When the local HEAD moved, or the tree was edited: leave STEP 2 at DONE and re-run only the
  touched items by the subset rule of `phase-2-run.md` (its section 1),
  through its step 3's dispatch: run subagents in mode `run`, in the
  original run folder and wrapper, appending to the same run record
  under one `subset re-run at <new sha>` heading, added before the
  first dispatch. Every item it lists runs again with `(r<j>)` on its
  heading and `-r<j>` on its files. Check coverage below the heading
  only. Substitute their verdicts into the whole list under a new
  `Run on:` line; that list is the subject from here on, and the new
  sha is `<sha>` for every later dispatch. X lines never join the
  subset: step 3 re-runs them at HEAD anyway. An `OUTSIDE` line the
  subset returns that matches no existing X line (the same actions and
  the same result) joins "Found outside the checklist" as a run-born X
  line, numbered after the last, with the sub-line
  `attribution not decided in the run`, and step 4 decides it.
- When only the remote head moved: audit against the local HEAD, and
  list the newer remote commits under Blocked with the exact pull step
  (`git pull --ff-only` in the repo root, the user's to run).

A list with no `Run on:` line: say so in one line under `NOTES`, audit
it against the current HEAD, and write its first line in the
deliverable as `**Run on:** unknown, audited at HEAD \`<short sha>\``.

## 2. Blind expectations first

Before any re-run, derive a blind expectation for every item step 3
will re-run: every ❌ and ⬜ (except the identity rule's ⬜, step 3),
every run-born finding outside the checklist, every thin ✅, and, with
`preexisting=rerun`, every pre-existing entry. Also derive one for
every ✅ step 6 will check (its sample and its unverified ✅, picked
now, step 6): a ✅ whose item expected
the wrong thing is a false pass that only a blind expectation catches. Group the items into batches of up to six, items
on the same surface together, and send one fresh-context
`blind-expectation` dispatch per batch (`references/models.md`). A
batch receives two things. Per item: the item's number and test
sentences only. Strip the verdict mark, the execution-context clauses,
the `Source:` sentence, and any `Origin:` or `Plan case:` sentence; for a finding outside the checklist, give its line's text without the
parentheses at its end and without its indented lines; for a variant,
also give its parent's number and test sentences, stripped the same
way, marked as its parent. Once per batch: the repo path, the base
branch with `<base sha>`, the branch and `<sha>` with the code-read
rule, the PR number when there is one, the ticket id, the absolute
path of `<skill dir>/references/comment-formats.md` (its section 4.5
says what counts as a standard), and its agents
file, `agents/audit-blind-b<k>.md`. The subagent works out three
things per item with file:line evidence, each item on its own, and
returns them under an `ITEM <n>` line as
`EXPECTED: <one or two sentences>`,
`SOURCE: ticket, PR, commit or doc, code intent, standard (<the standard and its rule>), or inferred`,
`BASIS: <what the expectation rests on, for the bug comment's Why line (references/comment-formats.md 4.5)>`,
`ANCHOR: <file:line>`,
`DIFFERENCE: <what the code does>` only when the code's behavior is not
the expectation, and `TICKET READ: yes or no`:

1. **The expected behavior**, derived from the diff and the code, then
   held against the ticket and the PR under the second convention below.
2. **The expectation source**. The subagent is told five conventions
   and nothing more. A **Regression:** bullet's expectation is the base
   branch's behavior, so its source is `code intent` when the base
   code produces that behavior, never `inferred`. When the ticket or the
   PR states the expected behavior (with neither, a commit message of
   the branch or a spec or goal document the diff adds or changes) and
   the code produces something else, the expectation is the ticket's,
   the PR's, or that commit's or document's, with source `ticket`, `PR`
   or `commit or doc`, and the code's behavior is returned as the
   difference; only when the PR or a later ticket comment documents the
   change of direction does the expectation follow that PR or comment,
   with source `PR`. A **variant**'s expectation is its parent's,
   reached the variant's way. A check in the code that makes that way or
   that data behave differently is returned as the difference, never as
   the expectation, unless the ticket, the PR, a commit message, a
   comment at the check, or a test that pins that side says it differs
   on purpose, naming this variant's way in or data. Its source is the
   weaker of two, in the order ticket, PR, commit or doc, code intent,
   standard, inferred: the parent's, for the result, and the way in's,
   for why this way must give that result (the parent's own when only
   the data, the text, the window size, or the condition changes; the
   record that names this way in; `code intent` when a handler for this
   way in exists to give that result; `standard` when a published
   standard gives this way to the control; `inferred` otherwise; phase
   1, step 7b). A **standard** (comment-formats.md 4.5, What counts as
   a standard, given to the subagent as its path) is the source only
   where nothing on record sets this control's behavior: it is a
   published standard named with its rule (a button activates on Enter
   and on Space; WCAG 2.1.1 Keyboard, level A), never how other products
   behave. A record that names this control and says it departs on
   purpose wins; a handler that sets a key for a whole page or list is
   the difference, not such a record. And **no expectation accepts
   broken output** in text the product's UI shows a reader: markup or
   code shown as text (an unrendered template binding included), a
   placeholder value (`undefined`, `null`, `NaN`, `[object Object]`,
   `Invalid date`), or text lost or garbled; an API, DB, or log read,
   and a view whose purpose is to show code, are not such text. A
   subagent that returns `TICKET READ: no` has returned the code's
   behavior: before step 3, hold that expectation against the ticket
   yourself and apply the convention.
3. **The basis**, the words or the rule the source points at, so a
   reader can judge the defect without asking: for `ticket`, `PR` or
   `commit or doc`, the record's own sentence, quoted (at most about 25
   words) with where it is (`acceptance criterion 3`, `PR test plan`,
   `commit <sha>`); for `code intent`, what the code is built to do, in
   plain words, at the ANCHOR; for `standard`, the standard by name (and
   number and level for WCAG) and its rule; for `inferred`, the
   reading. It says nothing of what the run saw, which the subagent
   never reads. A variant reached another way (an input method or a
   way in) has both halves,
   `result: <source>: <basis>; way in: <source>: <basis>`; one that
   changes only the data, the text, the window size, or the condition
   has its parent's basis alone. A BASIS
   quotes only words the subagent read, never a sentence it rebuilt.
   When you correct an expectation or a source against the ticket
   after a `TICKET READ: no`, correct its BASIS with it.

A batch whose return is missing an item's fields is re-dispatched once
for those items, as one batch (`-r<j>`); when that fails too, each item
still without fields goes out alone (`agents/audit-blind-<n>.md`). An
item whose own subagent fails its last re-dispatch keeps the digest
item's expected result, with source `inferred` and BASIS `the digest
item's wording`, noted on the item;
an X line takes the `Expected` side of its indented line the same way.

These blind expectations are the measure for everything that follows.
A blind expectation that contradicts the checklist item's wording is
a finding about the checklist, not a reason to skip the item.

## 3. Re-run the fails, fight the white boxes

This session dispatches the re-runs and runs none itself. An audit
re-run subagent goes out general-purpose, no worktree, with the prompt
"Read `<skill dir>/references/run-brief.md` in full first and follow
it, in mode `audit`" (the skill dir written out), then the dispatch, and
nothing of this session's own words. Group the items to re-run by the
run group each one ran in (the `<k>` in its last run block's Browser
line, `qa-<TICKET>-g<k>-<name>`; no `g<k>` means the run's only group):
audit group `<k>` takes run group `<k>`'s items, in list order, and the
users they need; a pre-existing entry goes with the group its item ran
in. With one audit group it uses the browsers `qa-<TICKET>-audit-<name>`
and the data prefix `AUDIT-`; with several, group `<k>` uses
`qa-<TICKET>-audit-g<k>-<name>` and `AUDIT-G<k>-`. Two subagents never
drive the same browser name at the same time. The groups in flight fit
your `BROWSERS:` as phase 2's Groups says, each with its share as
`BROWSERS: <m>`. When the groups together need more browsers than that,
either merge some (safe, since the run's groups were disjoint; a merged
group takes the lowest `<k>`) or queue them through the lead brief's
rolling queue, the next group going out as a share frees.

**The dispatch** gives, per item:

- the test sentences as pipeline step 2 gave them;
- its blind expectation and source;
- the run's script paths from its block's Script line, to read for
  locators and helper calls;
- for an item the run left ⬜, the run's reason line and the line
  `REPEAT ON FAIL` (below);
- for a thin ✅, a disputed ✅ of step 6, or a sweep case, the line
  `REPEAT ON FAIL`;
- the item's files: the script `audit-item-<n>.js` (two browsers:
  `audit-item-<n>-<name>.js`), the block `## audit <n>. <first words>`
  in `run-record.md`, and the step log `agents/audit-steplog-<n>.md`
  (with `(r<j>)` and `-r<j>` when the item already has an audit block).

The dispatch never carries the run's expected/got wording, its verdict,
or its Observed line. A pre-existing entry goes out as a ❌ does.

Once, as phase 2's dispatch gives them:

- `SKILL DIR:`;
- the repo root;
- `NOTES:`;
- `<baseURL>` and the group's users' ready paths, each a bare path;
- `ALLOWED STATUSES:`, as phase 2's dispatch gives it;
- the branch, `<sha>`, clean or dirty (with the identity file), and `<base sha>`;
- the served-code marker pair phase 2 used, or one picked once before
  your first dispatch as `references/local-qa.md` says, or `none`;
- the ticket id;
- the run folder and `<pw>`;
- the audit browser names with their user ids, as not open, each with
  its state file `<run folder>/state/audit-<name>.json`
  (`audit-g<k>-<name>.json` for a parallel group);
- `BROWSERS: <m>`;
- `LIB:`, made just before this dispatch goes out (`references/lead-brief.md`,
  Browser subagents and `lib/`);
- `--headed` only when your dispatch says `HEADED: yes`;
- the data prefix;
- `DATA WRITES:` and the `data.dbRead` command when set;
- the logs `<notes>` names, if any;
- `alerts.log`;
- the agents file `agents/audit-rerun-<k>.md`;
- for a re-dispatch, the earlier agents file and, for a ⬜ being fought,
  its reason and what was tried.

**Two reproductions from reset.** A defect needs two: the run's failure
and the audit's blind re-run, each in fresh browsers on fresh data. For
an item the run did not fail (a ⬜, a thin ✅, a disputed ✅ of step 6)
or never ran (a sweep case), the audit's re-run is the only one, so its
dispatch says `REPEAT ON FAIL`: an item it marks ❌ it runs once more
from a fresh sign-in on fresh data (prefix `<its prefix>2-`, the trace
named after its script with `-again`, `traces/<script>-again.zip`), its
block carries `- Second run: shows or does not show (<one clause>)`, or
`- Second run: not run (<the error>)` when it could not run, and its
return clause ends `(twice)`, `(once of two)` or `(once, second run not
run)`. "Once of two" always means two runs.

What a failure that did not show twice becomes, by kind (each keeps its
❌, or, for an item the run did not fail, takes the audit's ❌ as its
mark, and enters no write-up). `flaky` means a run of the item failed and
another run of it passed, both seen; a failure whose re-check never ran
is `not re-checked`, never flaky, and a pass seen without a condition the
failure needs (the investigation's missed condition) is no re-check:

| Kind | Sub-line | The verdict | Where the user sees it |
|---|---|---|---|
| A run ❌ whose audit re-run ran and did not show it, after its one investigation | `flaky: failed in the run (<the run's got, from the verdict list>), not in the audit's re-run (passed); investigation: <its reason, one clause, or "not run (<the code or error>)">` | at least "with notes" | a ruling |
| A run ❌ whose audit re-run never ran (it ended ⬜, or in an error or a code after its retries) | `not re-checked: <the code, error or ⬜ reason>; failed in the run (<the run's got, from the verdict list>)` | untested, and a failure not confirmed (step 7) | a ruling, and Blocked |
| A run ❌ whose blind re-run passed without a condition the run had (the investigation's missed condition), and whose re-run with that condition never ran (it ended ⬜, or in an error or a code after its retries) | `not re-checked: the re-run with <the condition> did not run (<the code, error or ⬜ reason>); failed in the run (<the run's got, from the verdict list>), passed without the condition` | untested, and a failure not confirmed (step 7) | a ruling, and Blocked |
| A ⬜, thin ✅, or disputed ✅ that showed once of two (its second run ran) | `flaky: failed in one of the audit's two runs from reset (<what it saw>)` | at least "with notes" | a ruling |
| A ⬜, or a disputed ✅ (step 6's code check and the audit's run both say it fails), that the audit failed once and whose second run could not run | `not re-checked: second run <the error>; failed in the audit's first run (<what it saw>)` | untested, and a failure not confirmed (step 7) | a ruling, and Blocked |
| A thin ✅ the audit failed once whose second run could not run | `flaky: passed in the run, failed in the audit's first run (<what it saw>); second run not run (<the error>)` | at least "with notes" | a ruling |
| A sweep case that showed once of two | `flaky (sweep): <what it saw>` | unchanged | the record only |
| A pre-existing entry the audit did not reproduce | `flaky: <as the first row>` | unchanged | its line in the section, no ticket draft or task suggestion |

Two dispatches whose browsers carry the same names (an audit group, a
step 6 re-run, the re-run of an audit-born line) never run at the same
time; the later one waits for the earlier to return. An investigation,
its re-run with a missed condition, and each sweep subagent have names
of their own (the `why<n>`, `cond<n>`, and `s<k>` tags of
`references/local-qa.md`), so they go out beside the rest, within the
browser cap, each with its share as `BROWSERS: <m>`.

**On return**, explain what broke once, from the run record's
`Server errors:` lines and `alerts.log`, into `NOTES` and `BLOCKED`, as
phase 2 does. Then run the served-code check once
(`references/local-qa.md`, The served code); a miss goes by the
`BRANCH CHANGED` rule below. Check that `run-record.md` has a block for
every item of the group under the heading its dispatch named
(`grep -n '^## audit <n>\. '`; for an investigation `'^## audit <n> why'`,
for its re-run with a missed condition `'^## audit <n>\. .*(cond)'`,
for step 6's re-run `'^## audit <n> pass'`)
and that the return has a line per item and a `STEP LOG:` line for each
❌ in it (a missing one is a missing field, re-dispatched as SKILL.md's
"Subagent returns" says); an investigation's `WHY DIFFERENT` line is its
item line and carries its own `STEP LOG:`. Items a return left out go to a fresh audit
re-run subagent (`-r<j>` on its agents file; an item that already has a
block runs again with `(r<j>)`). A return with no item lines at all is
re-dispatched as SKILL.md's "Subagent returns" says, and its items are
⬜ only when the last try fails too. A `NOT RUN` code is mapped first:
`STACK DOWN` by the lead brief's "Stack down mid-step" (the orchestrator
repairs while you wait; `STATUS: stack` only when that wait ends with
no repair); `BRANCH CHANGED` to `HOLD (branch changed)`, `CLI MISSING` to
`HOLD (Playwright CLI missing)`, `CHROMIUM MISSING` to
`HOLD (Chromium build missing)`, and `ERROR no usable config` to
`HOLD (config unusable)`, each raised for STEP 3 with the steps phase 2
gives. An `ERROR <symptom> (Known failures: <the row's symptom words>)`
gets that row's fix once every subagent in flight has returned (a
driver row of `references/local-qa.md` in the re-dispatch; a row of
`<notes>` through the orchestrator, as a stack repair), then one
re-dispatch; still failing, its items are ⬜ with the symptom. When your
`RESUME` says no pause for that row, there is no repair and no
re-dispatch: its items keep their marks with `not re-checked: <the
row>` at once (`lead-brief.md`, When you stop). An
`ERROR`, or a ⬜, whose reason is a user's ready page failing while
`<loader> health` passes, with no Known failures row: run `<loader>
smoke <user>` yourself, once per user, and read its line as
`phase-2-run.md`'s codes do. The default user's 401 or 403 that the
ready page bullet does not take is `STATUS: stack` with the smoke's
line, as there, and nothing more: the ground check fails too, and the
HOLD follows. Any other user's account, and a status the bullet takes
for any user: send the rest of the `NOT RUN` line again without that
user, carry the `BLOCKED: ready page: ...` line in your return (with
its `: migration <name> not applied` or `: account`), and the items of
that user whose blind re-run is the one that could not run keep their
marks with `not re-checked: ready page <status> for <user>` (and its
`(account)` or migration), as step 0 says for such an entry: none is
re-run into that page, and an X line is filed only where step 0 files
one. An investigation that meets
that page after a blind re-run that passed ends in ⬜ for the
investigation, below: the item is flaky. A re-run with a missed
condition that meets it never ran, below: the item is `not re-checked`.
Any other `ERROR <what>` gets one re-dispatch, then ⬜. An investigation and its
re-run with a missed condition follow the same rules. A re-dispatch of
either (after a stack repair, an error, a missing field) is the same
dispatch again, never a second investigation. Where those rules end in
⬜ for the blind re-run of a run ❌, its failure was never re-checked:
it keeps its ❌ with the table's `not re-checked` row, never flaky and
never ⬜, and gets no investigation (there is no second record to
compare). The failure the run saw stays in front of the user, as a
ruling and under Blocked, and never counts as a pass nobody saw. Where
they end in ⬜ for the investigation, after a blind re-run that ran and
did not show the failure, the item is flaky by the table's first row,
with `investigation: not run (<the code or error>)`. Where they end in
⬜ for the re-run with a missed condition, the blind re-run passed
without what the failure needs, so nothing re-checked it: the item keeps
its ❌ with the table's `not re-checked` row for that. Where they end in
⬜ for the second run of a `REPEAT ON FAIL` item (its block's `- Second run: not run (<the
error>)`), the item takes the table's row for a second run that could
not run.

**Branch changed.** The subagents log each served-code check in
`run-record.md` as `## served <ISO time>: ok` or `missing`. When the
user answers a `HOLD (branch changed)`, every item whose `At:` is after
the last passing check before the miss runs again, not only the missing
ones; with parallel groups, one HOLD covers them all. When the answer
is a pull and your `HEAD:` (or the RESUME) now names a newer sha of the
same branch, or `tree-id.mjs compare` still names
edited files, step 1's stale guard runs again against that code first.
Code verdicts already returned need no re-run: they were read at the
recorded sha.

Then weigh each item's line:

- **Every ❌:** the re-run must reproduce it, compared with the blind
  expectation. One that reproduces has its two reproductions and goes
  to step 4. One whose re-run never ran (it ended ⬜, or in an error
  or a code after its retries) keeps its ❌ as `not re-checked` (On
  return, above), once a re-run ⬜ whose reason a skeptic would not
  accept has gone, once, to a fresh audit re-run told to fight it, as
  Every ⬜ says. One whose re-run ran and did not reproduce it is never
  silently flipped:
  - When the blind expectation differs from the expected result the run
    held it to (the item's own, or the X line's `Expected` side), and
    the re-run saw what the blind expectation says: the two checks read
    the spec differently. It becomes an ambiguous specification
    (step 5), with the run's reading and the blind one as its two
    readings, and goes through the question check.
  - Otherwise, **one investigation**: a dispatch in mode `audit`. It
    gets both records (the run's last block for the item and the audit
    block, both script paths, and the re-run's step log, by heading and
    path; the subagent reads them itself) and the blind expectation.
    Its files: `audit-item-<n>-why.js`, block `## audit <n> why`, step
    log `agents/audit-steplog-<n>-why.md`, agents file
    `agents/audit-why-<n>.md`. Its browsers, state files, and data
    prefix are its `why<n>` tag's (`references/local-qa.md`, Browser
    names; the data prefix in `references/run-brief.md`, Limits), for the
    users the item needs, with its `BROWSERS:` share. It returns why the
    two differ as its item line, never a verdict
    (`references/run-brief.md`, The investigation). When it names a
    **missed condition** (the run met a condition the re-run did not: an
    app record a prior item left, a setting, an order of actions), one
    more audit re-run goes out as step 3's dispatch says. It carries
    `PRECONDITION: <the condition>`, a starting state only, with any
    part that quotes the run's expected or got left out. Its browsers,
    state files, and data prefix are its `cond<n>` tag's; its agents
    file `agents/audit-cond-<n>.md`; its files `audit-item-<n>-cond.js`,
    block `## audit <n>. <first words> (cond)`, step log
    `agents/audit-steplog-<n>-cond.md`. A ❌ there is the second
    reproduction (with the run's fail) and goes to step 4. Any other
    answer (the blind re-run ran and passed), or a re-run with the
    condition that ran and does not reproduce either, makes the item
    **flaky** by the table's first row, the investigation's reason and
    evidence added to its flaky line. A re-run with the condition that
    never ran leaves the item `not re-checked` (On return, above). There
    is never a second investigation. A run ❌, a run-born X line, and a
    pre-existing entry get one; an item only the audit failed does not,
    since it has no run record to compare.
- **Every ⬜:** the re-run fights it again with the full toolkit of the
  run brief, all but the identity rule's ⬜ (below). A ⬜ that survives
  must carry a reason a skeptic would accept. A permission denial is
  one: a ⬜ that reads `blocked by a permission denial: <the command>` is
  never sent to be fought, since a refused tool call is never tried
  again in other words or through another tool, and the command goes in
  your `BLOCKED` lines so the user can allow it and re-run. One whose
  reason a skeptic would not accept goes, once, to a fresh audit re-run
  subagent told to fight it, with its reason and what was tried. With
  `DATA WRITES: sandbox`, caution for the local data is never such a
  reason. A ⬜ that reads `needs a write to a real person's <field>: ...`
  is the rule of `references/rules.md` (Never a real person's identity
  data), not caution: it keeps its mark and its reason, goes to no audit
  re-run, and is never sent to be fought; what would unlock it goes in
  your `BLOCKED` lines. A ⬜ whose reason quotes a Known failures row
  gets that row's fix first; one whose reason is
  `needs <user>, not in my dispatch` is re-dispatched once with that
  user's browser named. A ⬜ the re-run turns into ❌ twice is a confirmed
  fail and goes to step 4; once of two is flaky (the table); once, with
  a second run that could not run, is `not re-checked` (the table).
- **Every thin ✅:** run as a ❌ is run, with `REPEAT ON FAIL`. One that
  fails twice is a new ❌ and goes to step 4; once of two, or once with
  a second run that could not run, is flaky (the table: its run passed);
  one that passes keeps its ✅; one whose re-run never ran (it ended ⬜,
  or in an error after its retries) keeps its ✅ with
  `not re-checked: <the error>`, a pass not confirmed.
- **Every pre-existing entry** (`preexisting=rerun`): run as a ❌ is run.
  One that reproduces goes to step 4; one that does not keeps its line
  in the section as the table's last row says; one whose re-run never
  ran keeps its line with `not re-checked: <the reason>`, unchanged
  otherwise.
- An **audit-born sighting** is an `OUTSIDE` line a re-run returns
  (steps 3, 6, and 6b), or an `ALSO SEEN` line the reviewer returns,
  that matches nothing already held: no X line on the list, no ❌ the
  audit holds, no note under "Pre-existing, not this branch" (the same
  actions and the same result). It is always written down, under
  "Found outside the checklist", as an X line numbered after the last,
  in `phase-2-run.md` step 6's form, its parentheses naming where it was
  seen: `(seen in the audit during <n>, block <heading>)`, or
  `(seen by the reviewer of D<n>)`. It gets **one** re-run of its own
  (step 2's blind expectation, this step's re-run with
  `REPEAT ON FAIL`, step 4, the bar, a sheet) only when either holds:
  - its `CODE:` field names a file:line the helper places in a hunk this
    branch changed (`<helper> --base <base sha> --head <sha> <file:line>`
    reads `introduced`, on its `RESULT:` line or, with the base
    uncertain, on the cause's own line): it is on the branch's changed path;
  - its `Expected ... got ...` reads as a Blocker on the scale of
    `references/comment-formats.md` 2.1 (data loss, a security or
    permissions hole, money handled wrong, or a broken core flow).

  Otherwise it keeps the sub-line
  `recorded only: seen in the audit, off the changed path`, enters no
  write-up, never moves the verdict, and phase 4 lists it in the record
  only. A re-checked sighting that step 4 places on the base goes to
  "Pre-existing, not this branch" as one line, `(seen in the audit)`,
  with no claim sheet, no reviewer, and no ticket draft or task
  suggestion. Sightings
  that the re-run of an audit-born line returns are written down the
  same way and never re-run: a sighting has one re-run, never a chain.
- **The step log** for every item the re-run marks ❌ is written by the
  subagent as it goes, to `agents/audit-steplog-<n>.md`, with what mode
  `audit` lists (the user, each control and its exact option text, what
  the screen showed after each step, the content and the state it sat
  in, every record created or used with its name and id, every row
  written outside the app, how each claim was proved, every variant or
  surface tried). Step 5b writes the claim sheet's Steps, Audit data,
  Proof method, Reach, and Scope from this log and the item's audit
  block.

## 4. Attribute every confirmed fail

For each ❌ the audit reproduced (twice from a reset state, step 3), a
reproduced pre-existing entry included, send one fresh-context
`attribution` dispatch (`references/models.md`) as soon as its re-run
group returns, through the rolling queue when it is on.
The dispatch names what the subagent reads itself: the run folder, the
item's last audit block heading in `run-record.md`, its step log path,
the branch, `<sha>`, and `<base sha>` with the code-read rule, the
helper's command, your `DATA WRITES:` value and the config's
`data.dbRead` command when it sets one, and its agents file,
`agents/audit-attr-<n>.md`. Its dispatch
states SKILL.md's "Subagent returns" rules for a dispatch with no brief
file. It decides:

1. **The cause.** The first wrong step on the failure's path: the one
   file:line a fix would change, the Mechanism line. For a fault reached
   through a new path, the Mechanism line is the old fault's, and the
   branch's path to it (the hunk that adds a caller, a route, a role, a
   data shape) is evidence, never a second cause line.
2. **The helper, before any judgment.** It runs
   `<helper> --repo <repo root> --base <base sha> --head <sha> <the Mechanism file:line>`
   (`--worktree` for a dirty start) and copies its `RESULT:` line.
   `introduced`: the attribution is `introduced`, with no further
   judgment. `unchanged since base`: only the choice between `exposed`
   (the base has no path to the old line, and a hunk of this branch adds
   one) and `pre-existing` (the base reaches it the same way, read with
   `git show <base sha>:<file>`) is judged. `needs judgment (moved
   code)`: the lines are new but the diff removes the same lines
   elsewhere, so the code is old; when the helper's line names an
   edited copy (`an edited copy of the line the diff removes at base
   <file>:<line>`), read that base line: `introduced` when the failure
   comes from what the edit changed (an argument, a value, where or
   when the step runs), `exposed` or `pre-existing` when the base line
   takes the same failing step the same way; `needs judgment (lines
   deleted at the cause)`: the branch deleted lines right at the cause
   (a removed guard); `needs judgment (file deleted by the branch)`: the
   cause is in a file the branch removed, its line read on the base;
   `needs judgment (whitespace that may carry meaning)`: the only change
   on the cause line is spacing the helper could not prove to be
   formatting (inside quoted text, a template or a pattern, spacing that
   joins or splits an operator, trailing spaces in Markdown, or in
   markup, styles or SQL), and its line names the base line:
   `introduced` when the spacing changes what the line does (a value, a
   selector, a pattern), `exposed` or `pre-existing` when it is only
   formatting; `needs judgment (no line diff)`: the cause's file changed
   but no line of it can be placed (git reads it as binary or shows no
   hunk, the diff has no entry for it, or the diff's sections did not
   match its files), so compare
   `git show <base sha>:<file>` with the file at `<sha>` around the
   cause; `needs judgment (base uncertain)`, first among the reasons
   whenever the helper ran with `--base-uncertain`: `<base sha>` may be
   older than the true base, so the cause's own line (`introduced`,
   `unchanged`) is what git shows against it and a hunk may be base work
   the branch merged in; read where the line came from as
   `references/hosts.md` (The base sha) says before calling it the
   branch's; `needs judgment (moved-code test incomplete: <n> files left
   out)`: the cause line is new, but files a config made binary were too
   large to check for moved code, so decide as `introduced` unless the
   cause line looks moved from one of them (the helper's stderr note
   counts them; `git diff --text <base sha>...<sha> -- <file>` reads one). In each case the subagent reads both sides and decides among the three,
   saying why. A failure it can tie to no cause line is `undecided`.
3. **Reach.** From the step log: how the reproduction got to the state
   the defect needs. `screen (<the screens a user goes through>)`;
   `product API (<the API, and where the ticket, the PR, or <notes>
   name it as a surface users or integrations call>)`; with
   `DATA WRITES: sandbox`, `real row (<table and id>)` when one read
   through `data.dbRead` finds a real row already holding the value the
   audit wrote by hand; or `no screen (<how the audit made the setup:
   a row written below the UI, a call sent from the page's console, an
   in-page manager or test hook the product gives no screen for>)`.

It returns
`ATTRIBUTION: introduced, exposed, pre-existing, or undecided`;
`HELPER: <the helper's RESULT line, word for word>`;
`EVIDENCE: <one or two lines with file:line; for exposed the base fault with its sha first, then the hunk>`;
`MECHANISM: <file:line of the first wrong step>: <the cause, one sentence>`;
`REACH: <one of the four forms>`; and `WHY: <reason>` when undecided.

**The agreement check**, yours, mechanical: `introduced` needs a HELPER
of `introduced` or `needs judgment`; `exposed` and `pre-existing` need
`unchanged since base` or `needs judgment`. With a HELPER of
`needs judgment (base uncertain, ...)`, an `introduced` or an `exposed`
also needs its EVIDENCE to name the branch's own commit that wrote the
hunk it blames. A return that breaks it is
re-dispatched once with the mismatch named; when it breaks it again,
the attribution is `undecided`, with
`attribution undecided: the helper reads <X>, the attribution reads <Y>`.
An undecided attribution stays ❌ with an indented
`attribution undecided: <why>` line, becomes a question ("Does this
branch change X? I see Y and could not check the base.") that goes
through step 5b's question check, and is a ruling. An attribution
subagent that fails every re-dispatch makes the attribution `undecided`
the same way.

## 5. The triple bar and reach

Classify every confirmed failure. It may enter the bug write-up as a
defect only when it clears all four legs, the triple bar (reproduced,
attributed, grounded) and reach:

1. **Reproduced** twice from a reset state (step 3), not inferred from
   code.
2. **Attributed** to this branch's diff in step 4, introduced or
   exposed, with file:line evidence and the helper's line.
3. **Grounded**: the violated expectation traces to the ticket, the PR,
   unambiguous code intent, a product rule that stands (only with a
   what-matters page), or a published standard. "I would have built
   it differently" is taste, not a defect, and oddness in old code is not
   a defect either. The grounding rungs, in order: a ticket acceptance
   criterion or ticket comment; the PR description, its comments, a
   commit message, or a spec or goal document the branch adds or
   changes; a test that pins the behavior, or the diff's unambiguous
   intent (code intent); a code comment or a name, only when
   unambiguous; with a what-matters page, a Must hold rule that stands
   (A rule as the basis, below), where every rung above is silent on
   the behavior; a published standard for this kind of control, named
   with its rule, where every rung above is silent for this control's
   behavior (comment-formats.md 4.5, What counts as a standard: a button
   that ignores Space, a dialog that Escape does not close, a focused
   control with no visible focus). The code's own behavior is what is
   tested, never a rung against the standard: a key handler, or a
   comment that only describes a key bound for a whole page or list, is
   how the defect happens. A rung above that says this product departs
   from the standard on purpose, naming this control (4.5), wins, and
   the finding is no defect. How
   other products behave is not a standard. A sibling feature that
   behaves differently is evidence for a reading and never grounding on
   its own: a finding that rests on it is a question, and its line names
   the sibling. A variant stands on the weaker of its parent's rung and
   its way in's (step 2), never on its parent's alone. Every defect's
   basis is written down, on its claim sheet (step 5b): a finding whose
   basis would be only "I expected it" is a question. Markup,
   code, or a placeholder value shown as text in a view meant for a
   reader, text lost or garbled there, or a character of text the
   action had no reason to change, is grounded as code intent unless
   the ticket or the PR says that view shows it.
   **A rule as the basis**, only with a what-matters page
   (`references/what-matters.md` 6.9). `<run folder>/page-rules.md`
   says which rules stand. A rule it marks `due` or `set aside` grounds
   nothing. Before you ground a finding on a rule alone, read the base
   for the rule: the nearest way the base already offers to do the same
   thing, with `git show <base sha>:<file>`. When the base lets the
   rule be broken there too, the rule grounds nothing for this finding.
   A finding left with only a rule that grounds nothing is a question,
   and its line names the rule and why: `rule due since <date>`,
   `rule set aside: "<the record's words>"`, or
   `rule broken on the base: <where>`. A finding a rule does ground
   carries `Basis: rule: "<the line>" (<role>, <date>)` on its sheet.
4. **Reachable**: step 4's `REACH:` line reads `screen`, `product API`,
   or `real row`. A finding whose line reads `no screen` keeps its ❌
   with `reach: no screen (<how the setup was made>)`, enters no
   write-up, gets a claim sheet only when it would be Blocker or
   Serious (so the ruling shows its damage), and is a ruling. The same
   rule holds for every finding, whatever the data setting.

**A migration that throws.** When your dispatch's `MIGRATIONS:` line
names a `failed:` migration, that is a finding of its own, outside the
four legs: no screen, no blind re-run, no helper. It is reproduced by
the loader's `FAILED` line (the apply stops there, so a deploy would
too) and attributed when the file is one the branch adds since the
merge base, committed or not, as `references/config.md` defines it under
`app.migrate` (`git diff --no-renames --name-only --diff-filter=A <base sha>`
plus `git ls-files --others --exclude-standard`; one not committed is
read from the working tree, as the code-read rule allows on a dirty
run); read the file and name the line that throws and why. Grounded as
code intent (a migration exists to apply). It is a defect on its own claim
sheet, Blocker when it would stop the deploy, with `reach: deploy` and
the evidence those two lines give. The failures of items that need its
schema are linked to it, never counted as defects of their own. An
error that reads as the environment (a lock or statement timeout, a
lost connection, an object that already exists from an earlier partial
apply) is no defect: its items are ⬜ under Blocked with that line.

- Clears all four: a **defect**, with severity on the scale of
  `references/comment-formats.md`, section 2.1 (Blocker, Serious,
  Minor).
- Fails only the grounding leg, or is attribution-undecided: a
  **question**. One plain line, no severity, no effect on the verdict.
  It goes through step 5b's question check and nothing more, and it
  never enters a pass or bug write-up or a bugfix prompt. A finding you believe
  is a bug is never softened into a question: find its grounding or
  leave it out.
- **Ambiguous specification**: the rungs are silent and two readings of
  the expected behavior are both plausible (the item's and another the
  code or a sibling suggests, or the run's and the blind expectation's,
  step 3). A question of its own kind: its line writes both readings,
  one sentence each, and it goes through the question check.
- **Pre-existing** (step 4 placed it on the base): never in the bug
  write-up, whatever its size. It is a one-line note under
  "Pre-existing, not this branch". A Blocker or Serious one that the
  run saw still gets a claim sheet in step 5b, because the note must be
  right; a Minor one stays a one-line note, its severity still written
  on it (step 9), so phase 4 can keep the Minor ones out of the final
  message. A Blocker or Serious one with a sheet also ends the run as
  something to act on, with either value of `preexisting`: by
  `baseBugs`, a **ticket draft** (`ticket`) or a **task suggestion**
  (`task`). Phase 4 writes it from the sheet (`references/bug-ticket.md`
  10); this phase only marks the note, which ends `(ticket draft)` or
  `(task suggestion)`. So such a sheet carries what either needs: the Steps, the Mechanism's file:line, the
  base lines and the helper's line that show it predates this branch,
  and, on its Proof method line, how often it was seen:
  `reproduced twice, the run and the audit's re-run`, or
  `seen once in the run, not re-run` for an entry `preexisting=note`
  left as the run wrote it. An audit-born one is one line only
  (step 3).

A note is written only for a finding that passed steps 3 and 4 itself;
an unreproduced base bug gets no note. With `preexisting=rerun`,
phase 2's pre-existing entries go through the same steps: one step 4
places on the base stays in the section; one it places on the branch, or finds
exposed, returns to the main list as a ❌ at its item's place (an X line
to "Found outside the checklist"), with a flip line and its evidence.

## 5b. Claim sheets, questions, and the reviewer

**One claim sheet per finding**: each defect that cleared the bar (D1,
D2, ...), each pre-existing finding of Blocker or Serious grade that the
run saw (P1, P2, ...), and each `reach: no screen` finding of that
grade. Write it from the audit's evidence, the step log and the audit
block of the item's last audit re-run (with its `-r<j>` or `-pass`),
step 2's blind expectation for the item, and step 4's return; nothing
else feeds it:

- **Symptom:** what the user sees: what goes, what stays, exact text.
- **Trigger:** the condition under which it fires, as narrow and as
  wide as the evidence shows and no further. "Intermittent" never
  appears: a defect that showed once of two is flaky (step 3).
- **Scope:** the surfaces and variants affected, and the ones checked
  and found safe. Write "only <surface> tried" when nothing else was;
  never fill it from a guess.
- **Basis:** what should have happened and what says so, for the bug
  comment's Why line (comment-formats.md 4.5), the bugfix prompt's
  Expected behavior line, and the ledger's source rung: step 2's
  EXPECTED in one sentence, then `Basis: <source>: <its BASIS>`, the
  source as a bare word, after step 2's ticket check, as in
  `Expected: the arrow keys on the focused size choice move it to the
  next size. Basis: standard: WAI-ARIA radio group pattern, the arrow
  keys move the choice.` For a variant reached another way, both halves,
  as in `Basis: result: PR: "a size can be picked on the product page"
  (test plan); way in: standard: WAI-ARIA radio group pattern, the
  arrow keys move the choice.` For a `standard`, add what the
  reproduction showed of its strength, from the step log, never from
  step 2: `another way works: <it>` (a click picks the size) or
  `no way works`. When step 2's return lacks a BASIS field, write it
  from the record or the ANCHOR step 2 names, quoting only words you
  read there.
- **Steps:** numbered steps from a cold start (fresh sign-in, fresh
  data) that a person can follow in the browser, written from the step
  log. Each names the user it runs as, by its id in the config's
  `users`. A step that makes a choice names the control and the exact
  option text, and says what the screen shows right after it. The
  content the re-run used is spelled out (what was typed or selected,
  its formatting, the selection's direction and gesture, what sits
  above and below, the status of the app record being edited, the
  settings that bear on the step), and data names are written
  `<prefix>-...`. No stubs and no devtools: a step proved only that way
  is written as the condition it produced, and the Reach line says how
  it was made.
- **Proof method:** how steps 3 and 4 proved it (UI run, API call, DB
  read, stub, fixture, a row written by hand), in one or two lines.
- **Reach:** step 4's `REACH:` line.
- **Audit data:** the names and ids of the records the reproduction
  used, so a person can run the Steps on them.
- **Severity**, yours, on the scale of `references/comment-formats.md`,
  section 2.1 (read that scale, three lines): for a defect, the damage
  this change adds (when the base already had part of the loss, rate
  the new part); for a pre-existing finding, the damage itself; rated
  on the ordinary path when the defect fires there. With a what-matters
  page, read the label against its How to rank here lines
  (`references/what-matters.md` 6.3): when a line decided the label or
  moved it, the Severity line ends
  `(page: "<the line>"; on the scale alone: <label>)`.
- **Page:** only with a what-matters page, and only on a `D` sheet that
  an Intended, not a bug or a Go light here line covers (of the page,
  or of a note you read; the same behavior on the same surface). For a
  sheet that is Minor on the scale alone:
  `covered: "<the line>" (<its source>), hold` or `..., mark`, by your
  `pageMinors` option. For a Blocker or a Serious sheet, and for one a
  page line lowered to Minor: `disagrees: "<the line>" (<its source>)`,
  and the sheet stands as it would without a page
  (`what-matters.md` 6.4 to 6.6).
- **Mechanism** and **Attribution:** step 4's lines, the Attribution
  with its `HELPER:` line.

**One sheet per cause.** Two findings whose Mechanism file:line (the
first one, for an exposed fault) and Attribution are identical share one
sheet, under the lower number; so do two whose Mechanism lines sit in
one function and whose fix would be one change (your call, recorded in
your agents file with both lines). A shared sheet carries each finding's
Symptom, Trigger, Scope, Basis (one, when the two read the same),
Steps, Proof method, Reach, and Audit data, labeled by item, and one
Severity, the higher of the two. The audited
list keeps both items, each with the sub-line
`sheet: D<n>, shared with item <m>`; the verdict and the bug write-up
count the sheet once, so the defects are merged before they are
numbered.

**The question check, by option.** `questions=premise`: every question
goes through the premise check, `<skill dir>/references/premise-check.md`.
`questions=gate`: every question goes through the question gate,
`<skill dir>/references/question-gate.md`. Read that file in full when
there is at least one question, and follow it. A question born later
(from step 6, or from an audit-born line) goes through it the same way.
With a what-matters page, the check's dispatch carries the `PAGE:` line
those files describe, and each question a page line answered as
intended is listed in your return's `NOTES` as
`intended by the page: <the question> ("<the line>")`, for the record's
page block.

**The reviewer**: one fresh-context reviewer for each defect sheet (D)
of Serious or Blocker severity, one round, never a second. It answers
whether the verdict, the severity, or the attribution would change:
`yes`, `no`, or `unknown`, each with evidence. It is a `reviewer`
dispatch (`references/models.md`), with the prompt "Read
`<skill dir>/references/reviewer-brief.md` in full first and follow it"
(the skill dir written out), then its dispatch, and nothing of this
session's own words. The dispatch carries:

- the absolute paths of `<skill dir>/scripts/browser.mjs` and
  `<skill dir>`;
- the seeded users (`<loader> get users`, ids, roles, notes);
- the whole sheet without its Symptom, Trigger, Scope, and Basis lines:
  write those four to
  `<run folder>/agents/audit-reviewer-<sheet>-scratch/claimed.md` before
  the dispatch, and name that path in their place, with the words
  `read only after your observation is written`;
- the repo path, the base branch with `<base sha>` (and the words
  `base uncertain` when the `BASE:` field says them), the branch and
  `<sha>` with the code-read rule's sentence, clean or dirty;
- the served-code marker pair or `none`;
- the ticket id and the PR id when there is one;
- `<baseURL>`;
- a scratch path of its own,
  `<run folder>/agents/audit-reviewer-<sheet>-scratch/`;
- a data prefix of its own, `REVIEW-<sheet>-`;
- the stack flag, `<run folder>/stack-down`;
- your `DATA WRITES:` value and the config's `data.dbRead` command when
  it sets one;
- the mode, `browser` or `code only` (the smoke check, below);
- in browser mode `BROWSERS: <m>`, its share of the cap;
- the three severity definitions, copied from
  `references/comment-formats.md` 2.1;
- its agents file, `<run folder>/agents/audit-reviewer-<sheet>.md`.

What its answers do:

- `no` or `unknown` on all three: the sheet is kept as written. An
  `unknown` with a reason (a sign-in that failed, data no read could
  reach) goes on the item as `reviewer: <what it could not check>`.
- `yes` on any of them: the sheet keeps the audit's values, and that
  line becomes a ruling (step 7), first in rank, with both readings and
  the reviewer's evidence:
  `reviewer: <severity, verdict, or attribution>: the audit reads <X>; the reviewer reads <Y>: <its evidence>`.
  The verdict table counts the sheet at the audit's values; the user
  rules.
- Its `ALSO SEEN` lines are audit-born sightings (step 3), and, when the
  sheet came from an audit-born sighting, they are written down only
  and never re-run: a sighting has one re-run, never a chain.
- A reviewer that returns `NOT RUN: STACK DOWN` goes through the lead
  brief's Stack down mid-step, then re-dispatched. One that fails every
  re-dispatch, or returns `NOT RUN: BRANCH CHANGED` twice, leaves its
  sheet with `reviewer: not run (<why>)` and a line under Blocked;
  nothing else waits on it.

**The smoke check.** Run `<loader> smoke` once, from the repo root,
before the first reviewer, and with `questions=gate` before the gate's
dispatch; when neither goes out, it does not run. Give the Bash tool a
timeout of the config's `app.ready.timeoutMs` plus 250000, at most
600000 (`references/stack.md`, The ground check). Exit 0: browser mode.
An exit 2 or 3 whose line says the ready page `answered <status>`,
when your dispatch's `STACK:` already names it (`ready page: <status>
for <user>`): every reviewer and the gate run in `code only` mode, the
Audit line names the smoke's line, and no stack flag is set. One your
dispatch does not name goes to the stack flag as below; when the
orchestrator moves the flag aside with no repair (`references/stack.md`,
its ready page bullet), it stands as named. Exit 1, or an exit 2 whose line says the sign-in failed or did not
hold: every reviewer and the gate run in `code only` mode, and the
Audit line says so. Exit 3 or 4, or an exit 2 whose line says
the app does not answer: the stack is sick. Append the smoke's line to
the stack flag yourself and follow the lead brief's Stack down
mid-step before any reviewer or gate goes out. Exit 5 is
`HOLD (config unusable)`, with `/flawless:setup` as the user's step. The
premise check needs no mode: it finds out whether it can hold a
session.

The premise check's and the gate's dispatches carry the same stack
flag. Reviewers, the question check, and the dispatches of step 6 go
out side by side wherever they share no state (a setting other users see, the
same record, a tenant one of them reconfigures); when unsure, one after
the other. Step 7 does not start until every check has returned and
every finding a check sent back is settled.
From here on the settled sheets are the authority on every finding:
step 7 reads severities from them, step 8 hands them to phase 4, and
phase 4's claims check measures every text against them.

## 6. Verify the pass claims, by sample

Nothing else in the audit questions a ✅ the run marked (a thin ✅ was
re-run in step 3), and a false pass ships a bug under the user's name.
So five ✅ are checked against the code, every audit.

**What is checked.** A **sample** of five ✅ of the main list whose
source is `ticket`, `PR`, `commit or doc`, `code intent`, or `standard` (X lines
take none, and an
inferred ✅ could only become a question), picked at step 2 with

```bash
node "<skill dir>/scripts/sample.mjs" <sha> 0 5 <the ids of those ✅>
```

(all of them when there are five or fewer; the seed is the recorded
sha, so a re-run picks the same items). A thin ✅ was re-run in step 3;
only then does its pass-claim check count.

Every ✅ whose own expectation the digest could not verify is checked
too, in the sample or not, whatever its source: an item that is not a
variant and carries `Digest verification: none.` (phase 1 step 6). No
check ever looked at what it expects, so the sample is not left to find
it by chance. A variant carries that clause by design and takes its
expected result from its parent, which was verified, so it joins only
by the sample or the widening. Each ✅ is checked once, and the Audit
line counts these with the sample.

Send fresh-context subagents, one per batch of up to six (agents file
`agents/audit-claims-<k>.md`; each a `pass-claim-check` dispatch). Each
gets the branch, `<sha>`, and `<base sha>` with the code-read rule, and
each checked ✅ with its blind expectation. It answers two questions per
✅: does the diff produce the expected outcome, and are the named
surfaces real. It returns verdicts with file:line evidence, one line
per ✅, `<n>: CONFIRMED` or `<n>: DISPUTED: <why>`. A check that
fails every re-dispatch leaves its ✅ as run, named under Blocked. A
disputed ✅ goes to an audit re-run against its blind expectation before
it may flip: step 3's dispatch and on-return rules, with
`REPEAT ON FAIL`, grouped as there (agents file
`agents/audit-pass-<k>.md`), with the files `audit-item-<n>-pass.js`,
block `## audit <n> pass`, step log `agents/audit-steplog-<n>-pass.md`,
and the data prefix `AUDIT-PASS-` (`AUDIT-G<k>-PASS-` for a parallel
group). A code-only doubt never flips an item's mark or enters a
write-up. A disputed ✅ whose re-run cannot run (it ended ⬜, or in an
error after its retries, a refused ready page included) keeps its ✅
with `not re-checked: <the reason>`, a pass not confirmed, and its
dispute becomes a question. A disputed ✅ that the audit failed once and
whose second run could not run takes step 3's table row for it: it
takes the audit's ❌ as its mark with `not re-checked`, a failure seen
and not confirmed, untested and never passed. A ✅ that
flips to ❌ here (twice) is a new fail: steps 4, 5, and 5b, its `-pass`
files in place of step 3's.

**Widen on a wrong pass.** When a sampled ✅ flips to ❌, the sample has
found a wrong pass: every remaining ✅ of the main list, inferred ones
included, gets the pass-claim check the same way (blind expectations
first, step 2), once per audit, and the Audit line says the check
widened and why. A dispute that its re-run did not confirm does not
widen it.

## 6b. A sweep for base bugs (only with `SWEEP: on`)

Your dispatch's `SWEEP:` line is `off` unless the user asked for base
bugs on purpose (SKILL.md, Modes). With `on`, and once steps 3 to 5 are
settled, look for faults the base already has on the change's riskiest flows,
bounded by counts, never by a clock: a limit of 20% of the checklist's
items, rounded up and at least five, at most eight cases on one flow, and
at most two browser subagents at once. The limit is a ceiling: no case is
added to reach it.

1. **The flows**: the digest's **Regression:** bullet's flow, then the
   flows its **Optional:** bullets name, in order, each once, until the
   shares cover the limit. The first flow's share is eight, or the whole
   limit when that is less; each next one's is eight, or what is left.
   With fewer flows than that, sweep the ones the digest names and invent
   none. Name each flow, its entry point, and its share in your agents
   file.
2. **The cases**: one fresh-context `critic` dispatch per flow (agents
   file `agents/audit-sweep-cases-<f>.md`, `<f>` the flow's place in that
   order) with the flow, the repo, `<base sha>` and `<sha>` with the
   code-read rule, and one question: "Which ordinary uses of this flow
   does the base code most likely get wrong (an unhandled empty or many
   state, a role, a second user, a retry, a value the code mishandles)?
   At most <its share>, each a test with its expected result and the base
   file:line it suspects." It returns
   `CASE: <the test> | <expected> | <file:line>` lines, or
   `CASE: none`.
3. **The runs**: the cases numbered `S1` up across the flows, shared
   between sweep subagents of at most eight cases each, at most two at
   once (`<k>` counts from 1), run as step 3 runs a re-run:
   audit re-run subagents in mode `audit`, each case with its test as
   the test sentences and the critic's expected result as its
   expectation (source `code intent` when the critic quoted a base
   file:line, else `inferred`), `REPEAT ON FAIL`, the browsers, state
   files, and data prefix of the subagent's `s<k>` tag
   (`references/local-qa.md`, Browser names; the data prefix in
   `references/run-brief.md`, Limits), the files `audit-item-S<i>.js` and block
   `## audit S<i>. <first words>` for case `S<i>`, and agents file
   `agents/audit-sweep-<k>.md`. Their `OUTSIDE` lines carry `CODE:` like
   any audit sighting.
4. **Each confirmed one**: step 4's attribution. On the base, it goes
   to "Pre-existing, not this branch" with `(sweep)` at its end, and a
   Blocker or Serious one gets a claim sheet, and its note ends
   `(ticket draft)` or `(task suggestion)`, by `baseBugs`. On the
   branch, it is an
   audit-born sighting on the changed path (step 3): the bar, a sheet.
   One that showed once of two is `flaky (sweep)`, in the record only;
   one that failed once and whose second run could not run is
   `not re-checked (sweep): <what it saw>; second run <the error>`, in
   the record only.
5. Every case a critic returned runs, and nothing stops a case
   partway; the Audit line's sweep part says how many ran.

The sweep never moves the verdict except through a finding step 4 puts
on the branch.

## 7. The verdict table, and the rulings

The verdict comes from the one ordered table every run shares,
`comment-formats.md` 2.2: read its rows in order, and the first that
matches gives the words of your `verdict` option. This step says only
what that table's terms are in a full run:

- **Items.** The numbered items of the audited list, variants
  included, each by the mark it ends the audit with, wherever its line
  sits (an item the audit moved to "Pre-existing, not this branch"
  counts by its mark). X lines, sweep cases and audit-born sightings
  are not items.
- **Untested.** An item that ends ⬜, and a ❌ that keeps
  `not re-checked` (step 0, for a stack that is down; step 3, for a
  re-check that never ran: the blind re-run, the re-run with a missed
  condition, or the second run of a ⬜ or a disputed ✅ that the audit
  failed once, which take the audit's ❌). A ✅ that keeps `not re-checked`, and a `flaky` item,
  count as tested.
- **Passed.** An item that ends ✅, with `not re-checked` or without,
  and a `flaky` item (one a run saw pass). A ❌ that keeps
  `not re-checked` never counts as passed, a disputed ✅ that took the
  audit's ❌ included.
- **Stated.** An item whose `Source:` is the ticket, the PR, or a
  commit or doc, or that carries a plan tag.
- **A defect.** A confirmed claim sheet, at the sheet's severity, never
  the run's and never a first impression. A sheet two items share is
  one defect, counted once. With a what-matters page, a Minor sheet
  whose `Page:` line ends `hold` is not counted: the table is read as
  if that sheet were not there, and the Verdict line's bullets say how
  many were held back ("3 minors held back by the page"). A sheet that
  ends `mark`, or reads `disagrees`, counts like any other.
- **A failure seen but not confirmed.** A ❌ that keeps
  `not re-checked` (step 0 or step 3), or a `flaky` item other than a sweep case's or a
  pre-existing entry's. Where a rule of this file makes the verdict at
  least "with notes", it means row 4 of that table or a row above it.
- **A pass not confirmed.** A ✅ that keeps `not re-checked`.
- **From an item.** A defect whose sheet rests on a numbered item; one
  from an X line or the sweep is not.
- Questions, pre-existing findings, `reach: no screen` findings, and
  audit-born sightings left unchecked never flip the verdict.

A `dev` run on a merged PR has no review left to be ready for: the
orchestrator's step 0 (`references/step-0.md`) already set
`verdict=greenlight` for it, and when your `PR:` line says `merged`
while the option still reads `review-gate`, use the `greenlight` words
anyway.

**The rulings.** Every finding a rule leaves for the user to decide is
a ruling: a reviewer's `yes`; a flaky failure (not a sweep case's or a pre-existing entry's, which the table keeps out); a ❌ kept `not re-checked` (step 0 or step 3); an undecided attribution;
a `reach: no screen` finding of Blocker or Serious grade; a `needs judgment`
attribution the subagent decided; a Mechanism phase 4 finds
contradicted (phase 4 adds those). Rank them: first the ones whose
answer would change the verdict words (a `yes` on a Serious or Blocker
sheet's severity or verdict, a flaky, `not re-checked` or `no screen`
failure that would be Serious or Blocker), then the ones that would move a severity or an
attribution, then the rest, each group in item order. The first three
go under **For you to rule on**, the rest under **Other rulings**, which
phase 4 keeps in the record only. With three or fewer rulings, every one
goes under **For you to rule on**, whatever it changes. Each is one plain line a tester can
act on, in the product's words: the item, what the audit holds, the
other reading, and what changes if the user picks the other reading
(the verdict words, a new defect and its grade, or nothing the reader
sees). The file:line evidence stays in the sheet and the record, never
in this line. A `RESUME` that quotes the user's ruling is settled, not
a reading of your own.

**The Verdict line** is short: the verdict words and one clause that
counts what was confirmed ("1 serious and 2 minor confirmed", "2 minor
confirmed", "no defect confirmed"). Under it, as bullets, only what
applies: how many items stayed untestable ("3 of 40 untestable"), then
each untested item whose behavior the ticket, the PR, a commit or doc,
or a plan case states, by number and in the product's words ("not
tested: 12, the CSV export the ticket asks for"), how
many questions are open (`questions=premise`: "1 question for you to
confirm"; `questions=gate`: "1 essential question open"), and how many
rulings there are ("3 rulings for you, 2 more in the record"). Nothing
else goes into the verdict: the rulings carry their detail.

Under `none, most of the change could not be tested`, the bullets are,
in this order and only as they apply: how many items stayed untestable,
counted as that row counts them, not as the Audit line does ("40 of 52
untestable"); how many items on stated behavior were not
tested ("25 of 31 items on what the ticket, the PR, a commit or doc, or
a test plan case states not tested"); then, in place of one bullet per
untested item, one bullet per cause, in the product's words, with the
numbers of the ⬜ items it left untested, so every ⬜ item sits under
one cause ("not tested: the export service never answered on this
stack: items 3 to 20 and 22 to 34"); then the questions and the
rulings, as above. Under every other outcome the bullets are the ones
above.

These words and that block are the only verdict vocabulary: phase 4
writes the same verdict, with the same clause and bullets, in every
verdict it writes.

## 8. Hand the audited list to pipeline step 4

Write the audited list (the step 9 block from `Run on:` through the
Verdict block) to `<run folder>/step-3-audited.md`, and the settled
sheets, in full, to `<run folder>/step-3-sheets.md` (the defects' first,
then the pre-existing and `no screen` ones; the one word `none` when no
finding has one), each with the Write tool. Once the audit has
run, the run's list is never phase 4's input.

Append this step's lines to the stage ledger, one per stage you ran
(`references/lead-brief.md`, The stage ledger): `blind`, `reruns`,
`investigations`, `attribution`, `questions`, `reviewer`, `pass-checks`, `sightings`
(audit-born re-runs), `sweep`, each with its agents, minutes, and what
it changed.

Then return, as `references/lead-brief.md`'s "Your return" says:
`STATUS: done`, both paths, the counts, and your `NOTES` and `BLOCKED`
lines.

## 9. The audited list

The STEP 3 deliverable, written by step 8, published by the
orchestrator, and carried by phase 4 into the record's appendix
`## Audited verdict list` with every sub-line:

```markdown
**Run on:** `<branch>` at HEAD `<short sha>`

- <Original item text, unchanged.> ✅
- <Original item text, unchanged.> ❌
  - <The run's expected/got line, word for word: Expected X, got Y (where).
    For an item the run left ⬜, the audit re-run's `Expected X, got Y
    (where)` clause, marked `(audit)`.>
  - <Only when the verdict flipped: was ✅/❌/⬜, why the original was
    wrong, evidence.>
  - <Only when it applies, one line each: `flaky: <as step 3>`;
    `not re-checked: <as step 0 or step 3>`;
    `question, not a defect: <why the expectation is ungrounded>`;
    `ambiguous specification: <reading A>, or <reading B>`;
    `attribution undecided: <why>`; `exposed: <the base fault, and the
    branch's path to it>`; `reach: no screen (<how the setup was
    made>)`; `grounded on record: <the answer, and where it is>`;
    `sheet: D<n>, shared with item <m>`; `reviewer: <as step 5b>`;
    with a what-matters page, the sheet's `Page:` line, as
    `page: held back: "<the line>"`, `page: low priority: "<the line>"`
    or `page disagrees: "<the line>"`; and for a question a rule could
    not ground, `rule did not hold up: "<the line>" (<why>)`.>
- <Original item text, unchanged.> ⬜
  - <The skeptic-proof reason: what this environment cannot exercise,
    never "not verified".>

**Found outside the checklist:**

- X<k>. <The run's line, unchanged, its parentheses included; for an
  audit-born line, the line as step 3 wrote it.> ❌
  - <The same sub-lines an item above gets, by the same rules; an
    audit-born line left unchecked keeps
    `recorded only: seen in the audit, off the changed path`. The run's
    `attribution not decided in the run` line is dropped once step 4
    decides. Omit the section when there are none. One step 4 places on
    the base moves to "Pre-existing, not this branch".>
  - <Always, last, except on an audit-born line left unchecked:
    `source: <ticket, PR, commit or doc, code intent, standard (<the standard and its rule>), or inferred>`, its
    blind expectation's source after step 2's ticket check, for the ledger
    and the re-test, then `basis: <its BASIS>`.>

**Pre-existing, not this branch:**

- <One line per issue, opening with its severity on the scale of
  `references/comment-formats.md` 2.1 in parentheses, `(Minor)`, from
  its sheet when it has one, else rated by you from what the run or the
  audit saw (the damage itself); then the evidence it predates the
  change, the helper's RESULT line included. A ❌ the audit placed on the base moves here,
  as a flip with its evidence; an X line keeps its `X<k>.` line;
  `(seen in the audit)` or `(sweep)` at the end of one found that way;
  `(ticket draft)` or `(task suggestion)` where step 5 marked one;
  with `preexisting=rerun`,
  phase 2's entries stay here only when step 4 placed them on the base
  again.>

**For you to rule on:**

- <At most three rulings, ranked by step 7. Omit the section when there
  are none.>

**Other rulings:**

- <The rest, ranked the same way. Omit the section when there are
  none.>

**For you to confirm:** (`questions=premise`)

- <The question in the premise check's wording, one plain line: the
  question, what was seen, and what the answer decides. `not checked`
  after one the check gave no verdict on at its last try. Omit the
  section when
  there are none.>

**Questions dropped:** (`questions=premise`)

- <The question, one plain line: the fact the premise check found not
  to hold, `repeats defect D<n>`, or `low stakes: <the check's
  clause>`. Omit the section when there are none.>

**Essential questions:** (`questions=gate`)

- <The question in the gate's wording, one plain line.> Essential
  because <the answer that would make it a Blocker or a Serious
  defect>. <Omit the section when there are none, the usual case.>

**Questions not sent:** (`questions=gate`)

- <The question, one plain line>: <the test of the gate it failed, in a
  clause>. <Omit the section when there are none.>

**Blocked:**

- <Anything that could not be re-checked, with the user's exact next
  steps, and the stale guard's lines. Audit-born sightings left
  unchecked are one line here: `<n> things seen in the audit off the
  changed path were not re-checked (listed in the record)`. Omit the
  section when there is nothing.>

**Audit:** <see the forms below>

**Verdict:** <the verdict in your option's words, or none, most of the change could not be tested, or none, nothing could be tested>, <the one counting clause of step 7>.
- <the bullets of step 7 that apply, each one line>
```

Keep only the question sections of your `questions` option, and drop
the option tags in parentheses from their headings.

**The Audit line**, one form:

`**Audit:** <N> re-run (the run's ❌ and ⬜, what it found outside the checklist, and its thin ✅): <a> confirmed twice, <f> flaky, <b> flipped, <c> still untestable. Attribution: <k> by the helper alone, <j> judged (exposed or pre-existing), <u> undecided. <Reviewer.> Pass-claim check: <v> of <T> ✅ checked against the code<, widened after a wrong pass>: <w> wrong; the other <P> ✅ stand as the run marked them. <Questions.> <Sightings.> <Sweep, when on.>`

With `preexisting=rerun` the parentheses also name "its pre-existing
entries". `<c> still untestable` counts every ❌ and ⬜ that keeps
`not re-checked` (step 0 or step 3) with the ⬜ that survived. The four
counts are exclusive, each item in one: an item that takes the audit's
❌ (a ⬜, thin ✅ or disputed ✅ that failed once of two, or once with a
second run that could not run) counts as flaky or still untestable by
its sub-line, never as flipped, and writes no flip line; `<b> flipped`
counts only a mark the audit changed with two runs that agree.
`<Reviewer.>`: "Reviewer: <r> sheets reviewed: <h> held, <s>
sent a ruling<, <x> not run><, in code only mode: the smoke check
failed>." or "Reviewer: no Serious or Blocker sheet." `<Questions.>`: with `questions=premise`, how many went through the
premise check, how many confirmed, how many answered on record, how
many dropped (of them, how many low stakes); with `questions=gate`, how
many went through the gate and how many were essential, with ", in code
only mode: the smoke check failed" when it did; "No questions." when
there were none. `<Sightings.>`: "Seen in the audit: <n> (<m> re-checked
on the changed path or as Blocker-like, <n-m> recorded only)." when
there were any. `<Sweep, when on.>`: "Sweep of <the flows>: <n> of <m>
cases run: <k> base faults found (<j>
Blocker or Serious), <b> on the branch." X lines count in `<N>`, never
in `<P>`.

Same order and same wording as the input list, the mark at the end of
each line.

This block is the pipeline's STEP 3 deliverable. A HOLD (The turn rule
names the three cases) never ends on a bare stop: return `STATUS: hold`
with `HOLD (<reason>)` and one message with the user's exact steps
(`references/lead-brief.md`).
