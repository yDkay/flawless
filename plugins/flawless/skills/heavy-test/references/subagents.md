<!-- Generated from shared/references/subagents.md by tools/sync.mjs. Edit the source, not this copy. -->
# Subagent returns, and the caps on what runs at once

Read in full by the orchestrator of a `heavy-test` run or re-test,
and by every lead, before the first dispatch.
Each skill's `SKILL.md` points here from its own "Subagent returns"
section, so a rule that names "SKILL.md's Subagent returns" means this
file. "A run" below is either of the two. `<skill dir>`, `<run folder>`,
and `<TICKET>` are the names the skill's `SKILL.md` gives.

## Subagent returns

Every subagent a run sends goes out through the Agent
tool with no `model`, so it runs on the session's model, or on the
default subagent model the user set in Claude Code
(`references/models.md`): the step leads as `flawless:lead`
(`references/lead-dispatch.md`, The lead type), every other one as
general-purpose.

Each subagent writes its evidence to `<run folder>/agents/<label>.md`
(in a re-test, the `<retest folder>` that `references/retest.md`
makes): for each item, what it read or ran (file:line, quoted code,
each command and its output) and what that showed. `<label>` starts
with the phase (`digest-`, then `run-`, `audit-`, `final-`, or `retest-`) and
names the dispatch (`digest-verify-7`, `run-group-1`,
`audit-reviewer-D2`, `retest-fixcheck-3`); a re-dispatch adds `-r<j>`,
so no dispatch writes a path an earlier one wrote. The Agent tool's
`description` is the label with ` (<TICKET>)` after it; the leads and
the media reader keep the descriptions `references/lead-dispatch.md`
and `references/step-0.md` give them.

**The return block.** A return is only the fields its dispatch names,
each empty list field `none`, ending with the line `FILE: <that path>`,
written as plain lines, never inside a code fence (a fence a brief shows
around an example is not part of the block).
The subagent writes it as the last part of its agents file, after a
line that reads exactly `RETURN`; then touches
`<run folder>/agents/<label>.done`, the marker a lead's rolling queue
wakes on; then replies with only its `FILE:` line. A `NOT RUN` return
goes the same way. When the agents file cannot be written, it touches
the marker and replies with the whole return instead (an inline
return), never writing the file through Bash or another tool. A step
lead always returns inline (`lead-brief.md`, Your return).

**The helper rule.** A subagent that a lead or a re-test sends never
sends a helper of its own with `run_in_background: true`. When the
helper's call comes back with a launch notice instead of its report (a
terminal session runs every subagent in the background), the report
arrives later, between the subagent's tool calls. Until it has, the
subagent keeps working or pauses with
`bash "<skill dir>/scripts/qa-wait.sh" --idle 60` (Bash timeout 90000),
and never writes its return block, touches its marker, or ends its turn
(in a terminal, its SubagentHandback call): one that does is reported
as finished with a partial return, and its helper's result reaches no
one.

**The app rule.** A subagent reads the app's code and never runs it:
it starts no copy of the branch or the base (in-process, on another
port, or by its tests), and nothing it runs reaches the app but the
browsers and scripts its brief or dispatch names. How the base behaves
is read with `git show <base sha>:<file>`. A sign-in goes only through
the loader, by the config's `login` (`browser.mjs` and the clip runner
call it), never with a password from the repo's seed data or anywhere
else, typed or put in a script (`references/rules.md`, This machine
only, The stack is the user's, and Plain words for a sign-in).

A dispatch whose subagent reads no brief file states these rules in its
own words (the agents file and what goes in it, `none`, the return
block, the marker and the one-line reply, the inline fallback, the
helper rule, the app rule), or its kind's shared header does. A lead
reads this section itself, and the kinds that read `run-brief.md`,
`reviewer-brief.md`, `premise-check.md`, or `question-gate.md` get the
rules from that file.

**Commands.** Every subagent gets `references/commands.md`, the page
that keeps its shell commands working on any Mac, word for word and
never paraphrased: a shared header ends with it
(`references/lead-brief.md`, Shared headers), and a dispatch sent
without a header names
`<skill dir>/references/commands.md` as a file to read in full before
its first command, right after its brief line, or first when it reads
no brief. This holds for a lead's dispatches, a re-test's, and the
ones the orchestrator sends itself (heavy-test's media reader).

**Reading a return.** A reply that is a `FILE:` line alone is a return
on disk: read its block with
`bash "<skill dir>/scripts/returns.sh" <agents file> ...`, one call for
the returns that came in together. A reply that holds the fields is an
inline return, read as it stands. Beyond the block, the session that
sent a subagent opens its agents file only when a rule needs what it
holds, and then only that part.

**Retries.** A reply that is only the platform's refusal notice, or is
empty, is checked on disk first: when `returns.sh` prints a complete
block for its agents file, that block is the return. An empty reply
with no complete block, a `FILE:` reply whose block is not complete,
and a return that misses a field are sent again as
`references/models.md` (Retries) says. A refused reply with no complete
block is never sent again: its work is blocked. A lead is the exception
(Leads, On return).

## At most 20 subagents, and at most `BROWSERS` browsers

The harness allows 20 subagents in flight for the whole session,
counting the leads' own subagents and theirs, and refuses a dispatch
past that: a refused dispatch is lost work, to notice and send again.
A run also keeps at most `BROWSERS` headless browsers open at
once, the number `<loader> browsers` prints at step 0, because a dev
stack next to more of them starves and fails healthy items. A lead
shares them out (`references/lead-brief.md`). The one way past it is
an item that needs more pages alive at once than `BROWSERS` (one
user's open page that must show another user's edit without a
reload): it runs with that many, one per user it names, while no other
browser subagent is in flight, and the step's `NOTES` name it with the
count. Closing a page that item needs to fit the cap would turn a
broken live update into a pass.
