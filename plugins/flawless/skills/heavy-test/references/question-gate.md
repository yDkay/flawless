# The question gate

Read in full by the session at step 5b of phase 3 when it has a
question and its `questions` option is `gate` (and by a re-test at its
step 3, with section 6's readings), and by the gate subagent itself,
which is given none of the session's own thinking. With
`questions=premise`, `references/premise-check.md` takes this file's
place. The shape of a question's draft is
`references/comment-formats.md`, section 5; section 4 here adds the
run's rules around it, and section 1 says what the user's overrule
changes. It is safe for the gate subagent to read all of it: nothing
here carries the session's view of how important any one question is.

For the gate subagent: a helper subagent you send never gets
`run_in_background: true`. When its call comes back with a launch
notice instead of its report (a terminal session runs every subagent in
the background), its report reaches you later as a message between
your tool calls: until it has, keep working or pause with
`bash "<skill dir>/scripts/qa-wait.sh" --idle 60` (Bash timeout 90000),
and never write your return block, touch your marker, or end your turn
(in a terminal your final reply is the SubagentHandback call, which
ends your run): a subagent that does is reported as finished, with a
partial return, and its helper's result reaches no one.

## 1. The default is: not sent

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
candidate, nothing more. A tester sends the developer or the product
owner a question only when it is essential: each question costs the
reader a round trip, and most of the questions an audit produces are
not worth one.

So every question goes through the gate below. A question that passes
is an **essential question**; everything else stays in the chat with
the user. No question enters a comment for the tracker (section 3), but
for the `**Questions:**` tail of `questionRoute=comment-tail`. A
finding you believe is a bug is never softened into a question: give it
grounding and take it through the triple bar, or leave it out. In doubt
about any test, the question is not sent. Nothing is lost by that: the
final message lists every question not sent, with the test it failed,
and the user can overrule. A question the user overrules counts as
essential from then on. It gets its draft (section 4) in the user's
wording when they give one; otherwise its line under "Questions not
sent" is the wording, and stands in for the gate's. The draft is then
checked against the gate's findings and the audit's evidence, as phase
4's claims check reads a draft. Questions never flip the verdict; the
Verdict clause counts the essential ones.

## 2. The gate

One fresh subagent gates all the questions of a run together. The
session never gates its own questions.

**The dispatch.** The prompt is "Read
`<skill dir>/references/question-gate.md` in full first and follow
section 2 as the gate subagent" (the skill dir written out as an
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
- one line per confirmed defect of the run, headed by its sheet id:
  `D<n>: <what happens>`, plus the fix the bug write-up will suggest
  when it suggests one, so a question that only repeats a defect is
  caught;
- the skill dir; the repo path; the base branch with `<base sha>` (the
  merge base, `references/hosts.md`); the branch and `<sha>` with the
  code-read rule's sentence (phase 3's hard constraints: code is read at
  the recorded sha, or, after a dirty start, from the working tree once
  the branch and sha are checked); the served marker when the config
  has `app.servedMarker` (a file this branch changed and a string it
  added);
