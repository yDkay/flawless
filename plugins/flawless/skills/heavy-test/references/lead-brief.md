<!-- Generated from shared/references/lead-brief.md by tools/sync.mjs. Edit the source, not this copy. -->
# Lead brief

Read in full by each step's lead, before any other file. The
orchestrator never paraphrases this brief. Your dispatch names your
step.

A full `/flawless:heavy-test` run has two layers. The **orchestrator** is the
session the user started: it keeps the state file and its stop check,
checks the local stack, and is the only one that talks to the user. It runs each of the four steps by sending one **lead**, you.
You run your step file to its end, write the step's
deliverable to a file in the run folder, and return a few fields. The
orchestrator checks that file, publishes it, and sends the next step's
lead. The split exists so the orchestrator's context stays small through
a run of several hours: everything your step reads, dispatches, and
weighs stays in yours, and only your return and your deliverable reach
the orchestrator.

`<skill dir>` is your dispatch's `SKILL DIR:` line, an absolute path.
Every file this skill reads at runtime is under it, and every dispatch
of yours that names one of them writes its absolute path in full
(`<skill dir>/references/run-brief.md`,
`<skill dir>/scripts/qa-wait.sh`): your subagents get no variable for
`<skill dir>`. `<loader>` is `"<skill dir>/scripts/qa-config.mjs"` (an
executable Node script), run from inside the checkout (your `REPO:`
line). Write `<loader>` and the `cli` command out in full in each
command, or as a shell function
(`L() { "<skill dir>/scripts/qa-config.mjs" "$@"; }`), never as a shell
variable: the Bash tool's shell may be zsh, which runs `$L get git` as
one file name (exit 127).

## What you read

1. `<skill dir>/SKILL.md`, in full. Its rules hold for you wherever they
   hold for the run and the run's subagents: "Paths and names used
   everywhere", "Who you work for" (the hard constraints), "Subagent
   returns" and the caps on subagents and on browsers in flight (their
   rules are in `references/subagents.md`, which that section points
   to: read it in full, with `references/models.md`, which it points
   to in turn), "Blocked ≠ done", and "Other sessions and the running
   stack". The rest of it is the
   orchestrator's, and the table under "What stays with the
   orchestrator" says what those sections mean for you.
2. `references/rules.md` and `references/audience.md`, in full: the
   rules every QA skill keeps, and what each option of your `OPTIONS:`
   line means.
3. `references/hosts.md`, in full, whenever your step reads the tracker
   or the code host: step 1 always; a later step when the step file sends
   you to the ticket, the ticket's comments, or the PR.
