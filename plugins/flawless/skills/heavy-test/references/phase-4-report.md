# Phase 4: the comments, the bugfix prompts, the report, the final message

| Section | What it holds |
|---|---|
| 0 | What you have: the inputs, reading code, and the keeper |
| 1 | The pass comment |
| 2 | The bug comment, its writing rules and the writing check (2.4) |
| 3 | The bugfix prompts: one per cause group (`local`) or one file (`handed-over`), the replay scripts |
| 3a | Question drafts (`questions=gate`) |
| 3b | Ticket drafts or task suggestions for Blocker and Serious bugs on the base |
| 4 | The report-claims check |
| 5 | The record, the bugfix prompt files, the ledger, the by-design list, the file cards, and what a what-matters page adds (5.6) |
| 6 | The report the record holds (6.1) and the short final message (6.2) |
| 7 | The round report (re-test) |

Read in full at the start of step 4, and by a re-test's round report
step (section 7). This phase writes the pass comment, the bug comment
when a defect cleared the bar, the drafts of the essential questions
(`questions=gate`; with `questionRoute=comment-tail`, a comment's
`**Questions:**` tail instead), the bugfix prompts and their replay scripts (`bugfixPrompt=per-run`), the ticket drafts or task
suggestions for bugs on the base (3b), the record (the
report file), the ledger lines, and the final message. Nothing else in
the run writes any of these.

The shapes of the texts are not in this file.
`references/comment-formats.md` holds them for both audiences: the rules
for every text (its section 1), severity and the verdict words (2), the
pass comment by `passLayout` (3), the bug comment by `bugBody` (4),
questions and their drafts (5), the bugfix prompts (6), one deliverable that
carries both comments (7), and the writing check (8). Read it in full
with this file. This file keeps what is specific to a run: the inputs
and how they are read, which run evidence each text draws on, the fix
bugfix prompts' files, the claims check, the record, the ledger, the final
message, and the round report of a re-test. Where the two
differ on a shape, comment-formats.md wins; on what a run does, this
file wins.

Every rule below branches on an option of the dispatch's `OPTIONS:`
line (`references/audience.md`), never on the audience word: `voice`,
`verdict`, `delivery`, `bugBody`, `bugfixPrompt`, `passLayout`, `questions`,
`questionRoute`,
`preexisting`, and `retestRecord` for what a re-test reads (5.5). A
sentence that holds for one value of an option names that value.

In a full run the step 4 lead reads this file, after
`references/lead-brief.md` and `references/local-qa.md`, and follows it
to its end without stopping; every subagent below goes out as the lead
brief's "How your subagents go out" says. The lead writes every text:
the record's text to `step-4-body.md` and the final message to
`step-4-final.md`. The orchestrator copies the body into place, sends
the file cards, and delivers the message (sections 5 and 6 say who does
what). In a re-test, the
re-test session does every part itself.

Two texts end the run, and they are not the same. **The report** (6.1)
is the run's whole account: the verdict, the run line, what the run
did on the user's behalf, the comments, the questions, the bugs on the
base, the mismatches, what was blocked, the audit, the scope. The
record holds it, and the user opens it when they want to look
something up. **The final message** (6.2) is the short text the chat
shows: only what the user acts on, as `comment-formats.md` section 10
shapes it. Where a rule below says a line goes "under Blocked" or into
another section, that section is the report's.

`<skill dir>`, `<loader>`, `<project home>`, `<notes>`,
`<ticket folder>`, `<run folder>`, `<state file>`, and `<base sha>` are SKILL.md's
(Paths and names used everywhere). Item `<n>` in this file is phase 2's
item id as `<run folder>/checklist.md` holds it, a variant's `7v1`
included, never a count of a list's lines; every record heading,
script, trace, and sheet carries it.

## 0. What you have

The inputs of this phase are the ones below, and nothing else:

- The audited list phase 3 wrote to `step-3-audited.md`, from `Run on:`
  through the Verdict block: every item with its sub-lines, "Found
  outside the checklist" with each X line's sub-lines and its `source:`
  line, "Pre-existing, not this branch", "For you to rule on" and
  "Other rulings", the question sections, "Blocked", and the Audit
  line. And the settled sheets phase 3 wrote to `step-3-sheets.md` (the one
  word `none` when there is none): one per defect that cleared the bar,
  then the sheets of pre-existing and `reach: no screen` findings of
  Blocker or Serious grade. Your dispatch's `INPUTS` names both files.
  Every sheet is the audit's own, written from its two reproductions;
  the audited-list item of a Serious or Blocker defect sheet carries its
  reviewer's answers (`reviewer:` sub-lines), and a ruling when the
  reviewer read the sheet otherwise.
- The questions, decided by phase 3:
  - `questions=premise`: the premise check's result per question, as
    the list's "For you to confirm" and "Questions dropped" sections
    carry it: CONFIRM (the plain wording and what the answer decides);
    ANSWERED (phase 3 sent the finding back through the triple bar, so
    it is a defect on the list or gone); FALSE PREMISE (with the fact
    that does not hold); held back as low stakes or as a repeat of a
    defect; or `not checked` when the check gave no verdict at its last
    try.
  - `questions=gate`: the question gate's result per question, as the
    list's "Essential questions" and "Questions not sent" sections
    carry it: essential, in the gate's wording, with "Essential
    because" and the answer that would make it a Blocker or a Serious
    defect; or not sent, with the test it failed. The gate's full
    return, with the facts it checked and what each read showed, is in
    its agents file, `<run folder>/agents/audit-gate-<k>.md` (`-r<j>`
    on a re-dispatch).
- The pre-existing findings, as "Pre-existing, not this branch" carries
  them: every finding phase 3 attributed to the base, with the evidence
  it predates the branch. With `preexisting=rerun`, phase 3 re-ran and
  attributed each again. A Blocker or Serious one that the run saw has
  a settled sheet (`P<n>`) and a line that ends `(ticket draft)` or
  `(task suggestion)`, by `baseBugs`: section 3b writes it, with either
  value of `preexisting`.
- The blocked items: the list's Blocked section (everything not run or
  not re-checked, with the user's exact next steps), and the lines of
  the file your dispatch's `BLOCKED SO FAR` names (`blocked.md`): the
  blockers of earlier steps that no deliverable carries, such as a
  stack problem and what the stack checks showed.
- The digest's header lines (phase 1): the `Provenance:` line, copied
  into the report; the `Mismatch:` and `Watch out:` lines; the PR
  line with its state; a `Ticket: not read` line, which sends a
  `criteria-groups` pass comment to its flat form (1.1); and a
  `Test plan:` line, which gives the report its **Test plan:**
  line. A case is tested when an item tagged with it in `checklist.md`
  reached a result in the audited list. A case with only a `Mismatch:`
  line, or only blocked items, is not.
- The audit's evidence files, in the run folder: `run-record.md` (the
    blocks behind each item a text draws on: the run's block and any
  audit block behind a ✅, the audit blocks behind a defect), the step
  logs (`agents/audit-steplog-<n>.md`), the reviewers' agents files
  (`agents/audit-reviewer-<sheet>.md`), and the audit's other agents
  files (`agents/audit-*.md`). Open one only at the part a
  rule of this phase needs. List them with
  `find <run folder>/agents -maxdepth 1 -name 'audit-*.md'`, never a bare
  glob: in zsh a glob that matches nothing aborts the whole command.
  The run folder is the dispatch's `RUN FOLDER:` line. After a subset
  re-run in step 2 the audited list's `Run on:` sha is newer than the
  folder's name: every path into the run's evidence means this folder,
  while the anchor lines and the names of the record and the bugfix prompts take
  the `Run on:` sha (section 5).
- The ticket and the PR, read-only, as `references/hosts.md` says
  (Reading a ticket; The PR for this branch): the acceptance criteria
  for a `criteria-groups` pass comment, a surface's exact name, a
  person's first name for a draft. The digest may already hold the
  criteria; read the ticket again only when it does not.
- The repo's code at the recorded sha, read-only, for the diagnosis of
  2.1 item 3 and the bugfix prompts' citations (Reading code, below).

The run's raw verdict list (step 2's) is never an input here: once the
audit has run, its list replaces the run's. No other file, memory, or
first impression enters a comment, a draft, or a bugfix prompt.

**Reading code.** Every read of the branch's code in this phase, yours
and every subagent's, is at the recorded sha, `git show <sha>:<file>`
with the dispatch's `HEAD:` sha, never the working tree, which another
session may be changing. Base code is read at the merge base,
`git show <base sha>:<file>` (`references/hosts.md`, The base sha),
never the tip of the base branch. When the working tree is dirty in a
file a citation needs, that file differs from the recorded sha, and no
`skip` line of `<run folder>/tree-id.txt` covers it,
what was served may not be what the sha shows. Then a subagent returns
`BRANCH CHANGED` for that file and you note it the same way; the texts
still cite the recorded sha, and the report names the file under
Blocked, and the message's To do names it too (6.2). When your dispatch's `WORKING TREE:` reads `dirty` (the run
served uncommitted changes), the rule is `references/run-brief.md`'s
Reading code for a dirty start instead: check that the branch and the
short HEAD are the recorded ones and that the tree matches its identity
file (`tree-id.mjs compare`), then read the working tree, and a
mismatch is the same `BRANCH CHANGED`. Before you return, run
`tree-id.mjs compare` once more, on a clean start too: what it says is
left out goes on the Run on line, and other files it names were
edited after the audit's last check, so the report names them
under Blocked and the message's To do names them (6.2) (`Working tree edited after the audit: <files>`), never as
tested.

**The keeper, first.** In a full run, before section 1, send one
subagent to give the run's page helpers back to the project's kept
library (`references/kept-helpers.md`), with `run_in_background: true`
as the rolling queue does (`references/lead-brief.md`, How your
subagents go out), so it works while you write. Label `final-keeper`;
its dispatch is the line "Read `<skill dir>/references/kept-helpers.md`
in full first and follow its keeper part.", then `SKILL DIR`, `REPO`,
`RUN FOLDER`, `BASE SHA` (`<base sha>`), `HEAD` (the audited list's
`Run on:` sha) and `AGENTS FILE: <run folder>/agents/final-keeper.md`.
It holds one browser while its checks run: count it in `BROWSERS`. Its
return is a `PAGE HELPERS:` block, which section 5.1 puts in the
record. One that fails or is refused gets the retries of `SKILL.md`
(Subagent returns); after the last, the record's section says in one
line that the helpers were not kept and why, and the step goes on. A
re-test sends none.

## 1. The pass comment

The comment that says what passed, in the shape of comment-formats.md
section 3 for the run's `passLayout`. It goes into the report and the
final message (sections 5 and 6), never anywhere else by you. No file in
the repo is edited, created, or deleted, git state never changes, and
nothing is written to the tracker or the code host
(`references/rules.md`).

### 1.1 Gather the material

1. **The audited list.** Its ✅ items are the raw material, and the
   verdicts tell you which survive (comment-formats.md 3.1, What enters
   it). A ✅ the run marked counts, with its block in `run-record.md` as
   the evidence, whether or not the audit's pass check sampled it; the
   Audit line already says how many passes were code-checked. An item without a ✅ on the audited list gets no line,
   whatever the run or this session remembers of it. A ✅ that phase 3
   flipped from ❌ because an answer on record (the ticket, the PR, or its
   thread) calls the behavior intended (its flip line says so, or
      carries `grounded on record:`) gets a line saying what the app does,
   in the flip line's terms, never the item's original expectation. The list's defects belong to the bug comment
   (section 2). No question enters the pass comment, whatever its
   outcome (but for 3a's `**Questions:**` tail with `questionRoute=comment-tail`
   when nothing is filed), and no line of "Found outside the checklist", whatever its
   mark: no item claimed it.
