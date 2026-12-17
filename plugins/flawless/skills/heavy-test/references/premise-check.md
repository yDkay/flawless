<!-- Generated from shared/references/premise-check.md by tools/sync.mjs. Edit the source, not this copy. -->
# The premise check

Read in full by the session at step 5b of phase 3 (and by a re-test at
its step 3, with section 4's readings) when it has a question and its
`questions` option is `premise`, and by the check subagent itself,
which is given none of the session's own thinking. With
`questions=gate`, `references/question-gate.md` takes this file's
place.

It is safe for the check subagent to read all of it: nothing here
carries the session's view of how important any one question is.

For the check subagent: a helper subagent you send never gets
`run_in_background: true`. When its call comes back with a launch
notice instead of its report (a terminal session runs every subagent in
the background), its report reaches you later as a message between
your tool calls: until it has, keep working or pause with
`bash "<skill dir>/scripts/qa-wait.sh" --idle 60` (Bash timeout 90000),
and never write your return block, touch your marker, or end your turn
(in a terminal your final reply is the SubagentHandback call, which
ends your run): a subagent that does is reported as finished, with a
partial return, and its helper's result reaches no one.

## 1. The default is: checked, then shown only when it matters

A question is a finding that failed the Grounded leg of the triple bar,
whose attribution stayed undecided, or whose specification is ambiguous
(two plausible readings and no rung to decide). A finding that rests
only on a sibling feature behaving differently is one too (phase 3's
step 5), and the question names the sibling. A finding whose expected
behavior a published standard sets for this kind of control
(`references/comment-formats.md` 4.5), with no record naming this
control departing from it on purpose, is grounded, not a question: it
goes back to the triple bar with that standard as its basis. With a
what-matters page, so is a finding whose expected behavior a Must hold
rule that stands sets (`references/what-matters.md` 6.9): it goes back
with that rule as its basis. A question is a
candidate, nothing more. The user, usually the author of the change,
can answer one in seconds, but not eight: a run's edge-case doubts pile
up, and a list of them buries the one that matters. A question whose
premise does not hold, or that is already answered on record, wastes
their time, and one whose worst answer is still a Minor costs them a
read for no change they would make before review.

So every question goes through the check below. A question that passes
goes to the user under **"For you to confirm"**, in the final message
and in the report file. One answered on record goes back to the triple
bar with that answer. One built on a false premise, or that repeats a
defect of the run, is dropped. One that is low stakes is listed under
"Questions dropped" in one line, where it costs nothing to skip and the
user can still pick it up. A question never enters the pass write-up,
the bug write-up, or a bugfix prompt. A finding you believe is a bug is never
softened into a question: give it grounding and take it through the
triple bar, or leave it out. Nothing is lost by a drop: the final
message lists every question dropped, with why, and the user can
overrule. Questions never flip the verdict; the Verdict clause counts
them.

## 2. The check

One fresh subagent checks all the questions of a run together. The
session never checks its own questions.

**The dispatch.** The prompt is "Read
`<skill dir>/references/premise-check.md` in full first and follow
section 2 as the check subagent" (the skill dir written out as an
absolute path), then:

- per question: its text; the checklist item it came from, with its
  expected/got line; what was observed (what was done, what the screen
  showed, as which user); and why the expectation is ungrounded or the
  attribution undecided. The session holds the observation only as a
  one-line clause, so take it from the record, opened only at that
  part: in a full run, the item's last audit block in the run folder's
  `run-record.md` (`## audit <n>. <first words>`, or `## audit <n> pass`
  for a ✅ that step 6 flipped, with its `-r<j>` or `-pass`) and, when
  the item has one, its step log (`agents/audit-steplog-<n>.md`, or its
  `-r<j>` or `-pass` one); in a re-test, the item's block in the
  re-test's `run-record.md`. For a doubt read from the code, whose
  runtime check could not run: that check, and what it needs that is
  not here. For an ambiguous specification: both readings, one sentence
  each, and which rungs were read and found silent. For one that rests
  on a sibling: the sibling, named, and what it does. Never an opinion
  on whether it matters;
