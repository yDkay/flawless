<!-- Generated from shared/references/local-qa.md by tools/sync.mjs. Edit the source, not this copy. -->
# Local QA knowledge: the stack, the sign-in, the users, the traps

Read in full by each lead of steps 2, 3, and 4 (`lead-brief.md`), by
every browser subagent (`run-brief.md` sends them here), and by the
re-test session before its runtime step, and kept in context. With the
project config (read through the loader) and `<notes>`, it holds every
runtime fact the pipeline relies on; each bugfix prompt's Verification
environment section is copied from here (below). Everything below is
localhost only: the loader refuses any base URL that is not localhost.

`<loader>` is `"<skill dir>/scripts/qa-config.mjs"` (an executable Node
script), run from the repo root (`references/config.md` lists its
commands and exit codes).
`<notes>` is the project's `notes.md`, the `notes` path `<loader> where`
prints: its Known failures, App quirks, Words, Stakes, External
services, and Screens headings carry what the config cannot.

**Who repairs.** The stack is the user's, and its checks and repairs
belong to the session that owns the run (the orchestrator in a full run,
the re-test session in a re-test; "the owning session" below), as
`references/stack.md`'s Who repairs says: the ground check, the in-place
repairs the config lists in `app.repairs` (as `references/stack.md`,
Who repairs, allows: exactly as written, again while it helps, at most
three in a run), and a HOLD with the user's exact step for
everything else. Only the owning session does any of this, sets a STEP
line to HOLD, or touches the state file (`heavy-test-state.md`), whatever a
line below says; the served-code HOLD and the Known failures table name
that session. A step's lead reads this file too and never does any of
it: it hands the repair or the HOLD back to the orchestrator as
`STATUS: stack` or `STATUS: hold` (`references/lead-brief.md`). The run,
audit re-run, and sweep subagents read this file in full too
(`run-brief.md` sends them here) and never do any of it either: where
such a line applies, a subagent stops and returns
`NOT RUN: <items>: <code>` with the code `run-brief.md`'s Limits give,
and the owning session acts after running its ground check: it never
acts on a subagent's word alone.

## The stack

The app under test is the user's local stack at `<baseURL>`, the
config's `app.baseURL`, started by the user with the config's
`app.start` before the run; no session of this skill starts it, except
the owning session when the config sets `app.restart` and nothing of the
app runs (`references/stack.md`, Starting the app).
Whatever started the stack, `<loader> health` proves it is up: the
command runs every health check of the config (`app.healthChecks`) and
prints `ok <name>` or `FAIL <name>: <output>` per line, exit 0 when all
pass, 2 when any failed, and 5 when there is no usable config
(`HOLD (config unusable)`, `references/stack.md`). With no checks
configured, the command checks that `<baseURL>` answers.