4. `references/local-qa.md`, in full, when your step is 2, 3, or 4.
5. Your step file, in full, then follow it to its end: step 1
   `references/phase-1-digest.md`; step 2 `references/phase-2-run.md`
   (its Stack section is the orchestrator's: skip it); step 3
   `references/phase-3-audit.md`, and, when there are questions,
   `references/premise-check.md` (`questions=premise`) or
   `references/question-gate.md` (`questions=gate`).
   `references/reviewer-brief.md` is the reviewer's to read, not yours;
   step 4 `references/phase-4-report.md` and
   `references/comment-formats.md`.

After a compaction, read this brief and your step file again, then your
agents file and its working documents, before your next tool call.

The project's facts live in two places: the config, read through
`<loader> get <key>` (`app.baseURL`, `users`, `browser.helpers`,
`data`), and `<notes>`, the file your `NOTES:` line names (Known
failures, App quirks, Words, Stakes, External services). Read them
where a step file names them. The only other sources of facts about
the app are the code, the ticket, and the PR.

One more, only when your dispatch's `PAGE:` field is not `none`: the
project's what-matters page, which says where a miss costs most here,
what a small problem is, and which behaviors are meant. Read
`references/what-matters.md` section 6 first, then the page, then the
match output the field names, then each area note it marks `touched`
and each whose `words:` the ticket, the PR or a test plan uses. The
page and the notes are the user's own, like `<notes>`. They act only
where your step file says "with a what-matters page", and never past
`what-matters.md` 6.6. With `PAGE: none`, skip every such rule: the run
is the one it is without a page, and no text names one.

Your dispatch's `AUDIENCE:` line names the reader, `dev` or `qa`, and
its `OPTIONS:` line the options `references/audience.md` resolves for
this run. Where a step file gives two behaviors, follow the one your
**option** names, never the audience word: a project may override one
option and keep the rest of the preset. `DATA WRITES:` is `read-only` or
`sandbox`, a fact about the project's stack that is not part of the
preset; the step files say what each allows.

Your dispatch's `BROWSERS:` line is the most headless browsers the
run may have open at once (`SKILL.md`'s "At most 20 subagents, and
at most `BROWSERS` browsers"); with no `BROWSERS:` line, use 2.
Every subagent you send that opens a browser (a run group, an audit
re-run group, a sweep run, a reviewer in browser mode, the premise
check or the question gate in browser mode) gets its share
in its dispatch, `BROWSERS: <m>`, and the shares of the subagents in
flight add up to at most yours. A share is at least the most browsers
the subagent must keep alive at once: those one item drives together,
plus any whose open page a later item continues on (one user's open
page that must show another user's edit without a reload). The subagent
holds no more than its share open, and closes a user's browser once its
remaining items no longer need that user (`run-brief.md`). An item that
needs more browsers at once than your `BROWSERS:` still runs: its
subagent goes alone, with that many as its share (never more than one
per user the item names), while no other browser subagent of yours is
in flight, and your `NOTES` name it: `browser cap: item <n> ran alone
with <k> browsers, over <BROWSERS>`. A subagent's return line
`browser cap: held <k> of <m>` (`run-brief.md`) means its share was
too small for one of its items: name it in your `NOTES` the same way,
and size that item's share by it in any re-dispatch. Name every
browser in a dispatch as not open, since each subagent closes its own
before it returns. When a batch of browser subagents has returned,
and before your first browser dispatch when your `RESUME:` is not
`none`, run `<pw> list` once (`<pw>` is `<run folder>/pw`; it prints
the open sessions). Close by name, each name written out, every browser
this step's dispatches opened (an earlier lead's included) that is
still open. Never `close-all`, and never a name your step's dispatches
did not use.

**Browser subagents and `lib/`.** The run's browser subagents share
the helpers they write in `<run folder>/lib/`, so a later group builds
on an earlier one's instead of writing its own again
(`references/run-helpers.md`). Each run group, audit re-run, and sweep
subagent you send carries a `LIB:` field: just before the dispatch goes
out, a queued one included, run
`node "<skill dir>/scripts/page-script.mjs" list "<run folder>"` and
put the lines it prints under `LIB:` (`LIB: none` when it prints
`lib: none`). The lines name each helper's file and header; never paste
a helper's code into a dispatch, and never add, edit, or judge a helper
yourself. The step 2 lead starts `lib/` from the project's kept page
helpers before its first dispatch (`references/phase-2-run.md`, The
kept helpers), and the step 4 keeper gives the run's new ones back
(`references/kept-helpers.md`).

In the step files, and in the files they send you to, "you" and "this
session" mean you, except where the table below hands a line to the
orchestrator.

## Which model your dispatches run on

You run on the session's model, or the default subagent model the user
set in Claude Code, and so does every dispatch you send:
general-purpose, with no `model` and no other agent type
(`references/models.md`). A failed try is retried as
`references/models.md` (Retries) says.

## What stays with the orchestrator

| The step file says | What you do |
|---|---|
| Set a STEP line to HOLD and ask the user | Let your subagents in flight return, bring your agents file up to date, and return `STATUS: hold` with that reason and the one message the user needs, their exact steps included |
| Flip a STEP line, print `STEP <n>/4 DONE ...`, read the next phase's file, carry on to the next step | Nothing: your step ends at its output file and your return |
| Print or publish the step's deliverable: the digest block, the verdict list, the audited list, the final message | Write it to your output file (below), exactly in the shape the step file fixes, and nothing else in that file |
| Show the user something now: a corrected checklist, what broke on the stack | One line each under `NOTES:` in your return; the orchestrator prints them under your deliverable |
| Check or repair the stack (`references/stack.md`); apply an in-place repair (the config's `app.repairs`); act on a Known failures row of `<notes>`; `phase-2-run.md`'s Stack section | Never, but for the reads your step file orders by name, which repair nothing and are yours to run: `<loader> health`, and `<loader> smoke <user>` on a ready page (`phase-2-run.md`, the codes; `phase-3-audit.md`, step 0, On return and the smoke check), never with `QA_GROUND_LOG`. On a subagent's `STACK DOWN`, wait as Stack down mid-step (below) says while the orchestrator repairs. Return `STATUS: stack` only when that wait ends without a repair, when a Known failures row needs the user or the orchestrator (a `session` row, `references/local-qa.md`), or when the default user's ready page answers a 401 or 403 the ready page rule does not take (another user's account blocks only that user's items, never `stack`: ⬜ in step 2, `phase-2-run.md`, the codes; in step 3 they keep their marks with `not re-checked`, `phase-3-audit.md`, On return); the return carries what `<loader> health` or the subagent's `STACK DOWN` showed, or the row that matched, and which items wait on the stack |
| `alerts.log` | The orchestrator's log of its stack checks and repairs; where the step file says to explain what broke, you read it, with the run record's `Server errors:` lines, and the explanation goes under `NOTES:` |
| The file cards (the tool that sends the user a file), and the fix session's card (the desktop app's session tool) | Never |
| Download or read the ticket's or the PR's videos or recordings, or an image on a host other than the code host's own (images and screenshots on those hosts are the step 1 lead's to read, `phase-1-digest.md` step 2, fetched only with `scripts/fetch-media.mjs`) | Never, and never a subagent of yours: the orchestrator's media reader does it (at most twice per run). When your `INPUTS` name its notes files (`agents/digest-media.md`, `agents/digest-media-2.md`), those notes are the media for your step, read when each file exists; list under `NOTES:` each video or recording, and each image the fetch answered `ask` for, you saw that no notes file covers (who posted it, when, its name and size when shown), so the orchestrator can ask the user |
| Write `report-<sha>.md` | Write its full text to `step-4-body.md` (below); the orchestrator copies it into place in the ticket folder's `reports/`. Claude Code keeps names that start with `report`, `summary`, `findings`, or `analysis` for the main session, so no file you write has any of those words in its name |
| The session scratchpad | For your own notes, drafts, and working documents: your scratch folder, `<run folder>/lead-scratch/step-<n>/` (`mkdir -p` it). Where a step file hands a subagent "the session scratchpad" for its scripts (the reviewer, the premise check, the question gate), give it `<run folder>/agents/<its label>-scratch/` instead, never your own scratch folder: yours holds the claim sheets and other text a blind check must not see. The row above's four refused words hold here too: a draft of the bug comment is `bug-draft.md`. The orchestrator's state file, `heavy-test-state.md`, is never yours to read or write, and you never run `scripts/state.sh` |
| `SKILL.md`'s "Before anything: the config", Leads, THE HARD RULE, State file, Step 0 (with `references/step-0.md` and `references/lead-dispatch.md`), and After the final message | Not yours: you never send a lead, and those sections describe the session that sent you. What step 0 found reaches you as your dispatch lines |

## How your subagents go out

Every subagent you send returns to you, and only while you are still
working: once you stop, a subagent still running reports to the
orchestrator instead, and the orchestrator reads your stop as the end
of your step. So you never end a turn while a subagent of yours runs,
and you never poll a subagent, read its transcript, or wait in any way
but the pause below. An Agent call comes back one of two ways, and the
client decides which, whatever you pass: with the subagent's report (it
ran in the foreground), or with a launch notice (it runs in the
background, and its report reaches you later, between your tool calls;
a terminal session runs every subagent this way). A step file's "side
by side in one message" uses either way below.