2. **The acceptance criteria**, for `passLayout=criteria-groups`: their
   groups become the headings (comment-formats.md 3.3). Read them on
   `<TICKET>`, the ticket step 0 settled on (a child ticket when the
   dispatch's `TICKET:` line says so). When the tracker is not
   connected, the digest carries `Ticket: not read`, or the ticket has
   no usable criteria, use the flat `**Verified:**` form of
   comment-formats.md 3.3: never invent criteria, never stop the run to
   ask for them, and say under Blocked that the flat form was used and
   why.
3. **The ticket and the PR**, when a line needs a surface's exact name
   (the button label, the field name, as the screen shows them).
   Read-only.

### 1.2 Shape

`passLayout=verified-that`: comment-formats.md 3.2, flat for 8 lines or
fewer, grouped by product area above that when the change spans more
than one area. `passLayout=criteria-groups`: comment-formats.md 3.3, one
section per acceptance-criteria group. Either way:

- The first line is the anchor line, ``Pass report on `<short sha>`:``,
  with the sha of the audited list's `Run on:` line (comment-formats.md
  section 1, The anchor line). A re-test reads it to bound its next
  round, so it is never left out, nothing else goes on it, and no
  footer follows.
- **Nothing passed**: `verified-that` writes the one line of
  comment-formats.md 3.2, the anchor line with "nothing passed in this
  run." after it, so a pass comment is always present;
  `criteria-groups` writes no block, and the report and the final
  message say so in one line in its place (section 6).

### 1.2a Only what passed

Every line is a behavior that works. Three kinds of item look like
passes and are not:

- **A behavior change or a limitation.** A behavior change for existing
  users that the run confirmed, even when the item that predicted it
  got a ✅ (for example an input the base saved that the branch now
  ignores); and an observed limitation, a case the feature does not
  handle that the audit did not make a defect. Each becomes one
  `Changed:` line under "Mismatch and watch out" in the report
  (section 6), never a line here. With `criteria-groups`, so does a ✅
  whose item tests a change that no acceptance criterion asks for; the
  item or a `Watch out:` line of the digest names what changed. When
  the ticket could not be read, this covers every such change whose
  `Source:` is not the ticket.
- **A mismatch**, with `criteria-groups`: a ✅ is dropped when a digest
  `Mismatch:` line, a defect of the bug comment, or an essential
  question's draft says its behavior differs from the ticket, so no
  reader takes that criterion as met (comment-formats.md 3.3).
- **A ⬜.** With `criteria-groups`, one whose reason is something the
  local stack cannot do (no device, no third-party account, a service
  `<notes>` External services says a run may not call) gets the
  `Not testable locally:` line under its section (comment-formats.md
  3.3); every other ⬜ (the stack was down, a missing migration, a
  session no seeded user gives) is dropped. With `verified-that`, every
  ⬜ is dropped.

Each item dropped here is named in one line outside the comment (1.6).
A group or section left with no line is dropped. A caveat big enough
that the section does not pass is no caveat: it is a defect, and
it is in the bug comment when it cleared the audit's bar.

### 1.3 Writing the lines

Follow comment-formats.md 3.4 (length, shape, width, one fact per line, a full
stop at the end, no filler judgments, no double meaning, quoted UI text,
the negatives, the order for skimming) and section 1 (plain words, the
`<notes>` Words section, no code words, no dashes). From the run's
material in particular: nothing from the digest's plumbing reaches a
line, so no `Source:`, `Origin:` or `Plan case:` sentence, no
`(variant: <kind>)` tag, no mechanism clause, and no file:line.

### 1.4 Before and after

comment-formats.md 3.5 has the worked examples.

### 1.5 When something also broke

Never blend a defect into the pass comment (comment-formats.md section
7). The bug comment sits under it in the same message and the same
record, and no line of one points the reader at the other.

### 1.6 Output

The pass comment passes the writing check (2.4), then the claims check
(section 4), then goes into the report and the final message where
section 6 places it. Each item dropped under 1.2a, or by section 4's
hand edit, is named in one line with its reason, so the user decides
whether to test it or mention it: with `delivery=files`, under Blocked;
with `delivery=paste-blocks`, in the one line directly under the pass
block (omitted when nothing was dropped).

## 2. The bug comment

The comment of the defects the run found on this branch, written
whenever at least one cleared phase 3's bar (the triple bar and
reach), in the shape of
comment-formats.md section 4, its body by `bugBody`. It goes into the
report and the final message, never anywhere else by you.

### Hard constraints

- Read-only, as section 1 says. **Do not fix the bug.** This phase
  reports it; fixing it is the fixing session's job.
- **Diagnose before you write** (comment-formats.md 4.1). Read the code at
  the recorded sha and confirm the real cause before writing a word.
  With `bugBody=symptom-only` the reading names the right defect in the
  headline and feeds the bugfix prompt, and no cause enters the comment;
  with `bugBody=symptom-cause` it becomes the plain-words Cause. Either
  way the reading is mandatory: a headline written from a first
  impression names the wrong defect.
- **Only defects this branch introduced or exposed**, each from its
  settled sheet. A pre-existing finding of any grade goes under
  "Pre-existing, not this branch" (section 6), never here.
- **Only defects that cleared the bar.** A finding phase 3 left as a
  question is never a numbered defect and never enters this comment,
  or any comment, except as a line of 3a's `**Questions:**` tail with
  `questionRoute=comment-tail`.

### 2.1 Gather the material

1. **The settled sheets.** A `D` sheet whose `Page:` line ends `hold`
   is not a numbered defect: it enters no comment and no bugfix prompt,
   and 5.6 says where it goes. Each numbered defect has one, and it outranks
   everything else (comment-formats.md 4.1, The settled sheet outranks
   everything, and Width): what happens from its Symptom, when from its
   Trigger, how wide from its Scope, the Why line from its Basis
   (comment-formats.md 4.5), the label from its Severity, and,
   with `symptom-cause`, the cause from its Mechanism, in plain
   words. A sheet two audited items share is one numbered defect: its
   section names both symptoms, `Found <N> issues` and the verdict count
   it once, and it has one section in the bugfix prompts. The sheet's
   clause on the ordinary path may be quoted as a condition. Its Steps never
   enter the comment, and with `symptom-only` neither does its
   Mechanism: the bugfix prompt carries both.
2. **The audited list.** The item each defect came from (for a defect
   found outside the checklist, its `X<k>` line and the run block that
   line names), for the surface and the exact error text as the run saw
   it. The framing line (comment-formats.md 4.2) names that surface.
3. **The code**, at the recorded sha (Reading code, section 0). Find the
   defect and confirm the mechanism, so the headline names the
   right defect and, with `symptom-cause`, the Cause is
      right. None of this detail enters the comment beyond the plain-words
      Cause. If your reading contradicts the sheet, write the section from
   the sheet anyway: no version of your own, and no subagent sent to
   settle it. Keep a Cause line's doubt words ("it looks like"), and
   with `symptom-cause` write that defect's Cause with them even
   when the sheet states it flatly, since a second read disagrees: the
   symptom stands, the cause is not settled. In the bugfix prompts that
   Mechanism is never "Code-verified": it goes on an `INFERENCE` line
   that gives both readings. Put
   `(contested)` at the end of that Mechanism line in the record's
   `## Settled sheets` appendix when the record has one (section 5).
   Add a ruling, one plain line in the product's words as phase 3's step
   7 words its rulings: `defect <N>: cause: the sheet reads <A>; the
   report step read <B>`, and what changes if the user picks `<B>` (the
   Cause line, nothing else the reader sees). The `<file:line>` behind
   `<B>` stays out of the ruling line: it goes beside the `(contested)`
   mark when the record has that appendix, and in your agents file
   always. Rank it with phase 3's rulings by phase
   3's step 7; a cause dispute moves no verdict, severity, or
   attribution, so it ranks last. It goes under "For you to rule on"
   only when fewer than three are there, else into the record's "Other
   rulings". The final message's count line and the Verdict's rulings
   bullet count it either way. A doubt about what a screen shows (a
   label or a value the comment quotes) goes under Blocked, in one
   line, for the user. A `RESUME` that quotes the user's ruling is
   settled, not a reading of your own.

### 2.2 Shape

Follow comment-formats.md 4.2, then each defect's body by `bugBody`:
`symptom-only` (4.3), the headline, one or two short sentences of
what happens, and the `**Why it's a bug:**` line; `symptom-cause`
(4.4), with the one `**Cause:**` line under them and no Fix line. From the
run:

- The framing line follows `voice`: "The run found" for the `author`
  voice, "I found" for the `tester` voice (comment-formats.md 4.2).
- The bug comment's anchor line, ``Claude's report on `<short sha>`:``,
  carries the sha of the audited list's `Run on:` line as inline code,
  and nothing else. A re-test reads it to bound its next round; never omit
  it, and add no footer.
- Severity order, most severe first, with the settled sheets' labels
  (comment-formats.md 2.1); the numbers are that order, and the fix
  bugfix prompt, the record, and the ledger keep them. A single defect skips the
  summary list and the numbering in the comment and is defect 1
  everywhere else.
- No question enters it (comment-formats.md section 5): a question lives
  in the report's question sections (`questions=premise`) or in
  a draft (`questions=gate`), except the `**Questions:**` tail at its end
  with `questionRoute=comment-tail` (3a). A finding you believe is a bug is never
  softened into a question.

### 2.3 Writing rules

Follow comment-formats.md section 1 (who reads, plain words, no code
words, no dashes, no fenced block inside a comment, the tracker's
markup) and section 4 (the summary lines, what happens, keep it short, width,
certainty, and, with `symptom-cause`, the Cause rules), with
the severity labels of its 2.1.

A re-test's round report (section 7) takes from these: plain words, no
code words, the severity labels on its new defects only, no fenced
block inside, no dashes, and, with `symptom-cause`, the Cause rules
for its new defects. It never takes the framing line or the
bug comment's anchor line: its first line is its own.

### 2.4 The writing check (mandatory)

Every text this phase hands over passes the writing check of
comment-formats.md section 8 before the claims check of section 4: the
pass comment, the bug comment, each bugfix prompt (each group's, or the
one handed-over file), each draft, and a round report.

1. Write each text to its own draft file, the raw text only, without an
   outer fence (the check skips fenced code, so a fenced draft would not
   be scanned). A lead writes its drafts in its scratch folder,
   `<run folder>/lead-scratch/step-4/`; a re-test session in the session
   scratchpad. No draft's name starts with `report`, `summary`,
   `findings`, or `analysis`: `pass-draft.md`, `bug-draft.md`,
   `bugfix-prompt-draft-g<N>.md`, `bugfix-prompt-draft.md`, `chat-draft-<k>.md`,
   `round-draft.md`.
2. Run:

   ```bash
   python3 "<skill dir>/scripts/writing-check.py" --allow <the rules> <draft file>
   ```

   with the `--allow` list comment-formats.md 8 gives for that shape and
   no other; a round report takes
   `emoji-in-heading,horizontal-rule-break,bold-label-colon-stack` (section 7).
3. Fix every HARD finding that is not allowed, and every SOFT one unless
      it is one of comment-formats.md 8's exceptions. A hit of an allowed
   rule on a line where the shape puts no mark or separator (a severity
   dot on a pass line, a `---` in a pass comment) is still a fault. Fix by
   subtracting, never adding; keep every fact and its exact strength.
   Re-run until the check exits 0.
4. Hand over the checked draft byte for byte. A text that section 4
   sends back for a re-run, or that gets its hand edit, passes this
   writing check again before the claims check runs on it again or it
   is delivered.

### 2.5 When most things passed

Never blend a passing check into the bug comment (comment-formats.md
section 7): two comments let the author act on the defects independently
of the sign-off.

### 2.6 Output

The bug comment goes into the report and the final message where
section 6 places it, under the pass comment. The one line about a
doubt over what a screen shows (2.1 item 3) goes under Blocked, never
before the comment. A contradiction with a sheet is a ruling (2.1 item
3), not a Blocked line.

## 3. The bugfix prompts