**A dead stack can look alive.** A file watcher can keep running after
the server it watches crashed, and a terminal that runs the
stack keeps its logs to itself. "Process running" proves nothing; the
health check does. Never look for a piece by its process name, and
never start a second copy of a piece that seems missing: a second copy
fights the first for its port, and starting pieces is the user's step
(the diagnosis start `references/rules.md` allows, only when the user
asks, is for a piece `health` shows down).
Where `<notes>` says a piece's log lives, whoever needs it reads its
last 50 lines (the owning session for a stack failure,
`references/stack.md`'s Server errors; a subagent for an item's server
error, `run-brief.md`'s After every item); otherwise the logs stay with
the user.

## The served code

When the config's `app.servesWorkingTree` is true (the default), the dev
server reloads from the working tree, so a branch switch in another
terminal turns the app into a different app with no error. When it is
false, the app serves a build, which can be older than the working
tree: a run says so (one line under `NOTES`), never assumes the working
tree is served, and leans on the marker below, the only proof that the
build is the branch. Before any runtime claim after a gap (a HOLD
answered hours later, a new day, a long subagent wait), and wherever
`run-brief.md` says, run the served-code check:

1. **The git check, always:** `git branch --show-current`,
   `git rev-parse --short HEAD`, and
   `git reflog --date=iso | grep "checkout: moving" | head -3` (a
   checkout since the run started shows here). The branch and the sha
   must be the ones the session recorded (a dispatch carries them). On
   every run, clean start or dirty, also
   `node "<skill dir>/scripts/tree-id.mjs" compare <repo root> <identity file>`
   with the identity file, `<run folder>/tree-id.txt`: exit 1 (it names the
   files) is a miss too, since a file was edited, added or deleted
   after the run started and the app now serves other code. A new
   untracked file counts (a new route file is new code, whatever its
   kind), and so does a tracked file a tool rewrote; lockfiles, logs,
   ignored files, databases and their journals, binary and empty files,
   data files in the app's upload, media, storage, tmp, log and coverage
   folders (source code there still counts),
   editor swap and lock files, and the generated files the script names
   do not. Exit 2 means the check could not run
   (its `tree-id:` line says why: an empty or missing identity file, a
   git error): the code under test cannot be proved the same, so it is
   a miss too, with that line in place of the files.
2. **The marker, when there is one:** `<loader> served <file> <text>`,
   with the pair the session picked: exit 0, the text is served; exit 1,
   it is not, so the served code is not the branch; exit 2, there is no
   marker for this file, and the git check stands alone; exit 5, no
   usable config, as for `health`. When
   `<loader> get app.servedMarker` prints `null`, the config has no
   marker: skip this step.

The session that sends the run subagents picks the pair once, before
its first dispatch: a file from `git diff --name-only <base sha>...HEAD`
whose served form the marker can reach (`<notes>` may say which files
those are), and a string the branch added to that file
(`git diff <base sha>...HEAD -- <file> | grep '^+'`), distinctive enough
that the base cannot hold the same string. Exit 2: try another file, at
most three, then the git check alone. When `servesWorkingTree` is false
and no pair can be checked, say once under `NOTES` that the run could
not prove the build is the branch.

A miss (another branch or sha, or `served` exit 1) means the served code
is not the branch: the owning session sets the step to HOLD and says
what it saw, with the user's step (check the branch back out; when the
app serves a build, rebuild or restart it with the config's
`app.start`); a subagent returns `NOT RUN: <items>: BRANCH CHANGED`
instead. One miss is no HOLD: `compare` alone missed, and every file it
names was written by a tool or the app, not by a person (build output, a
generated file, a data file the app saves to; `git diff -- <file>` shows
which). The owning session leaves those out of every later check,
`node "<skill dir>/scripts/tree-id.mjs" skip <identity file> <path> ...`,
names them in one `NOTES` line, and re-sends what did not run. For any
other file the HOLD names the files, and the user's step is to put them
back, or to say they keep the edits. When the user answers that HOLD
with the branch back at a
newer sha (they pulled or committed), or with files
`tree-id.mjs compare` still names (they kept their edits: the run is a
dirty one from here on, whatever a `WORKING TREE:` line says), that is
new code, never a loop on `BRANCH CHANGED`: the session that works the
step (a full run's lead, sent again) records the new sha
(or a new identity file, `tree-id.mjs record` again with no files named,
the old one kept as `tree-id-<n>.txt`), every later dispatch
carries it, and the new code goes through the step's rule for moved
commits (phase 2 step 2, phase 3 step 1 stale guard, the re-test's
restart at step 0) before any item runs on it.

## The sign-in

The config's `login` signs in as a seeded test user through the app's
local sign-in. Every session of this skill calls it only through the
loader:

```bash
<loader> login <user> --state <file>
```

It saves the browser's storage state (cookies and local storage, plus
IndexedDB when the config sets `browser.saveIndexedDB`) to
`<file>`, readable by its owner only; a browser then loads that file
(the sign-in line of `phase-2-run.md`'s browser section), and scripts
that drive Playwright directly use `<skill dir>/scripts/browser.mjs`
(`launch({ user, stateDir })`, its header), which signs in the same way.
Exit 0 is the sign-in evidence, nothing else is. Say only that the
config's `login` signs in as a seeded user, never how (in chat or in
any file a person reads); sign in only through the loader, never by
typing a password or clicking the app's sign-in or sign-out; a second
user is a second browser (below).

