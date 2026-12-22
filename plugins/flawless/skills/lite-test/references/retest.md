# Retest mode: re-test lite's defects after the developer answered

`SKILL.md` hands over here when the argument is `retest`. Everything it
fixes for the whole skill still holds (who you work for, the hard rules,
sizes and the browser limit, subagents, pauses, the stop rule); this
file replaces its steps 1 to 6. Its step 0 runs first, with these
changes:

- Item 3 runs as written, `base-ref.sh` included, so the base ref
  follows the first run's rule (the remote base branch, else the
  remote's default, else the local base). `<base ref>` below is the ref
  it printed, written out as it printed it, and each stderr line it
  printed goes on the code-check message. With
  `retestHead=remote-fast-forward`,
  `sh "<skill>/scripts/base-ref.sh" --fetch <remote>` runs first, then
  `sh "<skill>/scripts/base-ref.sh" --fetch <remote> 'refs/heads/<branch>'`,
  since a narrow clone's own fetch may not cover the branch: "the fetch"
  below is this second one (never a plain `git fetch`: a failed one
  loses the record of the user's own). Nothing below fetches the branch again, except after a fetch pause.
- Item 8's stack check, in both settings: `<cfg> health` only, printed
  with no stop, so the user can start the stack while R0 to R2 run; the
  smoke, the repairs, and any stop wait for R3, which runs health and
  smoke before any browser opens. Item 8's questions about a repo
  config still come before `health`, as written.
- Item 11's ticket id: with `retestRecord=tracker-thread`, a retest
  with no ticket stops, since the tracker thread is where the developer
  answers (unless the user pastes that thread, R0).
- Item 11's tidy runs as written, so R0 reads a ticket folder whose
  records are in `reports/`, its bugfix prompts in `bugfix-prompts/`, and its
  `groups.json` and replay command in `repros/`.
- Item 12's folder is the round folder, made at the end of R0.
- Item 13's what-matters page waits for the end of R0, which fixes the
  head and the base sha: the match reads the whole branch,
  `--range '<base sha>...<head sha>'`. With a page, read
  `<skill>/references/what-matters.md` section 6, whose 6.10 says what
  a re-test uses of the page, then the page and each area note whose
  `AREA` line says `touched`. Keep the `RULE` lines for R1 and the
  `WARN:` lines for the round file. The `LADDER:` line is not used,
  and `pageMinors` decides nothing in a round. With `PAGE: none`,
  nothing here about a page applies, except R1's check of a defect that
  rests on a rule.

The audience's three retest options, and `fixChain`, decide where this
file splits:
`retestRecord` (`local-report` for `dev`: the record is lite's last
report in the ticket folder; `tracker-thread` for `qa`: the comments the
QA user posted on the ticket win over it), `retestNotes` (where the
developer's answers are read), `retestHead` (`local-head`: test the
checkout as it is; `remote-fast-forward`: fast-forward it to the
branch's remote head first), and `fixChain` (the fix chain's claims
are its fix commits, the pushed ones with `handed-over`, and a thread
comment that quotes a fixing session's outcome lines, `comment-formats.md`
6.7). The fast-forward is the one git
write a retest may make, and only with `retestHead=remote-fast-forward`
(`rules.md`), whatever the audience word: the option decides, never the
preset's name. Each step below names the setting it depends on.

The question is narrow: since lite's last report on this ticket, is each
defect it filed fixed, fixed another way, declined, moved, or left
alone, and did the new commits break a case the report passed. The
object under test is the delta (the commits since that report), never
the whole branch. Never grade the fix on the developer's word, nor on
the fix chain's (its commits and outcome lines are notes): a FIXED
needs both a code finding from a fresh subagent and a runtime re-test.

## R0. Find the record

- **The branch** is the checked-out one; a detached HEAD or the base
  branch stops the run, asking the user to check out the branch under
  re-test.
- **The head under re-test**, fixed once here. `local-head`: `<head sha>`
  is `git rev-parse --short HEAD`. `remote-fast-forward`: `<head sha>`
  is `git rev-parse --short refs/remotes/<remote>/<branch>`; a branch with no
  `<remote>/<branch>` stops, asking the user to check out the branch the
  developer pushed. Every read below uses that sha, never the ref again,
  so a push while the code check is out cannot change what it reads.
- **The base sha**, once the head is fixed: step 0 item 4's
  `base-sha.mjs` with `--head <head sha>`, read as item 4 reads its
  exit (with the base uncertain, R3 applies no migration and each
  dispatch's base sha says `base uncertain`). Every read below uses it,
  never the tip of `<base ref>`. When neither the user nor a PR names the
  base, and the bugfix prompts of the record found below name another
  (`base <x> at merge base`), run item 3's `base-ref.sh --named` on
  `<x>`, read the base sha again, and say on the code-check message:
  `Base: <x>, as in the last run. To measure from <base>, run again with "base <base>".`
  On its exit 2, `<x>` is gone: keep item 3's base and say so, never a
  stop.
- **A failed fetch** (`remote-fast-forward`): never retry with other
  credentials and never ask for any. Say so, carry on with the refs as
  they stand, and note when the branch's remote ref last moved
  (`git reflog show --date=relative refs/remotes/<remote>/<branch> | head -1`), since
  the developer may have pushed after it. R1 and R2 say when this
  pauses the run.
- **The record** is the newest lite record for this ticket on this
  machine. List the ticket folder's `reports/` and `bugfix-prompts/` with
  `find "<ticket dir>/reports" "<ticket dir>/bugfix-prompts" -maxdepth 1 -type f \( -name 'lite-report-*.md' -o -name 'lite-round-*.md' -o -name 'lite-bugfix-prompts-*.md' -o -name 'report-*.md' \) 2>/dev/null`
  (lite's own records and bugfix prompts, and `/flawless:heavy-test`'s `report-*.md` records
  for the check below; never a bare glob: in zsh one that matches
  nothing aborts the whole command), and read each file's sha from its
  name, any `-r<j>` suffix stripped (a `-<k>` suffix on a `/flawless:heavy-test`
  record). Newest means the sha nearest `<head sha>` in its history
  (`git log --format=%H <head sha> | grep -n -F -f <a file of the shas>`,
  lowest line first). Every record whose sha is in that history ranks
  above every record whose sha is not; those rank among themselves by
  the file's modification time. On one sha: a round outranks a first run's
  report, then the higher `-r<j>`, then, between a lite record and a
  `/flawless:heavy-test` one, the newer file. The record is a
  `lite-report-<sha>.md` (a first run) or a `lite-round-<sha>.md` (an
  earlier retest), with its set's files in `bugfix-prompts/`, which
  hold each filed defect's Steps, Expected behavior, Cause, Fix
  direction, and Scripted run, and its `Run folder:` line, which names
  the folder the scripts and `checklist.md` sit in. A defect's section
  is in the set `lite-bugfix-prompt-<sha>` (with its `-r<j>`): the
  group bugfix prompt `lite-bugfix-prompt-<sha>-g<k>.md` of the group
  `groups.json` lists it in, or the one file `lite-bugfix-prompt-<sha>.md`.
  In an older folder, a `lite-bugfix-prompts-<sha>.md` is an index that
  names the defect's group bugfix prompt on its line, or an old
  single-file bugfix prompt that holds every defect's `## Defect <N>`
  section itself (`comment-formats.md` 6.2, Reading a set). "Its bugfix prompt" below means that section. When the ticket
  folder holds none, find it by branch:
  `find "<home>/tickets" -mindepth 3 -maxdepth 3 -type f -path '*/reports/*' \( -name 'lite-report-*.md' -o -name 'lite-round-*.md' \) -exec grep -l -F -e '**Run on:** `<branch>`' -e '**Re-test of** `<branch>`' {} +`.
  The ticket folder is then the folder above the match's `reports/`
  folder; when it is not item 11's, tidy it the same way
  (`<cfg> tidy "<that folder>"`) before reading it.
- **A full-pipeline record is not lite's.** When the newest record by the
  same rule is `/flawless:heavy-test`'s (`report-<sha>.md`, a first run or one of its
  own rounds),
  stop with two lines: lite re-tests only its own reports, and
  `/flawless:heavy-test retest` re-tests that one. When a lite record sits on the
  same sha, add a third line: its file and how many defects it left
  open.
- **No lite record:** stop with two lines: where you looked, and that
  `/flawless:lite-test` does the first pass.
- **The thread** (`tracker-thread`). The tracker must be connected: the
  developer's answers live on the ticket. When step 0 found it not
  connected, stop with the step that connects it (`tracker.md`), or,
  when the user offers it, take their pasted QA comment with the
  developer's replies under it as the thread (source `pasted by you`).
  With the tracker: read the ticket's comments (`tracker.md`), ordered by
  date, and the QA user's own ones (`tracker.md`, The QA user's
  comments).