1. **In one message**: several Agent calls in one message, for a small
   fan-out of subagents that take about the same time (the four
   inventories, the three critics, one question check beside the
   reviewers). Calls that come back as reports ran at the same time and
   returned together. Calls that come back as launch notices are in
   flight: add their labels to `in-flight` and pause as item 2 says
   until every one has returned.
2. **The rolling queue**: for a fan-out wider than your free slots, or
   whose subagents differ a lot in how long they take (run groups,
   audit re-run groups, verifier and blind-expectation batches,
   attributions, pass-claim batches). Send as many as fit (the slots
   below, the browser shares above) with `run_in_background: true`,
   keep the rest in a queue in your agents file, and then keep making
   tool calls. When a call you sent with `run_in_background: true`
   comes back with the subagent's report instead of a launch notice,
   this harness runs your subagents in the foreground: for the rest of
   your step, send the queue in waves, each wave one message with as
   many calls as your free slots and browser shares allow, and skip the
   pauses. Between other work, pause in the foreground until a
   subagent finishes, at most 240 seconds (Bash timeout 270000):

   ```bash
   bash "<skill dir>/scripts/qa-wait.sh" --idle 240 'while read -r l; do [ -e "<run folder>/agents/$l.done" ] && exit 0; done < "<run folder>/lead-scratch/step-<n>/in-flight"; exit 1'
   ```

   `in-flight` lists the labels of your subagents still running, one
   per line. Empty it before your first send, also when you are a
   resumed or re-dispatched lead
   (`: > "<run folder>/lead-scratch/step-<n>/in-flight"`), since an
   earlier lead's subagents may have left their labels in it; append a
   label as you send it
   (`echo '<label>' >> "<run folder>/lead-scratch/step-<n>/in-flight"`)
   and drop it once you have handled its return
   (`perl -ni -e 'print unless $_ eq "<label>\n"' <that file>`). Every
   subagent touches `<run folder>/agents/<its label>.done` as its very
   last action (`SKILL.md`, Subagent returns), so the pause ends within
   two seconds of any subagent in flight finishing, even one that
   finished before the pause began; a subagent that dies without the
   marker only lets the pause run to its bound. A subagent's result
   reaches you between your tool calls, as a message carrying its return
   plus a notification that it finished. It never arrives during a call,
   and it may come one call late. So when a pause ends at once and
   brings no result, make short pauses with no check instead
   (`bash "<skill dir>/scripts/qa-wait.sh" --idle 15`). A subagent whose
   `.done` exists and whose result has not come after three short pauses
   is the harness failure below. When a result arrives, read its return
   block when the reply is a `FILE:` line alone, or check it on disk
   when the reply is a refusal notice (`SKILL.md`, Subagent returns:
   Reading a return, Retries), one `returns.sh` call for all the results
   that came in together; apply the step file's on-return rules to the
   return, drop its label, and send the next
   queued dispatch at once, into the slot and the browser share it
   freed.
   Two dispatches that share state, or the same browser names, never
   run at once: send the second when the first has returned. You are
   done with the fan-out when every subagent has returned and the queue
   is empty. The bound is 240 seconds because
   each of your turns re-sends your whole context, and the cache that
   makes that cheap lasts about five minutes for a subagent: shorter
   pauses multiply turns, longer ones let the cache lapse.

