<!-- Generated from shared/references/stack.md by tools/sync.mjs. Edit the source, not this copy. -->
# The stack: checking it, repairing in place, asking the user

Read by the session that owns a run: the orchestrator of a full run
(before the step 2 and step 3 leads, at step 0, and when a lead returns
`STATUS: stack`) and the re-test session (before its first runtime
item). A lead and a subagent do none of this: a lead returns
`STATUS: stack`, a subagent returns
`NOT RUN: <items>: STACK DOWN` (or another code of `run-brief.md`), and
the owning session acts. "This session" below means the owning session.

`<loader>` is `"<skill dir>/scripts/qa-config.mjs"` (an executable Node
script), run from inside the checkout under test. `<notes>` is the config's `notes.md` (the
`notes` path `<loader> where` prints).

## Who repairs

The stack is the user's. They start it with the config's `app.start`
before the run, and it stays theirs: no session of this skill starts,
stops, restarts, rebuilds, or resets a process, and none runs an install,
a build, a seed, or a container command on it (except the bounded diagnosis
start `references/rules.md` allows when the user asks for it, and the
start below when the config sets `app.restart`). The
branch's own migrations are no repair and no question: step 0 applies
them with `<loader> migrate` where the config allows it
(`references/step-0.md`, Ask at step 0). Nor is putting back what a
database newer than the branch dropped (A database newer than the
branch, below). The reason: a process this
session started is one the user cannot see or stop, and in an
unattended session (`claude -p`, the Agent SDK, CI, a cloud session)
Claude Code also stops a background command at its time limit unless it
was given a longer timeout, so it could die mid-run, while the user's
own does not. `app.restart` is the user's yes, given at setup, to the
one start a run makes: the loader runs it in a process group of its
own, outside Claude Code's background commands, and the final message
says how to stop it (Starting the app, below). The other exception is the in-place `app.repairs` of a home
config, which the user agreed to at setup (for example a command that
restarts one piece); a repo config's
repairs, its `app.migrate` and its database writes (`where` printed
`source: repo`) run only on the user's yes, asked once at step 0 with
the other questions (`references/step-0.md`, Ask at step 0) and never
mid-run: without that yes, an entry counts as no repair, the migrations
are not applied, and nothing is put back (A database newer than the
branch, below). This session may apply one of those, exactly as
written, each time its symptom comes back, as long as it helped the
last time; a repair that did not help is not tried again in this run,
and after three repairs in one run the next outage is a HOLD. It never
invents another. The loader's `start` may apply one of a home config's
repairs too, when the app is partly up (Starting the app, below): that
counts as one of these.

## The ground check

Two commands, from the repo root, each with `QA_GROUND_LOG` naming
`ground-check.log` next to the state file, where the loader records the
outcome (`state.sh` takes a `stack: ...` HOLD only on a failed check
recorded there in the last 30 minutes):

```bash
QA_GROUND_LOG="<state dir>/ground-check.log" <loader> health
QA_GROUND_LOG="<state dir>/ground-check.log" <loader> smoke
```

