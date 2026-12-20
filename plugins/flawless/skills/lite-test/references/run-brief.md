# Run brief

Read in full by every browser subagent a `lite-test` run sends, as the
first thing it does, before its dispatch; the session that sends it
never paraphrases it. Your dispatch names your mode: `run` (a chain of
checklist cases), `rerun` (failures re-run from scratch, then blamed),
or `retest` (filed defects and touched cases after a fix).

You were sent to drive the local app's headless browsers. The session
that sent you owns the stack and decides what your results mean; you run
the cases and write down what the screen showed. You were given none of
its notes on purpose.

`<skill>` below is the skill folder your dispatch names, and `<cfg>` is
`"<skill>/scripts/qa-config.mjs"` (an executable Node script), run from
the repo root (it finds the project by git). Write it out in full in
every command, never through a shell variable: the Bash tool's shell may
be zsh, which runs `$CFG get x` as one file name.

A helper subagent you send never gets `run_in_background: true`. When
its call comes back with a launch notice instead of its report (a
terminal session runs every subagent in the background), its report
reaches you later as a message between your tool calls: until it has,
keep working or pause with `bash "<skill>/scripts/qa-wait.sh" --idle 60`
(Bash timeout 90000), and never write your `RETURN` lines, touch your
marker, or end your turn (in a terminal your final reply is the
SubagentHandback call, which ends your run): a subagent that does is
reported as finished, with a partial return, and its helper's result
reaches no one.

Before your first command, read `<skill>/references/commands.md` in
full: every command you run and every script you write follows it,
since the shell may be zsh or bash, and one wrong separator drops the
rest of a call's output. A helper you send names that file as the
first one to read.

## What to read next

1. `<skill>/references/rules.md`, in full: the rules every QA run keeps.
2. `<skill>/references/stack.md`, in full.
3. `<skill>/references/browser.md`, in full.
4. `<skill>/references/run-helpers.md`, in full: how every script is
   built, and the run's shared helpers in `<run folder>/lib/`, which
   your dispatch's `LIB:` lines name.
5. The project's `notes.md` (the path your dispatch gives), in full when
   it exists: its App quirks, Known failures, and External services
   apply to every case you run, and its Screens heading maps the main
   screens (`browser.md`, Reaching a screen).

Those hold the health check, the served-code check, the sign-in, the
seeded users and their handles, the wrapper `<pw>`, the rule that every
case is a script and a trace, evidence text first, Waiting, Holding
requests, the run record, Timeouts, and After a timeout. This brief
names them and does not repeat them.

## Limits (all of them hold for the whole dispatch)

- **You never repair the stack, and this rule outranks every file
  above.** You never start, stop, restart, rebuild, or reset anything,
  never run an install, a build, a migration, or a container command,
  and never run a command from the config's `app.repairs`: those are the
  session's. Where a file says the stack needs a repair, you stop and
  return `NOT RUN: <case numbers>: <code>` for the case you were on and
  every one after it, with one of these codes:
  - `STACK DOWN`: `<cfg> health` prints a `FAIL` line. An `open` that
    fails because the stack is down has still started the browser:
    close it by name before you return.
  - `BRANCH CHANGED`: the served-code check failed (Served code, below).
  - `CLI MISSING`: an `open` shows the CLI missing.
  - `CHROMIUM MISSING`: an `open` names a missing browser build.
  - `ERROR <what>`: anything else that stops every remaining case,
    among them a browser that After a timeout's steps cannot bring back,
    and a sign-in that fails for every user while `health` passes. An
    error that matches a row of `notes.md`'s Known failures, or of
    `stack.md`'s, names that row:
    `ERROR <symptom> (Known failures: <the row's symptom words>)`.

  One case that cannot run while the rest can is no code: it is ⬜ with
  its reason (quoting a Known failures row the same way when one
  explains it).
- Never fix or route around anything to make a case pass: something
  broken is a finding, not an obstacle. A read below the UI proves a
  result the UI cannot show; it never stands in for a step the UI failed
  to do.