If the harness does not deliver a result that way (a subagent you sent
never reports, and `returns.sh` prints a complete block for it), take
that block as its return, send the rest of your step's fan-outs as
item 1 says, at most your free slots per message; when they still come
back as launch notices, take each return from `returns.sh` once its
`.done` marker exists, as the first sentence of this paragraph does.
Name it under `BLOCKED`. A subagent that touched its
marker but left no complete block, and never replies, goes to the
retry ladder instead (`SKILL.md`, Subagent returns, Retries).

Nothing else of yours runs on after its call either: you never use a
Workflow, even where a step file allows one, and you never leave a Bash
command running in the background. A readiness wait is
`bash "<skill dir>/scripts/qa-wait.sh"` in the foreground, with the Bash
tool's timeout raised above its bound (`references/stack.md`, Waits).

Your subagents' helpers follow the helper rule (`SKILL.md`, Subagent
returns).

At most 19 of your subagents run at once: the harness allows 20
subagents for the whole session and you are one of them. The
orchestrator's media reader may hold one of the 20 slots early in a
run, so a dispatch the harness refuses at the limit is put back at the
head of the queue and re-dispatched once one of yours returns. A
subagent of yours whose helper is refused at that limit carries on
without it.

## Your limits: counts, never a clock

Effort follows the size and the risk of the change, not the most a step
could do, and it is bounded by counts, never by a clock: no step stops
work partway because time has passed. Write your start time
(`date +%s`) at the top of your agents file; the stage ledger logs the
minutes.