| Exit | Meaning | What follows |
|---|---|---|
| 0 | signed in, state saved | load it in the user's browser |
| 1 | no browser could start (Playwright or its browser build missing) | a subagent returns `CHROMIUM MISSING`; the owning session sets `HOLD (Chromium build missing)` (`references/stack.md`) |
| 2 | the app does not answer, or the sign-in failed | run `<loader> health`: a `FAIL` line is the stack (`STACK DOWN`); all `ok` is the sign-in (Known failures, below) |
| 5 | no usable config | a subagent returns `ERROR no usable config`; the owning session sets `HOLD (config unusable)` with the step `/flawless:setup` (`references/stack.md`) |

**One browser per user.** After the state loads, go to the user's ready
page (`<baseURL><ready path>`), never to a sign-in page: some apps show
their sign-in form even to a signed-in user, which looks like a failed
sign-in. The rest (a second user is a second browser, the state file
reused, the sign-in again once on a signed-out page) is the browser
section of `phase-2-run.md`.

## The users

The config's `users` (`<loader> get users`): `list` holds the seeded
test users, each with an `id` (the value `login` takes), a `role`, and
a `note`, and maybe its own `ready` (its signed-in page, in place of
`app.ready` for that user); `default` is the user an item signs in as
unless the item says otherwise. They are seeded accounts of the local
stack, never a real person's.

**Browser names.** A user's `<name>` is a short slug of its id: the part
before `@` when the id is an email, lower case, every run of characters
other than letters and digits turned into `-`, with no `-` at either
end (`owner@example.test` is `owner`, `Viewer.Two@example.test` is
`viewer-two`). When an earlier user in `users.list` already has that
name, the user adds its list position (`owner-3`), again until no
earlier user has it. The browser is
`qa-<TICKET>-<name>` in a run, `qa-<TICKET>-audit-<name>` in an audit,
and `qa-<TICKET>-retest-<name>` in a re-test. Only when
more than one group of subagents runs at the same time, group `<k>`
uses `qa-<TICKET>-g<k>-<name>` (audit: `qa-<TICKET>-audit-g<k>-<name>`).
An audit dispatch that may run beside the groups takes a tag of its own
in that place, with its state file to match (its data prefix:
`run-brief.md`'s Limits): item `<n>`'s investigation
`qa-<TICKET>-audit-why<n>-<name>` (`audit-why<n>-<name>.json`), its
re-run with a missed condition `qa-<TICKET>-audit-cond<n>-<name>`
(`audit-cond<n>-<name>.json`), and sweep subagent `<k>`
`qa-<TICKET>-audit-s<k>-<name>` (`audit-s<k>-<name>.json`). Two
subagents never drive the same browser name at the same time.

**Who is who.** The users' `role` and `note`, and `<notes>`, say which
users share an organization, a team, or an account with the default
user, and which belong to another organization. Use a user from
another organization for "an outsider must not see this" checks, and
one from the default user's own organization only to confirm what
members do see: a member seeing an item proves nothing about outsiders. When
no user fits an item's role, after reading `users.list` and `<notes>`,
the item is ⬜ with `needs a <role> user, none in the config`.

## The browser is headless Chromium

Runs, audits, and re-tests drive headless Chromium browsers through the
project's Playwright CLI (the browser section of `phase-2-run.md`), one
per user, never the desktop app's Browser pane: in a full run the run,
audit re-run, and sweep subagents drive them, in a re-test the re-test
session. Headless Chromium renders normally, so canvases, editors, and
animations work. Items that no browser route can prove are ⬜ with that
reason. How this app's harder surfaces are read and driven (a chart, a
custom widget, a virtualized list) and its traps are in `<notes>` App
quirks; the helper scripts of the config's `browser.helpers` run in
every page of every browser the run's `pw` opens (the run folder's
`.playwright/cli.config.json`, which `make-pw.sh` writes), and each
helper's header lists what it offers.

**Traps seen in headless runs:**

- `--browser=chromium` on every `open` is required: without it the CLI
  looks for Google Chrome.
- A CLI command that answers `does not handle the modal state` names an
  open dialog (a leave-page guard, a confirm, an alert): every command
  in that browser waits on it. `<pw> -s=<browser> dialog-accept`, or
  `dialog-dismiss` when accepting would perform an action the item does
  not want, then repeat the command.