`bugfixPrompt=per-run`: with `fixChain=local`, one bugfix prompt per
cause group; with `handed-over`, one file with every group in it; with
a replay script for every defect, in the shape of comment-formats.md
section 6, every defect that cleared the bar in them. There is no index.
`bugfixPrompt=on-request`: no bugfix prompts in this run. Skip to section 3a: the
report says that `/flawless:bugfix-prompt` builds them from the record
(section 6), and the record carries the `## Settled sheets` appendix it
builds from (section 5).

The set is named after `<sha>`, the short sha of the audited list's
`Run on:` line, the same as the record's, with the record's suffix when
it has one (5.1): the set `bugfix-prompt-<sha>`, its group bugfix
prompts `<ticket folder>/bugfix-prompts/bugfix-prompt-<sha>-g<N>.md`
(`local`) or its one file `<ticket folder>/bugfix-prompts/bugfix-prompt-<sha>.md`
(`handed-over`), and `repros/groups.json` with `"sha": "<sha with its suffix>"`
(comment-formats.md 6.2). With no defect
that cleared the bar there is no set. Numbering and order are the bug
comment's, so a person and every fixing session can say "defect 2"
without a mapping table. Two defects are one group when their settled
sheets name the same Mechanism file:line, or the same code path; every
other defect is a group of its own. Groups are numbered from 1 by their
lowest defect number.

### Hard constraints

- **Certainty discipline is the point** (comment-formats.md 6.1).
  Only facts verified in this session: a runtime reproduction the run
  performed, as its evidence files record it, a replay this step ran,
  or code you read at a `file:line` at the recorded sha. Label each one
  "Verified at runtime" (name the seeded user, the data by name and id,
  and how) or "Code-verified". Everything else is cut, or kept on an
  `INFERENCE (confirm before using): <belief>: check <what to check first>`
  line. Re-read every cited line at the recorded sha before writing
  it; never cite a line from memory or from an earlier session's notes.
  A doubt the settled sheet states ("in the cases I tried") stays on
  its line in the sheet's words.
- **Never decide a design question.** A finding phase 3 left as a
  question stays out of the bugfix prompts; the question sections and the drafts
  carry it (3a).
- The bugfix prompts package the findings; the fixing sessions fix them. The
  replay scripts and the copy step write only in the ticket folder,
  never in the repo, and nothing here starts, restarts, or repairs the
  stack.

### 3.1 Gather and re-verify

The material is this run's own evidence: the settled sheets, the
audited list, the bug comment, and the audit's evidence files (section
0), each opened at the part a field needs (the seeded user, the data by
name and id, how a claim was proved). Anything inherited from an earlier
session or round is unverified until re-checked here. The Steps enter
word for word from the settled sheet, and the Steps line says where
they come from: "followed cold by a reviewer, who saw the defect" when
its reviewer's `COLD RUN` line reads `shows`; "from the audit's step
log, reproduced twice from reset" otherwise.

### 3.2 The replay scripts