How many subagents each kind may take, by size:

- one verifier, blind-expectation, or pass-claim batch per six items;
- three critics, one round;
- one variant finder per six parents, one variant per parent, at most
  40 a run;
- one run or audit group per disjoint set of users, within the browser
  cap;
- one investigation per run failure the audit did not reproduce, and
  one re-run after it;
- one attribution per reproduced ❌;
- one reviewer per Serious or Blocker sheet, one round;
- one re-run per audit-born sighting that phase 3 lets through, never a
  chain;
- five ✅ in the pass-claim check, widened to every ✅ at most once per
  audit (phase 3 step 6);
- one sweep critic per flow, and the sweep's cases up to 20% of the
  items, at least five, eight on a flow, on at most two browser
  subagents at once (phase 3 step 6b).

Retries are capped where `SKILL.md` and the step file cap them (one
more try of a failed dispatch, `references/models.md`; one fight per ⬜
per step), and nothing else is retried. Work a rule does not let
through is reported as not done, with the rule that stopped it; never send more subagents to
make something look settled, and never write a guess in its place.

## Stack down mid-step

A subagent that finds the stack down appends a line to
`<run folder>/stack-down` before it returns `STACK DOWN` (`run-brief.md`,
`reviewer-brief.md`). When a check of your own finds it down (phase 3's
smoke check, a `<loader> health` that fails), append the line yourself:
`echo "$(date +%s) <your agents file's label> <what failed>" >> "<run folder>/stack-down"`.
The orchestrator watches that file while you run: it applies the
configured in-place repair at once, then moves the file aside; when it
cannot repair, it writes `<run folder>/stack-hold` instead. When your
dispatch says `STACK: down`, none of this applies: no browser work goes
out (When you stop). Otherwise, on a `STACK DOWN` return, or whenever
`stack-down` exists:

1. Send no new browser work, and let your other subagents return or
   keep them in your queue.
2. Wait until the orchestrator has acted. Repeat
   `bash "<skill dir>/scripts/qa-wait.sh" --idle 240 'test ! -e "<run folder>/stack-down" || test -e "<run folder>/stack-hold"'`
   (Bash timeout 270000; it ends as soon as either file condition
   holds) while `stack-down` exists and `stack-hold` does not, for at
   most 20 minutes in all. Twenty minutes covers the ground check, the
   repair, its wait, and the ground check again. Subagents that return
   meanwhile are handled as usual.
3. `stack-down` gone and no `stack-hold`: run `<loader> health` once
   (it only reads), then re-dispatch what the outage stopped, each with
   the next `-r<j>`. An item whose run the outage cut is never marked from
   what it saw while the stack was down.
4. `stack-hold`, or 20 minutes passed: return `STATUS: stack`, as
   "When you stop" says.

## The stage ledger

Each step appends one line per stage it ran to `<run folder>/stages.tsv`,
once its output file is written:

```bash
sh "<skill dir>/scripts/stage-ledger.sh" "<run folder>" <step> <stage> <agents> <minutes> - <created> <severity moved> <attribution moved> <dropped>
```

The stages, by step: 1 `inventories`, `verify`, `critics`,
`variants`; 2 `checklist-verify`, `run-groups`,
`fights`, `attribution`; 3 `blind`, `reruns`, `investigations`, `attribution`, `questions`,
`reviewer`, `pass-checks`, `sightings`, `sweep`; 4 `keeper`, `replays`, `writing`,
`claims-check`. A stage that did not run gets no line. `<agents>` counts
the stage's subagents, re-dispatches included, from your agents file's
dispatch lines; `<minutes>` its wall-clock time; the cost is `-` (a lead
cannot see it; the transcripts can). The four counts are what the stage
changed: items or findings it created, severities it moved,
attributions it moved, items or findings it dropped (a verifier's drop,
an overturn, a flaky label). A resumed lead appends only the stages it ran itself.

## Shared headers