- A locator can match a hidden copy of a control (another tab's view
  kept mounted, a closed drawer, a second layout for small screens):
  `strict mode violation ... resolved to 2 elements`. Find by visible
  text, or filter `{ visible: true }` in a script.
- Names that start alike match loosely: match exactly
  (`{ exact: true }`).
- A `find` right after a `goto` can read the page before it rendered:
  wait for the item's target first.
- The CLI's recorder output is a starting point, not the record: the
  item scripts are the replayable record.
- Inside a `run-code` function `setTimeout` is not defined (only `page`
  is in scope): a timed wait is `page.waitForTimeout(ms)`.
  `page.evaluate` and `page.unroute` carry no timeout, so a script races
  them against one (`Promise.race` with `page.waitForTimeout(ms)`) when
  they may not return.

## Known failures and their fixes

The project's rows live in `<notes>`, under "Known failures"
(Symptom, What fixes it, Whose step), and the config's `app.repairs`
lists the in-place repairs the user agreed to at setup. Whose step: a
symptom that an entry of `app.repairs` matches is the owning session's,
applied in place as `references/stack.md`'s Who repairs allows (again
while it helps, at most three in a run); `user` means a step only the
user's hands can take (restart a piece, install something), and that
session sets the STEP line to `HOLD (stack: <the row>)` and gives the
user the fix as their exact step, then checks again when they answer; a
row whose fix is a choice (apply or skip, reset or keep) is never a
pause, whatever its column says: the session takes the default the row
names, or the one that keeps testing, and says so; `session` means the
owning session does it in place, never a subagent; `driver` means
whoever drives that browser. A subagent that meets a user's, a
session's or a repair's row returns
the code `run-brief.md`'s Limits give for it, quoting the row. The fix
is the owning session's to apply or to ask for, once every subagent in
flight has returned; then one re-dispatch (in a re-test, one more try);
still failing, the items are ⬜ with the symptom. A weak ⬜ that quotes
a row gets the same one re-dispatch.

The rows this skill keeps for every project:

| Symptom | What fixes it | Whose step |
|---|---|---|
| An SQL error that a column or a table does not exist (`column "<x>" does not exist`, `relation "<y>" does not exist`) on a read the branch's code makes, and no row of `<notes>` explains it | Maybe a database newer than the branch: the owning session checks and puts the piece back (`references/stack.md`, A database newer than the branch). Not a ❌ until that check says the branch reads a piece that exists nowhere | session |
| `pw: TIMEOUT after <n>s` (exit 142), also at the end of a `pw` call the Bash tool moved to the background | The killed script still runs inside that browser and keeps its routes: save its trace as `traces/<script>-timeout.zip`, `<pw> -s=<browser> close`, reopen it with the reopen steps, then bound the script's waits and run the item again (After a timeout, in `phase-2-run.md`'s browser section) | driver |
| A CLI command answers `does not handle the modal state` | A dialog is open: `<pw> -s=<browser> dialog-accept` (or `dialog-dismiss`), then repeat the command | driver |
| A command fails with `net::ERR_BLOCKED_BY_CLIENT`, the page shows that error, or the page is titled "Blocked: left this machine" | The run folder's guard stopped a navigation to a host that is not this machine (a link, a redirect, a hard-coded URL): never work around it. A step that needs that host is ⬜ with the host named; an app that sends a local flow off this machine is a finding to record | driver |
| A helper's calls are undefined in the page | The browser was opened outside the run folder's `pw`, or the run folder lost `.playwright/cli.config.json`: write the wrapper again (`make-pw.sh`, which rewrites the file), close this browser by name, and reopen it with the reopen steps | driver |
| `<loader> login` exits 2 while `<loader> health` is all `ok` | The sign-in failed for that user: check the id against `users.list` (a typo, a user the seed does not create), then return `ERROR sign-in failed for <user>`; a `FAIL` line instead is `STACK DOWN` | driver; a stack that is down is the user's |
| `<loader> login` exits 1, or an `open` names a missing browser build | No browser could start: `CHROMIUM MISSING`; the user runs `/flawless:setup` again, or `node <playwright>/cli.js install chromium` with the `playwright` folder `<loader> where` prints | user |