One replay script per defect, `<ticket folder>/repros/defect-<N>.mjs`
(`<N>` the bug comment's number), by comment-formats.md 6.3 and
`references/clip-runner.md` (The clip script, Helpers in a clip script,
Bug mode, A replay script, Replay mode).

1. **Whether they run.** Run `<loader> health`, and check that the
   checkout is on the recorded branch with HEAD at the recorded sha
   (`git rev-parse HEAD` and `git rev-parse <sha>` print the same
   commit). Both hold: `REPLAY: yes`. Either fails: `REPLAY: no (<the
   reason>)`, and the scripts are written but not run.
2. **Earlier files.** List `<ticket folder>/repros/` with
   `find "<ticket folder>/repros" -maxdepth 1 -name 'defect-*.mjs'`
   (never a bare glob). A `defect-<N>.mjs` whose N is no defect of this
   run (a re-test round's filed and new defects count as its own), or
   whose `title` is not `Defect <N>: ` and this defect's headline, is
   moved now, before any
   subagent writes, into `<ticket folder>/superseded/<YYYYMMDD-HHMMSS>/`
   (`mkdir -p`, then `mv`), never deleted.
3. **One subagent per defect**, labelled `final-replay-<N>`
   (`retest-replay-<N>` in a re-test round, into the re-test folder's
   `agents/`), sent one at a time, each after the last returned, since
   replays share the app's data and the replay command runs them in
   sequence too. Its dispatch
   gives: the defect's number, its headline, its settled sheet (Symptom,
   Trigger and Steps; for a shared sheet, every item's, the lowest item
   first) and the Expected behavior with its source (the sheet's Basis;
   on a sheet without one, the item's expected result and its `Source:`
   sentence in the digest), the
   Scripted run paths of 3.3, the absolute paths of
   `<skill dir>/references/clip-runner.md` and of comment-formats.md,
   whose sections it reads (the clip runner's The clip script, Helpers
   in a clip script, Bug mode, A replay script and Replay mode;
   comment-formats.md 6.3), the
   skill dir, written out as an absolute path (the folder clip-runner.md
   and comment-formats.md 6.3 call `<this skill's folder>`), the
   ticket folder, the loader and the users it may use
   (`<loader> get users.list`), the resolved `DATA WRITES:` value of
   your dispatch (in a re-test round, its step 0's) in place of
   `data.belowUiWrites`, the `<notes>`
   App quirks and all of its External services lines, which say whether
   the stored contacts are real people's, what more is identity data,
   which made-up test persons a run may write, and which services a run
   may not call, the recorded sha, the
   `REPLAY:` line, and SKILL.md's Subagent returns rules in its own
   words (it reads no
   brief file). It keeps an existing `defect-<N>.mjs` whose title is
   its defect's, else writes one; with `REPLAY: yes` it replays it from
   the checkout, one Bash call per replay with the Bash tool's timeout
   at 600000 (a replay still running at that bound is moved to the
   background, not stopped: it waits for its completion notice and reads
   its `RESULT:` and `TIME:` lines before the next), at most three
   replays in all, by comment-formats.md 6.3. It never starts or
   repairs the stack, and never edits the repo. When the clip runner's
   Fresh data on every run leaves no person to run the defect on,
   whatever the `REPLAY:` line says, it writes no script and runs no replay, and moves a kept one that
   writes such a field aside as comment-formats.md 6.3 says; its
   return then has `SCRIPT: none` and
   `RESULT: NOT RUN (needs a write to a real person's <field>: no person in that state, and none could be created)`.
   It returns:

   ```
   SCRIPT: <absolute path of defect-<N>.mjs, or none>
   RESULT: <REPRODUCED / NOT REPRODUCED / SCRIPT ERROR / NOT RUN, the last replay's RESULT line; NOT RUN (<reason>) with REPLAY: no>
   DETAIL: <the last replay's DETAIL line, or none>
   TIME: <the last replay's seconds, or none>
   TRIES: <the replays it ran>
   FILE: <its agents file>
   ```

   An empty or incomplete return goes once more to the same model
   (`references/models.md`); a second failure leaves the defect
   `NOT RUN (no return)`. A refused one is never sent again: the defect
   is `NOT RUN (refused by the model)`.
4. **`noReplay`.** Every defect whose RESULT is not `REPRODUCED` is
   listed in its group's `noReplay` in `groups.json`, and its Replay
   line says what the replay printed, in plain words, or why it did not
   run (with `SCRIPT: none`, `NO REPLAY: ` and the words in its RESULT's
   brackets). So is a `REPRODUCED` one whose `TIME:` is over 540 s: its
   Replay line reads
   `NO REPLAY: the replay takes <n> s, longer than a re-test waits for a group`,
   and its script stays in `repros/`. When a group's replays add up to
   more than 540 s, its slowest defects go into `noReplay` the same way
   until the rest fit. The stage ledger's `replays` stage counts these
   subagents.
5. **The copy step**, once the replays are done and before any bugfix prompt is
   drafted, from the checkout:
   `node "<skill dir>/scripts/replay.mjs" install "<ticket folder>"`.
   It prints `INSTALLED:`. A `RESULT: NOT RUN` leaves the ticket folder
   without the replay command: the bugfix prompts are written for that case
   (comment-formats.md 6.2, No replay command), and the line
   `copy step failed: <its DETAIL line>` goes under the report's
   Blocked section; the step 4 lead also puts it on its return's
   `BLOCKED`, which the orchestrator's check reads.

### 3.3 Shape

Follow comment-formats.md 6.5 for each group bugfix prompt
(`fixChain=local`), or 6.4 for the one file (`handed-over`), whole, with
these parts filled from the run:

- **The source** is "the full run" and the run's date. The retest
  command of the last group's step 6 is `/flawless:heavy-test retest`.
- **Each bugfix prompt's header line** names the repo by its folder name, the
  checkout, the branch, the recorded HEAD sha, and the base as `<base>`
  at merge base `<base sha>`.
- **The dirty files**: when your dispatch's `WORKING TREE:` reads
  `dirty`, every bugfix prompt names the source files
  `git -C <repo root> status --porcelain` lists, counted as step-0.md
  item 1 counts them (comment-formats.md 6.2, The dirty files).
- **The Replay line**: the defect's 3.2 return, with today's date and
  the recorded sha for a `REPRODUCED` one.
- **Scripted run**: the script and the trace of the defect's item (for
  a shared sheet, one pair per item, the lowest first), by
  the names on the `Script:` and `Trace:` lines of the item's last
  audit block in `run-record.md`, each written out as an absolute path
  under the run folder (for example `<run folder>/audit-item-<n>.js`
  and `<run folder>/traces/audit-item-<n>.zip`), with that block's
    suffix: `audit-item-<n>-r<j>` for an item whose audit re-run was
  re-dispatched, `audit-item-<n>-pass` for a defect phase 3's pass check
  flipped, one script and one zip per browser (`audit-item-<n>-<name>`)
  for a re-run with two browsers. The script is one function of `page`: it replays through the
  Playwright CLI's `run-code --filename` in a browser signed in and
  prepared as the Verification environment's replay recipe says, or is
  read for its exact locators. Section 6's pruning keeps these zips. The
  line is left out when the run kept no script for the defect.
- **Base branch**: read at the merge base `<base sha>`, never at the tip
  of the base branch.
- **Verification environment**, the same in every group bugfix prompt
  (once in the one file): copy
  each part from the project config
  through the loader (`<loader> get app`, `<loader> get users`,
  `<loader> get data`, and the config path `<loader> where` prints) and
  from `<notes>` (App quirks, Known failures, External services), in the
  parts comment-formats.md 6.5 names and as `references/local-qa.md` lays
  them out, never from memory. Add to the Sign-in part the replay recipe
  for a Scripted run, written out in full with every path absolute: the
  sign-in line of `references/phase-2-run.md`'s browser section, with a
  browser name of its own (`qa-<TICKET>-fix-<name>`); this run's `pw`
  wrapper, `<run folder>/pw`; a state file under `<run folder>/state/`;
  and the config's `app.baseURL` and `app.ready.path`. The wrapper's
  CLI config adds the config's `browser.helpers` to every page it
    opens, so a replayed script finds what the helpers add. Never copy a
  password or the internals of the sign-in: name the config file, the
  loader's `login` command, and the user. The Pre-existing breakage part
  lists each line of "Pre-existing, not this branch" with its evidence.
- **The card in step 6** (the `dev` audience with `fixChain=local`):
  each group bugfix prompt but the last carries the next group's card, every
  value filled in by comment-formats.md 6.6, its background naming "the
  full run".
- **With `fixChain=handed-over`**, the one file of comment-formats.md
  6.4 names no path on this machine: no checkout path, no Replay line,
  no Scripted run line, no replay recipe, and a Sign-in part that names
  the user and the app's own sign-in only. Its draft passes 6.4's path
  check before the writing check. The replay scripts of 3.2 are still
  written and replayed, for the re-test.

### 3.4 Writing the sections

Follow comment-formats.md section 6: Group N of M first, the job list
first in its order, the constraint on the fix, density over prose, no
fenced block inside a bugfix prompt, and the group of one.

### 3.5 Output

Each bugfix prompt (each group's, or the one file) passes the writing
check (2.4, no `--allow`, one draft each), then the claims check
(section 4) with the
comments, and are written to their files after both, with `groups.json`
(5.2). A defect whose evidence could not be re-verified in this session
is named under Blocked with the reason, never written inside a bugfix prompt as
if certain.

## 3a. Question drafts (`questions=gate`)

`questions=premise` writes no drafts: its questions go to the final
message as section 6 shows. With `questions=gate`, whether or not a
comment was written, and before the claims check of section 4, write one
draft per essential question, in the shape of comment-formats.md section
5 (the drafts) and the draft rules of `references/question-gate.md`,
which wins where the two differ. Its question sentence is the gate's
wording, and every fact in the draft comes from the gate's findings and
the audit's evidence files (section 0). A question the gate did not pass
gets no draft, whatever this session thinks of it: it stays under
"Questions not sent" with the test it failed. With no essential
question this section writes nothing, which is the usual case. With
`questionRoute=comment-tail`, an essential question goes into the
`**Questions:**` tail of the bug comment, or of the pass comment when no
defect cleared the bar, or, in a re-test, of the round comment
(comment-formats.md 5), in place of its draft,
with the same wording and facts rules; it is a draft only when no
comment (bug, pass, or a re-test's round comment) is written.

The first name in the greeting comes from the ticket or the PR, as
comment-formats.md 5 says whose; a link goes on the greeting line only
when it was read character for character from a tool result or the
user's message, never assembled from a site name and an id. Never send a
draft, even when a chat tool is connected and even when the user says
"send it": hand over the text, so the user can change the wording
before it goes out under their name.

After the final message, a question the user overrules (one under
"Questions not sent") counts as essential from then on. The session
the user asks writes its draft in this shape, in the user's wording
when they give one and otherwise as the question is listed, then runs
the writing check (2.4) and a claims check (section 4) on the draft.
When the user asks, any question, essential or not, becomes a draft in
this shape, and so does, as a short note, a finding phase 3 kept off the
comments as unreachable, flaky or not re-checked (an item with a
`reach: no screen`, `flaky:` or `not re-checked:` line).

## 3b. Ticket drafts or task suggestions for bugs on the base

A bug that was already on the base has no ticket of its own, so the run
ends with something the user can act on, by `baseBugs`: a ticket draft
to paste (`ticket`), or a task suggestion to start in a session of its
own (`task`). Read `references/bug-ticket.md` in full, and follow its
section 10: one for each settled sheet of a pre-existing finding
(`P<n>`) whose line in the audited list ends `(ticket draft)` or
`(task suggestion)`. A shared sheet is one with several symptoms. With
no such sheet this section writes nothing.

**A task suggestion** (`task`) is written as `bug-ticket.md` 10.1 says,
from the sheet as the evidence bullet below reads it, with the writing
check of 2.4 on its title and its sentences. It calls no `<bt>`, saves
no file, searches nothing, and offers no card: the orchestrator offers
the cards (`SKILL.md`, Publish). The rest of this section is for a
ticket draft.

- **The evidence** is the sheet and nothing else: What happens,
  Expected and Actual from its Symptom, Trigger and Scope, under the
  width rule of comment-formats.md 4.1; the Steps in plain words; the
  severity and its clause from Severity; the Why line from Basis; the
  cause from Mechanism, each `file:line` read again as Reading code
  says; and Where it was seen from the `Run on:` line, the base and the
  merge base of the Attribution, and the Proof method line's count
  (`reproduced twice` or `seen once in the run`). The claims check of
  section 4 does not read a draft, so read each sentence of its plain
  part against the sheet once more before the save.
- **Already known.** `<bt> known` on the project's own records for
  every draft, and the tracker only when it is connected
  (`references/hosts.md`), within `bug-ticket.md` 5's bounds: at most
  three searches and five tickets per draft, every call a read. A
  likely match becomes what `bug-ticket.md` 5's table says: a
  still-happens comment, or an earlier draft not pasted yet, saved
  again with what this run saw that it does not say.
- **The format** is what `<bt> format` prints. Never propose one, and
  never write the config.
- **The checks**: 2.4's writing check on the description, with no
  `--allow`, then `<bt> save` with `--seen run` and the sheet's
  severity, until it prints `SAVED:`. A draft the script refuses twice,
  or one whose evidence could not be read again, is not written: its
  line says `(no ticket draft: <why>)`, and the run goes on.
- **The proof**: the screenshots the sheet's blocks in `run-record.md`
  name, by absolute path, each with what it shows, in
  `proof-<ref>.txt` in the scratchpad, passed to the save as `--proof`
  (`bug-ticket.md` 7), so the ticket file lists them. The
  `/flawless:bug-video` line, naming this run's ticket, goes into the
  report.

`<bt>` is `node "<skill dir>/scripts/bug-ticket.mjs"`, run from the
checkout with `--home "<project home>"`. Nothing here asks the user
anything, reads a pasted ticket back, or files one. The drafts go to
the project's ticket file, never into the report or the message:
`<bt> save` writes it, and each save prints its `TO LOG:` line, the
last of which gives the message's Ticket file line (6.2). Your return's
`OUTPUT` names each saved file.

## 4. The report-claims check

One last blind pass over every text this phase hands over, after each
passed 2.4 and before the record is written. It runs whenever there is
a comment, a bugfix prompt, or a draft. With none of them, which happens only
with `delivery=paste-blocks` when no block applies and no draft was
written, the Audit line's `Report claims:` reads `nothing to check`.

A fresh subagent, a `claims-check` dispatch (`references/models.md`),
gets:

- the pass comment, the bug comment, the bugfix prompts (every group
  bugfix prompt, or the one file) when there are any, and the drafts when there are
  any;
- the defects' settled sheets;
- the questions as phase 3 decided them (the confirmed ones, or the
  essential ones with the gate's findings and the `questionRoute` value,
  which picks its `DRAFT` or `TAIL` forms);
- the recorded sha, at which it reads any code (Reading code, section
  0);
- the absolute paths of the audit's evidence files (section 0:
  `run-record.md`, the step logs, the audit's agents files), which it
  reads itself, in place of the evidence pasted in.

Its dispatch states SKILL.md's Subagent returns rules for a dispatch
with no brief file. It flags:

- any factual claim the texts make that the sheets or the evidence do
  not support, including a source credited to the ticket or the PR when
  neither says it;
- **the Why lines**: each defect's `**Why it's a bug:**` line held
  against its sheet's Basis. A quote that is not the record's own words,
  a record the Basis does not name, a standard or a rule the Basis does
  not state, a WCAG failure claimed where the Basis says another way
  still works, or the line of a variant reached another way with only
  one of its two halves, is a flag (`UNSUPPORTED:`). A plainer wording
  of the same basis is not, and neither is a variant that changes only
  the data, the text, the window size, or the condition written with
  its parent's basis alone;
- any question inside a comment or a bugfix prompt: none may be there, but
  for the `**Questions:**` tail of `questionRoute=comment-tail`;
- with `questions=gate`, any essential question with no draft (or, with
  `comment-tail` and a comment written, no tail line), or whose question
  sentence is not the gate's wording;
- **width**. The kinds of phrase: a damage word ("blank", "broken",
  "lost"), a frequency word ("always", "never"), a condition ("a group
  that is not expanded"), a number ("about half"), and a list that reads
  as complete ("on reload or sort", "on both the list and the detail
  page"). The check lists every such phrase in each defect's text (in
  the bug comment: the summary line, the headline, what happens, the
  Why line, and, with `symptom-cause`, the Cause; in the bugfix
  prompts: the defect's section) and puts beside each the
    sheet line that carries it. Width is the set of situations a sentence
  covers, and dropping a condition widens it. A phrase whose width differs from its sheet
  line is a flag, wider or narrower; a plainer synonym and less detail
  are not. Flag "about half" for "48 of 100 rows", "after a save" for "after
  any field loses focus", "the page goes blank" for "the list and its
  header empty". Do not flag "a little over half at normal text size", "after
  table actions, for example a sort", "the report area goes empty".

A Fix is a suggestion, not a claim about the defect: only the places or
cases it names are measured, against the sheet's Scope and Trigger (a
Fix that names a place outside the Scope is a WIDTH flag). Its direction
words ("on the server", "every place it happens", "correct data already
saved wrong") are never flagged.

Each check is its own dispatch, labelled `final-claims-<k>` (`<k>` 1 for
the first check, 2 for the second). The subagent writes its evidence
to `<run folder>/agents/final-claims-<k>.md`, the phrase
inventory with every sheet line included, and returns only its flags,
one line each, then the line `FILE: <that path>`:

- `UNSUPPORTED: "<the claim>" in <where>`
- `WIDTH: "<phrase>" in <section> | sheet: "<line>" | wider or narrower`
- `QUESTION: "<the question>" in <where>`
- `DRAFT: "<the essential question>" | no draft`, or
  `DRAFT: "<the essential question>" | not the gate's wording: "<the draft's question sentence>"`
  (with `questionRoute=comment-tail` and a comment written, `TAIL:` in
  place of `DRAFT:`, and `no tail line`, for the question's line in that
  comment's tail; with no comment written, the question is a draft and
  takes the `DRAFT:` forms)

or, when it flags nothing, the line `ALL SUPPORTED`, then the same
`FILE:` line. `<where>` names the text and its section, or a draft by its
question's first words. A first check whose re-dispatches fail too
(SKILL.md, Subagent returns) makes the Audit line read
`Report claims: not checked`; the texts then go out as 2.4 left them,
and the Verdict line is unchanged, since this check measures the
wording against the sheets, never what the run observed. The user
still sees it where they decide and where they copy: the Verdict line's
bullets end with `Report claims not checked: read each comment against
the record before you paste it.`, and the line that introduces each
comment in the report (a paste block's ticket line; with
`delivery=files`, one line above the text) ends with
`(claims not checked)`. Neither goes inside a comment. The final
message carries the Verdict bullet, so its To do adds no line for it. A second check that fails that way
makes the Audit line read `<n> corrected, second check not run`, and
Blocked names the phrases step 1 rewrote as not checked again.

**In a re-test round** the round report takes the place of the comments,
the round's evidence stands in for a new defect's sheet (section 7), and
the evidence files are the re-test folder's `run-record.md`. Each check
is labelled `retest-claims-<k>` and writes its evidence to
`<retest folder>/agents/retest-claims-<k>.md`, the phrase inventory
included, with `evidence: "<line>"` in place of `sheet: "<line>"`, and
returns its flags with the `FILE:` line, as above. It also flags a
Fixed line that claims a surface the evidence does not (section 7).

**Fixing the flags.** A flag on a comment, a bugfix prompt, or a round report
is fixed by re-running its writing section (1, 2, or 3; 7 in a round),
never by hand-editing its output, except for the one hand edit of step
2. The check runs at most twice, in this order:

1. One re-run of each section that carries a flag, with its flagged
   phrases and their sheet lines as input. Per phrase, the section is
   told: rewrite it to its sheet line's width, in plain words; or in
   the sheet line's own words when plainer ones would change that
   width; or drop the sentence that carries it when neither fits. Then
   the check runs a second and last time, on every text.
2. A phrase the second check flags gets the one hand edit ever made to a
   section's output. In a headline, a summary line, the only symptom
   sentence of a defect, a round report status line, or a field line of
      a group bugfix prompt, the phrase is replaced by its sheet line's words word
   for word, never deleted: deleting it there would drop a defect the
   Verdict still counts. Anywhere else, the sentence carrying it is
   deleted. A pass line deleted this way is named where 1.6 names
   dropped items; with `criteria-groups`, a section left with no line
   goes with it, a section left with only its `Not testable locally:`
   line loses its ✅, the flat `**Verified:**` list goes when its last
   passed line goes, and a pass block with nothing left goes whole.
   After any hand edit, 2.4's writing check runs again on the edited
   text, and on a round report section 7's question grep after it. No
   third check runs: the hand edit takes the sheet's own words, so
   nothing is left for a check to measure.
3. A flagged phrase never ships. The Audit line of the report
   (section 6) reads `Report claims: all supported` when the first check
   flagged nothing, or `<n> corrected` (`<n>` the flags fixed across
   both checks). After the count it names each phrase step 1 dropped or
   put in its sheet line's own words, and each phrase step 2 changed:
   `dropped "<phrase>" (sheet: "<line>")`,
   `narrowed "<phrase>" to "<line>"`; for an unsupported claim or a
   draft, `dropped "<phrase>" (evidence: "<line>")`, with the evidence
   line that took its place.

When step 1 or 2 changed a headline, set that defect's script's `title`
to `Defect <N>: ` and the new headline, the title line only, with no
new replay.

Three kinds of text follow the same order with a twist:

- **A Cause line** (`symptom-cause`). The Mechanism is in code
  words, and a comment carries none. When the sheet line behind a
  flagged phrase in a Cause line is the Mechanism, step 1's rewrite is
  the Mechanism turned into plain words with the same width, and step 2
  deletes the Cause line, since a wrong plain-words cause is worse
  than none.
- **An unsupported claim, or a question.** What the sheet or the
  evidence files do say takes the place of the sheet line. A question
  the check finds has no sheet line and is never replaced: the re-run
  takes it out, and step 2 deletes the question wherever it sits, never
  a line of the `**Questions:**` tail, which a `TAIL` flag fixes (below).
- **A draft** (`questions=gate`), fixed by you, since no writing section
  wrote it: rewrite it from the gate's findings and the audit's
  evidence, once, in step 1's pass. A `DRAFT` flag is fixed by writing
  the missing draft, or by setting its question sentence to the gate's
  wording word for word. A draft flag still standing after the second
  check gets the hand edit: the sentence carrying it is deleted, never
  the question sentence, which is set to the gate's wording word for
  word. A flag that falls inside the gate's wording is not edited, and
  the Audit line names it `kept in the gate's wording: "<phrase>"`.
  A tail line of `questionRoute=comment-tail` is fixed the same way, by
  you: a `TAIL` flag adds the missing line or sets its question sentence
  to the gate's wording word for word, and the hand edit of step 2
  never deletes the question sentence of a tail line. A
  flag on a draft never re-runs section 1 or 2.

## 5. The record, the bugfix prompt files, the ledger, the by-design list

All under `<project home>`, never inside the repo, written after the
claims check has run and its re-runs, rewrites, and any hand edit are
done, with the Write tool (the ledger and the by-design list by an
append).

### 5.1 The record: `report-<sha>.md`

`<ticket folder>/reports/report-<sha>.md`, one per run, `<sha>` the short sha of
the report's `Run on:` line. It never replaces an earlier record.
When `report-<sha>.md` already exists in the ticket folder's `reports/`,
or a bugfix prompt of the set `bugfix-prompt-<sha>` (or an older
version's `bugfix-prompts-<sha>.md`) in its `bugfix-prompts/`
(an earlier full run or a re-test round on the same sha), the
record is `report-<sha>-2.md`, or the first of `-3`, `-4`, and so on
for which no such name exists, and the bugfix prompts take the same suffix
(`bugfix-prompt-<sha>-2-g1.md`, `bugfix-prompt-<sha>-2.md`). A re-test's round record follows the same rule
(7.4). Check with
`find "<ticket folder>/reports" "<ticket folder>/bugfix-prompts" -maxdepth 1 \( -name 'report-<sha>*.md' -o -name 'bugfix-prompt-<sha>*.md' -o -name 'bugfix-prompts-<sha>*.md' \) 2>/dev/null`
(never a bare glob) before section 3 names the bugfix prompts. Every path the
report and the final message name uses the suffixed name. It is the file the user opens for anything the
message leaves out, and the local record of what was handed over, kept
for a re-test and for `/flawless:bugfix-prompt`.
Its text, in this order:

1. One line, `Run folder: <run folder, absolute>`, so a re-test finds
   this run's evidence even after a subset re-run moved the `Run on:`
   sha.
2. A blank line, then the report of section 6.1, from its
   `**Verdict:**` line on, every section in its order, the comments and
   the question drafts included. The ticket drafts of 3b are not in it:
   the ticket file holds them, and the report names each by its QA ref
   on its finding's line. Task suggestions stay in the report whole.
   The report has no start marker: that is the message's. Compose the
   report first: the final message (6.2) is drawn from it.
3. An appendix `## Audited verdict list`: the audited list as phase 3
   wrote it, from `Run on:` through the Audit line, every item with its
      sub-lines (the run's expected and got lines, the flip lines, the
   flaky, reach, and reviewer lines, every ⬜ reason), minus its question
   sections, "For you to rule on", and "Other rulings" (the record
      carries each once, in the report or under `## Kept out of the
   report`), then its Verdict block word for word as section 6 writes
   it. A re-test re-runs touched items with their full wording from
   here.
4. An appendix `## Settled sheets`, when `delivery=paste-blocks` or
   `bugfixPrompt=on-request`; the record is then the only place a re-test
   or `/flawless:bugfix-prompt` finds the Steps and the Mechanism. It holds
   every
   sheet `step-3-sheets.md` holds, in full and in its order: the
   defects' (`D<n>`) first, then the pre-existing and `reach: no
   screen` ones (`P<n>`), every line included (Symptom, Trigger, Scope,
   Basis, Steps, Severity, Mechanism, Attribution, and any other line the
   sheet carries). Each sheet goes under a heading with the items it
   came from by item id, and a `D` sheet with its number in the bug
   comment too: `### D2 (defect 1, item 7)`,
   `### D3 (defect 2, items 4 and 9)`, `### P1 (item 12)`. A Mechanism
   the report step read otherwise (2.1 item 3) carries `(contested)` at
   the end of its line. Omitted when there is no sheet.
5. An appendix `## Kept out of the report`, omitted when empty:
   the audited list's "Other rulings", word for word; every pre-existing
   finding below Serious, one line each as the audited list has it; and
   every audit-born sighting left `recorded only`, one line each. The
   report names each group in one line and points here, so nothing is
   dropped, only moved.
6. An appendix `## Page helpers`: the keeper's `PAGE HELPERS:` lines as
   it returned them, its `Page helpers:` line last, or the one line
   saying why the helpers were not kept. Never in a comment, a draft,
   a bugfix prompt, the report's sections, or the final message.
7. Only when your dispatch's `PAGE:` field is not `none`: the appendix
   `## What-matters page` (5.6). A run with no page writes no such
   appendix.

In a full run the step 4 lead writes this text to
`<run folder>/step-4-body.md`, never to `report-<sha>.md`: Claude Code
keeps names that start with `report` for the main session.
The orchestrator copies the body into place
(`cp <run folder>/step-4-body.md <ticket folder>/reports/report-<sha>.md`,
SKILL.md, Leads). A re-test session writes its round's record itself
(section 7).

### 5.2 The bugfix prompts: the set `bugfix-prompt-<sha>`

With `bugfixPrompt=per-run` and at least one defect that cleared the bar,
the set of comment-formats.md 6.2, the same `<sha>` and suffix as the
record's (5.1), in this order:

1. **The move.** An earlier `repros/groups.json` goes into the superseded
   folder 3.2 made, or a new one, never deleted. 5.1's suffix makes
   every other name of the set a new one.
2. **`<ticket folder>/repros/groups.json`**, written with the Write tool:
   `{ "sha": "<sha with its suffix>", "set": "bugfix-prompt-<sha with its suffix>", "groups": [ { "group": 1, "defects": [1, 3] }, { "group": 2, "defects": [2], "noReplay": [2] } ] }`,
   `set` the set's name, one entry per group in group
   order, `noReplay` only when 3.2 item 4 left a defect of the group out
   of its group's replay.
3. **The group bugfix prompts**, `<ticket folder>/bugfix-prompts/bugfix-prompt-<sha>-g<N>.md`
   (`local`), or **the one file**, `<ticket folder>/bugfix-prompts/bugfix-prompt-<sha>.md`
   (`handed-over`), after
   `mkdir -p "<ticket folder>/bugfix-prompts"`: the texts section 3
   wrote, unfenced, exactly as they passed 2.4 and section 4. The copy
   step ran before they were drafted (3.2), so they already say whether
   the replay command exists.

The lead writes them itself, since no name is a refused one. With
`bugfixPrompt=on-request`, or no defect, there are no files and no replay
scripts.

### 5.3 The ledger: `<project home>/ledger.tsv`

One line per numbered defect of the bug comment (a shared sheet is one
defect and one line), appended to `<project home>/ledger.tsv`. When the
file does not exist, its first line is the header, literally
`date<TAB>ticket<TAB>sha<TAB>defect<TAB>severity<TAB>source rung<TAB>outcome`.
Every line after it has those seven fields, tab-separated: the date as
`YYYY-MM-DD` (`date +%F`), `<TICKET>`, the short sha of the `Run on:`
line, the defect number (1 for a single, unnumbered defect), its
severity (`Blocker`, `Serious`, or `Minor`), its source rung (the
source of its sheet's Basis as a bare word, `standard` and `rule` with
no parentheses and no quote, for a variant the weaker of its two halves; for a shared sheet the strongest of its items' in config.md's
rung order; with no Basis, the Source label of the item it came from,
or for a defect found outside the
checklist, the `source:` sub-line on its X line; a `commit or doc`
label is written `commit` when the source is a commit message and `doc`
when it is a spec or goal document), and the outcome, here
`filed`. Append with `printf` and a `\t` between the fields, `>>` the
file. Skip an append only when this run made it already: a resumed lead
checks the logs of the earlier leads' agents files and its own
(lead-brief.md), never the ledger,
since another run on the same sha numbers its defects from 1 too. A
re-test round appends each defect's next line, its
outcome the round's verdict (`references/retest.md`). No defect, no
line. A sheet the what-matters page held back (5.6) gets its line too,
numbered after the filed defects, with the outcome `held back`. The ledger stays on this machine: it is never sent, never a file
card, and enters no comment.

### 5.4 The by-design list: `<project home>/by-design.md`

A full run never writes it. A re-test round adds one entry per defect it
closes as by design (`references/retest.md` says which), and the premise
check and the question gate read the list on later runs
(`references/premise-check.md`, `references/question-gate.md`), so a
behavior the product owner or the author ruled intended is not raised
again. When the file does not exist, its first line is the header
`# Behaviors the product owner ruled by design (read by later QA runs of this project)`.
Each entry is one line, unless that
ticket and defect already have one:

`- <TICKET> defect <N> (<YYYY-MM-DD>): <the behavior a tester sees, one plain sentence, surface named>. Reason: "<the reason, verbatim, with its source>". Source rung: <rung>. Decided by: <the author / not yet accepted / QA user, posted <date> / QA user, not taken back by <date>>.`

The entry describes the behavior on the screen, never the ticket's
wording. `Decided by:` says whose ruling closed it (`retest.md` says
which): an entry that reads `not yet accepted` is a developer's
proposal the QA user has not kept yet, and the premise check and the
question gate read it as context, never as an answer. An entry written
before this field existed has none and counts as accepted, as it was
when it was written. Like the ledger, it stays on this machine and enters no
comment.

### 5.5 The file cards

Only with `fixChain=handed-over` and its one bugfix prompt file
written: the orchestrator hands that file over as `hand-over.md` says,
its card before the message and its copy line after it. Without the
card tool, the message's To do line names its path. The comments get no card: the message prints
them as folded paste blocks (`comment-formats.md` 10.2). The record
gets no card: the message's Record line names it. The group bugfix prompts of `local` get no card
and are not printed: the message's To do gives group 1's launch line,
and each prompt is a file.

The ledger and the by-design list never get a card. A lead never sends
one (`references/lead-brief.md`).

### 5.6 With a what-matters page

Only when your dispatch's `PAGE:` field is not `none`
(`references/lead-brief.md`); `references/what-matters.md` 6.5 to 6.9
holds the rules, and this section says where each lands in a full run.
A re-test's round follows `what-matters.md` 6.10, where
`references/retest.md` says.

- **Held-back sheets.** A `D` sheet whose `Page:` line ends `hold` is
  written as its bug comment entry would read (comment-formats.md 4.3
  or 4.4, by `bugBody`), under `### Held back by the page` in the
  record's appendix, headed `H1`, `H2`, and so on in sheet order, each
  followed by `Line: "<the page line>" (<its source>)`. These entries
  pass 2.4's writing check and section 4's claims check with the
  comment. They are in no comment, no bugfix prompt, no replay script,
  no `Found <N> issues` count, and no verdict clause. In the
  `## Settled sheets` appendix such a sheet's heading reads
  `### D<n> (held back H<k>, item <m>)`, so nothing reads it as a
  numbered defect.
- **Marked sheets** (`mark`) and sheets that read `disagrees` are
  numbered defects like any other.
- **The appendix `## What-matters page`** is the block of
  `what-matters.md` 6.7, its `**Page tally:**` line word for word. Fill
  it from what the run left: `<run folder>/page-items.md` and the
  audited list (the cases the page added, each one's verdict, and the
  defects whose sheets came from those items); the sheets' Severity
  lines that end `(page: ...)` (the ranks); the audit's
  `intended by the page:` notes (the intended calls); the `Page:` lines
  (held back, marked low); `put back 0` in a first write; the
  proposals this message makes; and `<run folder>/page-rules.md` with
  the sheets whose Basis is a rule (the `**Rules:**` line and the
  tally's last count). The `WARN:` lines of the match output
  go under the block.
- **The report** gets five lines right after
  `**For you to rule on:**`, each omitted when empty:
  `**Held back by the page:** <n> Minor, in the record under "Held back by the page", each with the page line that held it. Say put back <n> to file one.`;
  `**Low priority here, by the page:** defects <list>, each with its page line in a few words.`;
  and `**Page disagrees:**`, one line per sheet that reads `disagrees`:
  the defect by its number, the line, and what grounds the defect.
  Then `**Resting on a product rule alone:**`, one line per defect
  whose Basis is a rule: its number, the rule, who stated it and when,
  so the user can look twice before posting; and
  `**A rule did not hold up:**`, one line per rule the change could
  reach that is due, was set aside, or is broken on the base, with
  which and why, and the finding it left as a question when there is
  one.
- **Proposals.** When one of the first two reasons of
  `what-matters.md` 6.8 holds, the report ends, after everything else,
  with `**For the what-matters page** (paste one to add it):` and at
  most three commands, each in its own code block:
  `/flawless:onboarding note <the line in plain words, and what it rests on>`.
  Otherwise the report says nothing about changing the page.
- **The final message** takes from these only what the user acts on
  (6.2): the `Resting on a product rule alone` and `Page disagrees`
  defects as To do lines, and on its Record line the count of Minors
  held back, with `say put back <n> to file one`, and the count of
  proposals.

**The fix session's card**, only when a set was written: with the `dev`
audience and `fixChain=local`, the orchestrator offers group 1's card
after the file cards (comment-formats.md 6.6, SKILL.md, Publish), a
suggestion the developer starts with a click; in a `qa` run, or with
`handed-over`, no card. A lead never offers one.

**What a re-test reads.** With `retestRecord=local-report`: the newest
`reports/report-<sha>.md` (its `Run on:` line for the anchor, the bug comment
for the numbering and the headlines, the appendix for the items'
sub-lines) and its bugfix prompts for the Steps (each defect's section in
the set's files, comment-formats.md 6.2, Reading a set), or
the `## Settled sheets` appendix when there is no bugfix prompt. With
`retestRecord=tracker-thread`: the QA comments the user posted on the
ticket stay the anchor, and the record is the locator (its `Run folder:`
line, the audited sub-lines, the settled sheets).

## 6. The report and the final message

**Before them**, once the claims check is done and the bugfix prompts and the
ledger lines are written (section 5), prune the run
folder's traces with `sh "<skill dir>/scripts/prune-traces.sh"` (usage
in its header; `--dry-run`, before the folder, first when unsure). Keep
the zips of these blocks: every block of an item the audited list marks
❌ or ⬜ or lists under "Pre-existing, not this branch"; the run block
each line under "Found outside the checklist" names; and every audit
block (`## audit <n>. <first words>`, `## audit <n> why`,
`## audit <n> pass`, the sweep's `## audit S<i>. <first words>`, a
`Second run:` line's `-again` zip included). Take the names from the
Trace lines of those blocks in `run-record.md`, never from a directory
listing. A block can name a zip that was never written (a trace that
died with its browser); the script reports such a name and skips it. Delete the rest:
`sh "<skill dir>/scripts/prune-traces.sh" <run folder> <name>...`, or
`--all` when no block is of those kinds. Either way the script also
deletes the browsers' working copy in `.playwright-cli/traces/`, which
no written zip needs, so run it only after no browser of the run will
trace again (closing a browser leaves that folder in place). The
scripts, the run record, and the screenshots stay, and the line the
script prints is a progress note, never part of a text.

Then close the run's and the audit's browsers by name, `<pw>` being the
run's wrapper `<run folder>/pw`: `<pw> -s=<browser> close` for each
browser `<pw> list` shows under this ticket, the run's
`qa-<TICKET>-<name>` and `qa-<TICKET>-g<k>-<name>` and the audit's
`qa-<TICKET>-audit-<name>` and `qa-<TICKET>-audit-g<k>-<name>`, and the
audit's `why<n>`, `cond<n>`, and `s<k>` browsers named the same way
(`references/local-qa.md`), never a re-test's
`qa-<TICKET>-retest-<name>`. Loop over the names written out
(`for b in qa-PROJ-123-owner qa-PROJ-123-audit-owner; do ...; done`),
never over a variable, since the Bash tool's shell may be zsh, which
does not split one into words; never `close-all`. The stack stays up:
the run stops nothing, and an app it started is named with its stop
command on the On your behalf line (`references/stack.md`).

**Who ends the run.** In a full run the lead's part ends here: it writes
the record's text to `step-4-body.md` (5.1, with the report of 6.1)
and the final message of 6.2 to `<run folder>/step-4-final.md`;
appends its stage lines (`writing`, `claims-check`;
`references/lead-brief.md`, The stage ledger); and returns as
`references/lead-brief.md` says. Its `OUTPUT` names both files, the
record's path in the ticket folder's `reports/` (with its suffix, 5.1),
the set's bugfix prompt files when any were written, and each ticket
draft's file (3b; a task suggestion has none). The message opens with
the start marker, then the `**Verdict:**` line, and carries a
`**Record:**` line; the body carries the `**Run on:**` and `## Audited verdict list` lines and
no start marker. The orchestrator checks each of these mechanically
(SKILL.md, Leads, The check). It then copies the body into place,
sends the card of 5.5 when there is one, prints the return's `NOTES`
lines, flips STEP 4 with
`bash "<skill dir>/scripts/state.sh" "<state file>" done 4` as the
last tool call of the run, and prints the message word for word with
nothing after it but 5.5's copy line (SKILL.md, Leads, Publish). A re-test ends the same way on its
own state lines (section 7). No `STEP 4 DONE → NEXT` line and no other
progress note follows the flip: a note after the flip ends the run with
no deliverable, and `stop-check` passes that stop.

### 6.1 The report

The run's whole account, which the record holds (5.1 item 2) and no
chat message prints. One text, in this shape, every section in this
order; a section marked "omitted when empty" is left out, never
written as "none". The verdict comes first, then the run line and what
the user must decide; everything below them is detail to look up:

````markdown
**Verdict:** <the verdict option's words>, <the counting clause (below)>.
- <the bullets of phase 3's step 7 that apply, each one line>

**Run on:** `<branch>` at HEAD `<short sha>`<, plus uncommitted edits in <files>, when your dispatch's `WORKING TREE:` reads `dirty` (section 3.3, The dirty files)><, edits left out: <the paths `compare` gives>><, PR head `<sha>` when the digest shows a different one>, <TICKET>< (child of <parent>)>, or no ticket found<, PR #<number> already merged, only when the PR's state is merged><, shared database kept read-only: the config does not set `data.sharedDatabase`, when the dispatch's write mode says so>

**On your behalf:** <one line, from your dispatch's `MIGRATIONS:` line, the run record's Data lines and the leads' NOTES: the migrations applied to <the database> and when< (<name> breaks other branches on a shared database until this one merges: tell the team)>; the columns and tables put back for a database newer than the branch (the `put back` part of that line); the app the run started, with its stop command (the `app started` part); the settings and roles changed and put back; the contacts made up for the users signed in as; the outside requests stood in for, with what that did not prove; any choice the run made by default where it could have asked. The line omitted when the run did none of these.>

**For you to rule on:**

- <The audited list's "For you to rule on", word for word: at most three. Then, only when "Other rulings" is not empty, one line: "<n> more rulings are under Kept out of the report.". Omitted when empty.>

<The comments, by delivery (below).>

<The questions, by questions (below).>

**Pre-existing, not this branch:**

- <By preexisting (below): only the lines phase 3 rated `(Blocker)` or
  `(Serious)`, each ending with its ticket draft's or task suggestion's
  mark. Then, when
  there are others, one line: "<n> minor pre-existing findings are
  under Kept out of the report.". Omitted when empty.>

<The ticket file line and the task suggestions of section 3b (below).
Omitted when there are none.>

**Mismatch and watch out:**

- Mismatch: <promised in the ticket or the PR and absent from the diff, or built differently from what they say>.
- Watch out: <breaking or security>.
- Changed: <a behavior change for existing users the run confirmed, or an observed limitation, that is no defect: 1.2a moves it here from the pass comment>.
<Mismatch and Watch out only when phase 1 wrote one, Changed only when 1.2a moved one; the section omitted when there is none.>

**Blocked:**

- <Phase 3's Blocked section, line for line; then each line of blocked.md it does not already carry; then this phase's own: the items 1.6 names here (delivery=files), a doubt about what a screen shows (2.1 item 3), a defect whose evidence could not be re-verified for the bugfix prompts (3.5), a copy step that failed (3.2), a pass line or a draft sentence a hand edit deleted (section 4), a code read that returned BRANCH CHANGED; a tracker or a code host of a kind other than `none` not connected, with the step that connects it (references/hosts.md, Is it connected?); and, with criteria-groups, that the pass comment used the flat form and why. Each with the user's exact next steps. Omitted when empty.>

**Audit:** <the Audit line, exactly as phase 3 wrote it>. Report claims: <all supported / <n> corrected / <n> corrected, second check not run / not checked / nothing to check><; each phrase section 4 dropped, narrowed, or kept: dropped "<phrase>" (sheet: "<line>"), narrowed "<phrase>" to "<line>", dropped "<phrase>" (evidence: "<line>"), kept in the gate's wording: "<phrase>". This part, its ";" included, omitted when there is none>.

**Digest provenance:** <the counts after **Provenance:** in the digest's header, verbatim>

**Test plan:** <where it sits, from the digest's `Test plan:` line>: <n> cases, <t> tested<; not tested: case <k> (<why, in a few words>), one per case>. <Omitted when the digest has no `Test plan:` line.>

**Scope:** <n> checklist items were tested<, plus <k> findings outside the checklist>. Nothing outside them was, so a clean result is not proof the change has no defect.

**Bugfix prompts:** <by bugfixPrompt (below). Omitted when no defect cleared the bar.>

**Record:** `<ticket folder>/reports/report-<sha>.md`<, with its suffix>
````

**The comments** in the report, by `delivery` (comment-formats.md
section 7); the final message prints them as folded blocks instead
(6.2):

- `files`: one text, unfenced, exactly as it passed 2.4 and section 4:
  the pass comment, then, when a defect cleared the bar, the bug comment
  under it, its framing line and anchor line included. With
  `criteria-groups` and nothing passed, the one line of 1.2 stands in
  the pass comment's place.
- `paste-blocks`: the pass block when there is a pass comment: one short
  line naming the ticket, then the pass comment in its own fenced
  `markdown` block, then the one line of 1.6 when anything was dropped.
  Then the bug block when a defect cleared the bar: one short line
  naming the ticket, then the bug comment in its own fenced `markdown`
  block. When neither applies (nothing passed and no defect cleared the
  bar: every item ⬜, or ❌ only as a question or a pre-existing
  finding), one line in place of both says that no comment applies
    and, when every item is ⬜, that nothing could be run. That line never
  stands beside a block. Nothing else goes between or around the blocks:
  no line explains the formatting, restates a block in prose, or offers
  to post it.
- Under `none, most of the change could not be tested` only, the
  message's own line before the pass comment ends with how much it
  covers: `It covers <t> of <N> items, and <u> of the <S> stated items were not tested: most of the change was not tested.` (the part after the first comma left out with no stated item),
  `<t>` the ✅ items the comment's lines rest on (the audited list's ✅,
  less any that 1.2a keeps out of the comment or section 4's hand edit
  deletes) and `<N>` all its numbered
  items, `<u>` the untested stated items and `<S>` all the stated items, each
  counted as phase 3's step 7 counts them. With `paste-blocks`
  that line is the pass block's ticket line; with `files` it is one
  line above the text. A `(claims not checked)` of section 4 still ends
  the line, after it. The comment's own text does not change.

**The questions**, by `questions`.

- `premise`:

  ```markdown
  **For you to confirm:**

  - <The question in the premise check's wording, one plain line: what was seen, and what the answer decides; `not checked` at its end when the check gave no verdict. Omitted when empty.>

  **Questions dropped:**

  - <The question, one plain line: the fact that does not hold; for one held back as a repeat, "repeats defect <N>" with the bug comment's number for that sheet; for one held back as low stakes, "low stakes: <the check's clause>". In no comment and no bugfix prompt; the user can overrule any of them. Omitted when empty.>
  ```

- `gate`:

  ````markdown
  **Essential questions:**

  - <The question in the gate's wording, one plain line.> Essential because <the answer that would make it a Blocker or a Serious defect>.

    <One line saying who the draft is for, then the draft of section 3a in its own fenced text block; with `questionRoute=comment-tail` and a comment written, instead one line saying the question rides in that comment's Questions tail. The section omitted when empty, which is the usual case.>

  **Questions not sent:**

  - <The question, one plain line>: <the gate test it failed, in a clause; one that failed as a repeat of a defect names it by its number in the bug comment, "repeats defect <N>", never by its sheet's D<n>>. <In no comment and no draft; the user can overrule any of them (3a). Omitted when empty.>
  ````

**Pre-existing, not this branch**, by `preexisting`. Only the Blocker
and Serious ones go into the report's section; the rest are one count
line here and full lines in the appendix (5.1, item 5):

- `note`: one line per finding, with the evidence it predates the
  branch.
- `rerun`: one line per finding as phase 3 re-ran and attributed it,
  with its evidence.

With either value, the line of a finding that has a ticket draft (3b)
ends `(ticket draft, QA ref <ref>)`; one whose draft became a comment
ends `(still happens: <ticket id>, QA ref <ref>)`; one that updated an
earlier draft ends `(earlier draft updated, QA ref <ref>: <what was
added>)`; one whose draft could not be written ends
`(no ticket draft: <why>)`. Right under the
section, as `references/bug-ticket.md` 10 says: one line naming the
ticket file, which holds each draft in full with its proof, then a line
per possible match that did not stop a draft, the
`/flawless:bug-video` line of each draft, and the one line naming
`/flawless:bug-ticket`. The drafts are never printed here: no card and
no task is offered for one, and nothing here files a ticket.

With `baseBugs=task`, such a line ends `(task suggestion)` instead, and
right under the section come the task suggestions, as
`references/bug-ticket.md` 10.1 says: the line that introduces them,
each one's title in bold and its sentences as plain lines, then its
prompt in a fenced block, and the one line naming
`/flawless:bug-ticket`. The orchestrator offers each as a card
(`SKILL.md`, Publish); nothing here starts one. The final message has
one To do line for them (6.2).

**The Bugfix prompts line**, by `bugfixPrompt`, only when a defect cleared the
bar:

- `per-run`, with `fixChain=local`: ``**Bugfix prompts:** <M> groups, one bugfix prompt each, in `<ticket folder>/bugfix-prompts/` (`bugfix-prompt-<sha>-g1.md` to `-g<M>.md`)<; <k> of <n> defects have a replay, defects <list> have none, their Replay lines say why>. Fix them one group at a time, each in a new session from the checkout, starting with group 1: `claude -n <TICKET>-fix-1 "Read <ticket folder>/bugfix-prompts/bugfix-prompt-<sha>-g1.md and follow it."` ``
  The clause on replays is left out when every defect has one. The
  group bugfix prompts are not printed, here or in the message: each is
  a file. With `handed-over` the line is:
  ``**Bugfix prompt:** one file for the developer, every group in it, `<ticket folder>/bugfix-prompts/bugfix-prompt-<sha>.md`. It carries the written steps only, with no path on this machine; the replays stay in the ticket folder's `repros/`, and your re-test runs them first.``
  Where the session can send a file card, that file also has one (5.5).
- `on-request`: ``**Bugfix prompts:** none written in this run. Run /flawless:bugfix-prompt to build them from the record, `<ticket folder>/reports/report-<sha>.md`, which carries the settled sheets.``

**The Verdict block.** Its words are the `verdict` option's, picked by
the one ordered table of comment-formats.md 2.2 as phase 3's step 7
read it: `review-gate` gives **Ready for review**,
**Ready for review with notes**, or **Fix before review**; `greenlight`
gives **Greenlight**, **Greenlight with notes**, or **Return to
author**. Either gives `none, nothing could be tested` when nothing
could be tested (phase 3, step 7): never a Ready or a Greenlight then,
and the clause names the blocker ("the stack stayed down"). Either
gives `none, most of the change could not be tested` when phase 3's
step 7 says most of it could not be: never a Ready or a Greenlight
then either, and its bullets give the counts and each cause. On a merged
PR, step 0 already set `verdict=greenlight` for the run, and the run
line ends with `, PR #<number> already merged` so the reader sees why. A closed PR that was never merged keeps the
review-gate words.

- Phase 3 wrote the Verdict block: copy its line and its bullets word
  for word. When this phase added a ruling (2.1 item 3), the rulings
  bullet counts it. Never move a ruling's detail into the
  Verdict line: it belongs under "For you to rule on" or in the record.
- Every verdict this phase writes, in the final message, the report,
  and the record's appendix, uses the same words, clause, and bullets.
- Questions, pre-existing findings, and rulings never flip the verdict.

### 6.2 The final message

The short text the chat shows, in the shape of `comment-formats.md`
section 10, read in full with this section. Everything in it comes from
the report of 6.1 and the files this phase wrote; nothing in it is new.

- **The verdict**: the report's `**Verdict:**` line and its bullets,
  word for word.
- **To do** (10.3), from the report, each kind only when it applies:
  a ruling under "For you to rule on" whose other reading changes the
  verdict words, a defect, or a severity (item 1); the files a code
  read found changed, that were edited after the audit, or that
  `compare` gives as left-out `code:`, but not a schema dump the run's
  own `migrate` wrote (item 2); the
  `It covers <t> of <N> items` line of a run under `none, most of the
  change could not be tested` (item 4); each `Resting on a product rule
  alone` and `Page disagrees` defect (item 5); with
  `questions=gate` and `questionRoute=drafts`, the essential questions,
  their drafts under "Essential questions" in the report (item 7); the
  Bugfix prompts line's launch command (`local`) or file (`handed-over`)
  (item 8); from the On your behalf line, a migration that breaks other
  branches on a shared database (item 10) and the app the run started
  with its stop command (item 11); under a `none` verdict, the Blocked
  pointer (item 12); with `baseBugs=task`, the task line (item 13);
  each `ready page: <status> for <user>: account` line of `BLOCKED SO
  FAR` (item 14); and its `Base: ... Also merged into this branch: ...`
  line (item 15).
  The Verdict bullet already says when the report claims were not
  checked, so item 3 adds no line here.
- **The comments** (10.2): each in its folded block, byte for byte as
  it passed 2.4 and section 4: with `delivery=files`, one block,
  `fold="Comment for <TICKET>"`, the pass comment and the bug comment
  under it; with `delivery=paste-blocks`, the pass block,
  `fold="Pass comment for <TICKET>"`, then, when a defect cleared the
  bar, the bug block, `fold="Bug comment for <TICKET>"`. When no
  comment applies, the report's one line in their place.
- **Ticket file** (10.4): from the last `TO LOG:` line a save of 3b
  printed, with how many drafts and comments this run added and how
  many it updated, `for bugs already on the base`.
- **Record**: the record's path with its suffix (5.1), and with a page
  the clause of 10.5.
- **For you to rule on** (10.6): the audited list's "For you to rule
  on" first, each line turned into its bold question and its answers
  line, then, with `questions=premise`, the "For you to confirm"
  questions the same way; at most three in all, then the line counting
  the rest (the "Other rulings" and the questions past three), which
  the report holds word for word. Each question names the thing on the
  screen in the product's words; the item ids may follow it in
  brackets.

Run the message's writing check of `comment-formats.md` 10.1 on
`step-4-final.md`. Never offer to post anything, and do not summarise
the message after it.

## 7. The round report (re-test)

A re-test (`references/retest.md`) writes the round report where a full
run puts its comments (section 6, The comments): in the round's report,
which its record holds, and in the re-test's short final message, as
a folded block, `fold="Round comment for <TICKET>"`
(`comment-formats.md` 10.2). The round's report follows the round's own
order, which `references/retest.md` section 5 fixes: the `Round
verdict:` line, the round's header lines, the round report, the round's
verdict-list sections, then the questions through the Bugfix prompts
line. A round's report has no "For you to rule on" section (what it
cannot settle goes under Blocked, and its calls for the user close the
final message), no Digest provenance
line, and no Scope line: a round has no digest, and its `Re-test of:`
line names the delta it covered. The round's verdict words and clause
are `references/retest.md`'s, in the `verdict` option's words. In a
round, a new defect has no settled sheet: its block in the re-test's
run record and its attribution return stand in for one, for its bugfix prompt
section, its replay script, and the claims check.

Write it as section 2 writes, by reference: 2.3's round subset of the
writing rules, then 2.4's writing check on `round-draft.md` in the
session scratchpad with
`--allow emoji-in-heading,horizontal-rule-break,bold-label-colon-stack`, which covers the
new-defect headings, the `---` separators, and the new defects' Why
and Cause labels; then the question grep
(7.3); then section 4's check in its round form. An
`emoji-leading-bullet` hit means a status line got a severity dot it
must not have: remove the dot.

The shape follows `delivery` (7.1 or 7.2), the quoted notes follow
`voice`, and a new defect's body follows `bugBody` (comment-formats.md
4.3 or 4.4).

### 7.1 `delivery=files`: the record shape

````markdown
Re-test report on `<short sha of the head you tested>` (anchored on `<anchor sha>`):

Still happens ❌ (<n>/<open>)

* 1\. <headline as filed>. <One short sentence: what still happens.>

Not addressed (<n>/<open>)

* 4\. <headline as filed>. Not changed, and no note about it. <With a chain status in place of a note: Not changed: the fix chain left it <not reproduced / blocked / waiting for your decision / open>.>

By design 💬 (<n>/<open>)

* 5\. <headline as filed>. You said: "<the reason, short>". <One short sentence: what the re-check found, neutral.>

Moved to another ticket 👉 (<n>/<open>)

* 6\. <headline as filed>: PROJ-124.

Fixed ✅ (<n>/<open>)

* 2\. <what is now true, same nouns and surfaces as the headline>: <what changed so it holds, in plain words>.
* 3\. <same shape; when the fix took another route than the one suggested, the clause says what was done instead>.

New in this round:

---

### 🟠 7. <Headline naming the defect> (new since the fix)

<What happens, one or two short sentences, the phrase that matters in bold; then the Why it's a bug line (comment-formats.md 4.5); the Cause line too with bugBody=symptom-cause.>

---

### 🟡 8. <Headline> (missed in the first pass)

<same shape>

---

Changed ♻️

* <Old behavior> now <new behavior>, per your note.

Untestable

* 9\. <headline as filed>. <The reason, in one plain clause, and what would make it testable.>
````

- The first line carries the two shas and nothing else. The first is the
  next round's anchor, so the line is never omitted; the second is the
  run or round this one was anchored on.
- Sections in this order, each omitted when empty: Still happens, Not
  addressed, By design, Moved to another ticket, Fixed, New in this
    round, Changed, Untestable. The Untestable section is for rounds where
  some filed defects got a verdict and others could not be re-tested.

### 7.2 `delivery=paste-blocks`: the thread shape

The round report is pasted into the tracker thread, so it carries the
head sha only (the thread holds the anchor), never says that something
was not tested, and never asks anything, except the greenlight line
(below) and, with `questionRoute=comment-tail`, a `**Questions:**` tail
after its last section and before the greenlight line, one plain line
per essential question (comment-formats.md 5):

````markdown
Re-test report on `<short sha of the head you tested>`:

Still happens ❌ (<n>/<open>)

* 1\. <headline as filed>. <One short sentence: what still happens.>
* 4\. <headline as filed>. Not changed, and no note about it. <Only with `fixChain=local`, with a chain status in place of a note: Not changed: the fix chain left it <not reproduced / blocked / waiting for your decision / open>.>

By design 💬 (<n>/<open>)

* 5\. <headline as filed>. Dev: "<their reason, short>". <One short sentence: what the re-check found, neutral.>

Moved to another ticket 👉 (<n>/<open>)

* 6\. <headline as filed>: PROJ-124.

Fixed ✅ (<n>/<open>)

* 2\. <what is now true, same nouns and surfaces as the headline>: <what changed so it holds, in plain words>.
* 3\. <same shape; when the fix took another route than the one suggested, the clause says what was done instead>.

New in this round:

---

### 🟠 7. <Headline naming the defect> (new since the fix)

<What happens, one or two short sentences, the phrase that matters in bold.>

**Why it's a bug:** <what should happen, and what says so: the round's grounding for it, comment-formats.md 4.5.>

**Cause:** <one plain sentence, no code words; with bugBody=symptom-cause.>

---

### 🟡 8. <Headline> (missed in the first pass)

<same shape>

---

Changed ♻️

* <Old behavior> now <new behavior>, per the dev's note.

<Only with `voice=tester` and a round verdict of Greenlight with notes while a filed defect sits under Still happens: one closing line in the tester's voice, `I'm greenlighting this with <the numbers> still happening, since I judged <it / them> okay to ship. If you think <it / they> should be fixed first, let me know.`>
````

- The first line carries the head sha and nothing else; it is the next
  round's anchor, so it is never omitted.
- Sections in this order, each omitted when empty: Still happens, By
  design, Moved to another ticket, Fixed, New in this round, Changed. An
  UNADDRESSED defect sits under Still happens with "Not changed, and no
  note about it."
- A filed defect left ⬜ gets no line. Name each ⬜ in one line outside
  the fenced block, with its reason, so the user decides whether to test
  it or mention it.
- The comment is pasted in its own fenced `markdown` block, with one
  short line before it naming the ticket, and the drafts of the round's
  essential questions follow section 3a (with `questionRoute=comment-tail`
  there are none: the questions ride in the round comment's tail).

### 7.3 Rules for both shapes

- No sentence in anyone's voice on the first line, no
  ``Claude's report on`` line, no footer but 7.2's greenlight line.
- `<n>/<open>` after a status heading is that section's count over the
  filed open items that got a verdict (NOT FIXED, UNADDRESSED, DECLINED,
  DEFERRED, FIXED, FIXED DIFFERENTLY). ⬜ items and new defects are in
  neither number.
- One line per filed defect, in number order inside its section, the
  number in front, no severity dot. The number is written with a
  backslash before its period, `* 9\. <headline>`, as the templates
  show. Markdown reads a bare `* 9. ` as a numbered list nested in the
  bullet, and a tracker that cannot hold that nesting (Linear, on
  paste) drops the number. The backslash keeps the line a plain bullet,
  and it does not show once the comment renders. Under Still happens,
  Not addressed, By design, Moved to another ticket, and Untestable the
  line opens with the headline as filed, since the bug still exists as
  described. A defect that came from a question opens with the
  question's text when `delivery=files`; when `delivery=paste-blocks`,
  it opens with what the question was about, said as a statement,
  never as a question (the answer made it a bug). `(from a question)`
  follows either, since the author saw it as a question and not a
  defect. Under Fixed,
  `(from a question)` follows the clause.
- **A Fixed line** says what got fixed, accurately. First the good
  behavior that now holds, keeping the headline's nouns and surfaces so
  the wording maps back as surely as the number does; then, after a
  colon, what changed so it holds, in the plain words a bug comment uses
  for a cause (no code words). "The discount is lost after a reload, in
  the cart and in the order email" becomes "The discount stays after a
  reload, in the cart and in the order email: the saved code is now read
  back every time the total is worked out, and the email reads the same
  total". The clause tells the reader the shape of the fix rather than
  only that the symptom stopped; drop it only when the fix is nothing
  more than the symptom stopping. Every surface the headline named is
  claimed when the fix check found one implementation behind them and at
  least one reproduced at runtime; surfaces on separate paths the round
  could not exercise are left out and named in the round's report, and
  in the final message's To do. A
  FIXED DIFFERENTLY line's clause says what was done instead of the
  route the bugfix prompt suggested (or an older comment's Fix line). A PATCHED fix's clause
  says only what the user now sees ("a negative number typed in the
  dialog becomes 0"): no "instead of", no "only", nothing about what the
    patch leaves behind. The reason it is a patch stays in the round's
  report, on the defect's How line, and a question it raises
  goes through the question check of `questions` like any other.
- Text after the headline only where it carries information. On ❌:
  what still happens; a NOT FIXED that reproduced only below the UI
  says so in plain words ("the dialog now blocks it, but the same
  request sent straight to the server still goes through"), so the
  author does not look for it on the screen, and a NOT FIXED whose code
  line was NO CHANGE adds "Nothing in these commits changes it.", or,
  when the commit list was empty, "No commit has reached the branch
  since the last report.". On
  UNADDRESSED: "Not changed, and no note about it.", or, with a chain
  status in place of a note, "Not changed: the fix chain left it
  <status>.". On 💬: the author's
  reason and what the re-check found, in plain words, never arguing,
  the ruling left to them. On 👉: the ticket.
- "By design" holds a defect the author said is intended, in a note the
  re-test reads (`retestNotes`): the line quotes them, short, after
  `You said:` with the `author` voice, `Dev:` with the `tester` voice.
  A note relayed by the user (source `relayed by you`) is their account,
  not a quote: the line reads `Dev (as relayed): <the reason, in plain
  words>`, with no quote marks unless the user gives the developer's
  exact words.
- **Changed ♻️**: `<Old behavior> now <new behavior>, per your note`
  (`author` voice) or `per the dev's note` (`tester` voice). A variant marked
    `changed by note` gets a line here, shaped like a pass line. When the
  new expectation came from an answer the question check found on
  record, say where it is in plain words (the ticket, the PR) in place
  of the note.
- Passed regressions and passed sweep items are not listed: never
  re-list the original pass lines (comment-formats.md 3.1).
- **New defects** keep the full bug comment shape with their severity
  dot (comment-formats.md 4.2, the body by `bugBody`), numbered after the
  last filed defect, each labelled `(new since the fix)`,
  `(new since an earlier fix)`, `(missed in the first pass)`, or
  `(missed in an earlier round)` (retest.md section 3, where it numbers
  new defects): the author
  has never seen them. Each new defect's Why line comes from the
  round's grounding for it (a developer's note, a line the first round
  passed, the ticket, the PR, code intent, a rule of the what-matters
  page that stands, or a standard), by
  comment-formats.md 4.5.
- **An all-fixed round** is the first line plus the Fixed section, and
  the Changed section when a note replaced an expectation, and nothing
  else; there is no separate all-clear form. A round in which every
  filed defect is ⬜ and nothing is new writes no round report: the
  final message says so in its comments' place. With `retestRecord=local-report` no record is
  written, so the next round keeps the old anchor and the delta this
    round could not verify is not skipped; with `delivery=paste-blocks`
  no comment goes out, and the head sha stays in the final message's
  line for the user.
- **The question grep**, last, on the draft file:
  - `delivery=files`: `grep -n '?'`. Every hit sits inside a quoted
    note, on a `(from a question)` line, or in the `**Questions:**` tail
    of `questionRoute=comment-tail`, or it goes.
  - `delivery=paste-blocks`: `grep -niE '\?|whether|not clear|not sure|wonder'`.
    A hit outside a quoted note that asks or doubts is a question, and
    it goes, unless it is a line of the `**Questions:**` tail that
    `questionRoute=comment-tail` asks for: no question under any other heading, no `Still open:` repeat of a
    filed question. A design, safety, or product suggestion belongs in
    the round's report, not in the comment.

  When a line goes, or is reworded, run 2.4's writing check again, then
  this grep once more: the round report delivered is what its last clean
  run read, byte for byte.

### 7.4 The round's bugfix prompts, record, and cards

- **The round's bugfix prompts**, by `bugfixPrompt`. `per-run`: one set for the
  round, named after `<head sha>` (the sha of the round report's first
  line) with the record's suffix: the set `bugfix-prompt-<head sha>`,
  its group bugfix prompts or its one file in `<ticket folder>/bugfix-prompts/`, in
  section 3's shape with comment-formats.md 6's re-test round rules, the
  replay scripts of 3.2 included (the re-test session sends the
  `retest-replay-<N>` subagents itself). Its groups are made again from
  the open and new defects. A defect under Still happens or Not
  addressed gets its section again, written from its current evidence,
  with a `### Round <n>` note at its end: what the fix attempted, at
  file:line, and why it still fails; for one no change touched, that no
  hunk of the delta touches its code path. A new defect gets its
  section, numbered as in the round report. A defect under Fixed, By
  design, or Moved to another ticket is closed and gets none. Earlier
  bugfix prompts are left as they are; only `repros/groups.json` moves (5.2). With
  nothing open and nothing new there is no set. `on-request`: no files;
  the round's report's Bugfix prompts line says `/flawless:bugfix-prompt` builds
  them from the round's record. The bugfix prompts go through 2.4 and section 4
  like the round report.
- **The round's record**: `<ticket folder>/reports/report-<head sha>.md`, written
  by the re-test session itself, never over an existing file (add `-2`,
  `-3` before `.md`, as comment-formats.md section 9 does). Its first
  line is `Run folder: <retest folder>` (`<ticket folder>/runs/retest-<head sha>/`,
  or its `-2`, `-3` form when an earlier round on that head made the folder), then a
  blank line and the round's report from its `**Round verdict:**` line
  on, as `references/retest.md` section 4 says: that section also moves the
  round's verdict-list sections into the appendix
  `## Audited verdict list` and leaves the `Took:` line out.
- **The cards** follow 5.5, and the fix session's card
  by the audience and `fixChain` (5.5), which the re-test session
  offers itself. The
  ledger lines and the by-design entries of a round are
  `references/retest.md`'s, in the formats of 5.3 and 5.4.
- **The end.** The flip of the re-test's `STEP 4 round report` line to
  DONE with `state.sh` is the last tool call of the round, as section 6
  says for a full run (`references/retest.md` adds what it needs to that
  same call), and the re-test's short final message is the only thing
  after it.