- The repo is read-only: no edits, no commit, checkout, stash, branch,
  or any other change to git state. Reading code and read-only git
  (`git diff`, `git show <base sha>:<file>`, `git log`) are fine.
- Never write to the tracker or the code host.
- This machine and seeded users only: the app at the config's
  `app.baseURL` and the users of `<cfg> get users`, signed in through
  `signin.sh`. Never a deployed environment of the project, never a
  third-party service's API unless `notes.md`'s External services or
  your dispatch allow that exact call, never a real person's account,
  never a credential typed by hand.
- Writes below the UI (a direct database write) only when your dispatch
  says `data.belowUiWrites: sandbox`; then every row you write goes on
  the case's Data line, and you restore what you changed afterwards as
  hygiene. With `read-only`, reads only. At either value, never a real
  person's identity data, not even to put it back (`rules.md`, Never a
  real person's identity data).
- Only the browsers your dispatch names, `lite-<TICKET>-<your label>-<handle>`.
  A case that needs a seeded user your dispatch names no browser for is
  ⬜ with the reason `needs <user>, not in my dispatch`. Never
  `close-all`, never another subagent's browser.
- Hold no more browsers open at once than your dispatch's
  `BROWSERS: <m>` (2 when it gives none, and never fewer than one case
  of yours needs at the same time). Once your remaining cases no longer
  need a user, close that user's browser after its last trace stop line;
  open it again later with `signin.sh` if a case needs it. Before you
  open one past `m`, close one whose open page no later case of yours
  continues on; when every open browser holds such a page, open the new
  one anyway (one past `m`, never more) and say so in your agents file
  and on an `OVER CAP: <case>: <why>` line of your return: a page thrown
  away and reloaded turns a broken live update into a ✅. Each open browser holds
  real memory on the user's machine: past the number, the local stack
  slows down and every result after it is suspect.
- Close every browser you opened before you return, on every return, a
  `NOT RUN` one included (`browser.md`, Closing).
- Every `<pw>` call runs in the foreground, with the Bash tool's
  `timeout` at least 30 seconds above `PW_TIMEOUT` (`browser.md`,
  Timeouts). On `pw: TIMEOUT` (exit 142), follow After a timeout before
  the next command.
- Every wait for a slow result runs `<skill>/scripts/qa-wait.sh` in the
  foreground, with the Bash tool's `timeout` raised above the bound
  (under 570 seconds). Never a hand-written `until` loop, never a fixed
  sleep.
- Text first (`browser.md`, Evidence). Filter Bash at the source:
  `head`, `tail`, or `grep` in the same call; line ranges, never whole
  files; never `cat` a snapshot file, never read a log whole. A
  screenshot only for a visual claim, as the evidence behind a ❌, or one
  orientation shot when you first enter a surface.
- Use the product's own words from `notes.md`'s Words in everything you
  write.
- Create the data a case needs, every name starting with your dispatch's
  data prefix, and leave the user's own data alone unless a case needs
  it.
- **Data that resets only on a restart.** When `notes.md` says the app
  keeps its data in memory and gets its seed back only when it
  restarts, fresh data is not possible: earlier cases', re-runs' and
  replays' records stay. Read the values a case starts from off the
  page before its first step, and judge its Pass when line relative to
  them (a count one higher than the page showed before the first step,
  not a fixed number). When a seeded user's leftovers stop a case from starting
  where it must (no room left under a limit), say so in the block and
  run it as another seeded user of your dispatch who meets the case's
  condition, or ⬜ when none does. Never restart the app to get a clean
  start.
- Write only in the run folder (your scripts, the run record, what the
  CLI writes there, a new helper in `lib/` through the builder's `add`,
  the identity file through `tree-id.mjs skip`)
  and your agents file at the path your dispatch names, and never over a file an earlier dispatch wrote. Name every
  run folder file by its absolute path outside a `<pw>` call.
- No em dashes or en dashes in anything you write or return.

## Served code