- **What the QA user posted wins** (`tracker-thread`). Look in the thread
  for the QA user's comment carrying the record's sha in its anchor line
  (``Claude's report on `<sha>` `` for a first run, ``Re-test report on
  `<sha>` `` for a round). That comment is what the developer saw:
  - Match each posted defect to a record defect by its headline words
    (and its severity dot and what-happens sentence when the headline
    changed). The posted number is the defect's number from here on,
    since that is what the developer quotes; the record's number finds
    its bugfix prompt and its script. A posted comment with a single unnumbered
    defect is defect 1.
  - A round's status line may read `9\.` or `9.`, or carry no number:
    some trackers drop it from round comments pasted before the backslash
    form. A line with no number keeps the record's number (never defect
    1 by the rule above), and a Fixed line with no number matches by the
    nouns and surfaces it keeps.
  - A defect the record filed but the posted comment left out is not
    open, except one the round record lists as untestable, which a
    round comment never carries: it stays open. A label the user changed
    is the posted one.
  - In a posted round comment, its sections win over the round record: a
    line the user moved to Still happens reopens that defect, and when
    the round had written a `<home>/by-design.md` entry for it, that
    entry is removed (named in the round's report).
  - No such comment (not posted yet, or the sha line edited away): the
    record as it is, and the code-check message's `Open list:` line says
    the thread holds no posted copy.
- **The record as it is** (`local-report`): its bug part's numbers and
  labels.
- **The fix chain**, by `comment-formats.md` 6.7 (read it now). The set
  is the one `<ticket dir>/repros/groups.json` names, with its files in
  `<ticket dir>/bugfix-prompts/`; keep its groups and their defects. A
  folder with no `repros/groups.json`, or one whose set has no file in
  `bugfix-prompts/`, has no chain on disk and runs no replay in R4: an
  older record is re-tested as before. The fix commits are read in R1,
  once the delta is known.
- **The open list.** The defects the record (or the posted comment)
  numbered, minus any that a later round closed (Fixed, By design, Moved
  to another ticket), except a round whose head is not in
  `<head sha>`'s history while the record's own sha is
  (`git merge-base --is-ancestor <its head> <head sha>` fails): the
  branch was moved back past it, so it closes nothing, and the
  code-check message says so in one line, `<file>` tested `<sha>`, which
  is not on this branch now, so its Fixed defects are re-tested. It
  also holds the new defects a round numbered. A Minor the what-matters
  page held back (the record's `Held back by the page`) was never filed
  and is not on it; one the user put back is in the record's bug part,
  under its number. Numbers never
  reset. Nothing open: stop with one line (nothing to re-test; a fresh
  `/flawless:lite-test` run tests the branch again).
- **The passed cases:** the `## Cases` appendix of the record (and the
  `checklist.md` in its `Run folder:`, for their Steps and Pass when
  lines), the material for touched rechecks.
- **The anchor:** the anchor sha in the argument when there is one, else
  the record's own sha: a first run's `Run on:` line (HEAD), a round's
  `Re-test of` line (the head it tested). It must be in the local clone
  (`git cat-file -e <anchor>`) and not on the base
  (`git merge-base --is-ancestor <anchor> <base sha>` must fail, with
  the base sha above); either failure stops, asking for a
  reachable sha on the branch. When
  `git merge-base --is-ancestor <anchor> <head sha>` fails, the history
  was rewritten (a rebase or a force push): a rework signal for R2, and
  the case R3 uses to tell its two refusals apart.
- **The round folder**, now, as `SKILL.md` step 0 item 12 makes a run
  folder:
  `sh "<skill>/scripts/new-folder.sh" "<ticket dir>/runs/lite-round-<head sha>" -r <start time>`,
  with step 0's `<start time>`, so `Took:` counts step 0 and R0 too, and
  the times of the pauses that came before it. The path it prints is the
  round folder, never one an earlier round made, so no check finds a
  return of that round. Record the tree's `tree-id.txt` in it, as item
  12 does;
  the round's files take the same name, or the next unused `-r<j>` in
  the ticket folder when R6 (The files) finds one of that name there. A
  restart at R0 later in this
  retest keeps this folder, its `started`, and its `pauses`, and renews
  `tree-id.txt`.

## R1. The delta and the developer's notes

- **The delta** is the branch's own commits since the anchor, a merge
  only for what was changed by hand in it (a conflict resolved, a line
  edited):
  `bash "<skill>/scripts/diff-size.sh" --log --commits <anchor> <base sha> <head sha>`
  (a merge with no file under it adds nothing). Its size:
  `bash "<skill>/scripts/diff-size.sh" --commits <anchor> <base sha> <head sha>`.
  With R0's base uncertain, base commits merged into the branch after
  its fork may count in; say so in one line. In
  `local-head` with a dirty tree, the uncommitted edits
  are part of what is served: name them, and the scope subagent reads
  them too (`git diff HEAD`).
- **Dev notes**, a statement about a filed defect or an answer to a
  question, verbatim with its source and date, from the places
  `retestNotes` names. `dev`: what the user says in the message that
  started the retest (or during it), source `chat`, the delta's commit
  messages, and the fix chain's claims (`comment-formats.md` 6.7: the
  fix commits, and the outcome lines the user quotes).
  `qa`: the ticket's comments after the QA user's
  posted comment (or after the record's date when none was posted), by
  the developer or the product owner (`tracker.md`, The QA user's
  comments), every other author's comments kept as third-party notes;
  the PR's description and its comments, each comment a developer or
  a third-party note by the same rule (`tracker.md`, The QA user's
  comments); the delta's commit messages; what the user relays in
  the message that started the retest (the developer declined a defect
  on a call, moved one to another ticket; source `relayed by you`); and
  a chat exchange the user pastes (source `chat, pasted by you`), since
  a question that left as a chat draft has no trace on the ticket; with
  `fixChain=handed-over`, the fix commits among the delta's messages are
  the chain's claims, with a comment that quotes a fixing session's
  outcome lines (6.7).
  Never ask for notes and never wait for them. Map each note to the
  defect, or the question, it answers: by number (the posted one in
  `qa`), headline words, or the surface it names; a note that claims
  every open defect ("fixed everything from the report") maps to each.
  A note in which the developer says they will not fix a defect makes it
  DECLINED; one that names another ticket for it makes it DEFERRED.
  Notes that map to nothing are kept for the scope subagent. A claim of
  the fix chain maps by the record's number (6.7), and its outcome words
  never make a defect DECLINED or DEFERRED.
- **The chain against git**: check its claims once, as 6.7 says, and
  keep each mismatch for the code-check message.
- **The rules, as they stand now** (`what-matters.md` 6.10), with a
  what-matters page, or with an open defect that rests on a rule: the
  rung `rule` on its ledger line, and a Why line in the record that
  names who stated the rule. For each such defect, find its rule among
  the `RULE` lines the match printed: `stands` (there, and `fresh`),
  `due`, or `no longer on the page` (taken off, said again in words
  that no longer cover the behavior, or `PAGE: none`). Then, with a
  page, read each other `fresh` rule against the records of this
  change as they read now (the ticket, the PR, the plan, the branch's
  commit messages and documents, the dev notes): one a record speaks
  against is `set aside`, with the record's words, and the rest stand
  for this round's new findings. Each result goes on the code-check
  message.
- **Empty delta**: the size reads `source files 0` and `left out 0 files`,
  with nothing on stderr. With no note (a quoted outcome line of the fix
  chain counts as one here, so a group the chain left `not reproduced`
  or `blocked` is re-tested): in `remote-fast-forward`, when step 0's
  fetch failed and this retest has not paused for a fetch yet, pause,
  asking the user to run
  `git fetch --refmap= --no-tags <remote> +refs/heads/<branch>:refs/remotes/<remote>/<branch>; git fetch --refmap= --no-tags <remote> +refs/heads/<base>:refs/remotes/<remote>/<base>`
  in their own terminal (it can usually reach the remote) and say "continue"; on the
  answer their fetch counts as the run's, and the retest restarts at R0
  (item 3's `base-ref.sh` once more, then `<head sha>` and the base sha
  read again). Never a second fetch pause. Otherwise
  stop with one line: nothing to re-test, no commit since the report
  (and, in `local-head` with a dirty tree, that the fix may not be
  committed yet). With notes, go on: every defect will be DECLINED,
  DEFERRED, UNADDRESSED, or NOT FIXED.

## R2. The size stop, then the code check

**The size stop.** When the delta's size line shows more than about 25
source files or 1,000 changed lines, pause as the big-run stop of
`SKILL.md` does, with the retest's own options: the retest anyway, a
fresh `/flawless:lite-test` run, or `/flawless:heavy-test` when the whole branch now crosses
the line (`diff-size.sh <base sha>...<head sha>`); say which you
recommend in one line. When you recommend the retest, say so and go on
in the same turn, without asking. Otherwise pause with the three
options, and go on only on a yes to the retest.

**The code check:** fresh-context subagents, in the background, all in
one message, general-purpose, on the session's model (SKILL.md,
Model), before the
checkout moves or any browser opens. They read the delta through git
refs at the fixed head (`bash "<skill>/scripts/diff-size.sh" --patch --commits <anchor> <base sha> <head sha>`,
`git show <head sha>:<path>`), never the working tree, except the
uncommitted edits R1 named.

- **One fix check per open defect**, label `fixcheck-<n>`, agents file
  `<round folder>/agents/fixcheck-<n>.md` (a later send of the same
  check, its one retry as `SKILL.md`'s Retry says or the new send after
  a restart at R0, takes the next unused suffix, `fixcheck-<n>-2`, then
  `-3`, each with its own file, and `scope-2`, `scope-3` the same way; a
  check whose retry fails too goes under Blocked with the reason: its
  defect has no code line, so R5 judges it on its replay and walks
  alone, NOT FIXED when it still happens and otherwise untestable with
  the reason that the code check failed twice, and a failed scope check
  means this round has no recheck or sweep items, which Not covered
  says). It gets the defect as filed or
  posted (number, label, headline, what happens, and in the
  `symptom-cause` shape its Cause, with the Fix line an older comment
  still has) and from its bugfix prompt the
  Symptom, Trigger, Steps, Expected behavior and its source, Cause, Fix
  direction, and Base branch line; for a defect that rests on a rule,
  the rule as R1 found it (its `RULE` line, or that the page no longer
  has it); the dev notes mapped to it (the
  fix chain's among them); the fix commit the chain names for its
  group, when R1's claims check found it in the delta, as the place to
  read first and never as proof; a named commit outside the delta is
  left out of the dispatch; the anchor, the head sha, the base, and the base sha; the repo root;
  and none of your notes. It returns, with file:line evidence:
  `CODE: ADDRESSED at <file:line> | PATCHED at <file:line>: <why the mechanism stays>; still fires through <path> / no path found | NOT ADDRESSED: <what the hunk does instead> | NO CHANGE`,
  `ROUTE: the bugfix prompt's direction | another: <how> | none` (`none` with NOT ADDRESSED or NO CHANGE),
  `BEYOND: <what else its hunks change, one line each> | none`,
  and, for a DECLINED note only,
  `GROUNDING: <whether the reason holds against the ticket, its acceptance criteria, the PR, the rule the defect rests on (as R1 found it), or the code intent the bugfix prompt's Expected line names, quoting the source>`,
  then `FILE:`.
- **One scope subagent**, label `scope`, agents file
  `<round folder>/agents/scope.md`. It gets the delta, the open list as
  plain text, the passed cases with their Steps and Pass when lines, the
  unmapped notes, whether the history was rewritten, the rules that
  stand (R1; none without a what-matters page), each with who stated it
  and when, and the repo root.
  When `notes.md` says the app keeps its data in memory and gets its
  seed back only when it restarts, it also gets `SKILL.md` step 3's rule
  for that data, in its words: no item starts on fresh records, so each
  SWEEP action and expected result reads relative to what the page shows
  ("a count one higher than the page showed before the first step"),
  never "on a fresh start" or a fixed amount an earlier record can move. The app is never
  restarted for a sweep.
  It returns
  `TOUCHED <case n>: <the hunk's file:line> | <a condition the hunk branches on, with the data that reaches it, or none>`
  for each passed case whose code path a hunk touches;
  `SWEEP: <one action> | expected <one result> | Source: <dev note "<quoted>" / ticket / PR / code intent / rule "<the rule>" (<who stated it, and when>) / standard (<the standard and its rule>)>`
  for each behavior change no open defect asks for and no passed case
  states (usually up to 3; an announced change's expected result is the
  announcement; where a change touches what a rule that stands guards,
  and no record of the change says otherwise, its expected result is
  the rule);
  `REWORK: <signal, file:line> | none` for each of: a passed case the
  delta removes the screen or flow of, a new route, migration,
  dependency, or flag, a file rewritten rather than edited, a note
  saying reworked, refactored, or moved, a rewritten history, a surface
  no case and no defect covered, another ticket's work (a branch other
  than the base merged in, or commits that name another ticket), the
  mechanism the first run tested replaced rather than edited (written
  anew in another package or layer, or a core file back to the base and
  the behavior rebuilt elsewhere; code moved as it was is not a
  replacement);
  `MIGRATIONS: <each migration or seed the delta adds or changes> | none`;
  `DEPENDENCIES: <each dependency manifest or lockfile the delta changes> | none`;
  then `FILE:`.

Each dispatch states the rules a bugfix prompt would: read-only toward the repo,
git, the tracker, and the code host; the agents file, holding the
evidence for each line: what it ran or read (file:line, quoted code,
each command and its output) and what that showed; the `none` fields
and the `FILE:` line, written at the end of its agents file after a
line that reads exactly `RETURN`, then the marker touched at that same
path with `.done` in place of `.md`, then a reply of only the `FILE:`
line; a refused write touches the marker, returns everything inline,
says so, and never writes the file some other way (no Bash workaround);
a helper subagent it sends never gets `run_in_background: true`, and
when one comes back as a launch notice (a terminal session), it waits
for the report between tool calls
(`bash "<skill>/scripts/qa-wait.sh" --idle 60`, Bash timeout 90000)
before it writes its `RETURN` lines, touches its marker, or ends its
turn; its commands follow `<skill>/references/commands.md`, which
its prompt names as the first file to read; no em dashes or en
dashes. Wait
for them all (the stop rule), then print the code-check message:

```markdown
**Open list:** <n> defects (from `<the record's file name>`<, as posted on the ticket <date>, with these differences: <renumbered, dropped, relabelled> / no posted copy on the thread>).
**Code check** (`<anchor>`..`<head sha>`, <N> commits, <the size line>):
1. 🟠 <headline> : ADDRESSED at <file:line>, <the bugfix prompt's route / another route: how>. Dev: "<note, short>" (<source>) / no note.
2. 🟡 <headline> : NO CHANGE. Dev: no note.
Beyond the ask: <defect n: what else its hunks change, file:line> / none.
Touched cases: <n, m> / none. Sweep: <k items> / none. Migrations: <names> / none. Dependencies: <files> / none.
**Fix chain claims** (`<the set's name>` / the fix commits only / none on disk): <M> groups, <one clause per group: its commit or a quoted outcome> / <k> fix commits<; mismatches: <each line of 6.7's check against git>>.
<Only with a what-matters page, or an open defect that rests on a rule: **Product rules:** defect <n> rests on "<the rule>" (<who stated it, and when>): stands / due since <date> / no longer on the page; <k> other rules stand for this round<; set aside: "<the rule>", by "<the record's words>" (<where>)>.>
<each line base-ref.sh printed on stderr, as it reads; left out when none>
<a round R0's open list set aside: `<file>` tested `<sha>`, which is not on this branch now, so its Fixed defects are re-tested; left out when none>
<each third-party note (`tracker.md`, The QA user's comments): its author and the note, short; left out when none>
**Rework signals:** <the strongest first>; re-testing: <why the round covers it> / <the strongest first>; a fresh run recommended: <which of the two reasons> / none.
```

(The `Open list:` line is for `tracker-thread`; `local-report` leaves it
out.) In `remote-fast-forward`, when step 0's fetch failed, no fetch
pause has happened yet, and a NO CHANGE line sits against a note that
claims a fix, pause as R1's empty delta does (the fix may simply not be
fetched yet); after that one pause, NO CHANGE lines stand.

A rework signal is re-tested by default: the touched cases and the
sweep exist to cover it. Recommend a fresh run instead only when the
retest cannot stand in for one, which is when the delta carries another
ticket's work, or replaces the mechanism the first run tested, so that
the behavior most passed cases check now comes from new code (the scope
subagent's last two REWORK kinds). Any other signal (a rewritten
history, a refactor note, a new route or flag, a removed flow, a surface
never covered) is never a reason for a fresh run, and a doubt re-tests. On a fresh-run recommendation, pause: say
which reason holds and recommend a fresh `/flawless:lite-test` run (or `/flawless:heavy-test`
when the branch now crosses the line); go on only on "retest anyway".
Otherwise go on in the same turn, without asking.

## R3. The checkout and the stack

### `local-head`

No git change: the checkout is the head under re-test. When `HEAD` is no
longer `<head sha>` (a commit or a pull while the code check ran), or
the code was edited since R0 (`stack.md`, Edits during the run), the
retest starts again at R0, so the browsers never test code the check did
not read. That restart happens at most once: a head that moves again
before any browser opens stops the retest with one line (the branch is
still moving; run `/flawless:lite-test retest` once it settles); an edit
goes by that section.

### `remote-fast-forward`: the one git change lite makes

First compare `git rev-parse --short refs/remotes/<remote>/<branch>` with
`<head sha>`: a different sha means the head moved (a fetch in the user's
terminal, a new push), and the retest starts again at R0, so the
fast-forward never lands on a head the code check did not read; at most
once, as for `local-head`. Then:

- `git branch --show-current` must be the branch under re-test; another
  branch: pause with `git checkout --no-overwrite-ignore <branch>`, for
  the user to run.
- When `git merge-base --is-ancestor HEAD <head sha>` succeeds and
  `git rev-list --count HEAD..<head sha>` is above zero, note the
  checkout's head (`git rev-parse --short HEAD`) as `<old head>`, written
  into later commands as the plain value it prints (a shell variable
  set here is empty in a later Bash call), then run
  `git merge --ff-only --no-autostash --no-overwrite-ignore <head sha>`
  (never a pull, and never without the flags, which make git refuse
  where it would write over a local file; on a git before 2.27, leave
  out `--no-autostash`). Zero: the checkout already is the head.
- When `--is-ancestor` fails, R0's anchor check tells the two cases
  apart: the history was rewritten (the anchor is not in `<head sha>`'s
  history): pause with
  `git checkout --no-overwrite-ignore -B <branch> <head sha>`, for the
  user to run only after they confirm no local commit is worth keeping;
  otherwise the local branch carries unpushed commits: pause listing
  `git log <head sha>..HEAD --oneline` with
  `git branch <branch>-local && git checkout --no-overwrite-ignore -B <branch> <head sha>`,
  never that checkout alone. Never a `git reset --hard`: it writes over
  local files, where the checkout refuses. Never force anything yourself.
- When the merge refuses because a locally modified file is one it would
  change: pause with git's message, the file names, and the user's two
  commands, their call: `git stash` (the edit comes back with
  `git stash pop` after the merge) or `git checkout -- <file>` (the edit
  is dropped). On resume, compare
  the heads again and, when `HEAD` is still behind, run the merge
  yourself.
- When it refuses because of a file git does not track (its message
  says `untracked`), often one git ignores: it may be the only copy, and neither command
  above moves it. Pause with git's message and, per path,
  `mv -n '<path>' ~/'<a name made from the whole path>.before-<head sha>'`, and say
  that the app then reads the branch's file. Never `git stash -a`, which
  takes every ignored file, `.env` included.
- Every command a pause here hands over starts with R1's fetch command
  when step 0's fetch failed and the user
  has not fetched since. On the answer to any pause in R3, start R3
  again from the head compare above (with the base uncertain and their
  fetch run, `base-ref.sh` and the base sha first, once more), since their commands may have moved
  `<remote>/<branch>` or `HEAD`.

**After the merge,** `renew` the tree's record when `compare` names only
`HEAD moved` and files a pause above had the user move, stash or drop.
`HEAD` is `<head sha>`, so
R0's base sha, read
from `<head sha>`, already counts a base the developer merged in: pass
it to the dispatches below.

### Both: the stack serves the head

- **Dependencies.** When the scope subagent named a dependency manifest
  or lockfile, pause: the user installs and restarts the app
  (`app.start`), since lite never runs an install; go on when they say
  it is done.
- **Migrations.** When the branch adds any migration, `migrate` runs as
  `stack.md`'s Migrations says, never a question, also when the delta
  only changed one: the database keeps the text it applied, never
  re-applied or undone, and the `note:` it prints decides the items that
  need it. A seed is never run (the items that need it are ⬜ with
  `seed <name> not applied`).
- **The reload.** After a fast-forward this run made, the app must be
  proven to serve the new code before any browser opens: a re-test on
  the old code would grade the fix on code that does not have it, and
  the branch and sha check proves nothing here, since the run's own
  merge just made it true. Health passing proves nothing either: the
  old server answers too. With `app.servesWorkingTree` true the dev
  server reloads on its own: wait for health,
  `bash "<skill>/scripts/qa-wait.sh" 240 'node "<skill>/scripts/qa-config.mjs" health >/dev/null 2>&1'`
  in the foreground with the Bash tool's timeout at 270000, then wait
  for a marker from the delta (a string the new commits added, in a
  file the app serves or through `<cfg> served`, `stack.md`, Served
  code) with a bound of 120. It answers: the reload is proven. It stays
  missing: pause, asking the user to restart the app (`app.start`) and
  say "continue". Pause the same way, at once, when nothing the delta
  adds is visible from outside (a server-only change with no new field),
  when the delta's changes to served files are only deletions (many file
  watchers do not reload on a deletion), or when
  `app.servesWorkingTree` is false (the app runs from a build: the user
  rebuilds or restarts it so it serves `<head sha>`). On the answer, the
  marker again when there is one; with none, the user's word is the
  proof, and the Re-test line says so.
- **Always, last, merge or no merge:** `<cfg> health` and `<cfg> smoke`
  (`SKILL.md` step 0 item 8, its repairs included), before any browser
  opens. Anything that does not pass pauses with its step; the browser
  agents' own health check cannot see a sign-in or a probe that fails,
  so they never start on a stack this check has not passed.

## R4. The replays, then the runtime re-test

Prepare the round folder: `node "<skill>/scripts/run-folder.mjs" "<round folder>"`
(`browser.md`, The run folder). The served-code check is built again
for this round (`stack.md`, Served code): the branch and `<head sha>`
(never the record's sha, which the new commits replaced), the round
folder's `tree-id.txt`, and the marker of the record's `Served check:` line (its `## Cases` appendix)
when it still answers; when it does not (the new commits changed that
file), a new marker, a string the delta added when there is one. Run
it once yourself.

**The replays first**, now that the served-code check answers and
before any browser opens: first refresh the ticket folder's replay
command, `node "<skill>/scripts/replay.mjs" refresh "<ticket dir>"`, then
the set's replays, `"<ticket dir>/repros/replay" group <N>` for each
group that holds an open defect, from the repo root, as
`comment-formats.md` 6.7 says (the `qa-wait.sh` it names is
`<skill>/scripts/qa-wait.sh`). Its stack rule is R3's last bullet,
health and smoke. Keep each `DEFECT <n>:` line with its `DETAIL` line,
and the header lines of each script that ran (what it writes). With no
set or no replay command, no replay runs: keep the one line that says
why, for the round's report. A replay never pauses the round: one that
did not judge leaves its defect to the walks.

The sha every dispatch carries is `git rev-parse --short HEAD` after R3
(the head sha). Then send the retest browser subagents, mode `retest`, label
`t<k>`, background, with the step 3 fields of `SKILL.md` but no
checklist path (each item carries its own lines; the round folder as the
run folder, its own `<pw>` and `signin.sh`, browsers
`lite-<TICKET>-t<k>-<handle>`, data prefix `LITE-T<k>-`, its share of
`BROWSERS`, the served-code check, the remote, R0's base sha, the
dirty files in `local-head`, the agents file
`<round folder>/agents/retest-t<k>.md`) plus the anchor and head shas,
and the replays' `DEFECT` lines and what they wrote (`run-brief.md`,
Mode `retest`).
The items:

- `defect <n>` for every open defect, by its number (the posted one in
  `tracker-thread`), DECLINED and DEFERRED ones included (the evidence
  goes beside the developer's reason): its Steps, its expected behavior,
  the script the record names for it: its latest bugfix prompt's Scripted run
  line, or, with no such line (a handed-over bugfix prompt), the `Script:`
  clause of its case in the record's `## Cases` appendix, under the
  record's `Run folder:` (a first run's `rerun-<n>.js`) or a round's
  `Round folder:` (its `defect-<n>.js`), by absolute path, with the
  setup scripts it needs from the same folder, and,
  for a PATCHED code line, the path the fix check named as
  `also try: <path>`. A defect whose group the chain left
  `not reproduced`, `blocked` or `needs a decision`, or with no claim at
  all, is an item like the rest.
- `recheck <n>` for every touched passed case, on the condition the
  scope subagent named when it named one.
- `sweep <k>` for every sweep line.

Chains as in a first run: items that share state in one agent, usually
1 or 2 agents. Codes, retries, and ⬜ fights as `SKILL.md` step 4 says, a
re-dispatch in mode `retest` under the next `t<k>`. A `BRANCH CHANGED`
because the branch moved to a newer sha (a pull, a commit, never a
loop) ends the round as `SKILL.md`'s stop rule says: R5 and R6 on the
items already marked, at `<head sha>`, the round's report's `Re-test of`
line and the final message's To do saying the branch moved to `<sha>` and recommending another
`/flawless:lite-test retest`.

## R5. Verdicts

Per open defect, from the code line, its replay, and the runtime line
together. A defect still happens when a walk shows it (the item's ❌) or
its replay printed REPRODUCED (`comment-formats.md` 6.7); when no walk
shows it, its line names the replay and the walks disagreeing. A
REPRODUCED whose check compares what a page helper collected counts
only when the look at the screen 6.7 asks for shows it (its second walk
a re-dispatch in mode `retest` under the next `t<k>`, given the kept
page). A NOT REPRODUCED never makes a defect fixed on its own, and
a replay that did not judge counts for nothing either way.

- **FIXED**: ADDRESSED (or PATCHED) and the defect no longer happens (the
  `also try` path included), by the bugfix prompt's route.
- **FIXED DIFFERENTLY**: the same, by another route; the line says how.
- **NOT FIXED**: it still happens, whatever the code line says. Seen only
  below the UI, the line says so in plain words.
- **UNADDRESSED**: NO CHANGE, no note, and it still happens. A chain
  status that claims no fix (6.7) counts as no note; the line quotes it.
- **DECLINED**: the developer said they will not fix it; the line quotes
  them and gives what the re-test saw, neutral, and the GROUNDING line's
  finding goes in the round's report.
- **DEFERRED**: the note names another ticket.
- **untestable**: ⬜, with its reason. A defect that no longer happens
  while its code line is NOT ADDRESSED or NO CHANGE (no hunk of these
  commits explains it) is untestable too, with the reason "no longer
  happens, and nothing in these commits explains it", plus a question
  asking whether it was fixed elsewhere; when its group's status is
  `not reproduced`, the reason adds that the fix session could not
  reproduce it either. A defect whose code check failed twice (R2) and
  that no longer happens is untestable, with the reason "the code check
  failed twice". A defect that rests on a rule R1 found `due` or
  `no longer on the page`, and that still happens, is untestable too,
  never NOT FIXED or UNADDRESSED, with the reason "the rule it rests on
  is due since <date>" or "the rule it rests on is no longer on the
  page". It asks the developer nothing: the round's report names it
  under `A rule did not hold up`, and the final message asks the user (`what-matters.md` 6.10).

**New defects.** A recheck or sweep ❌ clears the triple bar of
`SKILL.md` step 5 when its attribution is `delta` (label
`new since the fix`) or `before the anchor`, labelled by where the
failing code first appears: read the cause at the first run's sha, the
`lite-<sha>` of the record's `Run folder:` line, any `-r<j>` dropped
(`git show <first-run sha>:<file>`); the same failing code there is
`missed in the first pass` (`missed in my first pass` in the `qa`
voice), and code that came later, in `<first-run sha>..<anchor>`, is
`new since an earlier fix`. When the first run's sha is not in the
clone, the label is `missed in an earlier round`. When the anchor is the
first run's own sha, every `before the anchor` is
`missed in the first pass`. It must also be grounded in the ticket, the
PR, a dev note, clear code intent, a Must hold rule that stands (only
with a what-matters page, below), a published standard named with its
rule (`references/comment-formats.md` 4.5), or the passed case's own words when
the failing variant is one the case names, and, with
`data.belowUiWrites: sandbox`, a hand-written value in it must be
`REACHABLE: yes`. `pre-existing` goes to "Pre-existing,
not this branch", and one of Blocker or Serious grade gets a ticket
draft or a task suggestion (by `baseBugs`) from the round's evidence,
as `output.md` section 5a says;
`undecided` or ungrounded is a question;
`REACHABLE: no` goes under Blocked, and a ❌ whose step log shows such a
write but whose return has no `REACHABLE:` line goes back once to a
fresh retest agent for it. A new defect is numbered after the last
filed one and gets a suggested severity with its reason.

**New findings and the what-matters page** (`what-matters.md` 6.10,
only with a page). A rule grounds a new defect only when R1 found that
it stands, and before you file on a rule alone, read the base for it:
the nearest way the base already offers to do the same thing, with
`git show <base sha>:<file>`. A finding whose only basis is a rule
that is due, set aside or broken on the base is a question that names
the rule and which of the three it failed, and the rule goes under
`A rule did not hold up`. A finding with no other grounding that an
Intended, not a bug line covers is answered as intended and dropped,
with the line quoted. A new defect's label is read against the How to
rank here lines, and its reason names a line that decided it. A round
holds nothing back: a new Minor that a Go light here or Intended, not
a bug line covers is filed and named under
`Low priority here, by the page`, and a Blocker or Serious one such a
line covers is filed and named under `Page disagrees`.

**The round's suggested verdict.** As in a first run (`output.md`
section 1), a suggestion, in the `verdict` option's words, by the same
table as a full re-test's round verdict:

- **Fix before review** / **Return to author**: a NOT FIXED or
  UNADDRESSED defect, or a new one, labelled Blocker or Serious;
- **Ready for review with notes** / **Greenlight with notes**: everything
  still open is a Minor, a DECLINED, a DEFERRED, or untestable;
- **Ready for review** / **Greenlight**: no filed defect is open and no
  new one cleared the bar;
- `none, nothing could be tested`: no filed defect got a verdict and no
  recheck or sweep item ran, the clause naming the blocker.

A filed defect counts at the label it was filed with (the posted
comment's, when the user changed it before pasting). A NOT FIXED seen
only below the UI counts at that label, and the clause says
`below the UI only, your call`. An untestable, DECLINED, or DEFERRED
defect never makes it Fix before review or Return to author, whatever
its label: the clause names it (`1 Blocker not re-tested, your call`,
`1 Serious rests on a rule that no longer holds up, your call` for the
untestable defect whose rule fell,
`1 declined by you, your call` with the `dev` voice,
`1 declined by the developer, your call` with `qa`). Questions and
pre-existing findings never move it. The clause after the words counts,
in this order: the filed defects fixed (`2 of 3 fixed`), the ones that
still happen with their labels (`1 minor still happens`), the new ones
with their labels (`1 new serious`), then the names above, then the
questions when above zero (`1 question for you`).

## R6. The round output

Write by `output.md`'s rules (the writing check on a draft file,
`round-draft.md`, allowing `emoji-in-heading,horizontal-rule-break,bold-label-colon-stack` (an
`emoji-leading-bullet` hit means a status line got a severity dot:
remove it);
plain words; no code words; no fenced block inside) and the bug comment
shape of `comment-formats.md` for new defects, in the audience's
`bugBody`, each with its Why line from its grounding (4.5).

**The round comment.** Its first line is its anchor line, and the next
retest anchors on the head sha it carries. Sections in this order, each
left out when empty; `<n>/<open>` counts the filed open defects that got
a verdict (untestable ones and new defects are in neither number); one
line per filed defect, in number order, no severity dot, its number
written with a backslash before the period (`* 9\. `). Markdown reads a
bare `* 9. ` as a numbered list nested in the bullet, and a tracker that
cannot hold that nesting (Linear, on paste) drops the number; the
backslash does not show once the comment renders. `dev`:

```markdown
Re-test report on `<head sha>` (anchored on `<anchor sha>`):

Still happens ❌ (<n>/<open>)

* 1\. <headline as filed>. <One short sentence: what still happens.>

Not addressed (<n>/<open>)

* 4\. <headline as filed>. Not changed, and no note about it. <With a chain outcome in place of a note: Not changed: the fix chain left it <not reproduced / blocked / waiting for your decision>.>

By design 💬 (<n>/<open>)

* 5\. <headline as filed>. You said: "<the reason, short>". <One short sentence: what the re-check found, neutral.>

Moved to another ticket 👉 (<n>/<open>)

* 6\. <headline as filed>: PROJ-130.

Fixed ✅ (<n>/<open>)

* 2\. <what is now true, the headline's nouns and surfaces>: <what changed so it holds, in plain words>.

New in this round:

---

### 🟠 7. <Headline naming the defect> (<new since the fix / new since an earlier fix / missed in the first pass / missed in an earlier round>)

<What happens. One or two short sentences, the phrase that matters in bold.>

**Why it's a bug:** <what should happen, and what says so: its grounding, `comment-formats.md` 4.5.>

---

Untestable

* 9\. <headline as filed>. <The reason, and what would make it testable.>
```

`qa`: the same, with these differences: the first line is
``Re-test report on `<head sha>`:`` and nothing else; an UNADDRESSED
defect sits under Still happens ❌ ("Not changed, and no note about
it."), so there is no Not addressed section; By design quotes the
developer as `Dev: "<the reason, short>"` (a note relayed by the user,
source `relayed by you`, is their account, not a quote: the line reads
`Dev (as relayed): <the reason, in plain words>`, with no quote marks
unless the user gives the developer's exact words); new defects carry the
`symptom-cause` line (one plain-words Cause, and no Fix line); and there is no
Untestable section (an untestable defect is named in the round's report
and in the final message's To do).

- A Fixed line says what now holds, then, after a colon, the shape of
  the fix in plain words (FIXED DIFFERENTLY: what was done instead of
  the bugfix prompt's direction).
- New defects keep the bug comment's full shape, with their dot.
- An all-fixed round is the first line and the Fixed section.
- Passed rechecks and sweeps are not listed. No question enters it,
  except, with `questionRoute=comment-tail`, a `**Questions:**` tail at
  its end (`comment-formats.md` section 5).
- Last, `grep -n '?'` on the draft: a question mark belongs only inside
  a quoted developer note or that tail.

**The files.** No file of a round is written over one that exists: a
round on the record's own sha (notes and no new commit) finds the first
run's set `lite-bugfix-prompt-<sha>` in `bugfix-prompts/`, so its ticket-folder files (the
round file, the bugfix prompts, and `groups.json`'s `sha`)
take the next unused `-r<j>` across `reports/` and `bugfix-prompts/`, even when its round folder needs
none, and R0 ranks a round above a report on the same sha.

- `<ticket dir>/reports/lite-round-<head sha>.md` (`mkdir -p` the folder first; with that same `-r<j>`): one
  line, `Run folder: <the first run's run folder, carried
  forward from the record>`, then `Round folder: <this round's folder>`;
  the round's report (below, The round's report): its first lines from
  `**Verdict (suggested):**` on, the round comment, unfenced, then its
  other sections; then `## Cases`: one line per item the
  round ran, in the first run's appendix shape (`defect <n>.`,
  `recheck <n>.`, `sweep <k>.`), with the verdict, its `Script:` clause
  naming the script and, only for an item whose trace the prune step
  below keeps, `trace <name>` (a pruned trace is never named; with
  `--all`, no line names one); under each defect,
  `Replay command: <its DEFECT line's word, with the DETAIL when it did not judge> | no replay: <why>`
  and the agent's REPLAY line (the saved script's); and the attribution
  lines of each ❌; then the record's passed-case lines
  carried forward as they stood (minus any a recheck failed, and minus
  a `trace` clause whose zip is not in the record's run folder), so the
  next retest finds them; then the `Served check:` line this round used.
  Last, only when the round read a what-matters page:
  `## What-matters page`, the block of `what-matters.md` 6.7 with this
  round's counts (6.10), and the match's `WARN:` lines under it.
- The bugfix prompts, when a defect is still open (Still happens, Not
  addressed) or new: the round set of `comment-formats.md` section 6,
  the set `lite-bugfix-prompt-<head sha>`: its group bugfix prompts
  `<ticket dir>/bugfix-prompts/lite-bugfix-prompt-<head sha>-g<N>.md` (`local`) or its one file
  `<ticket dir>/bugfix-prompts/lite-bugfix-prompt-<head sha>.md` (`handed-over`), each with that same `-r<j>`,
  its groups made again from the open and new defects, written as
  `output.md` section 5 says, replay scripts and copy step included, a
  script whose R4 replay at this head printed REPRODUCED taking R4's
  `DEFECT` line as its replay: each still-open defect rewritten from its
  earlier bugfix prompt with its round note (what the fix attempted, at file:line, and why it still fails;
  for an unaddressed one, that no commit touches its path), each new
  defect from its step log. With `fixChain=local`, its Scripted run
  line names the round's script (`defect-<n>.js`, `recheck-<n>.js`,
  `sweep-<k>.js`) by absolute path; with `handed-over`, the set takes
  its handed-over shape, as `output.md` section 5 says.
- Ledger: one line per filed and new defect in `<home>/ledger.tsv`, the
  head sha, the severity and source rung of the defect's earlier line
  (a new defect's from its grounding, in `output.md` section 7's
  rungs; `unknown` when there is no earlier line), the outcome the verdict in lower case plus ` (lite)`
  (`fixed (lite)`, `not fixed (lite)`, `declined (lite)`, `new (lite)`).
- By-design list: each DECLINED defect listed under By design gets one
  entry in `<home>/by-design.md` (create it with a one-line header when
  missing):
  `- <TICKET> defect <N> (<date>): <the behavior a tester sees, one plain sentence, surface named>. Reason: "<the developer's reason, verbatim, with its source>". Source rung: <rung>.`
  An entry R0 removed (the user moved its defect back to Still happens)
  is deleted from the file.
- Prune the round folder's traces (keep NOT FIXED, FIXED DIFFERENTLY,
  untestable, and new-defect items), close any `lite-<TICKET>-t` browser
  still open by name, then delete the round folder's sign-in states,
  which nothing after the round reads:
  `find '<round folder>/.auth' -type f -name '*.json' -delete`. Restore
  state written below the UI (with `data.belowUiWrites: sandbox`), and
  show the cards as `output.md` section 7 says (with `handed-over` the
  one bugfix prompt file attached; no card for the round file or the
  round comment), with the `dev` audience and
  `fixChain=local` group 1's fix session card among them, and with
  `baseBugs=task` the task suggestions' cards after it, within section
  7's cap.

**The round's report.** The round's whole account, which the round
file holds and no chat message prints, in this order, each section
left out when empty:

````markdown
**Verdict (suggested):** <the verdict option's words>, <the clause of R5: fixed, still happen, new, the names, the questions when above zero>.

**Re-test of** `<branch>` at HEAD `<head sha>`<, fast-forwarded from `<old head>` / already there><, <files> edited during the round><, edits left out: <the paths `compare` gives>>, anchored on `<anchor>` (`<the record's file name>`<, as posted on the ticket <date>>), <TICKET>, PR <id> / no PR
**Took:** <m> min of work<, plus <p> min waiting on you> (worked out as `SKILL.md` step 6 says, from the round folder's `started` and `pauses`)

<the code-check message of R2, as printed>

**Fix chain:**
<one line per group, as `comment-formats.md` 6.7 shapes it: what the chain claimed, its replay, and what this round found; with no set, one line per fix commit; with neither, one line: no fix chain on disk, and why no replay ran>

<the round comment, unfenced, as checked>

**Round report:** <the round file's path>

**Suggested severity:** <one line per new defect; left out when none>
**Bugfix prompts:** <M> groups, one bugfix prompt each, in `<the bugfix-prompts folder's path>`, each a file; start group 1 in a new session from the checkout: `claude -n <TICKET>-fix-1 "Read <group 1's bugfix prompt path> and follow it."` <with fixChain=handed-over, in place of all of it: **Bugfix prompt:** one file for the developer, every group in it, `<its path>`, with the written steps only; the replays stay in the ticket folder, and your next retest runs them first; left out when none>
**For you to confirm:** <dev: questions, usually up to 3, as `output.md` says, and a DECLINED defect's GROUNDING finding; left out when empty>
**Questions, as chat drafts:** <qa: usually up to 3, as `output.md` says, in `comment-formats.md` section 5's shape, a DECLINED defect's GROUNDING finding among them when it contradicts the reason; with `questionRoute=comment-tail`, only the ones `output.md` keeps as drafts, the rest riding in the round comment's tail; left out when none>
**Low priority here, by the page:** <new defects <list>, each with its page line in a few words; only with a what-matters page; left out when none>
**Page disagrees:** <one line per new Blocker or Serious defect filed against an Intended, not a bug or Go light here line: the defect, the line, and what grounds the defect; left out when none>
**Resting on a product rule alone:** <one line per new defect whose basis is a Must hold rule: its number, the rule, who stated it and when. Look twice before you post these. Left out when none>
**A rule did not hold up:** <one line per filed defect left untestable because its rule is due or no longer on the page: the defect, the rule, which, and the two ways to settle it (say the rule again with `/flawless:onboarding note`, or drop the defect); and one per rule a new finding could not rest on (due, set aside, or broken on the base), with which and why; left out when none>
**Removed from your by-design list:** <one line per entry R0 removed; left out when none>
**Added to your by-design list:** <one line per entry this round wrote: the entry, the GROUNDING finding beside it (holds / contradicts <source>), and that deleting the line takes the ruling back, since later lite runs will not file a matching defect; left out when none>
**Untestable:** <qa: each untestable defect, its reason, and what would make it testable; left out when none>
**Pre-existing, not this branch:** <one line per finding, opening with its grade; a Blocker or Serious one ends with its ticket draft's or task suggestion's mark, then the ticket file's line or the task suggestions, as `output.md` 9.1 shows; left out when empty>
**Not covered:** <a touched case or a sweep item not run, with why; left out when empty>
**Blocked:** <left out when empty>

<Only with a what-matters page, when one of the three reasons of `what-matters.md` 6.8 holds, at most three:>
**For the what-matters page** (paste one to add it):

```
/flawless:onboarding note <the line in plain words, and what it rests on>
```

````

**The final message.** The short text the chat shows, in the shape of
`comment-formats.md` section 10, filled from the round's report and
nothing else:

- **The verdict**: `**Verdict (suggested):**` and its clause, word for
  word.
- **To do** (10.3): files edited or left out, as in a run (`output.md`
  9.2, item 2); with `qa`, the untestable defects, which the round
  comment leaves out (item 9); each `Resting on a product rule alone`
  and `Page disagrees` defect (item 5); with a new defect, the
  suggested severities line (item 6); with `qa`, the chat drafts
  (item 7); the Bugfix prompts line's launch command or file (item 8);
  a migration that breaks other branches on a shared database
  (item 10); with `baseBugs=task`, the task line (item 13).
- **The comments** (10.2): the round comment in its folded block,
  `fold="Round comment for <TICKET>"`, byte for byte as checked.
- **Ticket file** (10.4), when the round saved a draft or a comment.
- **Record**: the round file's path, and with a page 10.5's clause.
- **For you to rule on** (10.6): each `A rule did not hold up` defect
  (`Drop defect <n>, since its rule is due or gone?`, with the other
  way to settle it, saying the rule again, on the answers line), each
  entry `Added to your by-design list` (`Take back the by-design ruling on defect <n>?`, yes deleting the entry), and with `dev` the
  "For you to confirm" questions; at most three, then the count of the
  rest.

Its own lines pass 10.1's writing check. Nothing follows it. In a
card run, the turn that prints it first writes it to
`<round folder>/final-message.md` and sends the Finished report
(`SKILL.md`, Who you work for). With a what-matters page, when the user then rules
on a finding (a behavior is intended, a label is wrong), the answer
carries the one `/flawless:onboarding note` command that would put the
ruling on the page (`what-matters.md` 6.8). A round never writes the
page.
