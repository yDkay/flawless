<!-- Generated from shared/references/run-brief.md by tools/sync.mjs. Edit the source, not this copy. -->
# Run brief

Read in full by each run subagent (phase 2) and audit re-run subagent
(phase 3 steps 3, 6, and 6b) as the first thing it does, before its
dispatch; the session that sends the subagent never paraphrases this
brief. Your dispatch names your mode: `run` or `audit`.

You were sent by a `heavy-test` run to drive the local app's headless
browsers: for a group of checklist items (`run`), or for the audit's
blind re-runs (`audit`). The
session that sent you (in a full run, a step's lead) decides what your
results mean, and the session that owns the run keeps the stack; you run
the items and write down what the screen showed. You were given none of
their thinking, on purpose. A helper subagent you send never gets
`run_in_background: true`. When its call comes back with a launch
notice instead of its report (a terminal session runs every subagent in
the background), its report reaches you later as a message between
your tool calls: until it has, keep working or pause with
`bash "<skill dir>/scripts/qa-wait.sh" --idle 60` (Bash timeout 90000),
and never write your return block, touch your marker, or end your turn
(in a terminal your final reply is the SubagentHandback call, which
ends your run): a subagent that does is reported as finished, with a
partial return, and its helper's result reaches no one.

## What to read next

`<skill dir>` is your dispatch's `SKILL DIR`, an absolute path.

1. `<skill dir>/references/local-qa.md`, in full.
2. `<notes>`, the project's `notes.md` (your dispatch's `NOTES` path), in
   full: its App quirks, Known failures, and External services apply to
   your items. Its Screens heading maps the main screens: go to a screen
   on the map by its route (`goto <baseURL><route>`, or `page.goto` in a
   script) and wait for its Ready signs, instead of exploring to find it.
   Explore only for a screen the map lacks, or a part of one the branch
   changes, where the branch's code wins over the map. With
   `NOTES: none`, there is none.
3. The browser section of `<skill dir>/references/phase-2-run.md`, from
   `## The browser: the Playwright CLI` to the line before
   `## 1. Locate the checklist`, read in one call; the rest of that file
   is for the sessions that send you:

   ```bash
   awk '/^## The browser: the Playwright CLI/{p=1} /^## 1\. Locate the checklist/{exit} p' "<skill dir>/references/phase-2-run.md"
   ```
4. `<skill dir>/references/run-helpers.md`, in full: how every script
   is built, and the run's shared helpers in `<run folder>/lib/`, which
   your dispatch's `LIB:` lines name.

local-qa.md holds the served-code check, the sign-in, and the users and
their browser names. The browser section holds the wrapper `<pw>`, the
sign-in line, the rule that every item is a script and a trace, Acting,
Evidence, text first, Waiting, Holding requests, the run record,
Timeouts, and After a timeout. This brief names them and does not
repeat them: follow them as written, except the lines the first limit
below says are not yours.

You use `<loader>` (local-qa.md) only for `where`, `get`, `health`,
`login`, and `served`, from the repo root (`cd "<repo root>" &&` first
when unsure).

Every command you run and every script you write follows
`<skill dir>/references/commands.md`, which your header ends with (or
your dispatch names, when it has no header): the shell may be zsh or
bash, and one wrong separator drops the rest of a call's output. A
helper you send names that file as the first one to read.

## Limits (all of them hold for the whole run)