- the ticket id, and the PR id when there is one; the tracker's and the
  code host's kinds and whether each is connected; the QA user's
  account (the config's `tracker.qaUser`), or `unknown` when it is not
  set;
- the URL of the app and which environment it is (`<baseURL>`, the
  user's local stack on this machine); the seeded users of the config's
  `users` (`<loader> get users`: ids, roles, notes); the config's
  `data.dbRead` command when it sets one; your `DATA WRITES:` value; the
  stack flag,
  `<run folder>/stack-down` (from a lead);
- the by-design list's path, `<project home>/by-design.md`; with a
  what-matters page, the path of the page and of each area note the
  sender read, as `PAGE: <paths>` (no such line without a page); the
  absolute path of `<skill dir>/scripts/browser.mjs`; and a scratch
  path of its own (from a lead,
  `<run folder>/agents/<its label>-scratch/`, never the lead's scratch
  folder; in a re-test, the session scratchpad);
- the mode: browser when phase 3's smoke check (step 5b,
  `<loader> smoke`) exited 0, otherwise code only; a re-test runs that
  check once before its dispatch; in browser mode, from a lead,
  `BROWSERS: <m>`, its share of the browser cap
  (`references/lead-brief.md`);
- the three severity definitions, copied from
  `references/comment-formats.md`, section 2.1 (read that scale, three
  lines);
- its agents file, `<run folder>/agents/audit-gate-<k>.md`: `<k>`
  counts the gates of the run, one more for each gate of a question
  born later, and the fresh gate for questions left without a verdict
  adds `-r<j>` (`audit-gate-1-r2`).

**What the gate subagent does.**
`<skill dir>/references/reviewer-brief.md` holds your Limits and your
browser recipe: read its sections "Limits" and "Your browser"; they
hold for you too, and so does the code-read rule of your dispatch: you
read the branch's code and diff only as that rule says. For you
everything is read-only, the app and its data too. You write only your
scripts, in your scratch path, and your agents file, at the path your
dispatch names. Look; create no data and change no setting. The Limits
lines about creating data, flipping settings, and writing below the UI
are for the reviewer, not you. In code only mode, or when you cannot
hold a session (the recipe's import or launch fails, or the stack is
down), you check from the code, the ticket, the PR, their threads, and
the data only; the data through the read command your dispatch names,
when it names one, exactly as the Limits say. You never touch a browser
session that is not your own, and you return no probes: a fact that
needs the screen is one you could not check. Then, for each question,
run the tests below in this order and stop at the first test the
question fails. A field of a test you did not reach reads
`not reached`, in your file or inline; so does the stakes half of test
4 when the bet already failed the question.

1. **True premise.** Write out every fact the question assumes ("every
   shop uses the new tax table", "the item was out of stock at
   checkout") and check each with one read of the data, the screen, or the
   code; a fact about what was decided before (that nobody chose this
   behavior on purpose) is also read against the by-design list at the
   path your dispatch names, when that file exists. An entry there never
   fails this test: a premise it contradicts is noted and handed to
   test 2, which decides by its same-ticket rule. Any other fact that
   does not hold fails the question. A fact you could not check does
   not: write it into the question as its condition ("if an account has
   X on, ...").
2. **Only they can answer.** Read the ticket, the PR description, both
   comment threads, the commit messages, the code, and the diff, and the
   by-design list when that file exists. The ticket and the PR are read
   as `references/hosts.md` says for their kinds; one that is not
   connected cannot be read, and that never fails a question. The
   question fails in four cases. One of them already answers it.
   Someone already asked it in a thread, answered or not: asking twice
   splits the thread, and the QA user's own earlier comments on the
   ticket count as asked (hosts.md, The QA user's own comments). The
   diff shows the developer already knows: a comment, a handled case, a
   test that pins the behavior, a note in the PR. A defect of the same
   run already tells the developer the same thing. An entry of the
   by-design list that describes the same behavior on the same surface,
   from this ticket, answers the question as intended, quoted with the
   developer's reason, unless it reads `Decided by: not yet accepted`
   (no one with the say has kept it yet). When your dispatch has a
   `PAGE:` line, an Intended, not a bug line of a file it names that
   describes the same behavior on the same surface answers the question
   as intended too, quoted with its source, whatever ticket it came
   from, since the user approved that page. A by-design entry that is
   not yet accepted, and one from another
   ticket, is never an answer: it
   goes in your file as context for test 4's bet and, when the question
   passes, into the question's wording. Return the answer you found,
   quoted, with where it is.
3. **Observed.** The question rests on something concrete the audit
   found: a result reproduced at runtime, or a mismatch shown in the
   code whose runtime check this environment cannot run (the data, the
   account, or the device it needs is not here). A "what if" with no
   sign that the case exists fails, and so does a claim about something
   nobody looked at (an email nobody saw sent, a screen nobody opened).
4. **High stakes, and a real doubt.** First the bet: say which answer
   you would bet on. When you would bet on "yes, that is intended", the
   question fails. Signs of intended: an older, deliberate rule doing
   what it was written for and now reaching more cases; a result that
   takes a deliberate act by someone who wants that result (an admin
   turning an option on for one shop); a sensible default the developer
   chose. For an ambiguous specification the bet is which reading the
   answer picks: when you would bet on the one the change implements,
   the question fails. Then the stakes: take the answer the developer
   could plausibly give that is worst for the change ("no, that should
   not happen"; for an ambiguous specification, the other reading).
   Rate the finding under that answer on the severity scale from your
   dispatch: what is lost, who meets the loss in ordinary use, and
   whether a reload, an undo, or a retry recovers from it. The question
   passes only as a Blocker or a Serious defect of this change, and for
   this test that means concrete harm in ordinary use: a user loses
   data, work, or money, is blocked from a core action, sees or sends a
   wrong value (a price, a date, a payment), or gets access they should
   not have. A difference in layout, formatting, or wording where
   everything is still there and still works is a Minor here, however
   visible, and so is anything you hesitate over between Minor and
   Serious. A Minor (cosmetic, inconsistency, rare edge case), a
   code-quality point, a design or product suggestion, and a matter of
   taste fail. So does anything in behavior the change did not touch,
   however bad: it cannot be a defect of this change, and a confirmed
   pre-existing bug has its own route (the audited list, a task
   suggestion).

**What the gate subagent returns.** Write to your agents file, per
question: the facts checked with what each read showed; the answer
already on record, quoted with where it is, or "none";
`observed: yes | no`; the answer you would bet on; the worst plausible
answer with its rating and one line of reason. The answer is also "none"
when test 2 failed only because the question was already asked or
repeats a defect of the run: say which in the verdict clause, a repeat
as `repeats defect D<n>`. Your return is, per question: its first words;
`ON RECORD: <the answer, quoted, and where it is>`, `none`, or
`not reached`; and one verdict line, either
`ESSENTIAL: <the question as it should be worded> | WORST: <the worst plausible answer, and its rating>`
or `NOT SENT: <the test it failed, in a clause>`; then the line
`FILE: <that path>`. The ESSENTIAL wording is one plain sentence, any
unchecked premise written in as its condition, no code terms; for an
ambiguous specification it names both readings. Write the return at the
end of your agents file, after a line that reads exactly `RETURN`; then,
as your last action, touch the same path with `.done` in place of `.md`,
and reply with only your `FILE:` line. This holds for a `NOT RUN` return
too, written as a return block the same way (reviewer-brief.md and
run-brief.md say the same). When your dispatch names no agents file,
return everything inline, in full: per
question the facts, the answer on record, the bet, the worst answer, and
the verdict line. When your write of the agents file is refused, touch
the marker, return everything inline, in full, and say so in one line;
never write the file some other way (no Bash workaround). When the
served code changed under you (reviewer-brief.md, "Your browser"),
return only `NOT RUN: BRANCH CHANGED` and your `FILE:` line.

**What the session does with it.**

- NOT SENT, with no answer found on record (`ON RECORD:` reads `none`
  or `not reached`): the question goes to the audited list's "Questions
  not sent" with its `NOT SENT` clause, and into no comment and no
  draft.
- NOT SENT because an answer is on record: that answer is new
  grounding, so the finding goes back to phase 3's step 5 with it, once,
  and is left out of "Questions not sent" unless the last case below
  applies. When the finding now needs a claim sheet, it gets one as
  phase 3's step 5b writes them.
  - The answer says the behavior is wrong: the finding may now clear
    the bar. If it does, it gets its claim sheet and, when that sheet is
    Serious or Blocker, its reviewer, like any other defect. Its item
    carries `grounded on record: <the answer, and where it is>`, so the
    final message shows what became of the question.
  - The answer says the behavior is intended (the answer on record, a
    by-design entry from this ticket that is not `not yet accepted`, or
    an Intended, not a bug line of the what-matters page): the item's ❌ is overturned as
    a wrong expectation, with the answer as its evidence. Its flip line
    says what the app does and that the behavior is intended on record.
    Step 6 does not re-verify the flip, and a pass bullet for the item
    (never for an X line, which enters no pass write-up) states that
    behavior, never the item's original expectation.
  - The answer is about attribution (the gate showed that the base does
    the same, or tied the finding to a hunk): the finding takes step 4's
    outcome for that answer, pre-existing or classified again at step 5.
  - The finding still fails a leg after that, or a later correction
    takes a leg away again: it is not gated a second time. It goes under
    "Questions not sent" as `answered on record, still <the leg it
    fails>`, and its item keeps its `question, not a defect:` line.
- ESSENTIAL: use the gate's wording, and route it by section 3. The
  audited list's "Essential questions" line takes the `WORST:` answer
  as its "Essential because".
- A question born later (from step 6, or from an X line the audit
  added in phase 3's step 3) goes through the gate the same way, in a
  fresh subagent of its own.
- A gate that returns `NOT RUN: BRANCH CHANGED` is mapped as phase 3's
  step 3 maps `BRANCH CHANGED` (in a re-test, as `retest.md` maps it),
  and is sent again, fresh, once the served code is right.
- A gate that fails, or returns no `ESSENTIAL` or `NOT SENT` line for a
  question: re-dispatch a fresh gate for those questions once, as
  `references/models.md` (Retries) says. A question
  still without a verdict after the last try is not sent, and is listed
  under "Questions not sent" as `the gate gave no verdict`. The session
  never fills in for the gate.
- A question that failed only as a repeat of a defect is gated again,
  fresh, when that defect ends up in no write-up (overturned, flaky,
  `not re-checked`, or `reach: no screen`).

The gate runs alongside the audit's reviewers, sent by the step 3 lead
as `references/lead-brief.md` sends subagents; in a re-test it runs in
the background. Waiting for it is a wait, not a stop. A gate whose
premise reads state that a reviewer changes waits for that reviewer.
Step 7 does not start until every gate has returned and every finding a
gate sent back is settled: the verdict counts the essential questions
and reads severities that a late defect can change.

## 3. Where an essential question goes

By the config's `questionRoute` option:

- `drafts` (the default): never in a comment for the tracker: not the
  pass write-up, the bug write-up, a re-test's round comment, a line
  under another heading, or a comment of its own. Questions leave only
  as direct messages from the user to the developer or the product
  owner. Each essential question leaves as one draft (section 4) in the
  final message, under "Essential questions": in a full run phase 4
  writes it from the audited list; in a re-test the re-test writes it in
  its final message.
- `comment-tail`: each essential question rides at the end of the bug
  write-up, or of the pass write-up when nothing is filed, or of a
  re-test's round comment, under `**Questions:**`, one plain line each
  (comment-formats.md 5); never in a comment of its own, never under
  another heading. With no comment written, it is a draft as above.

**A question already on the ticket** (a question item of an earlier QA
comment, posted by the QA user, `tracker.qaUser`, still UNANSWERED).
Repeating it is asking twice, which test 2 fails. So it is never sent
to the gate and never repeated by default: no reminder draft. It keeps
its UNANSWERED line in the re-test's final message, the round verdict
clause counts it, and the user can overrule: it then becomes a draft
that says it is a reminder (section 6), and never enters the round
comment.

When the user asks, any question (sent or not) is rewritten as a draft
in the shape of section 4, and so is, as a short note, a finding phase
3's step 5 kept off the ticket as unreachable (a `reach: no screen`
item), as flaky (a `flaky:` item), or as not re-checked (a
`not re-checked:` item).

## 4. The draft

One draft per question, in the shape of `references/comment-formats.md`,
section 5 (a fenced `text` block, one line above it saying who it is
for, up to four lines, never hard-wrapped). On top of that shape:

- The greeting names the ticket id, with the link on the same line only
  when the run read that link character for character from a tool
  result or the user's message, never assembled from a host and an id;
  with none, the id alone.
- The question line is the gate's wording (or the user's, for an
  overrule), and what was seen comes from the audit's evidence. Phase
  4's claims check reads the drafts along with the write-ups.
- Plain and friendly, the way one colleague writes to another, in
  simple English, or in the language the user says the reader prefers;
  the product's own words for its objects (`<notes>`, Words), never code
  terms, file names, or line numbers.

Never send it. Do not call a chat, email, or messaging tool, even when
one is connected and even when the user says "send it": hand over the
text, so they can change the wording before it goes out under their
name.

## 5. In the final message

Step 9 of phase 3 carries two sections, each left out when it is
empty, and phase 4 carries them into the final message:

- **Essential questions:** one line each: the question in the gate's
  wording, then "Essential because" and the answer that would make it a
  Blocker or a Serious defect. In the final message its draft follows
  it, with the line saying who it is for (with
  `questionRoute=comment-tail` and a comment written, a line saying it
  rides in that comment's Questions tail, and no draft). Usually this section is
  absent.
- **Questions not sent:** one line each: the question, a colon, the
  test it failed in a clause ("already asked in the PR thread", "the
  likely answer is yes, intended", "worst case is a Minor", "nothing
  observed, a reading of the code only", "premise false: no shop uses
  the new tax table", "answered on record, still ungrounded",
  `repeats defect D<n>`, where phase 4 writes the bug write-up's number
  in place of `D<n>`). They are in no comment and no draft; the user
  can overrule any of them.

The Verdict clause names how many essential questions are open, since
questions never flip the verdict and the user may still want to hold
the ticket for one. The Audit line counts them: how many questions went
through the gate, how many were essential, and whether the gate ran in
code only mode.

## 6. Run from a re-test

A re-test has no step 5b, no claim sheets, and no reviewer. It follows
sections 1 to 5 with the readings below. The step numbers above are
phase 3's; each reading says which step of the re-test takes its place.
Everything else holds as written: the default, the four tests, one
fresh subagent for all the questions together, and a session that never
gates its own questions, not even to drop one. With no question no gate
runs, and the final message says so. The dispatch prompt adds one line
after its first sentence: "This run is a re-test."

- **The questions of a round:** a new-defect candidate that failed the
  grounded leg, whose attribution stayed undecided, or whose
  specification is ambiguous (both readings written); the mechanism
  question of a PATCHED verdict, unless the round's step 2 settled its
  leftover; the question of a ⬜ that no longer reproduces with no delta
  hunk to explain it; and anything else the round would have asked (a
  developer's note that contradicts what the re-test saw, a change it
  could not tell was intended). A contradiction that a verdict line
  already reports (the fix claim under a NOT FIXED, the reason under a
  DECLINED's re-check) is not among them: the round comment tells the
  developer. Nor are the record's question items (section 3).
- **When:** one gate pass at the end of the re-test's step 3, after the
  triple bar (section 2's retry of a failed gate still applies). The
  round verdict is not computed and STEP 3 is not flipped to DONE until
  the gate has returned and every finding it sent back is settled.
  Waiting for it is a wait, not a stop. Leave the round's test data in
  place until it has returned: the gate creates none and checks its
  premises on what is there.
- **The dispatch** of section 2, with these readings. "The checklist
  item" is the pass bullet or the sweep item the question came from,
  with its expected/got line and what attribution found. For a question
  that belongs to a fix verdict, the item is the filed defect, with
  that verdict, its Runtime line in place of expected/got, and the fix
  check's finding at file:line (why the mechanism stays, or that no
  hunk explains the change) in place of "why ungrounded". Add whether
  the fix check named a path and whether that path can run here. "One
  line per confirmed defect of the run" is one line per filed defect
  the round comment will report as still happening and per new defect,
  each headed by the number the round gives it in place of `D<n>`. The
  dispatch's list of paths and ids (the skill dir, the repo path, and
  the rest) also carries the anchor and head shas (the code-read rule
  names the head sha); the ticket's thread as the re-test read it
  (hosts.md, Reading a ticket), with the QA user's own earlier comments
  marked; the developer's notes mapped to the item, word for word with
  their source (the tracker, the PR, a commit message, a note the user
  relayed); and any unmapped note. The PR id reads `none known` when
  nothing resolved one. The seeded users are the config's, with the ids
  the round signed in as. The dispatch names
  `<retest folder>/agents/retest-gate.md`, and the gate returns as
  section 2 says.
- **"The diff" of test 2 and "this change" of test 4** are the whole
  branch at the head against its base, both the first pass's part and
  the delta: a candidate from before the anchor (`missed in the first
  pass` or an earlier round) is behavior this change touched.
- **An answer on record** sends the finding back to the re-test's step 3
  triple bar, once. Wrong behavior: it may now clear the bar as a new
  defect, whose line carries `grounded on record: <the answer, and
  where it is>`. Intended: a touched regression becomes `changed by
  note` with that answer as its note; a sweep item keeps its action,
  says what the app does, is marked ✅, and carries `intended on record:
  <the answer, and where it is>`, and nothing about it enters the round
  comment. Attribution: pre-existing, or classified again. A question
  that belongs to a fix verdict changes no verdict: the answer is
  quoted on that item's evidence line and the question is closed.
- **A question that belongs to a fix verdict, at tests 3 and 4.** It is
  observed when the round's runtime result stands with a path the fix
  check named that cannot run here, or when the symptom is gone and no
  hunk explains it; a mechanism read from the code with no path named
  is a reading of the code only. The bet fails it when you would bet
  the defect cannot come back. The worst answer is "it can still
  happen", rated at what the filed defect does.
- **"Step 9"** is the re-test's final message (its step 5), with the
  same two sections and a draft under each essential question. The
  Round verdict clause names the essential questions open and the
  record's questions still unanswered, each only when above zero, and
  a `Question gate:` line counts how many were gated, how many were
  essential, how many the gate found answered on record, and whether
  the gate ran in code only mode.
- **The drafts and the claims check:** the round's claims check
  (`phase-4-report.md` section 4 in its round form, run by `retest.md`)
  reads every draft along with the round comment: the question sentence
  must be the gate's, and every fact must be in the gate's findings or
  the round's evidence.
- **An overrule** usually comes after the final message, when every
  STEP is DONE; the state file stays as it is and the gate does not run
  again. Asked for earlier (in the prompt, at a HOLD), the same drafts
  are written when the re-test writes its final message. An overruled
  question takes the user's wording, otherwise the question part of its
  line under "Questions not sent". A reminder draft for an UNANSWERED
  question of the record takes the question as filed, character for
  character, says it is a reminder, names the date of the comment that
  asked it, and has no "what was seen" line. One the record shows as
  already repeated is written again only on the user's explicit
  request, after saying when it was repeated. The draft of an overruled
  question that was not observed says what the change shows and that it
  was not seen happening. Check each draft against its source as the
  previous reading says, and hand it over with one line saying it is in
  no comment.