## Email and other side channels

The local stack usually has no mailbox you can open. When an item's
expected result is an email or another message sent out of the app,
prove what you can below the UI (the outbox record, the notification
row, a read-only database query that shows the send, a log line where
`<notes>` says a log lives, a local mail sink when `<notes>` names one)
and say so; an item that only a real inbox can prove is ⬜ with that
reason. `<notes>` External services lists the outside services the
stack reaches and whether a run may call each (a real third-party
connection, real email, a payment provider): an item that needs one a
run may not call is stood in for or ⬜, never ❌ and never a question,
after trying what the local stack can show of it (the request the app
sends, the row it writes).

**Never a real person's contact** (`references/rules.md`). When
`<notes>` says the stored contacts belong to real people, the config's
sign-in has already swapped the phone and email of every user you sign
in as for made-up ones; never sign in or act as a user any other way,
and never put a real contact back. Every phone or address you type is
made up (a 555-01xx number no row holds, read with `dbRead` first, or
`qa+<item>@example.test`) or one `<notes>` names as the user's own, and
nothing `<notes>` marks `do not call` is triggered. A code the app sends
that you cannot read (a one-time code): stand in for the app's own
send and check requests in that browser (route them to the success
answer the app expects, as `<notes>` names them), let the app's
follow-up calls run for real, never write in the database what the
app's own call would write, and name in the item what the stand-in did
not prove (the delivery, the code check, its error answers). An email
flow ends through what the app stores (a confirmation key, a reset
token, read with `dbRead`) rather than an inbox. When the
UI cannot show a result (a saved record, a background job, a webhook),
a read-only API call as the signed-in user, or a read-only query
through the config's `data.dbRead` (`<loader> get data.dbRead`: a shell
command prefix that runs one read-only SQL query on the local database,
used as the prefix followed by the quoted query,
`<dbRead> 'select id, status from orders where id = 42'`), counts as
evidence. With no `dbRead`, read the database only through the app.