- one line per confirmed defect of the run, headed by its sheet id
  (`D<n>: <what happens>`), so a question that only repeats a defect is
  caught;
- the skill dir; the repo path; the base branch with `<base sha>` (the
  merge base, `references/hosts.md`); the branch and `<sha>` with the
  code-read rule's sentence (phase 3's hard constraints: code is read at
  the recorded sha, or, after a dirty start, from the working tree once
  the branch and sha are checked); the served marker when the config
  has `app.servedMarker` (a file this branch changed and a string it
  added);
- the ticket id, and the PR id when there is one; the tracker's and the
  code host's kinds and whether each is connected;
- the URL of the app and which environment it is (`<baseURL>`, the
  user's local stack on this machine); the seeded users of the config's
  `users` (`<loader> get users`: ids, roles, notes); the config's
  `data.dbRead` command when it sets one; the stack flag,
  `<run folder>/stack-down` (from a lead);
- the by-design list's path, `<project home>/by-design.md`; with a
  what-matters page, the path of the page and of each area note the
  sender read, as `PAGE: <paths>` (no such line without a page); the
  absolute path of `<skill dir>/scripts/browser.mjs`; from a lead,
  `BROWSERS: <m>`, its share of the browser cap
  (`references/lead-brief.md`); and a scratch path of its own (from a
  lead, `<run folder>/agents/<its label>-scratch/`, never the lead's
  scratch folder; in a re-test, the session scratchpad);
- the three severity definitions, copied from
  `references/comment-formats.md`, section 2.1 (read that scale, three
  lines);
- its agents file, `<run folder>/agents/audit-premise-<k>.md`: `<k>`
  counts the checks of the run, one more for each check of a question
  born later, and the fresh check for questions left without a verdict
  adds `-r<j>` (`audit-premise-1-r2`).

**What the check subagent does.**
`<skill dir>/references/reviewer-brief.md` holds your Limits and your
browser recipe: read those two sections ("Limits" and "Your browser");
they hold for you too, and so does the code-read rule of your dispatch:
you read the branch's code and diff only as that rule says. For you
everything is read-only, the app and its data too. You write only your
scripts, in your scratch path, and your agents file, at the path your
dispatch names. Look; create no data and change no setting. The Limits
lines about creating data, flipping settings, and writing below the UI
are for the reviewer, not you. When you cannot hold a session (the
recipe's import or launch fails, or the stack is down), you check from
the code, the ticket, the PR, their threads, and the data only; the
data through the read command your dispatch names, when it names one,
exactly as the Limits say. You never touch a browser session that is
not your own, and you return no probes: a fact that needs the screen is
one you could not check. Then, for each question, run the tests below
in this order and stop at the first test the question fails. A field of
a test you did not reach reads `not reached`, in your file or inline;
so does the stakes half of test 3 when the bet already failed the
question.

1. **True premise.** Write out every fact the question assumes ("some
   record in the list has such a field set", "the shop has that
   option on") and check each with one read of the data, the screen,
   or the code. A fact about what was decided before (that nobody chose
   this behavior on purpose) is also read against the by-design list at
   the path your dispatch names, when that file exists. An entry there
   never fails this test: a premise it contradicts is noted and handed
   to test 2, which decides by its same-ticket rule. Any other fact that
   does not hold fails the question. A fact you could not check does
   not: write it into the question as its condition ("if the list has a
   record with X, ...").
2. **Already answered on record.** Read the ticket, the PR description,
   both comment threads, the commit messages, the code, and the diff,
   and the by-design list at the path your dispatch names, when that
   file exists. The ticket and the PR are read as `references/hosts.md`
   says for their kinds; one that is not connected cannot be read, and
   that never fails a question. An entry of the by-design list that
   describes the same behavior on the same surface, from this ticket,
   answers the question as intended, quoted with the author's reason,
   unless it reads `Decided by: not yet accepted`. That one, and one
   from another ticket, is never an answer: it goes in your file as
   context for test 3's bet and, when the question passes, into your
   CONFIRM line. When your dispatch has a `PAGE:` line, read the
   Intended, not a bug lines of the files it names too: one that
   describes the same behavior on the same surface answers the question
   as intended, quoted with its source, whatever ticket it came from,
   since the user approved that page. The question is answered when any
   of them already answers it, when the diff shows the author already knows (a comment,
   a handled case, a test that pins the behavior, a note in the PR), or
   when a defect of the same run already tells the user the same thing
   (the verdict is then `REPEATS DEFECT D<n>`). Return the answer you
   found, quoted, with where it is. That someone already asked it in a
   thread is not a failure: the author can answer in seconds.
3. **High stakes, and a real doubt.** First the bet: say which answer
   you would bet on. When you would bet on "yes, that is intended", the
   question is low stakes. Signs of intended: an older, deliberate rule
   doing what it was written for and now reaching more cases; a result
   that takes a deliberate act by someone who wants that result; a
   sensible default the author chose. For an ambiguous specification
   the bet is which reading the answer picks: when you would bet on the
   one the change implements, the question is low stakes. Then the
   stakes: take the answer the author could plausibly give that is
   worst for the change ("no, that should not happen"; for an ambiguous
   specification, the other reading). Rate the finding under that
   answer on the severity scale from your dispatch: what is lost, who
   meets the loss in ordinary use, and whether a reload, an undo, or a
   retry recovers from it. The question passes only as a Blocker or a
   Serious defect of this change, and for this test that means concrete
   harm in ordinary use: a user loses data, work, or money, is blocked
   from a core action, sees or sends a wrong value (a price, a date, a
   payment), or gets access they should not have. A difference in
   layout, formatting, or wording where everything is still there and
   still works is a Minor here, however visible, and so is anything you
   hesitate over between Minor and Serious. A Minor (cosmetic,
   inconsistency, rare edge case), a code-quality point, a design or
   product suggestion, and a matter of taste are low stakes. So is
   anything in behavior the change did not touch, however bad: it
   cannot be a defect of this change.

**What the check subagent returns.** Write to your agents file, per
question: the facts checked with what each read showed; the answer
already on record, quoted with where it is, or "none"; the answer you
would bet on; the worst plausible answer with its rating and one line of
reason. Your return is, per question, its first words and one verdict
line, then the line `FILE: <that path>`. Write it at the end of your
agents file, after a line that reads exactly `RETURN`; then, as your
last action, touch the same path with `.done` in place of `.md`, and
reply with only your `FILE:` line. This holds for a `NOT RUN` return
too, written as a return block the same way (reviewer-brief.md and
run-brief.md say the same). When your dispatch names no agents file,
return everything inline, in full: per
question the facts, the answer on record, the bet, the worst answer, and
the verdict line. When your write of the agents file is refused, touch
the marker, return everything inline, in full, and say so in one line;
never write the file some other way (no Bash workaround). When the
served code changed under you (reviewer-brief.md, "Your browser"),
return only `NOT RUN: BRANCH CHANGED` and your `FILE:` line. The verdict
line is one of:

- `CONFIRM`, with the question as it should be worded: one plain
  sentence, any unchecked premise written in as its condition, no code
  terms, plus one clause of what the answer decides; for an ambiguous
  specification the sentence names both readings and the clause says
  which one the answer picks;
- `ANSWERED: <the answer, quoted, and where it is>`;
- `FALSE PREMISE: <the fact that does not hold>`;
- `REPEATS DEFECT D<n>`, when the question only asks about what a
  confirmed defect of the run already tells the user;
- `LOW STAKES: <the test 3 half it failed, in a clause>`, for a question
  that passed tests 1 and 2 but fails test 3 ("would bet intended",
  "worst answer is a Minor: the text is all there, only its size
  differs").

**What the session does with it.**

- FALSE PREMISE: the question is dropped and listed once under
  "Questions dropped" in the final message, with the fact; it enters no
  write-up and no bugfix prompt.
- REPEATS DEFECT: dropped the same way, listed under "Questions dropped"
  as `repeats defect D<n>`, which phase 4 rewrites to that defect's
  number in the bug write-up.
- LOW STAKES: listed under "Questions dropped" as `low stakes: <the
  check's clause>`, in no write-up and no bugfix prompt. Its item keeps its
  `question, not a defect:` line. The user can overrule it, and one
  they overrule goes under "For you to confirm" in their wording when
  they give one, otherwise as it was listed.
- ANSWERED: that answer is new grounding, so the finding goes back to
  phase 3's step 5 with that answer, once; when the finding now needs a
  claim sheet, it gets one as phase 3's step 5b writes them.
  - The answer says the behavior is wrong: the finding may now clear
    the bar. If it does, it gets its claim sheet and, when that sheet is
    Serious or Blocker, its reviewer, like any other defect. Its item
    carries `grounded on record: <the answer, and where it is>`, so the
    final message shows what became of the question.
  - The answer says the behavior is intended: the item's ❌ is
    overturned as a wrong expectation, with the answer as its evidence.
    Its flip line says what the app does and that the behavior is
    intended on record. Step 6 does not re-verify the flip, and a pass
    bullet for the item (never for an X line, which enters no pass
    write-up) states that behavior, never the item's original
    expectation.
  - The answer is about attribution (the check showed that the base
    does the same, or tied the finding to a hunk): the finding takes
    step 4's outcome for that answer, pre-existing or classified again
    at step 5.
  - The finding still fails a leg after that, or a later correction
    takes a leg away again: it is not checked a second time. It goes
    under "Questions dropped" as `answered on record, still <the leg it
    fails>`, and its item keeps its `question, not a defect:` line.
- CONFIRM: use the check's wording. The question goes under "For you to
  confirm" in the final message and in the report file, one line: the
  question, what was seen, and what the answer decides.
- A question born later (from step 6, or from an X line the audit
  added in phase 3's step 3) goes through the check the same way, in a
  fresh subagent of its own.
- A check that returns `NOT RUN: BRANCH CHANGED` is mapped as phase 3's
  step 3 maps `BRANCH CHANGED` (in a re-test, as `retest.md` maps it),
  and is sent again, fresh, once the served code is right.
- A check that fails, or returns no verdict line for a question:
  re-dispatch a fresh check for those questions once, as
  `references/models.md` (Retries) says. A question
  still without a verdict after the last try goes under "For you to
  confirm" marked `not checked`. The session never fills in for the
  check.
- A question dropped as a repeat of a defect is checked again, fresh,
  when that defect ends up in no write-up (overturned, flaky,
  `not re-checked`, or `reach: no screen`).

The check runs alongside the audit's reviewers, sent by the step 3 lead
as `references/lead-brief.md` sends subagents; in a re-test it runs in
the background. Waiting for it is a wait, not a stop. A check whose
premise reads state that a reviewer changes waits for that reviewer.
Step 7 does not start until every check has returned and every finding a
check sent back is settled: the verdict counts the questions to confirm
and reads severities that a late defect can change.

## 3. In the final message

Step 9 of phase 3 carries two sections, each left out when it is
empty, and phase 4 carries them into the final message:

- **For you to confirm:** one line each: the question in the check's
  wording, what was seen, and what the answer decides; `not checked`
  after one the check gave no verdict on at its last try.
- **Questions dropped:** one line each: the question, a colon, the fact
  that does not hold ("no record has that field set"), `repeats defect
  D<n>` (phase 4 writes the bug write-up's number in its place), or
  `low stakes: <the check's clause>`. They are in no write-up and no
  bugfix prompt; the user can overrule any of them.

The Verdict clause names how many questions are open under "For you to
confirm", since questions never flip the verdict and the user may
still want to settle one before review. The Audit line counts them: how
many went through the premise check, how many confirmed, how many
answered on record, how many dropped, and of the dropped, how many as
low stakes.

## 4. Run from a re-test

A re-test has no step 5b, no claim sheets, and no reviewer. It follows
sections 1 to 3 with the readings below. The step numbers above are
phase 3's; each reading says which step of the re-test takes its place.
Everything else holds as written: the default, the three tests, one
fresh subagent for all the questions together, and a session that
never checks its own questions, not even to drop one. With no question
no check runs, and the final message says so. The dispatch prompt adds
one line after its first sentence: "This run is a re-test."

- **The questions of a round:** a new-defect candidate that failed the
  grounded leg, whose attribution stayed undecided, or whose
  specification is ambiguous (both readings written); the mechanism
  question of a PATCHED verdict, unless the round's step 2 settled its
  leftover; the question of a ⬜ that no longer reproduces with no delta
  hunk to explain it; and anything else the round would have asked (a
  note from the author that contradicts what the re-test saw, a change
  it could not tell was intended). A contradiction that a verdict line
  already reports (the fix claim under a NOT FIXED, the reason under a
  DECLINED) is not among them: the round report tells the user. Nor
  are the record's question items.
- **When:** one check pass at the end of the re-test's step 3, after the
  triple bar. The round verdict is not computed and STEP 3 is not
  flipped to DONE until the check has returned and every finding it
  sent back is settled. Waiting for it is a wait, not a stop. Leave the
  round's test data in place until it has returned: the check creates
  none and checks its premises on what is there.
- **The dispatch,** with these readings. "The checklist item" is the
  pass bullet or the sweep item the question came from, with its
  expected/got line and what attribution found. For a question that
  belongs to a fix verdict, the item is the filed defect, with that
  verdict, its Runtime line in place of expected/got, and the fix
  check's finding at file:line (why the mechanism stays, or that no
  hunk explains the change) in place of "why ungrounded". Add whether
  the fix check named a path and whether that path can run here. "One
  line per confirmed defect" is one line per filed defect the round
  report will list as still happening and per new defect, each headed
  by the number the round gives it in place of `D<n>`. The dispatch's
  list of paths and ids (the skill dir, the repo path, and the rest)
  also carries the anchor and head shas (the code-read rule names the
  head sha), the notes mapped to the item, word for word with their
  source, and any unmapped note; the PR id reads `none known` when
  nothing resolved one. The dispatch names
  `<retest folder>/agents/retest-premise.md`, and the check returns as
  section 2 says.
- **"The diff" of test 2 and "this change" of test 3** are the whole
  branch at the head against its base, both the first pass's part and
  the delta: a candidate from before the anchor (`missed in the first
  pass` or an earlier round) is behavior this change touched. What is on record also includes the notes the re-test
  read (its `retestNotes` option: chat and commit messages, or, with
  the `qa` preset, also the tracker thread, the PR comments, and what
  the user relays).
- **ANSWERED** sends the finding back to the re-test's step 3 triple
  bar, once. Wrong behavior: it may now clear the bar as a new defect,
  whose line carries `grounded on record: <the answer, and where it
  is>`. Intended: a touched regression becomes `changed by note` with
  that answer as its note; a sweep item keeps its action, says what the
  app does, is marked ✅, and carries `intended on record: <the answer,
  and where it is>`, and nothing about it enters the round report.
  Attribution: pre-existing, or classified again. A question that
  belongs to a fix verdict changes no verdict: the answer is quoted on
  that item's evidence line and the question is closed.
- **"Step 9"** is the re-test's final message (its step 5), with the
  same two sections. The Round verdict clause names the questions to
  confirm when above zero, and a `Premise check:` line counts how many
  were checked, how many confirmed, how many answered on record, how
  many dropped (of them, how many low stakes).
- **In place of the claims check on questions:** before the STEP 4
  flip, read every "For you to confirm" line once more against the
  check's return and the round's evidence: the question sentence is the
  check's, and every fact is in the evidence.