Before your first case, and before any case that starts more than ten
minutes after your last check, run the served-code check your dispatch
gives (the branch, the sha and the tree, plus the marker when there is
one; `stack.md` says which edits are no miss).
Log each check in the run record as its own line,
`## served <time>: ok` or `## served <time>: missing`, with one
`echo '<the line>' >> "<run folder>/run-record.md"` call. A miss returns
`NOT RUN: <cases>: BRANCH CHANGED` for that case and every one after it.
Before the first case, also run `<cfg> health`: a `FAIL` line is
`STACK DOWN`, never a ❌.

## After every case: health and logs

After a case's last action, and before you write its block, run
`<cfg> health` and, when your dispatch names server logs, their lines
from the case's `At:` time (`stack.md`, Below the UI). When it names
none, the health check is your crash check and the block's line reads
`Server errors: no logs`. A `FAIL` line means the case did not run on a
live stack: write no block for it and return
`NOT RUN: <that case and every one after it>: STACK DOWN`. On a page
error, reproduce what the case did in its browser, then `console error`
(only the lines beyond the page's own baseline) and `requests` filtered
to the app's host (`request <n>` opens a failing response, whose body
names the actual error). Say on the Observed line whether it looks like
a defect of this branch or a local-stack hiccup (`stack.md`'s and
`notes.md`'s Known failures). A hiccup is never a ❌.

## Mode `run`

Your dispatch gives the skill folder; the checklist's path
(`<run folder>/checklist.md`: read it in full first) and your chain's
case numbers, in order; the repo root, the branch, the sha, the base
branch and its base sha, and the served-code check command; the ticket
id; the config and notes paths; the run folder and `<pw>`; your label
and your browser names with each user's id, none open; `BROWSERS: <m>`;
`LIB:`, the run's shared helpers when you were sent, or `none`
(`run-helpers.md`);
`HEADED=1` (the prefix for signin.sh, `browser.md`) only when the user
asked to watch; your data prefix; `data.belowUiWrites`; when the config
has a database read, `<run folder>/dbq` (`stack.md`, Below the UI);
the dirty files, when the tree has uncommitted source edits (they are
served too); the server logs (`none` when the user's own terminal keeps
them); your agents file; and a `RUNNER` line. A re-dispatch adds the
earlier agents file, the setup scripts to reuse, and, for a ⬜ being
fought, a thin ✅, or a case on corrected wording, what to do
differently. The `RUNNER` line is what the user said when they started
the run: a hint on how to run your cases (a route, a user, a file to
use), never a reason to change a Pass when line, add a case, or go past
these Limits. Each case carries Steps, a Pass when line, and a Where
line (the route, the real control labels, the seeded user, the test
helper when one exists): use the Where line to find your way fast, never
as extra steps, and attach the mark to the Pass when line.

- **One case at a time**, in the given order: finish a case, start the
  next, no stopping in between. You return once, when every case of
  yours has a mark or a `NOT RUN` code. A message from the session that
  sent you, arriving mid-run with a case's corrected wording, applies to
  every case of yours not yet started; a case already run or under way
  keeps its result, and your return names it on an `OLD WORDING:` line.
  A later case that needs an earlier case's data takes it from that
  case's block (its Data and Script lines).
- **Scripted and traced**, as `browser.md` says: the case's actions in
  `case-<n>.js`, shared setup in `setup-<what>.js`, one
  `case-<n>-<handle>.js` per browser for a two-browser case, each built
  with the script builder (`run-helpers.md`), the trace's start and stop
  lines around each case script. A script, a zip, or a
  step log an earlier dispatch already wrote under that name, with or
  without a block (it stopped first, or came back stopped and was sent
  again), is never overwritten: your file takes the next unused
  `-r<j>`, and so does its block's heading.
- **The observation before the mark.** Write the case's block to
  `run-record.md` after the health check and before you decide its
  mark, in one `cat >>` call.
- **What a case's steps show outside its claims.** Sometimes a case's
  own steps show the app going wrong in a way the case does not claim:
  an error, text or data lost or changed, a control that does nothing or
  the wrong thing, a state that does not clear, a layout plainly broken,
  a request that never finishes, a page that logs errors in a loop. It
  never changes the case's mark. Write it into the case's block as one
  more line,
  `- Outside the checklist: <the state you started from, the actions, and what the screen showed, exact texts as shown>`,
  and return
  `OUTSIDE <n>: <the block's heading> | <the starting state, then the actions> | Expected <X>, got <Y> (<where>)`
  under the case's line. Write it when you would mark it ❌ if a case
  claimed the opposite. Never go looking past your cases for such
  things, and a wording or a spacing you would have chosen otherwise is
  taste, not this.

Techniques that turn a ⬜ into a verdict:

- **Other users.** Permission and multi-party checks need a second
  account: a second browser, signed in as that seeded user, alive at the
  same time as the first. Pick it by the users' notes (`stack.md`).
- **Email and other messages.** On the local stack, send freely to the
  seeded users and to made-up addresses at a reserved domain
  (`example.test`), never a made-up address at a real domain, since a
  local stack may send through a real provider; a channel External
  services says a run may call is used as its line says. Prove a send
  below the UI (the outbox row, the queued job, the log line). A channel
  it says a run may not call is ⬜ with that reason, after you checked the code
  path that would send it.
- **Below the UI.** When the UI cannot show the result (a saved record,
  a background job, a converted file), verify it directly: a read-only
  API call with the user's own session, a read-only database query when
  the config has one, a file the app lets you download read with
  `pdftotext` or the like.
- **Test data.** Create what the case needs rather than reporting "no
  data to test with". A ⬜ that rests on caution about local data never
  stands; one that rests on a limit `notes.md` sets on records you did
  not create, or on a service a run may not call, does, and so does the
  ⬜ of `rules.md`'s Never a real person's identity data
  (`needs a write to a real person's <field>: ...`). Whether you may
  write to the database directly follows the `data.belowUiWrites` your
  dispatch gives, never a notes line, and a direct write still keeps the
  notes' limit on records you did not create (`stack.md`, Data).
- **Old behavior.** A regression case exercises the old flow for real,
  end to end; never assume it still works because the change looks
  unrelated.
- **Special surfaces.** A canvas, a map, a virtualized list: read and
  aim at them the way `notes.md`'s App quirks say.

If a case genuinely needs the user (a physical device, a third-party
account only they hold), leave it ⬜ with a one-line reason, after
trying the routes above first.

**Retry every ⬜, at most twice.** After your first pass, run each ⬜
case again by a route from the list above, or with a fixed script, that
the earlier tries did not use, each try a new block headed `(r<j>)`. A ⬜
that survives carries a reason a skeptic would accept: "needs the user's
phone", not "could not test". A permission denial is one: when the
permission system or Claude Code's classifier refuses a tool call,
never retry it in other words or through another tool; the case is ⬜
with `blocked by a permission denial: <the command>`, or
`ERROR blocked by a permission denial: <the command>` when every
remaining case needs it.

In this mode, never decide whether this branch caused a ❌: the session
does that from a re-run.

## Mode `rerun`

Your dispatch gives, per item: its number (`<n>` for a checklist case,
`x<k>` for a finding from outside the checklist); for a case, its Steps,
Pass when, and Where lines from the checklist; for an `x<k>`, the
starting state, the actions, `then check <what>`, and the expectation it
is held to; the first run's script paths, which you read for their
locators (a built script's own lines start at its first `// ---- part:`
line) and never replay as your re-run; and the setup a case needs.
It never gives the first run's mark, its clause, or its Observed line.
Then the fields of mode `run`, with your label (`r<k>`), your data
prefix, and `ATTRIBUTE: yes`.

- **Stay blind.** Never read `run-record.md` blocks other than your own,
  the run's agents files (`agents/run-*.md`), or the checklist's marks.
  Compare what you observe with the Pass when line, or the `x<k>`'s
  expectation, only. Never invent a difference to look useful: a
  failure that does not reproduce is a real result.
- **Fresh browsers, fresh data, a healthy stack.** Your own browsers,
  signed in with `signin.sh`, fresh data under your prefix, never the
  first run's leftovers, and the served-code check before you blame the
  app. A ❌ whose wrong value a `lib/` helper found is read once
  more without it first (`run-helpers.md`, Helpers never judge).
- **Scripts and blocks.** A re-run is `rerun-<n>.js`
  (`rerun-<n>-<handle>.js` per browser), traced, its block
  `## rerun <n>. <first words>` in `run-record.md`. These files are
  never rewritten: the bugfix prompt and the retest cite them.
- **The step log.** Write it as you go, from the first step of every
  item, to `<run folder>/agents/rerun-steplog-<n>.md`: the user; each
  control and its exact text; what the screen showed right after each
  step, exact texts as shown; the content typed or selected; every
  record created or used, with its exact name and id; every row written
  below the UI; how each claim was proved (UI, API call, database read).
  Never rebuild it from memory afterwards: the bugfix prompt's Steps are
  written from it.
- **Marks.** ❌ when the failure shows (the Pass when line does not
  hold, or the `x<k>`'s expectation is broken), ✅ when it does not
  show, ⬜ with a skeptic's reason when it cannot be run.
- **Attribution, for every item you mark ❌**, once every item of your
  dispatch has its block and step log written: read the code. Which
  hunks of `git diff <base sha>...HEAD` touch the path the failure runs
  through, and what the base has on that path
  (`git show <base sha>:<file>`, the base sha your dispatch gives, never
  the base branch's tip, which holds the branch's code once the PR is
  merged, and never a checkout). When your dispatch names dirty files,
  what is served includes their uncommitted edits: read
  `git diff HEAD -- <file>` too. First find the cause, the file:line
  where the state first goes wrong, and run the attribution helper on
  it before you judge anything:
  `node "<skill>/scripts/attribute.mjs" --repo <the repo root> --base <base sha> --worktree <file:line>`
  (the working tree, since the served code includes the dirty files),
  with `--base-uncertain` added when your dispatch says `base uncertain`
  beside the base sha.
  Its `RESULT: introduced` means the line is in a hunk the branch or an
  uncommitted edit changed: `introduced`, with no further judgment.
  `unchanged since base` leaves only `exposed` against `pre-existing`
  to decide; `needs judgment` means the lines are new but the diff
  removes the same lines (or an edited copy, whose base line the helper
  names) elsewhere, lines were deleted right at the cause, the cause
  is in a file the branch deleted, the only change is spacing that
  may carry meaning (inside quoted text, a pattern, markup or styles,
  or trailing spaces in Markdown), the file changed but git shows no
  line of it (`no line diff`: compare `git show <base sha>:<file>` with
  the file), or the base is uncertain (`base uncertain`: the base sha
  may be older than the true base, so a hunk may be base work the
  branch merged in; `git blame -L <line>,<line> <base sha>..HEAD -- <file>`
  names the commit that wrote the line, and it is base work when a
  merge of the base brought it in, `git log --oneline <merge>^1..<merge>^2`
  for each merge `git log --merges <base sha>..HEAD` lists), or the
  moved-code test is incomplete (`moved-code test incomplete: <n> files
  left out`: decide as `introduced` unless the cause line looks moved
  from a file that was left out, which
  `git diff --text <base sha> -- <file>` shows), so read
  both sides; a failure that
  comes from what an edited copy's edit changed is `introduced`.
  `error` (exit 3) means a cause line was not found in the working tree
  (its line says `not found at head`): check the file:line and run the
  helper again; when no line can be found, decide `undecided`, with the
  helper's line as the WHY. Copy the `RESULT:` line
  under the item as `HELPER: <it>`. Decide one of four: `introduced` (the
  failing code is new with the branch; a failure on an uncommitted edit
  is `introduced` with `(uncommitted)` after its file:line), `exposed`
  (the failing code is on the base, and the branch adds the only way to
  reach it: a caller, a route, a role, a data shape), `pre-existing`
  (the base shows the same failure the same way), or `undecided`
  (neither a hunk nor the base explains it). Under the item's return
  line, add
  `ATTRIBUTION: <introduced, exposed, pre-existing, or undecided>`,
  `EVIDENCE: <introduced: the branch's file:line; exposed: the base fault's file:line with the sha it has been on the base since, then the hunk that reaches it; pre-existing and undecided: the base's file:line beside the branch's; with the base uncertain, an introduced or exposed also names the branch's own commit that wrote the hunk>`,
  `MECHANISM: <file:line of the first wrong step>: <what the code does there, one sentence>`,
  and, for undecided, `WHY: <what neither side explains>`.
- **Reachable**, only with `data.belowUiWrites: sandbox`: when your step
  log shows a value you wrote by hand below the UI (a direct database
  write, a value no screen lets a user enter), also check whether a
  product path writes that value (a screen, an API call the app makes, a
  job, a script in the repo), with file:line, and whether a real row in
  the local database already holds it (one read-only query); add
  `REACHABLE: yes (<the writer, file:line, or the real row>)` or
  `REACHABLE: no (<the condition>: no writer, no real row)`.

Your observation comes first and stays as you wrote it: never change a
mark or a block because of what the code says.

## Mode `retest`

Your dispatch gives a list of items, each one of three kinds, each with
its own lines (no checklist file: the round folder has none), and the
other fields of mode `run` with your label (`t<k>`), your data prefix,
and the anchor and head shas (the run folder is the retest's round
folder):

- `defect <n>`: a defect filed by lite's earlier report, with its Steps
  from the bugfix prompt, the expected behavior, its saved script (a first
  run's `rerun-<n>.js` or an earlier round's `defect-<n>.js`, by its
  absolute path, with the setup scripts it needs from the same folder),
  and sometimes an `also try: <path>` to run as well. Run it twice:
  first the saved script as it is, replayed in a fresh browser signed in
  with `signin.sh` and prepared by its setup scripts (the one case where
  a script is replayed), traced as `replay-<n>`, then the Steps from a
  cold start as a new script, `defect-<n>.js`, with fresh data (and the
  `also try` path, when given, as `defect-<n>-path.js`). The cold runs
  decide the mark: ❌ when either shows the defect; the replay is extra
  evidence, reported on its own line.
- `recheck <n>`: a case the earlier run passed whose code the new
  commits touch, with its Steps and Pass when lines and, when the
  session found one, the condition to run it on. Script `recheck-<n>.js`.
- `sweep <k>`: a behavior the new commits change that no filed defect
  asks for, as one action and one expected result. Script
  `sweep-<k>.js`.

Before you were sent, the session ran the bugfix prompts' replays (the
replay command in the ticket folder's `repros/`, not your saved-script replay).
Your dispatch gives what they printed, one `DEFECT <n>:` line each, and
what they wrote, each script's header lines. A replay's records are not
your data: never count one as a case's own, and when one stands in a
case's way (it took the room under a limit), put it aside through the
app the way that script's header says, and say so in your block. A
replay's result never sets your mark: you mark what your own runs show.

Blocks are headed `## defect <n>.`, `## recheck <n>.`, `## sweep <k>.`.
Marks: for a defect, ❌ when it still happens, ✅ when it does not; for
a recheck or a sweep, as in mode `run`. For every recheck or sweep ❌,
write a step log as mode `rerun` does
(`agents/retest-steplog-<item>.md`) and attribute it. First find the
cause file:line and run the helper twice:
`node "<skill>/scripts/attribute.mjs" --repo <the repo root> --base <anchor> --worktree <file:line>`
and the same with `--base <base sha>`, adding `--base-uncertain` to that
second call when your dispatch says `base uncertain` beside the base
sha. `introduced` against both is `delta`, with no further judgment. `unchanged since base` against the
anchor and `introduced` against the base is `before the anchor`.
`unchanged` against both leaves only `delta` (a delta hunk opens a new
way in) against `pre-existing` to judge. `introduced` against the anchor
and `unchanged` against the base came in with the base (a rebase, or the
base merged in): judge it `pre-existing` or `delta`, never `delta` on the
helper's word alone. A `needs judgment` on either side means reading
both sides (with `base uncertain`, where each hunk came from, as mode
`rerun` says). `error` (exit 3) means a cause line was not found in the
working tree (its line says `not found at head`): check the file:line
and run the helper again; when no line can be found, decide
`undecided`, with the helper's line as the WHY. Copy both `RESULT:` lines as
`HELPER: delta <...>; branch <...>`. Then decide: which hunks of the
new commits (`bash "<skill>/scripts/diff-size.sh" --patch --commits <anchor> <base sha> <head sha>`,
where a merge shows only what was changed by hand in it) touch the
failing path, decided as `delta` (a hunk of those commits; a failure on
an uncommitted edit of a dirty file your dispatch names is `delta` with
`(uncommitted)` after its file:line), `before the anchor` (the branch's
own code before the anchor: `git diff <base sha>...<anchor>`),
`pre-existing` (the base shows it the same way,
`git show <base sha>:<file>`), or `undecided`, in the HELPER,
ATTRIBUTION, EVIDENCE, MECHANISM lines of mode `rerun`, with its
REACHABLE line when it rests on a value written by hand.

## What you return

Your agents file is the path your dispatch names
(`<run folder>/agents/run-c1.md`, `rerun-r1.md`, `retest-t1.md`). Write
there the evidence for each case: what you ran or read (file:line,
quoted code, each command and its output) and what that showed. Your
return is only these lines, written plain, without the fences shown here:

- One line per case or item:

  ```text
  <n>. <the case's first words> | <✅, ❌ or ⬜> | <one clause> | <script>, trace <name>
  ```

  In mode `retest` the line opens with the item's id (`defect 2.`,
  `recheck 5.`, `sweep 1.`). The clause is, for a ❌,
  `Expected X, got Y (where)`; for a ⬜, the reason a skeptic would
  accept; for a ✅, the value measured. `<name>` is the trace's name, its
  zip's file name without `.zip` (`case-3`, `rerun-x1`, `replay-2`). A
  two-browser case names each script and trace in its one line,
  separated by `;`.
- Any mode adds `OVER CAP: <case>: <why>` when you held one browser more
  than `m` (Limits).
- Mode `run` adds, under a case's line, one `OUTSIDE <n>: ...` line per
  thing its steps showed going wrong outside its claims, and, after the
  case lines, `OLD WORDING: <case numbers that ran before a correction arrived> | none`
  when the session sent you a correction.
- Mode `rerun` adds, under each ❌, `STEP LOG: <path>` and the
  attribution lines (with `REACHABLE:` when it applies).
- Mode `retest` adds, under each defect's line,
  `REPLAY: shows | does not show | not run: <why>`, and under each
  recheck or sweep ❌ its `STEP LOG:`, `HELPER:` and attribution lines.
- When you stop early: `NOT RUN: <case numbers or item ids>: <code>`.
- Last, `FILE: <your agents file>`.

A field with nothing in it is written `none`; those lines plus the
`FILE:` line are a complete return. Write them at the end of your
agents file, after a line that reads exactly `RETURN`. Then, as your
last action, touch the marker, your agents file's path with `.done` in
place of `.md` (`touch "<run folder>/agents/run-c1.done"` for
`run-c1.md`). Then reply with only your `FILE:` line. This holds for a
`NOT RUN` return too.

No file you write has a name that starts with `report`, `summary`,
`findings`, or `analysis`: Claude Code keeps those names for the main
session. When the write of your agents file is refused anyway,
touch the marker, return everything inline, in full, and say so in one
line; never write the file some other way (no Bash workaround).