`health` runs every health check of the config and prints `ok <name>` or
`FAIL <name>: <output>` per line; exit 0 when all pass, 2 when any
failed, 5 when there is no usable config (as `smoke`'s 5, below). `smoke` starts a headless browser, signs in as the default user,
waits for the config's ready signal, and runs its probe. Give the Bash
call a timeout of the config's `app.ready.timeoutMs` (for
`smoke <user>`, that user's own `ready.timeoutMs` when it has one) plus
250000, at most 600000. The loader stops a smoke check itself at the
ready timeout plus 240000, so its exit code arrives before the tool
gives up, as long as the ready timeout is 350000 or less. Its exit code
says what failed:

| Exit | Meaning | What follows |
|---|---|---|
| 0 | the app answers, the sign-in holds, the page is ready, the probe passed | the stack is up: use it as it is |
| 1 | no browser could start (Playwright or its browser build missing) | not a stack repair: `HOLD (Chromium build missing)` with the step `<loader> where` makes plain (run /flawless:setup again, or `node <playwright>/cli.js install chromium` with the `playwright` folder it prints) |
| 2 | the app does not answer, the sign-in fails or does not hold (the ready page shows a signed-out visitor's sign-in page), or the ready page answers 401, 403 or 5xx | When it fails, below |
| 3 | the page never became ready, or the ready page answers another 4xx (a wrong ready path, or a route the branch renamed) | When it fails, below |
| 4 | the probe (a signed-in call) failed | When it fails, below |
| 5 | no usable config (none for this checkout, more than one, or one `check` rejects) | not a stack repair: `HOLD (config unusable)`, with the step: run `/flawless:setup`, or fix what `<loader> check` prints |

Both green: the stack is up. Skip `smoke` when the user skipped the
Playwright CLI (`PLAYWRIGHT CLI: missing, skipped by the user`); `health`
still runs.

Append one line to `<run folder>/alerts.log` for each ground check that
failed, each in-place repair applied, and each stack HOLD set: the time,
what failed, what was done. The leads and their subagents read it.

## When it fails

Name the cause first, so the user's step is the right one. Find out
whether the failing piece runs at all (`ps -eo pid,command`, or what
listens on its port), and when it runs, why it fails: the last 50 lines
of the log `<notes>` names for it, or the smoke's output. A piece that
runs and keeps failing (a restart loop, an error at boot) is named with
its error line and what that line points at (a key the app is refused
with, a missing file, a column), and the user's step is to fix that,
then restart it; "start the app" is the step only when nothing of it
runs. This holds at step 0 too, where the first message carries the
step, so the user can fix the real cause before they walk away.

Then match what failed (the `FAIL` lines, the smoke's exit and its one
line of output, the cause) against two lists, the config's `app.repairs` (each has a
`symptom`) and the Known failures table of `<notes>` (Symptom, What fixes
it, Whose step). Then:

- **A repair in `app.repairs` whose symptom matches**, or whose
  `checks` (health check names) are exactly the checks that failed,
  which matches without reading its symptom. Apply it in place,
  run its `command` from the repo root, then wait with `qa-wait.sh` on
  its `waitFor` check, bounded by its `boundSeconds` (Waits, below),
  then run the ground check again. An exit 124 from the wait, or a
  ground check still failing, means the repair did not help: the HOLD
  below, never a second try of that repair in this run.
- **A Known failures row whose fix is the session's, or a choice.** Do
  it and carry on: a row whose step is `session` (or `driver`, for a
  browser) is done in place; a row whose fix is a choice (apply or skip,
  reset or keep) takes the default the row names, or else the one that
  keeps testing, and is never a HOLD. A migration the branch adds that
  the database lacks is step 0's `<loader> migrate` command, `--head`
  (the sha the run records now) included, run once more now and read as
  step 0 reads it, unless the
  run's base is uncertain: then no migration is applied in
  this run, and the items that need it are ⬜ as `references/hosts.md`
  (The base sha) says. A column or a table the branch
  reads that a newer migration dropped is A database newer than the
  branch, below.
- **A ready page that answers an error.** `health` passes and `smoke`
  (or `smoke <user>`, below) failed with an `answered <status>` line
  (`/home answered 403: ...`). This bullet applies only when every piece
  of the app runs, the log `<notes>` names shows no error at boot (the
  crash at boot, below, wins), and no Known failures row matches, whatever
  its step. A 401 or 403 also needs the diff or a dirty file to touch
  that route, its guards, roles, permissions or the sign-in. A 401 or
  403 it does not take is that user's account, a step for the user's
  hands (a re-seed, or the user's entry in `users.list`): for the
  default user, whose page the ground check opens, Everything else (at
  step 0, a question naming that step); for another user (a lead's
  `BLOCKED: ready page: <status> for <user>: account` line), no HOLD and
  no question, since only that user's items wait on it: append the line
  to `blocked.md` and add `<status> for <user>: account` to the `ready
  page:` part of every later lead's `STACK:`; the final message's To do
  carries it (`comment-formats.md` 10.3, A seeded user to fix). That
  holds even when every remaining item needs that user: a user's
  account is never a stack HOLD. When the bullet takes the status (the
  diff touches it, or it is a 5xx): no repair, no restart,
  no HOLD, and who caused it is step 3's to find. Append the smoke's
  line and the log lines `<notes>` names for that moment to `alerts.log`
  and `blocked.md`, and send every later lead with `STACK: up (checked
  at <time>; ready page: <status> for <user>)`, one `<status> for
  <user>` per user, comma-separated (`lead-dispatch.md`). A migration
  the branch adds that was not applied (the base is uncertain, or
  `migrate` exited 1 to 4) and whose schema the log shows the page
  failing on adds `: migration <name> not applied` after that user. A
  later ground check whose smoke passes drops the default user from
  `ready page:`. A re-test: `retest.md`, its ground check. The default
  user is the ground check's; another user's comes from a lead's
  `BLOCKED` line (`phase-2-run.md`, the codes), with its `: account`
  when it is that user's account.
- **Everything else**, a step only the user's hands can take (start or
  restart a piece, install something). When nothing of the app runs
  (Starting the app, below, says what counts) and the config sets
  `app.restart` (`<loader> get app.restart` is not `false`), start it
  first and carry on once it is up. Otherwise, or when that
  start fails, set the STEP line of the step
  about to start or in progress to `HOLD (stack: <what failed>)`, naming
  the failing check or the matched Known failures row after `stack: `
  (`state.sh` takes no other stack reason), and ask in one message with
  the user's exact step: the row's fix when one matches; the config's
  `app.start` from the repo root when nothing of the app runs; else the
  cause named above and its fix, then a restart. Say what the checks
  showed, in a line or two.

Before a crash at boot, or a smoke that says `the sign-in did not hold`,
goes to the user, ask whether the branch breaks it. A crash the branch
causes (an error that points into code the diff changed, seen in a log
the notes name or in the smoke's output) is a finding, and so is a
sign-in that does not hold when the diff or a dirty file touches the
sign-in: say so in the HOLD with the lines, so the user can
fix it before they restart, and append it to `blocked.md` (the run's
blockers file, `SKILL.md` Leads) so it reaches the final message too.

When the user answers, set the line back to PENDING
(`state.sh <state file> resume <n>`) and run the ground check again:
green, carry on; nothing of the app running, start it when Starting the
app, below, allows it; else still failing, ask once more with what the check shows
now; when they say to skip it, the step's lead goes out with
`STACK: down`, and every item that needs the stack becomes ⬜ with
"stack was down". Never wait on the stack by polling: the user's answer
is the signal.

At step 0 of a full run (`references/step-0.md`, Ask at step 0), while
the step 1
lead works, every HOLD this section would set is a question to the user
instead, with no HOLD; the HOLD is set only when its step is about to
start and the answer is still missing.

## Starting the app

Only when the config sets `app.restart` (the user's yes at setup) and
nothing of the app runs: every health check failed. When the config
lists the pieces its restart command starts (`app.restart.starts`, a
list of health check names), nothing of the app runs when every check
on that list failed and every check the command needs passes:
the ones `app.restart.needs` names, else every other check. Those (a
database that stays up in a container, say) are not the command's to
start, so one of them down stays the user's step. A partly up stack is
never started over, since a piece still up holds its port, and nothing
is stopped; it goes to When it fails. The loader checks all of this
again before it starts anything, and says which case it found. When it
finds the app partly up, `start` applies, from a home config, the one
`app.repairs` entry whose `checks` are exactly the failing checks, if
there is one, as When it fails would.

1. `<loader> start --log "<run folder>/app-start-<k>.log"` (`<k>` is 1,
   then 2), from the repo root, with the Bash tool's timeout at 600000.
   It runs the restart command in a process group of its own, which
   outlives the call, and waits until every health check passes.
2. Exit 0 (`UP after <n> s; stop it with: ...`): record it, `; app
   started by the run at <time>: <the stop command>` on the state file's
   MIGRATIONS line in a full run (`state.sh <state file> field
   MIGRATIONS '...'`) or on the re-test's Stack line, and one line in
   `alerts.log`. Then the ground check, and carry on. Exit 0 with
   `REPAIRED after <n> s: ...`: nothing was started, so there is no stop
   command; it is one of the run's repairs (Who repairs), with its line
   in `alerts.log`. Then the ground check, and carry on. Exit 0 with
   `UP after <n> s; no stop command is known: ...` (the app runs in a
   container or a daemon): the same record, with `no stop command known`
   in its place. Exit 0 with
   `UP after <n> s: started by another run` or `UP already`: another
   session started it, so this run records no stop command, unless the
   line ends with `stop it with: kill -TERM -<pid>`: a start that was
   stopped, or ran out of time, launched that app and no run has named
   it, so record that stop command as this run's own start, as above.
   Then the ground check, and carry on.
3. Exit 2 (`NOT UP` or `EXITED`), exit 4 (`PARTLY UP`, or `NOT STARTED`
   when a piece the command does not start is down; a `PARTLY UP` that
   names an `app.repairs` entry is a repair that did not help, not tried
   again in this run), or a third outage in one run: the HOLD of When it fails, quoting what `start` printed,
   the last lines of its log, and the stop command when it printed one.
   A `NOT UP` line that ends `nothing started` waited for another
   session's start: this call ran no command and wrote no log, so quote
   the other run's log only when you know it. A `NOT STARTED` line with
   `stop it with: kill -TERM -<pid>` names an app an earlier
   start launched that still runs without passing its health checks: the
   user's step is to stop it with that command (or wait for it to come
   up), then say continue, never `app.start`, which would launch a
   second copy: with nothing of it running then, this session runs
   `start` again. An `EXITED` line with a stop command left a part of the
   app running, and so does a `PARTLY UP` followed by a `note:` with one:
   the user's step starts with that stop command, then the fix of what
   the log shows, and only then `app.start`.

At most two starts a run; a call that started nothing is none of
them. A `note:` before the `STARTED` line names an earlier start whose
server is gone and whose other processes (a watcher) still run: record
its stop command beside the new one, and the final message names both. The app a run started keeps running after the
run, and the final message names its stop command.

## A database newer than the branch

The local database can carry migrations the branch does not have: the
base gained them after the branch last merged it, or another branch ran
against the same database. When one of them dropped a column or a table
the branch still reads, each read of it fails (`column "<x>" does not
exist`, `relation "<y>" does not exist`) and the items that touch it
cannot run. This session puts the missing pieces back and the run tests
the branch as it is: never a question, and never a merge, a switch or a
reset (`references/rules.md`, The stack is the user's). It comes as a
`STATUS: stack` that quotes the row (`references/local-qa.md`, Known
failures), or as the ground check's failure.

1. **Confirm.** The error names a column or a table the branch's code
   reads, and a migration the database has recorded but the branch's
   migration folder lacks drops it (`<notes>` may say how to list the
   recorded ones; `git log --all --oneline -1 -- '*<migration>*'` finds
   where that migration came from). Anything else (a stale build, a
   column the branch's own migration adds) is not this case: follow
   its Known failures row, or the branch's migrations above. When no
   migration drops it and none adds it, the branch reads a piece that
   exists nowhere: a finding, and the re-dispatch says so, so the items
   judge the error as their result.
2. **Put each one back**, once, where database writes are allowed (the
   run's write mode `sandbox`) or a Known failures row of `<notes>`
   makes it the session's step (with a repo config, only after the
   user's yes to its database writes), by the means `<notes>` gives: a column
   as nullable with `ADD COLUMN IF NOT EXISTS`, a table as the dropping
   migration's own undo defines it (or the branch's model, when it has
   no undo) with `CREATE TABLE IF NOT EXISTS`. Never undone. Nothing
   else is changed: a renamed column, a changed type, or a value the
   branch needs that a newer migration removed stays as it is.
3. **Record it**: one line in `alerts.log`. In a full run, add
   `; put back for a newer database: <table.column or table, each>` to
   the state file's MIGRATIONS line (`state.sh <state file> field
   MIGRATIONS '...'`), so every later lead reads it and the final
   message names it (`references/phase-4-report.md`, On your behalf); in
   a re-test, the final message's Stack line names it
   (`references/retest.md`, Deliver).
4. **Run the blocked items again**, as local-qa.md's Known failures say
   (one re-dispatch of the lead that returned; in a re-test, one more
   try).

Where writes are not allowed and no row makes it the session's, nothing
is put back: the items it blocks are ⬜ with the error and the missing
piece, and the final message gives the put-back as the user's step.

## The stack flag: repair while the lead runs

A subagent that finds the stack down (a browser subagent, the reviewer)
appends a line to `<run folder>/stack-down` before it returns, and a
lead whose own check fails does the same; the lead then waits for this
session to act (`lead-brief.md`, Stack down mid-step). Each line starts
with the time as `date +%s` prints it. So while the step 2 or step 3
lead runs, this session keeps a watch on that file. In the turn it sends
the lead (a re-dispatch included), it first clears what an earlier
outage left (moves a `stack-down` aside, deletes `stack-hold`), touches
`<run folder>/watch-step-<n>`, and starts a background Bash task
described `qa-wait: stack watch for step <n>`:

```bash
bash "<skill dir>/scripts/qa-wait.sh" 3600 'test -s "<run folder>/stack-down" || test "<run folder>/<the step's output file>" -nt "<run folder>/watch-step-<n>"'
```

(the output file is `step-2-verdicts.md` or `step-3-audited.md`; the
`-nt` test against the marker ends the watch when this lead writes its
output, never on a file an earlier lead left). A lead sent with
`STACK: down` gets no watch: it runs no browser work. When the watch
ends:

- `stack-down` is there: run the ground check now, without waiting for
  the lead. A matching repair of `app.repairs` is applied as When it
  fails says; on a green check, move the flag aside
  (`mv "<run folder>/stack-down" "<run folder>/stack-down-$(date +%s)"`),
  append the outage to `alerts.log`, add one line to the stage ledger,
  `sh "<skill dir>/scripts/stage-ledger.sh" "<run folder>" <n> stack-repair 0 <minutes> - 0 0 0 0`
  (`<minutes>`: from the first epoch in the flag to now), and start the
  watch again. A smoke that fails only with an `answered <status>` line
  that When it fails sends to its ready page bullet (its migration case
  too) counts as green here: no repair, the flag moved aside, the lines
  in `alerts.log` and `blocked.md`. During step 2, the lead's items that
  need that page end ⬜, and its own smoke files the X line
  (`phase-2-run.md`, the codes). During step 3, also write the line to
  `stack-hold`: the lead returns `stack`, and you send it again at once,
  with no HOLD, with the new `STACK:` and its `RESUME:`, so its step 0
  adds the X line (`phase-3-audit.md`).
  No matching repair, or one that did not help: write the
  reason to `<run folder>/stack-hold` and leave the watch off; the lead
  returns `STATUS: stack`, and the HOLD of When it fails follows then,
  since a HOLD set while a lead runs would let `stop-check` pass.
- The bound passed while the lead still runs: start the watch again.
- Only the output file is newer than the marker: when it is this lead's,
  the lead has written its output and its browser work is over, so the
  watch stays off (started again, it would end at once on the same
  test); when it is not this lead's, touch the marker and start the
  watch again while the lead is in flight.

Once the lead has returned, stop a watch still running (TaskStop).
Before any later dispatch of that step's lead (after a HOLD, after a
repair under When it fails, or with `STACK: down`), clear the flag files
as above, so no
lead starts by waiting on an outage that is over.

## Waits

Every wait runs through `qa-wait.sh`, never a hand-written `until` loop
or a bare command, so it ends at its bound whatever the check does and
the harness always wakes the session:

```bash
bash "<skill dir>/scripts/qa-wait.sh" <max-seconds> '<check>'
bash "<skill dir>/scripts/qa-wait.sh" --once <max-seconds> '<command>'
bash "<skill dir>/scripts/qa-wait.sh" --idle <max-seconds> ['<check>']
```

The first polls every 2 s until the check exits 0, then exits 0 with
`qa-wait: ready after <n> s`, or 124 with
`qa-wait: timed out after <n> s`; the second runs a command once,
bounded, passes its output through, and exits with the command's own
status or 124; the third is a lead's pause between its tool calls
while its background subagents run (`references/lead-brief.md`, How
your subagents go out): it ends early when the optional check exits 0
and always exits 0, so a lead runs it at 240 s with the Bash timeout at
270000. The check or command is one shell string run with
`sh -c`; an attempt that hangs is killed with its process group at the
bound (at most 3600 s). In the orchestrator's session run it as a
background Bash task whose description starts with `qa-wait:` (a
Monitor only for a bound of 1,770 s or less, with `timeout_ms` at least
the bound plus 30000): that task is a wait, so the turn may end while
it runs, and the harness wakes the session when it returns. A
background loop or Monitor without the label is no wait: never end a
turn on one. A subagent, and a re-test session, runs it
in the foreground with the Bash tool's timeout raised above the bound
(the tool allows at most 600000 ms, so the bound stays under 580 s
there).

## Server errors

A server-side error is seen through the browser first: in the item's
browser, reproduce what the item did, then read the console errors and
the failing request's response body, which usually names the actual
error. When `<notes>` says where a piece's log lives (a file, or a
command that prints it), read its last 50 lines too. Conclude what is
broken, where, and whether it looks like a defect of this branch or a
hiccup of the local stack (the Known failures table). When only a log
the run cannot read could settle it, say so under `NOTES` with the item
and the time, so the user can read it in their own terminal.

## Never shut down

The run stops nothing. The stack stays up after the final message: as
the user left it, or, when the run started the app (`app.restart`, at
most twice), running, with its stop command in the final message's
On your behalf line.