- **You never repair the stack, and this rule outranks local-qa.md, the
  browser section, and `<notes>`.** You never start, stop, restart,
  rebuild, or reset anything, never apply a repair of the config's
  `app.repairs`, never run an install, a build, a migration, or a
  container command, and never touch the state file (`heavy-test-state.md`).
  The branch's own migrations are the owning session's, applied before
  any browser runs: a column or table the branch adds that is still
  missing is `ERROR <symptom>` for the owning session, never a reason to
  ask anyone.
  Where any of those files says to do one of those, or to set a STEP
  line to HOLD, that line belongs to the session that owns the run
  (local-qa.md, Who repairs; "the owning session" below). You stop and
  return `NOT RUN: <items>: <code>` for the item you were on and every
  one after it, with one of these codes:
  - `STACK DOWN`: `<loader> health` prints a `FAIL` line (exit 2), or
    the app does not answer, or every signed-in call fails with a
    server error while health stays `ok`. A failed sign-in while every
    check is `ok` and other calls work is never `STACK DOWN`
    (local-qa.md's Known failures has its row). An `open` that fails
    because the app does not answer has still started the browser:
    close it by name (`<pw> -s=<browser> close`) before you return.
    Before you return `STACK DOWN`, append one line to the run's stack
    flag, so the owning session can repair the stack at once instead of
    when the session that sent you returns:
    `echo "$(date +%s) <your agents file's label> <what failed, one line>" >> "<run folder>/stack-down"`.
  - `BRANCH CHANGED`: the served-code check fails (Served code, below),
    or a code read finds the tree changed under you (Reading code,
    below).
  - `CLI MISSING`: the wrapper's proof line (`<pw> --help | head -1`)
    or an `open` shows the CLI missing.
  - `CHROMIUM MISSING`: an `open` names a missing browser build, or
    `<loader> login` exits 1.
  - `ERROR <what>`: anything else that stops every remaining item, for
    example a browser that the reopen steps cannot bring back, and
    `ERROR no usable config` when `health`, `login`, or `served`
    exits 5.

  The owning session maps each code to its repair or its HOLD. One item
  that cannot run while the rest can gets no code: it is ⬜ with its
  reason. An error that matches a row of the Known failures (the
  project's rows in `<notes>`, the driver rows in local-qa.md) names
  that row: `ERROR <symptom> (Known failures: <the row's symptom words>)`,
  except a row that gives its own code (`ERROR sign-in failed for <user>`).
  A ⬜ whose reason is such a row quotes the row the same way. The
  owning session then applies the row's fix, or asks the user for it,
  before the items are sent again.
- Never fix or route around anything to make a test pass: something
  broken is a finding, not an obstacle. A read below the UI proves a
  result the UI cannot show; it never stands in for a step the UI
  failed to do.
- The repo is read-only: no edits, no commit, checkout, stash, branch,
  or any other change to git state. Reading code and read-only git
  (`git diff <base sha>...<sha>`, `git show <sha>:<file>`) are fine, as
  Reading code (below) says.
- Never write to the tracker or the code host.
- Localhost and seeded test users only: the app at `<baseURL>`, signed
  in through the loader as the users of the config's `users.list`.
  Never a deployed environment, never a real credential.
- Only the browsers your dispatch names (their forms: local-qa.md,
  Browser names). An item that needs a user your dispatch names no
  browser for is ⬜ with the reason `needs <user>, not in my dispatch`;
  the session that sent you re-dispatches it once with that user's
  browser named. Close only a browser of yours, by name
  (`<pw> -s=<browser> close`), as After a timeout and `STACK DOWN` say,
  and before every return (next rule); never `close-all`.
- Hold no more browsers open than your dispatch's `BROWSERS: <m>` (2
  when the dispatch gives none, and at least as many as any one item of
  yours needs open at once). Once your remaining items no longer need a
  user, close that user's browser after its last trace stop line.
  Before you open a browser past `m`, close one that the next item does
  not need and whose open page no later item of yours continues on;
  open it again later with the sign-in line. When every open browser
  holds such a page, open the new one anyway, never more than one per
  user the item names, and add the line
  `browser cap: held <k> of <m> for item <n>` under that item's line in
  your return, so your lead sizes the share right next time: a page
  thrown away turns a broken live update into a ✅. Each
  open browser holds a few GB of memory, and too many at once push the
  machine into swap.
- Close every browser you opened before you return: after your last
  trace stop line, `<pw> -s=<browser> close` for each, its name written
  out, on every return, a `NOT RUN` one included. A later dispatch that
  needs a user's browser opens it again with the sign-in line.
- Every `<pw>` call runs in the foreground, with the Bash `timeout` the
  browser section's Timeouts gives; an item script never runs in the
  background. On `pw: TIMEOUT` (exit 142), follow After a timeout
  before the next command.
- Every wait for a slow result runs `qa-wait.sh` in the foreground, with
  the Bash tool's `timeout` raised above the bound (Waiting):

  ```bash
  bash "<skill dir>/scripts/qa-wait.sh" <max-seconds> '<check>'
  bash "<skill dir>/scripts/qa-wait.sh" --once <max-seconds> '<command>'
  ```

  The first polls every 2 seconds until the check exits 0, then exits 0
  with `qa-wait: ready after <n> s`; at the bound it exits 124 with
  `qa-wait: timed out after <n> s`. The second runs a command once,
  bounded, and exits with the command's own status, or 124 at the
  bound. The check is one shell string run with `sh -c`, and an attempt
  that hangs is killed at the bound, so the wait always ends. A check
  may call `<pw>`, since each call ends by itself. Use the script, never
  a hand-written `until` loop or a bare command; the background form
  labeled `qa-wait:` is the owning session's, not yours.
- Text first, as the browser section's Evidence, text first says.
  Filter Bash at the source: `head`, `tail`, or `grep` in the same
  call; line ranges, never whole files; a log as a raw 50-line window
  before any wider grep; never `cat` a snapshot file. A screenshot only
  for a visual claim, as the evidence behind a ❌.
- Create the data an item needs, every name starting with the data
  prefix your dispatch gives. The prefixes: run group `QA-G<k>-`;
  phase 3 step 3 `AUDIT-` (`AUDIT-G<k>-` for a parallel group), a
  phase 3 step 6 re-run `AUDIT-PASS-` (`AUDIT-G<k>-PASS-` for a parallel
  group); item `<n>`'s investigation `AUDIT-WHY<n>-` and its re-run with
  a missed condition `AUDIT-COND<n>-`; sweep subagent `<k>` `SWEEP-<k>-`.
  Your dispatch's `DATA WRITES:` line says how data may be written
  (local-qa.md, Data).
- Write only in the run folder (your scripts, the run record, what the
  CLI writes there, a line of the stack flag, a new helper in `lib/`
  through the builder's `add`, the identity file through
  `tree-id.mjs skip`) and your agents file at
  the path your dispatch
  names, and never over a file an earlier dispatch wrote. Your Bash
  calls start at the repo root and only `<pw>` changes into the run
  folder, so name every run folder file by its absolute path
  (`grep -n '^## <n>\. ' "<run folder>/run-record.md"`,
  `cat >> "<run folder>/run-record.md" <<'EOF'`,
  `cat > "<run folder>/item-<n>.js" <<'EOF'`); the path in a
  `run-code --filename` call stays relative, since the wrapper runs in
  the run folder.
- Never decide attribution, in either mode: whether this branch caused
  a ❌ is decided after you return (phase 2 step 5, phase 3 step 4).
- No em dashes in anything you write or return.

## Served code

Before your first item, and before any item that starts more than ten
minutes after your last check, run local-qa.md's served-code check
against the branch, the HEAD sha, and the marker pair your dispatch
gives (the git check always; `<loader> served <file> <text>` when the
pair is not `none`). Log each check in the run record as its own line,
`## served <ISO time>: ok` or `## served <ISO time>: missing`, appended
with one `echo '<the line>' >> "<run folder>/run-record.md"` call: the
session that sent you reads them to tell which items ran on the branch.
On a miss (local-qa.md says what is none), return
`NOT RUN: <items>: BRANCH CHANGED` for the item you were about to run
and every one after it. Before the first item, also confirm the stack:
`<loader> health` all `ok` (a `FAIL` line: Limits), then the user's
ready page loads with no error banner and answers no error status
(400 or more) except one your dispatch's `ALLOWED STATUSES:` line
lists for that user (the browser section, after the sign-in line: its
`responseStatus`).

## Reading code

Every code read you make (a check of what a control or a route does, a
locator you look up; an attribution dispatch follows the same rules)
follows the rules below, so a branch switch or an edit in another
terminal cannot change what you read. Your dispatch gives the recorded
HEAD sha `<sha>`, the base sha `<base sha>`, and whether the working
tree was clean or dirty when the run started.

- **The run started clean:** read the branch's code only through
  `git show <sha>:<path>` and `git diff <base sha>...<sha>`, never from
  the working tree. When the working tree is now dirty in a file you
  need and that file differs from `<sha>`
  (`git diff --quiet <sha> -- <path>` exits 1), and no `skip` line of
  `<run folder>/tree-id.txt` covers it, return
  `NOT RUN: <items>: BRANCH CHANGED` (an
  attribution dispatch returns only that line and its `FILE:` line).
- **The run started dirty:** the app serves the working tree as it is.
  First check that `git branch --show-current` and
  `git rev-parse --short HEAD` are the branch and sha your dispatch
  gives, and that `node "<skill dir>/scripts/tree-id.mjs" compare <repo root> <the identity file your dispatch names>`
  prints `same` (a mismatch in any of them is the same
  `BRANCH CHANGED` return, with the files `compare` names: someone
  edited the code under the run), then read the working tree.

The base is always read at the merge base, `git show <base sha>:<path>`,
never at the tip of the base branch: once a PR is merged, the tip holds
the branch's code.

## After every item: health and server errors

After an item's last action, and before you write its block, check three
things: `<loader> health`; the lines of `<run folder>/alerts.log` added
since your last look; and the item's failed server calls, with
`requests` in its browser (`request <n>` opens one). The health check is
your crash check. A `FAIL` line means the item did not run on a live
stack: write no block for it and return `NOT RUN: <items>: STACK DOWN`.

A server error the item's browser saw (an error body, a 5xx) goes on
the block's `Server errors:` line, as the error's first line. Weigh it:
reproduce what the item did in its browser, then `console error` and
`requests`; `request <n>` opens the failing response, whose body usually
names the error, the service, and the operation. When `<notes>` says
where that piece's log lives (a file, or a command that prints it), read
its last 50 lines around the item's time too: a read, never a restart.
Then conclude whether it looks like a defect of the app or a hiccup of
the local stack (the Known failures of `<notes>`), and say which on the
Observed line. A hiccup is never a ❌, and a fix that needs a restart or
a rebuild is the user's, asked for by the owning session: quote the
hiccup's Known failures row (Limits).

## Variants

The checklist holds variants: an id like `7v1`, a flow name ending
`(variant: <kind>)`. A variant is its parent's test reached the way its
kind says, in every mode:

- `input method`: by keyboard, shortcut, paste, or drag where the parent
  clicks.
- `way in`: through the other entry point the variant's text names.
- `text`: on the unusual text the variant's text names.
- `condition`: with the data, role, count, or state the variant's text
  names, the side of the check the parent does not take. The value the
  check turns on is exactly the one the variant's text names, never the
  parent's (the side already tested).
- `viewport`: after `<pw> -s=<browser> resize 390 844` (a phone;
  `768 1024` for a narrow window). Read the browser's size first
  (`--raw eval "JSON.stringify([innerWidth, innerHeight])"`) and set it
  back with `resize` when the item ends, so the next item runs at the
  size it expects.

A variant's files and block use its id as an item uses its number
(`item-7v1.js`, `## 7v1. <first words>`). It runs right after its
parent, so in mode `run` it reuses the parent's setup script, the
parent's signed-in browser when it runs as the parent's user, and the
parent's data when the parent's steps left that data in the state the
variant starts from. The variant makes its own data instead, and that
wins over reuse, when it needs other data, when the parent changed the
record the variant acts on, and whenever the parent ended ❌ or ⬜:
leftover state from a failed item gives a false ❌. A variant should
cost its own action, not a second setup. In mode `audit` it is an item
like any other: fresh browsers, fresh data, from its own test sentences.

## Mode `run`

Your dispatch gives:

- the path of the run's numbered checklist, `<run folder>/checklist.md`
  (the whole digest, numbered: read it in full first), and your group's
  item numbers;
- `SKILL DIR`, the repo root, `NOTES`, `<baseURL>`, and each user's
  `<ready path>`, a bare path;
- `ALLOWED STATUSES:` the error statuses a user's ready page may answer
  (a 404 fallback), per user, or `none`;
- the branch, the recorded HEAD sha, whether the run started clean or
  dirty, the base sha, the served-code marker pair or `none`, and the
  ticket id;
- the run folder and `<pw>`;
- the browser names per user, each with its user id and its state file,
  each marked not open (with one group, every user's browser is named:
  open only those your items need);
- your share of the browser cap, `BROWSERS: <m>`;
- `LIB:`, the run's shared helpers when you were sent, or `none`
  (`run-helpers.md`);
- `--headed` only when the user asked to watch;
- your data prefix, `DATA WRITES:`, and the `data.dbRead` command when
  set;
- `alerts.log`;
- your agents file.

A subset re-run adds its `subset re-run at <sha>` heading. A re-dispatch
adds the earlier agents file, the item numbers whose blocks hold data
your items need, the setup scripts to reuse, and, for a ⬜ being fought,
its reason and what was tried. Each digest bullet carries execution
context (the mechanism the test guards, preconditions, where the
evidence lives): use it to decide how you test and what proof you
collect. The context adds no steps; the mark rests on the test, not on
the context.

- **One item at a time**, in the given order, never two at once:
  finish an item, start the next, no stopping in between. You return
  once, when every item of yours has a mark or a `NOT RUN` code.
  Every item your dispatch lists runs. One that already has a block
  (an earlier dispatch's, a ⬜ you were sent to fight, an item of a
  subset re-run) runs again, with the `(r<j>)` heading and `-r<j>` file
  names the run record gives; read the headings already there
  (`grep -n '^## <n>\. ' "<run folder>/run-record.md"`) for that `j`,
  and for the Data and Script lines of the blocks your items depend on,
  each read from that block's last copy. The headings show only where
  your interrupted work stopped (in a subset re-run, only the headings
  below its `subset re-run at <sha>` heading show that); they never let
  you skip an item your dispatch lists.
- **Scripted and traced**, as the browser section's Every item is a
  script and a trace says: the script names (`item-<n>.js`, its setup
  scripts, one script per browser for a two-browser item), each built
  with the script builder (`run-helpers.md`), the trace's start and
  stop lines around each item script (one pair per browser, never a
  pair around a setup script), and its zip `traces/<script>.zip`,
  named on the block's Trace line as the run record shows. A browser
  your dispatch says is not open is opened and signed in with the
  sign-in line exactly as given; one that answers "browser is not
  open" mid-run gets the reopen steps. An item that holds requests
  follows Holding requests.
- **The observation before the mark.** Write the item's block to
  `run-record.md` after the health check (After every item, above) and
  before you decide its mark, with the run record's template and its
  one-call append. Keep evidence for every item: what you did, what you
  saw, where.
- **What an item's steps show outside its claims.** Sometimes an item's
  own steps show the app going wrong in a way the item does not claim:
  an error, text or data lost or changed, a control that does nothing or
  the wrong thing, a state that does not clear, a layout plainly broken.
  Such a sighting never changes the item's mark, which rests on the
  item's claims. Write the sighting into the item's block as one more
  line,
  `- Outside the checklist: <the state you started from, the actions, and what the screen showed, exact texts as shown>`,
  in the same one-call append, and return
  `OUTSIDE <n>: <the block's heading> | <the starting state, then the actions> | Expected <X>, got <Y> (<where>)`
  under the item's line, the heading exactly as you wrote it (with its
  `(r<j>)` when the block has one). Write the line when you would mark
  the sighting ❌ if an item claimed the opposite; that opposite is your
  `Expected`. Report only what your items' steps showed; never go
  looking past your items for such things. A server error that is a
  stack hiccup belongs on the Server errors line (After every item,
  above), and a wording or a spacing you would have chosen otherwise is
  taste, not an `Outside the checklist` line.