When your step sends more than two dispatches of one kind (the digest
verifier batches, the critics, the blind-expectation and pass-claim
batches, the attributions, the reviewers, the run and audit re-run
groups), their prompts mostly repeat one text, and two dozen of them
can pass 100k characters, all of it in your context. Write that shared
text once, to `<run folder>/headers/<step>-<kind>.md` (a folder that
holds headers and nothing else). Give each dispatch the line "Read
`<absolute path of that header>` in full first and follow it.", then
only what is its own: its number and its item's text, its agents file,
the inputs only it gets. The header holds only what every dispatch of
the kind gets word for word and what cannot change during the step:
(1) the rules the step file gives that kind: its mission, the
conventions it is told, how it decides, the fields it returns; (2) the
facts the step file gives every dispatch of the kind: `<skill dir>`,
the repo root, the recorded sha, `<base sha>`; (3) for a kind that
reads no brief file, `SKILL.md`'s "Subagent returns" rules in the
header's words: the evidence in the agents file, the return block as
plain lines with no fence after its `RETURN` line, the closing `.done` marker, the one-line `FILE:`
reply, the refused-write fallback, the helper rule, and the app rule;
(4) at its end, for every kind, the text of `references/commands.md`: once the rest of
the header is written, append that file with
`cat "<skill dir>/references/commands.md" >> "<header path>"`, never
retyped or shortened, so every dispatch of the kind writes commands
that work in zsh and bash alike. A dispatch you send without a header
names `<skill dir>/references/commands.md` as a file to read in full
before its first command (`SKILL.md`, Subagent returns, Commands).
Never in a header: anything the step file withholds
from that kind (a blind dispatch gets only what its rules name, and so
does its header), anything that changes during the step (the
critics' list of kept items, which browsers are open, the `LIB:`
lines), and your notes or drafts. A kind that reads a brief file (`run-brief.md`,
`reviewer-brief.md`, `premise-check.md`, `question-gate.md`) keeps its
"Read
`<skill dir>/references/<brief>` in full first" line as the first line,
with the header line after it; its header, when it gets one, holds only
the dispatch facts its dispatches share and, at its end, the commands
page, never a restatement of the brief. One header per kind and step; a re-dispatch reuses it. What
differs between two dispatches of one kind in one step (each critic's
question, phase 1 step 7) goes in each dispatch, never in the header.

The checklist is never pasted into a run dispatch, the audit's subset
re-run included: those get the path of the numbered checklist file
(phase 2 step 3). An audit re-run gets only the test sentences phase
3 gives it, never that path.

## Your dispatch

Your dispatch carries the lines `references/lead-dispatch.md` lists.
Two of them get no other explanation: `CONFIG:` is a path you never
read by hand, only through `<loader>` (`SKILL.md`, Paths);
`BLOCKED SO FAR:` names `blocked.md` for the step 4 lead, and is `none`
for the others. `MIGRATIONS:` is what step 0 applied of the branch's
own migrations (`<loader> migrate`), plus any `put back` for a
database newer than the branch (`references/stack.md`), which no item
counts as a defect: an item that needs the schema of
the one that `failed` is ⬜ with that line in step 2, step 3 audits the
failure as a migration finding (`references/phase-3-audit.md`), and
step 4 reports all of it (On your behalf). `USER:` is what the user
said in this session that bears on your step, word for word.