**Never a real person's identity data** (`references/rules.md`). When
`<notes>` says the stored contacts belong to real people, their
identity data is real too. Then never write an identity field in a
person's row the run did not create: a government number (a social
security or tax number, a passport or driver's license number), a birth
date, a bank account or card number, or a stored document that proves
identity (a scan of a passport, an ID card or a driver's license),
whether the value is plain, encrypted or hashed, and any field `<notes>`
names as identity data. A field that only
looks like one of these is not identity data when `<notes>` says so. The row of a user you sign in as counts
too, unless `<notes>` names that row as a made-up test person: the swap
above made its contacts up, not the rest of it. A row of your own that
holds identity data, added under such a person (a made-up identity
document), counts as writing it. Never fill an empty one, never change,
empty or move one, never copy one into another row or table, and never
delete such a person's row: not in the database and not through the
app's screens or API, not to hold a value aside for one step, and not to
put it back after. No `DATA WRITES:` value lifts this. When an item
needs such a field in a given state, use a person whose row is already
in that state, found with one read that returns which rows fit and never
the value (`select id ... where <field> is null`, never
`select <field>`); or a person you create, with plainly made-up values,
as for contacts; or a made-up test person `<notes>` names. With none of
these, the item is ⬜ with
`needs a write to a real person's <field>: no person in that state, and none could be created`
(for a deletion, `<field>` is `row`), and what would unlock it is a
made-up test person named in `<notes>`. That ⬜ is this rule, not
caution: it stands, as a permission denial's does, and is never sent
back to be fought. A page that fails because the local stack cannot read
such a field is recorded as that, never as a failure: run the item on a
person whose row the page can read, found as above, or leave it ⬜ with
`the local stack cannot read <field>`. The contact swap, settings, roles
and grants changed for an item and put back, your own rows added under a
real person's record that hold no identity data, and reading a name the
app needs typed are not touched by this rule.

## Data

Everything on this stack is test data unless `<notes>` External services
names a real or shared system it reaches (a shared database, real email
or SMS, a partner's system); `data.belowUiWrites: sandbox` counts as the
user's word that the database is disposable, except a real person's
identity data, which it never makes a run's to write (Never a real
person's identity data, above). Where the notes name one,
records the run did not create and settings other users share are
changed only when an item needs them, put back right after it, and the
notes' limits hold; a real person's identity field and row are never
among them. Changing a setting, a role, or a test record an
item needs never waits for a go-ahead (`references/rules.md`, Running
is the yes), and neither does what the app's own calls cost. Create
the data a test needs rather than reporting "no data to test with"; for
bulk tests, generate realistic files rather than reusing one sample.
Prefix the names of data you create (the prefixes `run-brief.md`'s
Limits give) so a later step can tell them apart, and leave the user's
records alone unless an item needs them.

When `<notes>` says the app keeps its data in memory and gets its seed
back only when it restarts, fresh data is not possible: what earlier
items, re-runs and replays made stays. Read the values an item starts
from off the page before its first step, and judge its expectation
relative to them (a count one higher than the page showed before the
first step, not a fixed number). When a seeded user's leftovers stop an item
from starting where it must (no room left under a limit), say so in its
block and run it as another seeded user of your dispatch who meets its
condition, or ⬜ when none does. Never restart the app to get a clean
start.

How data may be written is the config's `data.belowUiWrites`, as step 0
resolves it with `data.sharedDatabase` (`references/step-0.md`, item 3),
which reaches every dispatch as `DATA WRITES:`:

- `read-only`: data is created through the app, in the UI or through
  its API as a signed-in user; the database is read (`data.dbRead`),
  never written.
- `sandbox`: the local database is a disposable sandbox (a database
  that is not on this machine counts only when `data.sharedDatabase` is
  true; otherwise it is `read-only`). An item may
  also write it directly (a row no screen lets a user enter, a state a
  job would set), by the means `<notes>` gives, and delete and cancel
  what it needs; it restores what it changed as cleanup, never as a
  precondition, and the item's Data line names every row written that
  way. It never writes or deletes what Never a real person's identity
  data (above) keeps out of reach, not even to put it back. Caution
  about the local database is never a reason for a ⬜; the ⬜ that rule
  gives is the rule, not caution, and stands.
  **No defect from a state only a hand-made setup creates.** A failure
  that depends on a value written outside the app, or on a state made
  from the page's console or from an in-page manager the product gives
  no screen for, counts only when the state is reachable: a screen or a
  product API makes it, or, with `sandbox`, a real row already holds
  the value (one `data.dbRead` query). With none of those, it is not a
  defect: it stays out of the bug write-up and reaches the user as a
  ruling or a line in the record. In a full run the audit's attribution
  returns the answer as its `REACH:` line (`phase-3-audit.md`, step 4).

## Verification environment

Each group bugfix prompt's `## Verification environment` section is copied from
here, the same in every one, each part read from the config and `<notes>` at the time of the
run, never from memory (`references/comment-formats.md` gives its shape).
All in plain words:

- **App:** `<baseURL>`; how the user starts the stack, the config's
  `app.start` (the fixing session asks the user to run it and never
  starts or restarts it); the health checks by name, each with
  its command (`<loader> get app.healthChecks`); and whether the dev
  server serves the working tree (`app.servesWorkingTree`), so a branch
  switch changes what is served.
- **Sign-in:** the seeded user to use, by id, and where the steps live:
  the config's `login`, in the config file `<loader> where` prints,
  which signs in as a seeded test user through the app's local
  sign-in. Never its internals.
- **Users:** the config's `users.list` (id, role, note), the default
  named, and the users of another organization named when the roles,
  the notes, or `<notes>` show them.
- **Data:** by `data.belowUiWrites`: `read-only`, check through the app
  and read-only queries and write nothing to the database directly;
  `sandbox`, the local database is disposable, so create what a check
  needs with a recognizable name prefix and leave existing records
  alone. The `data.dbRead` command when the config sets one. Never stop,
  reset, or reseed the local stack or its database: that wipes the
  user's local data.
- **Quirks:** the App quirks and Known failures rows of `<notes>` a
  verification will meet.