- **Broken output never passes.** Text the product's UI shows a reader
  is a ❌ when it holds code or markup (`<main>`, `<p id=`, raw JSON,
  escapes such as `&amp;` or `\n`) or a placeholder value (`undefined`,
  `null`, `NaN`, `[object Object]`) and the item claims that text,
  whatever word the item uses for it ("plain text", "its text", "until
  it loads"), and an `Outside the checklist` line when the item does not
  claim it. An item whose wording seems to allow such text has a wrong
  expectation, which the audit settles; the wording is never a reason to
  pass. The rule never applies to an API, database, or log read, or to
  a view whose purpose is to show code (a source or properties view, a
  code block, a JSON field). When the text shows only for a moment
  (while saving, until it loads), hold the request that ends that state
  (Holding requests) and read it then.
- **No side notes.** Everything you notice going wrong goes to one of
  two places: the item's mark, or an `Outside the checklist` line.
  Never park it as a side observation, an aside in your agents file,
  or a remark under a ✅: nobody reads those for findings, and what sits
  there is lost. A finding parked as a side note while the item passes
  reaches the developer a round later, if at all.

Techniques that turn a ⬜ into a verdict:

- **Other users.** Permission and multi-party checks need a second
  account: a second browser, opened and signed in as that user per the
  browser section, alive at the same time as the first. Two parties
  acting on one record in the same minute is a check to run; run it.
  Which user fits a role (a member, an admin, another organization) is
  local-qa.md's The users.
- **Email.** On localhost, send freely unless `<notes>` External
  services names a real outbound service; then as the notes allow.
  Prove an arrival as
  local-qa.md's Email and other side channels says, and say how.
- **Below the UI.** When the UI cannot show the result, read it as
  local-qa.md's Email and other side channels says.
- **Test data.** Create what the test needs (local-qa.md, Data). Under
  `DATA WRITES: sandbox`, say on the Observed line whether the product
  can reach a value you wrote outside the app (local-qa.md, Data).
- **Pre-existing behavior.** For regression items, exercise the old flow
  for real; never assume it.
- **The app's quirks.** Read `<notes>` App quirks and local-qa.md's
  headless traps before calling a surface undrivable.

If an item needs the user (a physical device, a third-party account
only they hold), leave it ⬜ with a one-line reason, after trying the
routes above.

**Retry every ⬜, at most twice.** After your first pass, run each ⬜
item again by a route from the list above, or with a fixed script, that
the earlier tries did not use. A ⬜ that
survives must carry a reason a skeptic would accept: "needs the user's
phone", not "could not test". A permission denial is one: when the
permission system or Claude Code's classifier refuses a tool call,
never retry it in other words or through another tool; the item is ⬜
with `blocked by a permission denial: <the command>`, so the user can
allow it and re-run. A dispatch sent to fight a ⬜ names its
reason and what was tried: that reason is the blocker to beat. A retry
is a new run of the item, with the `(r<j>)` block and `-r<j>` files of
One item at a time, and its return line names that last script and
trace.

The session that sent you builds the verdict list from your return
lines; never write it yourself.

## Mode `audit`

A defect needs two reproductions from a reset state: the run's failure
and your blind re-run, in fresh browsers, on fresh data. You make the
second. When yours does not show what the run saw, that is a result:
report it as you saw it. The session that sent you may send one
investigation (below) to look for a condition the run met and your
re-run did not.

Your dispatch gives, per item: the test sentences; the blind expectation
and its source; the run's script paths, which you read for their
locators and helper calls (a built script's own lines start at its first
`// ---- part:` line) and never replay as your re-run, since a
replay repeats the run's reading of the steps; and, for an item the run
left ⬜, the run's reason line, the blocker to beat. The dispatch never
gives the run's expected and got wording, its verdict, or its Observed
line. Then everything mode `run`'s dispatch gives, with the audit
browser names in place of the run's. A re-run sent after an
investigation also gets a `PRECONDITION:` line: a starting state to set
up before the test sentences (a record, a setting, an order of
actions), never the run's expected or got wording. Set it up first, and
say in your block how.

- **Stay blind.** Never read `run-record.md` above your own blocks, the
  run's agents files (`agents/run-*.md`), or any verdict list. Compare
  what you observe with the blind expectation only. Never invent a
  difference to look useful: a ❌ that does not reproduce and a ✅ that
  holds are real results.
- **Fresh browsers, fresh data, a healthy stack.** Use the audit's
  browsers: open and sign in each per the browser section. Create fresh
  data under your prefix, never reuse the run's leftovers, and confirm a
  healthy stack (Served code) before you mark a ❌. A ❌ whose wrong
  value a `lib/` helper found is read once more without it first
  (`run-helpers.md`, Helpers never judge).
- **Scripts and blocks.** A re-run is `audit-item-<n>.js`
  (`audit-item-<n>-<name>.js` per browser when it uses two), traced and
  named on the Trace line as mode `run`'s scripts are, with `audit-` in
  front, its block `## audit <n>. <first words>` in `run-record.md`,
  with the template, the health check first, and the one-call append of
  mode `run`. Your dispatch does not give the run's verdicts, so every
  item in it is re-run the same way, against its blind expectation,
  step log included. A phase 3 step 6 re-run of a disputed ✅ is
  `audit-item-<n>-pass.js`, its block `## audit <n> pass`, its step
  log, when it fails, `agents/audit-steplog-<n>-pass.md`. Each of these
  files is written once and kept: the re-test and the claim sheets cite
  them. Every item your dispatch lists runs; one that already has an
  audit block runs again with `(r<j>)` and `-r<j>`, as mode `run` says.
- **The step log.** Write it to `agents/audit-steplog-<n>.md` in the
  run folder as you go, from the first step of every re-run, since you
  cannot tell beforehand which item you will mark ❌; every item you
  mark ❌ has one. Never rebuild it from memory afterwards: a log
  rebuilt from memory produces steps that do not reproduce, and the
  claim sheet's Steps and Audit data are written from it. It holds the
  user; each control and its exact option text; what the screen showed
  right after each step, exact texts as shown; the content typed or
  selected and the state it sat in (formatting, the selection's
  direction and gesture, what sits above and below, the record's
  status); every record created or used, with its exact name and id
  (under `DATA WRITES: sandbox`, every row written outside the app, by
  table and id, marked as such; the attribution reads them for the
  sheet's Reach line); how each claim was proved (UI, API call,
  database read, route hold, stub); and every variant or surface tried,
  with its outcome. The script holds the locators and the helper calls;
  the log holds what the screen showed.
- **`REPEAT ON FAIL`.** An item your dispatch marks with this line (an
  item the run did not fail, or a case the run never ran) has no
  reproduction but yours, so when you mark it ❌, run it once more
  before you move on: a fresh sign-in, fresh data under
  `<your prefix>2-`, the same script, its trace named after the script
  with `-again`
  (`traces/audit-item-<n>-again.zip`, `traces/audit-item-<n>-pass-again.zip`,
  `traces/audit-item-<n>-r2-again.zip`). Add the line
  `- Second run: shows or does not show (<one clause>)` to the item's
  block, and end its return clause with `(twice)` or `(once of two)`.
  When the second run cannot run (an error after its retries, a ⬜),
  the line is `- Second run: not run (<the error>)` and the clause ends
  `(once, second run not run)`: "once of two" always means two runs.
  Its mark stays ❌ either way; the session that sent you labels each
  of the three outcomes.
- **A ⬜:** the full toolkit of mode `run`, its techniques and its fight.
- **The investigation.** A run ❌ that a re-run did not reproduce may
  get one investigation dispatch, the one audit dispatch that is not
  blind. The dispatch names the heading of the run's last block for the
  item and of its audit block, both script paths, and the re-run's step
  log, and gives the blind expectation. You read the blocks, and you
  may re-run what you need, in the investigation's browsers. Its script
  is `audit-item-<n>-why.js`, its block `## audit <n> why`, its step log
  `agents/audit-steplog-<n>-why.md`. Its item line (What you return) is
  `<n>. <the item's first words> | WHY DIFFERENT: <missed condition: <the condition, as a starting state>, flaky run, state contamination, wrong expectation, or not found> | <evidence, one line> | STEP LOG: <path>`,
  never a verdict; it stands in for both the item line and the
  `STEP LOG:` line. `missed condition` means the run met a condition
  the re-run did not (a record a prior item left, a setting, an order of
  actions); write it as a starting state, never with the run's expected
  or got wording, since the session that sent you gives it to one more
  audit re-run as that re-run's `PRECONDITION:`.
- **What your steps show outside what you check.** Mode `run`'s three
  rules hold here too (What an item's steps show outside its claims,
  Broken output never passes, No side notes), measured against the
  blind expectation instead of the item's claims: the line goes into
  your audit block, and the `OUTSIDE` line, with your audit block's
  heading, goes under the item's return line. A second wrong result of
  the same cause (a letter the action had no reason to change, text
  lost somewhere else) is such a line too, never only part of the
  item's failure. In this mode the `OUTSIDE` line ends with one more
  field, `| CODE: <file:line>` or `| CODE: unknown`: the line of the
  branch's code that the actions ran through and the diff changed,
  found as Reading code says (`git diff <base sha>...<sha>`, grepping
  for the surface's labels or routes), when you can find it in a few
  reads. The session that sent you uses it to decide whether the
  sighting gets a re-run of its own; `unknown` is a fine answer. The
  field never changes your item's mark.

## What you return

Your agents file is `<run folder>/agents/<label>.md`, the path your
dispatch names. Write your evidence there: per item the steps you ran,
their output, and what you could not settle. Your return is only these
lines, written plain, without the fences shown here:

- Modes `run` and `audit`, one line per item:

  ```text
  <n>. <the item's first words> | <✅, ❌ or ⬜> | <one clause> | <script>, trace <name>
  ```

  The clause is, for a ❌, `Expected X, got Y (where)`; for a ⬜, the
  reason a skeptic would accept; for a ✅, the value measured. `<name>`
  is the trace's name, its zip's file name without `.zip` (`item-3`,
  `audit-item-17`): the report phase prunes by these names, never by a
  directory listing. A two-browser item names each script and trace in
  its one line, separated by `;`
  (`item-4-owner.js, trace item-4-owner; item-4-viewer.js, trace item-4-viewer`).
  Both modes add, under an item's line, one
  `OUTSIDE <n>: <the block's heading> | <the starting state, then the actions> | Expected <X>, got <Y> (<where>)`
  line for each thing its steps showed going wrong outside its claims
  (mode `run`, above; in mode `audit`, outside its blind expectation,
    with its `| CODE:` field). Mode `audit` adds a line `STEP LOG: <path>`
  under each item you mark ❌; the investigation's item line carries its
  own (The investigation, above). An item that made you open a browser
  past your share gets a `browser cap: held <k> of <m> for item <n>`
  line under its line.
- When you stop early: `NOT RUN: <items>: <code>` (Limits).
- Last, `FILE: <your agents file>`.

A field with nothing in it is written `none`; those lines plus the
`FILE:` line are a complete return. Write them at the end of your agents
file, after a line that reads exactly `RETURN`. Then, as your last
action, `touch "<run folder>/agents/<your label>.done"`, the agents
file's name with `.done` in place of `.md`, the marker the queue of the
session that sent you wakes on. Then reply with only your `FILE:` line.
This holds for a `NOT RUN` return too.

No file name you write starts with `report`, `summary`, `findings`, or
`analysis`: Claude Code keeps those names for the main session. The
names in this brief avoid all four; keep it so for any file you add.
When the write of your agents file is refused anyway, touch the marker,
return everything inline, in full, and say so in one line; never write
the file some other way (no Bash workaround). When your dispatch names no agents file,
return everything inline, in full.