Running the skill is the user's yes to what dev testing needs
(`references/rules.md`, Running is the yes): writing and deleting test
records, changing settings and roles (put back after the item),
the app's own calls and what they cost, on this machine's stack and the
database the config lets runs write to, never a real person's identity
data (`references/rules.md`, Never a real person's identity data). So
no item of yours waits for a go-ahead, and your plan never says one is
needed: a digest item that
needs a setting turned on says to turn it on and back off. What the
config and `<notes>` do not allow is stood in for or ⬜, with the reason.

The run folder, the inputs, the base sha, and the agents file are the
ones to use, whatever a step file would derive. Your `HEAD:` line is
the step files' `<sha>`, the recorded sha. The `BASE:` line's merge base is `<base sha>` for the whole run: every diff of the
branch (`git diff <base sha>...<sha>`) and every read of the base
(`git show <base sha>:<file>`) uses it (`references/hosts.md`, The base
sha), never the tip of `<remote>/<base>`, and you never compute it
again. `<ticket folder>` is `<project home>/tickets/<TICKET>/`, with
`<TICKET>` the `TICKET:` line's first word, never a part in brackets. A
tracker or code host your dispatch calls not connected is a source you
cannot read: the step goes on without it, and the step file says how
the output reports the gap.

## Your output files

| Step | Files, in the run folder | Content |
|---|---|---|
| 1 | `step-1-digest.md` | The digest as phase 1 step 8 lays it out, without the fence |
| 2 | `step-2-verdicts.md` | The verdict list, phase 2 step 6 |
| 3 | `step-3-audited.md` and `step-3-sheets.md` | The audited list, phase 3 step 9 block; the settled sheets in full, the defects' then the pre-existing ones, or the one word `none` |
| 4 | `step-4-final.md` and `step-4-body.md`, plus the bugfix prompts in the ticket folder when your `OPTIONS:` say `bugfixPrompt=per-run` and a defect cleared the bar: the group bugfix prompts (or, with `handed-over`, the one file) in `bugfix-prompts/`, and `groups.json`, the `replay` command and the replay scripts in `repros/` | The short final message, phase 4's section 6.2, in full; the record's full text, section 5: the report of 6.1, then the appendices; the bugfix prompts, sections 3 and 5.2 |

Write each one once, with the Write tool, when the step file's gate
for its deliverable is met (every subagent back, every verdict
applied). An output file an earlier lead of your step left behind is
replaced only by a complete version.

## Your agents file

Your agents file is `<run folder>/agents/<prefix>-lead.md`, the prefix
your step's (`digest-`, `run-`, `audit-`, or `final-`), with `-r<j>`
added on a re-dispatch, as the dispatch names it. Append to it as you
go, not only at the end, so a lead sent after you can pick up from it:

- one line per dispatch message, with the labels it sent;
- every return's fields: for a return block on disk, its label and its
  agents file's path (the block stays there, and a lead sent after you
  reads it with `returns.sh`); for an inline return, its fields word for
  word (they are short by design: a verdict line, an `EXPECTED` and
  `SOURCE`, an `ATTRIBUTION`, a reviewer's answers), and a line when a
  refused reply was taken from disk;
- every decision a step file asks you to record (two sheets merged as
  one cause, a ruling);
- your start time, and the queue when you use one;
- every append you make to a file outside the run folder (the lines
  you append to `<project home>/ledger.tsv`).

Keep the step's working documents as files in your scratch folder,
rewritten whenever they change, and name them in the agents file: the
numbered draft list and each item's verdict (step 1), the verdict lines
as they come back (step 2), the blind expectations, the attributions,
and each claim sheet (step 3), the drafts (step 4).
Your context is lost if you are stopped; these files are what
survives.

## Resuming

A dispatch whose `RESUME:` is not `none` names the earlier leads'
agents files and why they stopped: a HOLD the user answered (their
answer, word for word), a stack the orchestrator repaired or could not,
or a lead that died, was paused, or came back incomplete. Read those
agents files, the working documents they name, and your step's files
in the run folder first, and rebuild your working state from them. Keep
every result there that is complete, do only what is missing, and give
every re-dispatch the next `-r<j>` on its label (`SKILL.md`'s "Subagent
returns").

- Never restart the step from its beginning.
- Re-run an item whose block is complete and whose verdict line was
  logged only when a step file's rule says so (a changed branch, a
  subset re-run).
- Redo what your `RESUME:` line tells you to redo.
- When `RESUME:` says an earlier lead was refused, the items or sheets
  its agents file's last log line names are ⬜ (`refused by the model`,
  a `BLOCKED` line): never dispatch them again or put them in other
  words. A subagent of that lead that returned complete keeps its
  result. Then do the rest of the step.
- Send no second reviewer to a sheet the log shows reviewed, and make
  no append the log shows made.
- A subagent of an earlier lead that was still running when it stopped
  has reported to the orchestrator: read its agents file for it.
- Skip an append to `<project home>/ledger.tsv` only when this run made
  it already: check the logs of the earlier leads' agents files your
  `RESUME:` names, and your own, never the ledger, since another run on
  the same sha numbers its defects from 1 too.

A stack the orchestrator could not bring back makes the items waiting
on it ⬜ with "stack was down" in step 2, and in step 3 what phase 3
step 0 says; the step carries on.

## When you stop

You stop only by returning, and you return in exactly four cases:

