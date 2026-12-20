# Output: the comments, the questions, the bugfix prompts, the report file, the final message

Read by the run's own session at step 6 of `SKILL.md` (a retest writes
its round by `retest.md`, with these rules where it says so). The shapes
are not here: they are in `<skill>/references/comment-formats.md`, the
one spec every QA skill shares: the severity scale (its section 2.1),
the pass comment (3), the bug comment (4), questions (5), the bugfix prompts
(6), one deliverable with both comments (7), the writing check (8),
and a run's final message (10). Read it in full now. This file holds
what lite does on top of it, and what only lite writes: the report
file, the ledger lines, and the final message.

Two texts end the run. **The report** is the report file's text
(section 6): the run's whole account, every section of 9.1. **The
final message** is the short text the chat shows (9.2): only what the
user acts on. A rule
below that puts a line "in the final message" under a heading such as
Blocked or Not covered means the report's.

## 1. Lite's own rules

- **A suggested verdict.** Lite runs no audit, so each defect carries a
  suggested label with one reason line (2.1, and section 3 here), and
  the verdict built from those labels is a suggestion too: its line reads
  `**Verdict (suggested):**`. Its words are the `verdict` option's,
  picked by the one ordered table every run shares
  (`comment-formats.md` 2.2, first match wins). Its terms in lite:
  - **Items** are the cases of `checklist.md`. `x<k>` items are not
    cases.
  - **Untested** is a case that ends ⬜, a ❌ whose re-run could not
    run included, as `SKILL.md` step 5 leaves it.
  - **Stated** is every case except one whose `Source:` line is
    `added: <reason>` (a page's added case included) or
    `written from the diff`: a plan's case, a criterion's, and a case
    written from what the ticket, the PR, a commit or a doc describes,
    in plain prose too. A case that is not stated still counts among
    all cases.
  - **A defect** is a filed one, by its suggested label.
  - **Passed** is a case that ends ✅, a case under "Failed once,
    passed on re-run" included.
  - **A failure seen but not confirmed** is a case under "Failed once,
    passed on re-run", or a ❌ whose re-run could not run.
  - **A pass not confirmed**: none in lite, which re-runs only failures.
  - **From an item** is a defect filed from a case; one filed from an
    `x<k>` item is not.

  On a merged PR, `review-gate` uses the `greenlight` words. Questions,
  pre-existing findings, `Changed:` lines, and a failure kept off the
  comments as `REACHABLE: no` never move the verdict. The clause after
  the words counts, in this order: the filed defects by label ("1
  serious and 1 minor filed", or "no defect filed"), the cases ("6 of 9
  cases passed"), then each case that failed once and passed on its
  re-run, with what the first run saw ("case 2 failed
  once and passed on its re-run: the total stayed at 0"; at most three,
  then "<n> more in the report"), then each ⬜ stated case ("case 4 blocked: the export
  email, with no mail on this stack, see Not covered"), then, only when
  above zero, the questions ("1 question for you"). Under
  `none, nothing could be tested`, the clause names why ("the stack
  stayed down", or "every failure is already on the base"). Under
  `none, most of the change could not be tested`, in place of one entry
  per blocked case, the clause gives how many of the stated cases and
  how many of all the cases are ⬜, and each cause ("2 of 3 stated
  cases and 2 of 5 cases blocked: the export service never answered,
  see Not covered"); its other parts stay as they are, in their order
  (`no defect filed` word for word when none was). When the reader
  changes a label before pasting, the same table gives the new verdict.
- **One set of bugfix prompts per run** whenever a defect was filed, in both
  audiences, whatever the `bugfixPrompt` option says: one bugfix prompt per cause
  group with `fixChain=local`, one file with every group with
  `handed-over`, the record a developer fixes from and the material a
  retest reads. There is no index.
- **Which shapes.** The options step 0 resolved pick them: `passLayout`
  (3.2 `verified-that` or 3.3 `criteria-groups`), `bugBody` (4.3
  `symptom-only` or 4.4 `symptom-cause`), and `voice` (the framing
  line of 4.2: "The run found" for `dev`, "I found" for `qa`). How the two
  comments travel is section 7 of `comment-formats.md`: for `dev`, one
  text, the pass comment first and the bug comment under it; for `qa`,
  two blocks, each pasted as its own comment.
- **Delivery.** The report file keeps the comments, and the final
  message prints them, ready to paste, each in a folded block
  (`comment-formats.md` 10.2): with `dev`, one text,
  `fold="Comment for <TICKET>"`; with `qa`, `fold="Pass comment for <TICKET>"`
  and `fold="Bug comment for <TICKET>"`.
- **Questions.** Lite's own check decides them (`SKILL.md` step 5: the
  premise re-read against the code and the thread, an answer already on
  record drops it, usually up to 3); the `questions` option only picks
  where they go, as `comment-formats.md` section 5 says. `dev` (`premise`): under "For you to
  confirm" in the report, one plain line each, and as the closing
  questions of the final message. `qa` (`gate`): each one becomes a chat
  draft in `comment-formats.md` section 5's shape, in the report, never
  sent; the final message has one To do line for them. With
  `questionRoute=comment-tail`, a question whose worst plausible answer
  would make a Blocker or a Serious defect rides in the `**Questions:**`
  tail at the end of the bug comment, or of the pass comment when
  nothing is filed (`comment-formats.md` section 5), and gets no draft
  (with neither comment written, it stays a draft);
  the rest stay chat drafts, since lite runs no full gate. Lite does not run the full
  question gate of the long pipeline.
- **Pre-existing findings**, in both audiences, whatever the
  `preexisting` option says: one line each under "Pre-existing, not this
  branch" in the report, with the evidence that it predates the branch;
  never in a comment, whatever its size. Lite's one re-run already attributed it,
  so it runs no further. A Blocker or Serious one also gets a ticket
  draft or a task suggestion, by `baseBugs` (section 5a).
- **Changed lines.** A behavior change for existing users that a case
  confirmed is not a pass (3.1): it goes on one `Changed:` line in the
  report, never in a comment.

## 2. What enters the comments

**The pass comment.** Every line traces to a case the run marked ✅, with
its block in `run-record.md` as the evidence. A case that failed, a case
that failed once and passed on its re-run, a ⬜, a question, and a
finding from outside the checklist never get a line. The one exception
is 3.3's "Not testable locally" line, for a ⬜ whose reason is the
environment (a service `notes.md`'s External services says a run may
not call, a device), under the section of its case's Group line. In
`criteria-groups`, the sections come from the cases' Group lines, in
the ticket's order. A run where nothing passed follows 3.2's or 3.3's
"Nothing passed" rule.

**The bug comment.** Only defects that cleared the triple bar of
`SKILL.md` step 5 (and `REACHABLE: yes` when that applies): reproduced in
the re-run, attributed `introduced` or `exposed`, grounded. For lite the
"settled sheet" of 4.1 is the re-run's step log and its return clause:
take what happens, when, and how wide from them; less detail is fine,
more width is not. Each defect's `**Why it's a bug:**` line (4.5) comes
from its case's Source line and the bracket of the Pass when part that
failed: the plan's or the criterion's own words, the PR's, the code's
intent, or the standard and its rule. In `symptom-cause`, the Cause comes from the
re-run's MECHANISM line and your own reading of that code, in plain
words. The labels are the suggested ones, shown so the reader can change
one before pasting. A defect found outside the checklist is written the
same way.

**Never in a comment:** the suggested verdict, a question (but for the
`**Questions:**` tail of `questionRoute=comment-tail`), a Not
covered line, a pre-existing note, a `Changed:` line, research, a
severity reason, or anything about how the run went.

## 3. Suggested severity

Each defect gets one label from 2.1 and one reason line naming what the
label rests on ("a value the user typed is gone after a save"), written
to the report's Suggested severity section, never into the comment
beyond the label itself; the final message's To do points there. With a what-matters page, the label is read against
its How to rank here lines (`what-matters.md` 6.3), and a reason line
names the page line that decided or moved the label.

## 4. The writing check

Every comment, chat draft, and bugfix prompt (each group's, or the one file) passes section 8 of
`comment-formats.md` before they are handed over, with the checker in
this skill's folder:

```bash
python3 "<skill>/scripts/writing-check.py" --allow <rules> <draft file>
```

Draft files go in the session scratchpad: `comment-draft.md` for the
`dev` text (the pass and bug comments together; when the bug part is
there, allow `emoji-in-heading,emoji-leading-bullet,horizontal-rule-break,bold-label-colon-stack`;
with only a pass comment, allow `emoji-in-heading` when it has a ✅ on a
heading), `pass-draft.md` and `bug-draft.md` for the `qa` blocks (the
allow lists of section 8), `chat-draft-<n>.md` for each chat draft, and
`bugfix-prompt-draft-g<N>.md` or `bugfix-prompt-draft.md` for the bugfix prompts (no
`--allow`). Fix by subtracting,
keep every fact and its strength, re-run until clean, then deliver the
checked text byte for byte.

## 5. The bugfix prompts

When at least one defect was filed: the set of section 6 of
`comment-formats.md`, numbered and ordered as in the bug comment: with
`fixChain=local`, one group bugfix prompt per cause group (6.5); with
`handed-over`, one file with every group in it (6.4). None when nothing
was filed. The set's name (6.2) is `lite-bugfix-prompt-<sha>`, with the
run's `-r<j>` suffix when it has one: the group bugfix prompts
`<ticket dir>/bugfix-prompts/lite-bugfix-prompt-<sha>-g<N>.md` or the one file
`<ticket dir>/bugfix-prompts/lite-bugfix-prompt-<sha>.md`, and
`<ticket dir>/repros/groups.json` with `"sha": "<sha>"` (`"<sha>-r<j>"` with
the suffix) and `"set"`, the set's name
(`lite-bugfix-prompt-<sha>`, with the suffix when it has one). Two defects are one group when their re-runs' MECHANISM
lines name the same file:line or the same code path. What lite puts in
them:

- **The source**: "the lite run", with today's date. The retest
  command of the last group's step 6 is `/flawless:lite-test retest`.
- **The dirty files**: the uncommitted source files step 0 named or
  the run took in, in
  every bugfix prompt (6.2, The dirty files); left out when
  the tree was clean.
- **Steps**: from the re-run's step log, said so on the line ("from the
  re-run's step log, not run cold a second time").
- **Replay**: you write each defect's replay script yourself, unless
  6.3 keeps one already there, `<ticket dir>/repros/defect-<n>.mjs`,
  starting from its re-run's script, by 6.3 and
  `<skill>/references/clip-runner.md` (The clip script, Helpers in a
  clip script, Bug mode, A replay script, Replay mode), built with
  `--run` and the re-run script's folder, and replay it from the
  checkout, one at a
  time, one Bash call per replay with the Bash tool's timeout at 600000.
  A replay still running at that bound is moved to the background, not
  stopped: wait for its completion notice (end the turn with no tool
  call, as for an agent: the harness wakes you), then read its `RESULT:` and
  `TIME:` lines before the next replay. Replays run only when
  `<cfg> health` passes and HEAD is still `<sha>` on the run's branch;
  otherwise every defect's Replay line reads `NO REPLAY: <why>`. A
  defect whose replay did not print `REPRODUCED` goes into its group's
  `noReplay`. So does a `REPRODUCED` replay whose `TIME:` is over 540 s:
  its Replay line reads
  `NO REPLAY: the replay takes <n> s, longer than a re-test waits for a group`,
  and its script stays in `repros/`. When a group's replays add up to
  more than 540 s, its slowest defects go into `noReplay` the same way
  until the rest fit.
- **Scripted run**: the re-run's script and trace by absolute path,
  `<run folder>/rerun-<n>.js` (or `rerun-x<k>.js`, with its `-r<j>` when
  it has one) and `<run folder>/traces/rerun-<n>.zip`, with one clause on
  how to replay it on this machine: `<run folder>/signin.sh <browser> <user id>`
  signs a browser in, then
  `<run folder>/pw -s=<browser> --raw run-code --filename rerun-<n>.js`
  runs it.
- **Cause as read by QA**: from the re-run's MECHANISM line and your own
  reading of that code, every file:line re-read in this session.
- **Base branch**: read at the merge base, from the re-run's ATTRIBUTION
  and EVIDENCE lines.
- **Verification environment**, the same in every group bugfix prompt
  (once in the one file): from the
  config through the loader (`<cfg> get app`, `get users`, `get data`,
  `where`) and `notes.md`, never from memory, as section 6.5 lists; the
  pre-existing findings of this run go on its last line.
- **The card in step 6** (the `dev` audience with `fixChain=local`):
  each group bugfix prompt but the last carries the next group's card, every
  value filled in by 6.6, its background naming "the lite run".
- **With `fixChain=handed-over`** (the `qa` preset), the one file of
  6.4 names no path on this machine: no checkout path, no Replay line,
  no Scripted run line, and a Sign-in part that names the user and the
  app's own sign-in only. Its draft passes 6.4's path check before the
  writing check. The replay scripts are still written and replayed,
  for the retest.

Then, in 6.2's order: before the scripts, keep a
`repros/defect-<n>.mjs` whose `title` is `Defect <n>: ` and this
defect's headline, to replay it, and move every other script 6.3 moves
into `<ticket dir>/superseded/<YYYYMMDD-HHMMSS>/` (`mkdir -p`, then
`mv`, never a delete). After the replays, and before you draft any bugfix prompt, run
the copy step from the checkout,
`node "<skill>/scripts/replay.mjs" install "<ticket dir>"` (it installs
the command in `<ticket dir>/repros/`): a
`RESULT: NOT RUN` goes under Blocked with its `DETAIL` line, and the
bugfix prompts follow 6.2's No replay command. Then draft the bugfix prompts and run
the writing check on each one (no `--allow`);
move an earlier `repros/groups.json` into the superseded folder, write
`repros/groups.json`, and write the bugfix prompts' files into `bugfix-prompts/`
(`mkdir -p` first).

## 5a. Ticket drafts or task suggestions for bugs on the base

A bug that was already on the base has no ticket of its own, so the run
ends with something the user can act on, by `baseBugs`: a ticket draft
to paste (`ticket`), or a task suggestion to start in a session of its
own (`task`). For each pre-existing note of Blocker or Serious grade
(`SKILL.md` step 5, Notes on the base), read
`<skill>/references/bug-ticket.md` in full and follow its section 10.
With no such note, this section writes nothing.

**A task suggestion** (`task`) is written as `bug-ticket.md` 10.1 says,
from the evidence the first bullet below names, with section 4's
writing check on its title and its sentences. It calls no `<bt>`,
saves no file and searches nothing; section 7 offers its card. The rest
of this section is for a ticket draft.

- **The evidence** is lite's own: the step log and the return of the
  case or the `x<k>` item that showed it (the re-run's, when it went to
  one), and your reading of the base's code
  (`git show <base sha>:<file>`), every file:line read again before it
  is written. Where it was seen says `Reproduced twice, in fresh
  browsers.` when the re-run showed it again, and `Seen once in the
  run.` when no re-run repeated it.
- **One draft per cause**: two notes that rest on the same file:line
  share a draft, with one symptom each.
- **Already known**: `<bt> known --home "<home>" --words <words>`
  always, and the tracker only when step 0 found it connected, within
  `bug-ticket.md` 5's bounds, every call a read. A likely match becomes
  what `bug-ticket.md` 5's table says: a still-happens comment, or an
  earlier draft not pasted yet, saved again with what this run saw that
  it does not say.
- **The format** is what `<bt> format` prints. Never propose one, and
  never write the config.
- **The checks**: section 4's writing check on each description
  (`ticket-<ref>.md` in the scratchpad, no `--allow`), then `<bt> save`
  with `--seen run` and the note's grade, until it prints `SAVED:`. A
  draft the script refuses twice is not written: its line says
  `(no ticket draft: <why>)`, and the run goes on.
- **The proof**: the screenshots the case's block in `run-record.md`
  names, by absolute path, each with what it shows, in
  `proof-<ref>.txt` in the scratchpad, passed to the save as `--proof`
  (`bug-ticket.md` 7), so the ticket file lists them. The
  `/flawless:bug-video` line, naming this run's ticket, goes into the
  report.

`<bt>` is `node "<skill>/scripts/bug-ticket.mjs"`, run from the
checkout. Nothing here asks the user anything, reads a pasted ticket
back, or files one. The drafts go to the project's ticket file, never
into the report or the message: each save prints the file's `TO LOG:`
line, the last of which gives the message's Ticket file line.

## 6. The report file

**The keeper, first.** Before you write the report, give the run's
page helpers back to the project's kept library: read
`<skill>/references/kept-helpers.md` and do its keeper part yourself
(At the end: the keeper), with `<base sha>` and the run's `<sha>`. Its
lines go in the report's `## Page helpers` section (item 6, below),
never in a comment, a bugfix prompt, or the final message. When a
command of it fails, that section says so in one line and the run goes
on.

`<ticket dir>/reports/lite-report-<sha>.md` (`mkdir -p` the folder first; with the run's `-r<j>` suffix when
it has one), one per run, written by the run's own session, never by a
subagent. It holds, in this order:

1. One line, `Run folder: <the run folder's absolute path>`: a retest
   finds the run's scripts and `checklist.md` there.
2. The report's first lines of 9.1 (Verdict, Run on, Took, On your
   behalf).
3. The comments, unfenced, exactly as delivered: for `dev`, under
   `## Comment`, the one text; for `qa`, under `## Pass comment` and
   `## Bug comment`, each block, a heading left out when its block is.
4. The report's sections after the comments, as 9.1 shapes them, each
   with its heading, each left out when empty (the chat drafts keep
   their fences here; the ticket drafts are not here, since the ticket
   file holds them; task suggestions stay whole).
5. `## Cases`, the appendix a retest reads: one line per case in its
   number order,
   `<n>. <title> | <✅, ❌, ⬜, or ❌ then ✅ on re-run> | <the clause> | Source: <ticket plan / acceptance criterion <group> / PR plan / commit plan / doc plan / your plan / written from the ticket / written from the PR / written from a commit / written from a doc / added: reason / written from the diff> | Group: <group or none> | Script: <script><, trace <name>>`,
   the trace named only when section 8 keeps it (a pruned trace is
   never named, as in a round's lines, `retest.md` R6), with, under a
   case that went to a re-run, the re-run's line, its
   ATTRIBUTION, EVIDENCE (and REACHABLE) lines, and `defect <N>` when it
   was filed; then one `x<k>.` line per finding from outside the
   checklist that was re-run, the same way, naming the case it was seen
   during; then, on a line of its own, `Served check: <the command the
   run used>`.
6. `## Page helpers`: the lines the keeper's `keep` printed, its
   `Page helpers:` line last, or the one line saying why it did not run.
7. Only when the run read a what-matters page: `## What-matters page`,
   the block of `what-matters.md` 6.7, word for word in its tally line,
   with each held-back Minor in full under it and the script's `WARN:`
   lines last. A run with no page writes no such section.

## 7. Ledger, by-design list, and cards

- One line per filed defect appended to `<home>/ledger.tsv` (create it
  with its header line,
  `date<TAB>ticket<TAB>sha<TAB>defect<TAB>severity<TAB>source rung<TAB>outcome`,
  when missing): the date as `YYYY-MM-DD`, the ticket id, the short sha,
  the defect number, its suggested severity, its source rung (`ticket`,
  `PR`, `commit` or `doc` when the criteria or the plan came from the
  branch's own words, a commit message or a document of step 1,
  `code intent`, `rule` or `standard` when the failed part's bracket
  names one, `inferred`), and the outcome `filed (lite)`. The
  file stays on this machine and gets no card. A Minor the what-matters
  page held back gets its line too, numbered after the filed defects,
  with the outcome `held back (lite)`; when the user puts it back
  (`what-matters.md` 6.5), its `filed (lite)` line is appended.
- The by-design list, `<home>/by-design.md`, is only read in a first run
  (`SKILL.md`, step 5); a retest appends to it (`retest.md`).
- The cards: with `handed-over` and its one bugfix prompt file
  written, hand that file over as `hand-over.md` says: its card here,
  and its copy line after the final message, the only thing after it.
  Without the card tool, the message's To do line names its path. No card for
  the report file or the comments: the message's Record line names the
  one and prints the others. The group bugfix prompts of `local` get no
  card and are not printed: each is a file, and the message gives group
  1's launch line.
- The fix session's card, with the `dev` audience, `fixChain=local`
  and a set of bugfix prompts written: after the file cards, offer group 1's
  card, once, by 6.6 of `comment-formats.md`: a suggestion the
  developer starts with a click, never a session that starts by
  itself. Load the session tool with `ToolSearch` when it is deferred.
  No tool, or a refusal: no card, nothing retried, and the final
  message's To do still carries group 1's launch line. In a `qa` run, or with
  `fixChain=handed-over`, no card.
- The ticket drafts of section 5a get no card and no task: they are in
  the ticket file, for the user to log.
- The task suggestions of section 5a (`baseBugs=task`) come last, after
  group 1's card, never before it: the app takes about three proposals
  a turn, so this turn proposes at most three in all, group 1's card
  first. Each is offered with the tool that leaves the user a task to
  start later, its brief the suggestion's prompt word for word; never a
  tool that waits for an answer or starts the task. One past the cap,
  or with no such tool, gets no card: it is still in the report, to
  copy.

## 8. Before the final message

Prune the run folder's traces with `<skill>/scripts/prune-traces.sh`
(usage in its header): keep the zips of every ❌ and ⬜ case, of every
re-run, and of every case a filed defect came from, named from the Trace
lines and the return lines, never from a directory listing (a ⬜ that
never traced has no zip: the script skips a name with none and says so),
and delete the rest (`prune-traces.sh <run folder> <name>...`, or
`--all` when nothing is kept). Scripts, the run record, and screenshots
stay. Then `<pw> list`, and close by name any `lite-<TICKET>-` browser of
this run still open, each name written out; never `close-all`. Then
delete the sign-in states, which nothing after the run reads:
`find '<run folder>/.auth' -type f -name '*.json' -delete`. With
`data.belowUiWrites: sandbox`, restore any state the run wrote below the
UI and did not restore (the Data lines name it), as hygiene, and say
under the report's Blocked what could not be restored.

## 9. The report's sections, and the final message

### 9.1 The report's sections

The report file (section 6) holds the run's whole account, in this
order; a section marked "left out when empty" is left out entirely,
never written as "none". No chat message prints it.

````markdown
**Verdict (suggested):** <the verdict option's words, or a none outcome of section 1>, <the clause of section 1: the filed defects by label, the cases passed, each failure seen once, a blocked case on a stated behavior (under none, most of the change could not be tested: the blocked count and each cause), the questions when above zero>.

**Run on:** `<branch>` at HEAD `<short sha>`<, plus uncommitted edits in <files>><, <files> edited during the run: cases <list> ran before that><, edits left out: <the paths `compare` gives>>, <TICKET>< (child of <parent>)>, PR <id>< (already merged)>< (PR head `<sha>`, not checked out)> / no PR<; served code not proven to be this branch><. The branch moved to `<sha>` during the run: these results are for `<short sha>`; run /flawless:lite-test again, or /flawless:lite-test retest once defects are filed>
**Took:** <m> min of work<, plus <p> min waiting on you at <the pauses: the big-run stop, a stack fix>>
**On your behalf:** <one line: the branch's migrations applied (<name> breaks other branches on a shared database until this one merges: tell the team); columns and tables put back for a database newer than the branch; the app the run started, with its stop command; settings and roles changed and put back; contacts made up for the users signed in as; outside requests stood in for, with what that did not prove; any choice made by default, such as the base. Omitted when the run did none of these.>

<The comments, under their headings, as section 6 item 3 says.>

**Suggested severity:**
- 1. 🟠 Serious: <the reason, one line>.
<left out when no defect>

**Held back by the page:** <n> Minor, each in full under What-matters page below, with the page line that held it. Say `put back <n>` to file one. <Only with a what-matters page and `pageMinors=hold`. Left out when none.>

**Low priority here, by the page:** defects <list>, each with its page line in a few words. <Only with `pageMinors=mark`. Left out when none.>

**Page disagrees:** <one line per Blocker or Serious defect filed against an Intended, not a bug or Go light here line: the defect, the line, and what grounds the defect. Left out when none.>

**Resting on a product rule alone:** <one line per defect whose basis is a Must hold rule: its number, the rule, who stated it and when. Look twice before you post these. Left out when none.>

**A rule did not hold up:** <one line per rule the change could reach that is due, was set aside or is broken on the base: the rule, which and why, and the question it left when there is one. Left out when none.>

**Bugfix prompts:** <M> groups, one bugfix prompt each, in `<the bugfix-prompts folder's path>`, each a file<; defects <list> have no replay, their Replay lines say why>. Fix them one group at a time, each in a new session from the checkout, starting with group 1: `claude -n <TICKET>-fix-1 "Read <group 1's bugfix prompt path> and follow it."` <With fixChain=handed-over instead: **Bugfix prompt:** one file for the developer, every group in it, `<its path>`. It carries the written steps only, with no path on this machine; the replays stay in the ticket folder, and your retest runs them first. Left out when no defect.>

**For you to confirm:** <dev: one plain line each, what was seen and what the answer decides. Left out when empty.>

**Questions, as chat drafts:** <qa: `comment-formats.md` section 5's drafts, each in its own text fence with its line above. With `questionRoute=comment-tail`, only the ones the Questions rule above keeps as drafts. Left out when none.>

**Changed:** <one line per confirmed behavior change for existing users. Left out when empty.>

**Failed once, passed on re-run:**
- <case n: the first run's clause, and that a fresh re-run did not show it. Left out when empty.>

**Pre-existing, not this branch:**
- <One line per finding, opening with its grade, with the evidence it predates the branch. A Blocker or Serious one ends `(ticket draft, QA ref <ref>)`, `(earlier draft updated, QA ref <ref>: <what was added>)`, `(still happens: <ticket id>, QA ref <ref>)` or `(no ticket draft: <why>)`, or, with `baseBugs=task`, `(task suggestion)`. Left out when empty.>

<With ticket drafts (section 5a): one line naming the ticket file, which holds each draft in full with its proof, then a line per possible match that did not stop a draft, each draft's /flawless:bug-video line, and the one line naming /flawless:bug-ticket; never the drafts themselves. With `baseBugs=task`, the task suggestions instead, as `bug-ticket.md` 10.1 shapes them: the line that introduces them, each one's title in bold, its sentences, its prompt in a fenced block, then the one line naming /flawless:bug-ticket. Left out when there are none.>

**Research:** <one line per question the research agents answered, then what needs a person, one line each. Left out when no research was asked for.>

**Not covered:**
- <Every case cut by the size guide, every plan case left outside your focus and the parts of the diff the focus skipped, every gap step 3 named (another way into a changed function, an input no case varied) that no case reached, every video or image on the ticket or the PR that was not viewed, every part of the ticket (an acceptance criterion, a behavior its description or comments state) that no case reached, every ⬜ the pass comment dropped. Each line ends with its reason in one of step 3's gap forms; "cannot be tested" only with a notes line or the case that tried. Left out when empty.>

**Blocked:**
- <Anything that did not run, with the user's exact next step (a migration not applied: no `app.migrate`, or writes not allowed, with what would apply it); a failure kept off the comments as `REACHABLE: no`, with the value it needed and why no product path writes it; the ticket not read when the tracker was not connected, with how to connect it; state below the UI not restored. Left out when empty.>

<Only when one of the three reasons of `what-matters.md` 6.8 holds, at most three:>
**For the what-matters page** (paste one to add it):

```
/flawless:onboarding note <the line in plain words, and what it rests on>
```
````

### 9.2 The final message

The short text the chat shows, in the shape of `comment-formats.md`
section 10, read in full now, filled from the report and nothing else:

- **The verdict**: `**Verdict (suggested):**` and its clause, word for
  word as in the report.
- **To do** (10.3), each kind only when it applies: the branch moved
  during the run, or files were edited (item 2: `<files> changed during
  the run, and cases <list> ran before that.`), left-out `code:`
  included, but not a schema dump the run's own `migrate` wrote; the `It covers <t> of
  <N> cases, and <u> of the <S> stated cases were not tested` line under `none, most of the change could not be tested`
  (item 4); each `Resting on a product rule alone` and `Page disagrees`
  defect (item 5); with a filed defect, the suggested severities line
  (item 6); with `qa`, the chat drafts (item 7); the Bugfix prompts
  line's launch command (`local`) or file (`handed-over`) (item 8);
  from the On your behalf line, a migration that breaks other branches
  on a shared database (item 10) and the app the run started with its
  stop command (item 11); under a `none` verdict, the Blocked pointer
  (item 12); with `baseBugs=task`, the task line (item 13); each user
  whose ready page answered a 401 or 403 that was that user's account
  (`stack.md`, A ready page that answers an error), the re-seed line
  (item 14); the base check's line (item 15).
- **The comments** (10.2), each in its folded block, byte for byte as
  checked: with `dev`, one block, `fold="Comment for <TICKET>"`; with
  `qa`, the pass block, `fold="Pass comment for <TICKET>"`, then, when a
  defect was filed, the bug block, `fold="Bug comment for <TICKET>"`.
  With nothing passed in `criteria-groups` and nothing filed, the
  report's one line in their place.
- **Ticket file** (10.4): from the last `TO LOG:` line of section 5a's
  saves, `for bugs already on the base`.
- **Record**: the report file's path, and with a page 10.5's clause.
- **For you to rule on** (10.6): with `dev`, the "For you to confirm"
  questions, each as its bold question and its answers line (a lite run
  has no audit, so no other ruling); at most three, then the count of
  the rest.

Its own lines pass 10.1's writing check. The user acts on this message
and the files alone. Never offer to post anything anywhere, and nothing
follows the message. In a card run, the turn that prints it first
writes it to `<run folder>/final-message.md` and sends the Finished
report (`SKILL.md`, Who you work for).

With a what-matters page, two things the user says after it are acted
on in this session (`what-matters.md` 6.5 and 6.8): `put back <n>`
writes the bug comment again with that held-back Minor in it, and a
ruling on a finding (a behavior is intended, a label is wrong) is
answered with the one `/flawless:onboarding note` command that would
put it on the page. The run itself never writes the page.