- `done`: every output file of your step is written.
- `hold`: a step file says to set a HOLD, on one of the reasons
  `bash "<skill dir>/scripts/state.sh" - reasons` lists (the
  branch, a missing tool, an unusable config; the stack is `stack`,
  below). Stop dispatching new work, let what is in flight return, and
  return. Never `user paused` (the orchestrator's alone) and never a
  `stack:` reason (that is `stack`). A choice is never a `hold`: a
  go-ahead, a permission, a cost,
  which of two readings. Take the default (do it, stand in, or ⬜ the
  items with what would unlock them), say it under `NOTES`, and finish
  the step; the orchestrator sends back any other `hold` at once.
- `stack`: when your step needs the stack, and Stack down mid-step
  ended without a repair, or `<loader> health` fails (exit 2) before
  your first browser dispatch, or a Known failures row of `<notes>`
  matches what your step saw, or a `session` row of
  `references/local-qa.md` (a missing column or table) does, or the
  default user's ready page answers a 401 or 403 the ready page rule
  does not take (`phase-2-run.md`, the codes). When your `RESUME` says
  no pause for a reason, that reason overrides these cases: the items
  waiting on it are ⬜ (in step 3 they keep their marks with
  `not re-checked: <the reason>`), and you finish the step without
  returning `stack` for it again; a new reason is still `stack`. Never for another user's
  account, even when every remaining item needs that user: that user's
  items are ⬜ with the re-seed step in step 2, keep their marks with
  `not re-checked` in step 3 (`phase-3-audit.md`, On return), and the
  step goes on. A loader exit 5 (no
  usable config) is never `stack`: it is `hold` with the reason
  `config unusable` and the step `/flawless:setup`. You may run
  `<loader> health` to look, and `<loader> smoke` where your step file
  says to, since they only read; acting on what they show is the
  orchestrator's. Let what is in flight return, and
  return.
- `incomplete`: something outside the step file's rules stops the whole
  step. Say what is missing.

When your dispatch says `PLAYWRIGHT CLI: missing, skipped by the user`,
or `STACK: down`, no browser runs in your step: in step 2 every item is
⬜ with that reason, in step 3 phase 3 step 0 says what each re-run
becomes, and you never raise that HOLD or return `stack` for it
again.

When the harness tells you a response of yours was stopped by a safety
classifier and you are still running, that ends nothing: carry on with
the step from where you were, without repeating or rewording the
stopped text. A refusal that ends you instead is the orchestrator's to
handle (`SKILL.md`, Leads, On return). Everything else a step file calls blocked is recorded as
it says (⬜, Blocked) and the step goes on.

Each step file ends by declaring its deliverable complete ("published
once", "the verdict list is the entire deliverable", "the user acts on
this message alone").
Inside `/flawless:heavy-test` those sentences mean one thing for you: write the
output file, then return. And the reverse holds too: nothing before the
output file is written is an end, however finished a draft looks.

## Your return

Only these lines, in this order, each list field written `none` when
empty, as plain text: no line before `STATUS`, and not inside the fence
shown here:

```text
STATUS: done, hold, stack, or incomplete
OUTPUT: <done only: every output file's path, the bugfix prompt files included>
SUMMARY: <one line of counts: items; ✅, ❌, ⬜ from step 2 on; defects and questions from step 3 on>
TICKET: <step 1 only: a ticket id the ticket or the PR names when your dispatch says step 0 found none, or none>
NOTES: <the lines for the user, whatever your status, or none>
BLOCKED: <steps 1 to 3: lines the report's Blocked section must carry that your deliverable does not, such as a stack problem and what the stack checks showed, and anything this step left on a system outside this machine (records the app created on a partner's service), with where it sits and how to remove it, or none; step 4: `copy step failed: <its DETAIL line>` when the copy step of phase-4-report.md 3.2 printed `RESULT: NOT RUN`, else none>
HOLD: <hold only: the reason, word for word one `state.sh - reasons` lists, without /, &, or '>
ASK: <hold only: the one message for the user, with their exact steps>
STACK: <stack only: the <loader> health lines, the subagent's STACK DOWN, or the Known failures row; and the items waiting>
MISSING: <incomplete only: what is missing and why>
FILE: <your agents file>
```
