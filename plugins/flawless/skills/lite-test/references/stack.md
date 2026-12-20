# The stack, the served code, the users, and the known failures

Read by the run's own session at step 0 and by every browser subagent
(`run-brief.md` sends it here), and kept in context. Every fact about the
project comes from the config through the loader (`<cfg>`, see
`SKILL.md`) and from the project's `notes.md`; this file says how lite
uses them. Everything below is this machine only: the loader refuses a
`baseURL` that is not local, and no step here ever points anything at a
deployed environment.

## Who repairs

Lite never starts, stops, restarts, rebuilds, or resets the stack, and
never runs an install, a build, or a container command on it (except
the bounded diagnosis start `rules.md` allows when the user asks for
it, and the start `app.restart` allows, below). The user
starts it with the config's `app.start`. The run's own session applies
only the in-place `app.repairs` of a home config, which the user agreed
to at setup; a repo config's repairs (`where` gives `source: repo`) are
named to the user and run only on their yes. Two changes to the
database are no repair: the branch's own migrations (Migrations, below)
and putting back what a database newer than the branch dropped (A
database newer than the branch, below). Nothing else: every other
repair is the user's,
and the session stops (at step 0) or pauses (mid-run) with their step
(another user's account is no pause: A ready page that answers an error). A
browser subagent repairs nothing at all: where a line below applies, it
stops and returns `NOT RUN: <cases>: <code>` with one of the codes
`run-brief.md`'s Limits give, and the session checks the stack itself
before acting on it, never on a subagent's word. A fix that acts on a
browser (a dialog, a sign-in again, a timeout) is for whoever drives that
browser.

## Is it up: health and smoke

- `<cfg> health` runs every health check of the config
  (`app.healthChecks`) and prints `ok <name>` or `FAIL <name>: <output>`
  per line; exit 0 when all pass, 2 when any fails. It is quick: the
  run's session runs it at step 0 and before any re-dispatch, and a
  browser subagent runs it before its first case and after every case.
- `<cfg> smoke [user]` starts a headless browser, signs in, waits for the
  ready signal (`app.ready`), and runs the signed-in probe (`app.probe`)
  when the config has one. Exit 0 ok; 1 no browser could start
  (Playwright or its browser missing); 2 the app does not answer, the
  sign-in fails or does not hold (the ready page shows a signed-out
  visitor's sign-in page), or the ready page answers 401, 403 or 5xx; 3 the page
  never gets ready, or the ready page answers another 4xx (a wrong ready
  path, or a route the branch renamed); 4 the probe fails. The ready
  page's own answer counts whatever the page shows, unless
  `app.ready.allowStatus` names it. It takes
  up to the ready timeout plus the sign-in and the probe, so run it in
  the foreground with the Bash tool's timeout at `app.ready.timeoutMs`
  (for `smoke <user>`, or `users.default` when no user is given, that
  user's own `ready.timeoutMs` when it has one) plus 250000, at most
  600000. The loader stops a smoke check
  itself at the ready timeout plus 240000, so its exit code arrives
  before the tool gives up, as long as the ready timeout is 350000 or
  less. Only the run's own session runs it.

**A dead stack looks alive.** A watcher process can stay running after
its server crashed, and a terminal can keep printing old logs. "Process
running" proves nothing; the health checks and the smoke do.

**Name the cause.** When a check fails and the step goes to the user,
find out first whether the failing piece runs at all (`ps -eo
pid,command`, or what listens on its port), and when it runs, why it
fails: the last 50 lines of the log `notes.md` names for it, or the
smoke's output. A piece that runs and keeps failing (a restart loop, an
error at boot) is named with its error line and what that line points
at (a key the app is refused with, a missing file), and the user's step
is to fix that, then restart it; "start the app" is the step only when
nothing of it runs. So the first message gives the real cause, before
the user walks away.

**Exit 1, no browser.** The step for the user is the one the smoke's
message names (it prints the exact `node <playwright>/cli.js install chromium`
command), or `/flawless:setup` again.

### Repairs

An `app.repairs` entry is `{ symptom, command, waitFor, boundSeconds }`;
`command` and `waitFor` are shell commands (a repair that is only a wait
has `command: 'true'`). A repo config's entry (`where` gave
`source: repo`), like its `app.migrate`, runs only after the user's yes,
asked once at step 0 (`SKILL.md`, Pauses item 3, whose yes about a
config the branch changed already covers both). Without that yes the
entry counts as no repair and the migrations are not applied; it is
never asked mid-run. When the output
of `health` or `smoke` matches an entry's `symptom`, or an entry's
`checks` (health check names) are exactly the checks that failed, which
matches without reading its symptom, the run's session
runs its `command` once, from
the repo root, with `QA_BASE_URL` and `QA_REPO_ROOT` set as the loader
sets them, then waits with
`bash "<skill>/scripts/qa-wait.sh" <bound> '<waitFor>'` from the repo
root, in the foreground, where `<bound>` is `boundSeconds` rounded down
and cut to 570, with the Bash tool's timeout 30 seconds above it, then
runs the smoke once more. Each entry runs at most once per run (a lite
run is short: a second outage of the same kind is the user's). A second failure
after it is the user's, as any other. Never run a command that is not in
`app.repairs`, however obvious the fix looks.

### Starting the app

Only when the config sets `app.restart` (the user's yes at setup) and
nothing of the app runs: every health check failed. When the config
lists the pieces its restart command starts (`app.restart.starts`, a
list of health check names), nothing of the app runs when every check
on that list failed and every check the command needs passes:
the ones `app.restart.needs` names, else every other check. Those (a
database that stays up in a container, say) are not the command's to
start, so one of them down stays the user's step. A partly up stack is
never started over, since a piece still up holds its port, and nothing
is stopped: it is a repair's or the user's step. The run's
session runs `<cfg> start --log "<home>/app-start.log"` from the
repo root, with the Bash tool's timeout at 600000: it runs the restart
command in a process group of its own, which outlives the call, and
waits until every health check passes. When it finds the app partly up
after all, it starts nothing, and with a home config it applies the
`app.repairs` entry whose `checks` are exactly the failing checks, if
there is one. Exit 0: the smoke, then carry
on; the final message's On your behalf line names the start and the
stop command it printed (or that none is known, when the line says so),
or, for `REPAIRED after <n> s: ...`, the
repair, which counts as that entry's one run (Repairs); for `UP after
<n> s: started by another run` or `UP already`, nothing, since another
session started it and holds its stop command, unless the line ends with
`stop it with: kill -TERM -<pid>`: an earlier start that was stopped, or
ran out of time, launched that app and no run has named it, so name it
and that command as this run's own start. Exit 2 or 4 (`PARTLY UP`, or `NOT STARTED`
when a piece the command does not start is down): the stop or the pause any other
failure gets, quoting what `start` printed and its log's last lines; a
`NOT UP` line that ends `nothing started` waited for another session's
start, so this call wrote no log: quote the other run's log only when
you know it. When what it printed (`NOT STARTED`, `EXITED`, or the
`note:` after a `PARTLY UP`) has `stop it with: kill -TERM -<pid>`, an
app this start or an earlier one launched still runs, and `app.start`
would launch a second copy beside it: the user's step starts with that
command. For `NOT STARTED` it is the whole step (or waiting for the app
to come up): on "continue", or in the run after a stop at step 0, this
session runs `start` again when nothing of the app runs. For the others,
then the fix of what the log shows, and only then `app.start`. At most one start a run, as with a repair; a call that
started nothing is none. A `note:` before the `STARTED` line names an
earlier start whose server is gone and whose other processes (a watcher)
still run: the On your behalf line gives its stop command too.

### Does the branch break the app

At step 0 only, before a smoke failure (exit 2, 3, or 4) that is not an
`answered <status>` line goes to the user (a page that never gets
ready, a sign-in or probe that fails, a changed client file that fails
to compile), or with an error at boot, ask whether the branch is what
breaks the app. An `answered <status>` line, at step 0 or mid-run, is A
ready page that answers an error, below, whenever every piece runs;
mid-run, a piece that fails at boot shows as a health `FAIL`, which is
`STACK DOWN` and its pause (`SKILL.md` step 4). So:

- Read the smoke's output: the failed requests and the error text it
  quotes. An error raised in a file the diff or the dirty files change,
  or a request to code the branch added, points at the branch.
- When the app is served by a dev server that serves source files (the
  config's `app.servesWorkingTree` is true and a source path answers
  under `baseURL`), request each changed client file the way the app
  loads it (`curl -s -w ' %{http_code}' '<baseURL>/<path>' | tail -c 400`):
  a dev server answers a file that fails to compile with an error status
  and the compile error.

A file the branch changed that fails is the run's result, not a stack
problem: stop with "the app does not load", the file, the error's first
lines and its attribution (below), for the user to file. Nothing found:
the user's, unless the next section applies.

Both sections ask for the same evidence: the smoke's line (`<cfg> smoke
<user>`), the lines of the server log `notes.md` names for that moment
(or the compile error the changed file answers with), and, for the
file:line those name,
`node "<skill>/scripts/attribute.mjs" --repo <the repo root> --base <base sha> --worktree <file:line>`
with its `RESULT:` (with none, `not attributed: the log names no
code`). The message says "on this branch" only with `introduced` or
`exposed`; otherwise it names the file and the `RESULT:`.

### A ready page that answers an error

A smoke line (`<cfg> smoke`, or `<cfg> smoke <user>` after a user's
sign-in failed) that says the ready page `answered <status>` while
health passes is a defect candidate only when every piece of the app
runs, the server log `notes.md` names shows no error at boot (that is
Does the branch break the app at step 0, and the codes of `SKILL.md`
step 4 mid-run), no Known failures row matches, whatever
its step, and no repair, database or migration rule explains it. A 401
or 403 also needs the diff or a dirty file to touch that route, its
guards, roles, permissions or the sign-in. A 401 or 403 it does not
take is that user's account, the user's step (a re-seed, or that
user's entry in `users.list`). For another user it is never a pause,
even when every remaining case needs that user: that user's cases are
⬜ with it, the run goes on, and the final message's To do carries it
(`comment-formats.md` 10.3, A seeded user to fix). For the default
user, at step 0 the run stops with that step; mid-run, `SKILL.md` step
4's codes pause once for it and re-check with the smoke.

When it is one, the app is up and answered: no repair and no restart.
At step 0 the run stops, since every browser of the default user opens
that page; mid-run, that user's cases are ⬜ and the run goes on. Either
way the message names it as a finding, not a stack problem: "the ready
page answers <status> for <user>" (with "on this branch" only as the
section above allows), with the evidence the section above lists: the
smoke's line, the lines of the server log `notes.md` names for that
moment (the smoke's line holds no failed requests then), and
`attribute.mjs`'s `RESULT:` for the file:line those lines name.

## Served code: is it the run's branch

The app serves whatever the stack was built or started from. With
`app.servesWorkingTree` true (a dev server that reloads the checkout), a
branch switch or a pull in another terminal silently turns the app into
a different app, with no error. Before any runtime claim after a gap (a
pause answered later, a long subagent wait), and before the first case
of every subagent, the served-code check runs. It has two parts.

1. **Branch, sha and working tree**, always:
   `git -C <repo root> branch --show-current` and
   `git -C <repo root> rev-parse --short HEAD` must equal the run's branch
   and sha, and `tree-id.mjs compare` must print `same`: no file edited
   since `<run folder>/tree-id.txt` was recorded (exit 2: its line
   says why; only the session records again, a file that is gone).
2. **A branch-only marker**, when one can be had. Pick a file the branch
   changed and a string the branch added to it that the app serves (a
   new label, a new identifier in a client file, a new route). When
   `<cfg> get app.servedMarker` is not `null`, the config knows how to
   ask the app for it: `<cfg> served <file> <text>` exits 0 when the app
   serves it, 1 when it does not, 2 when the config builds no marker for
   that file (then pick one yourself, as below). Otherwise pick one
   yourself: a file the app serves unchanged (a source file a dev server
   serves, a static asset), read with
   `curl -s '<baseURL>/<path>' | grep -c '<identifier the branch added>'`;
   or a route or a response field only the branch has. A marker reads a
   body or a content type, never a status alone: many dev servers answer
   an unknown path with the index page and a 200. When nothing the
   branch adds is visible from outside (a server-only change with no
   new field), the first part alone is the check.

The run's session writes both parts as one command for the dispatches,
for example
`test "$(git -C '<repo root>' branch --show-current)" = '<branch>' && test "$(git -C '<repo root>' rev-parse --short HEAD)" = '<sha>' && (cd '<repo root>' && node '<skill>/scripts/qa-config.mjs' served '<file>' '<text>') && node '<skill>/scripts/tree-id.mjs' compare '<repo root>' '<run folder>/tree-id.txt'`,
and runs it once itself before the first dispatch.

With `app.servesWorkingTree` false (the app runs from a build or an
image), the first part proves nothing about what is served: the marker
is the only proof. With no marker, the Run on line says "served code not
proven to be this branch".

A failed check is `BRANCH CHANGED`: a subagent stops and returns it for
the case it was on and every one after; the run's session tells the
cases apart (`SKILL.md`, step 4).

**Edits during the run.** The run stops only for an edit that can change
what the app does.

- A file a tool or the app wrote (build output, a generated file or
  schema dump, data the app saves), or that the app does not serve (docs,
  tests, CI files), is no miss: read the change (`git diff HEAD -- <file>`,
  for a file in a submodule `git -C <submodule> diff HEAD -- <its path in there>`,
  or a new file itself). Whoever runs the check leaves it out and goes on:
  `node '<skill>/scripts/tree-id.mjs' skip '<repo root>' '<run folder>/tree-id.txt' '<path>' ...`
  (or a folder the app alone fills, ending in `/`).
- An edit to a migration file the branch adds: the database keeps the
  text it applied, so `migrate` runs again first (Migrations), and its
  line decides the cases that need it; then the edit is taken in as below.
- Any other edit, before a case has run: the session takes it in with no
  pause (`tree-id.mjs renew '<repo root>' '<run folder>/tree-id.txt'`),
  and the file joins the dirty files.
- Later, it pauses, once a run: the user finishes the edits, uncommitted,
  or puts them back, and says "continue". Files still named are taken in: marked
  cases whose code they reach run again, and other marks' `## Cases`
  lines add `tested before the edits to <files>`. From then on the tree
  part is out of the command; `compare` runs once before step 6, for
  the Run on line.

## Signing in

The config's `login` signs in as a seeded test user through the app's
own local sign-in. Lite never calls it by hand and never narrates how it
works: the loader runs it.

- `<cfg> login <user id> --state <file>` signs in and saves the browser
  storage state (cookies and local storage, plus IndexedDB with the config's
  `browser.saveIndexedDB`) to `<file>`; exit 0 ok, 1 no
  browser could start (Playwright or its browser build missing), 2 the
  app does not answer or the sign-in failed, 5 no usable config (none
  for this checkout, more than one, or one `check` rejects), 64 a wrong
  command line (`config.md`). The browser sign-in line of `browser.md`
  loads that file into a CLI browser, opens the ready page, and waits
  for the ready signal.
- The login evidence is the ready page itself: its URL is the ready path
  (a hash router's route included, `config.md`, `smoke`),
  not a redirect to a sign-in page, and the ready selector is there.
  Nothing else is. It misses a form the app shows at the ready path
  itself, when the selector is there too (`config.md`, `login`).
- A sign-in that fails for one user makes that user's cases ⬜ with the
  reason. A sign-in that fails for every user while `health` passes is
  `ERROR <what, quoted>`, never `STACK DOWN`.
- A page that lands on a sign-in page later (a session expired, the
  server restarted) gets the whole sign-in line again, a fresh `login`
  included, never a reload of an old state file.

## The seeded users

`<cfg> get users` gives `default` and `list`: each entry's `id` (an
email or a user name), `role`, and `note` (which org it belongs to,
what it is for). These are the only accounts a run uses: never a real
person's account, never a credential the user types. Pick each case's
users from the notes: a cross-account check (sharing, privacy, another
org's view) needs a user the notes put outside the first user's group,
never a teammate who sees the same things by design.

**Handles.** Each user's handle names its browser. `run-folder.mjs`
computes them, prints them on its `handles:` line and writes them to
`<run folder>/handles.tsv`: take each handle from there, never work one
out. The rule it follows: the `id` up to any `@`, lowercased, every run
of characters that is not a letter or a digit turned into `-`, with no
`-` at either end (`owner@example.test` gives `owner`); when an earlier user in
`users.list` already has that handle, the user adds its list position,
again until it is free (`north@one.test` and `north@two.test` give
`north` and `north-2`). So no two users share a handle, even with the
same role. An app with no sign-in (`login: null`, no users) has one
handle, `visitor`: every browser is the signed-out visitor, opened with
any user id (`'visitor'`). A config that signs in but lists no users
has one handle too, `user`: every browser is the loader's default user,
whatever id it is opened with (`'user'`): the user `users.default`
named when the run folder was prepared. Once the folder is prepared
again after `users.default` changes, a state saved for the old default
is never reopened. A browser is
`lite-<TICKET>-<label>-<handle>`, where `<label>` is the dispatch's label
(`c1` for chain 1, `r1` for re-run 1, `t1` for a retest group), and
`signin.sh` refuses any other shape:
`lite-PROJ-123-c1-owner`. Two subagents never drive the same browser
name at the same time, and the `lite-` prefix keeps these apart from
any other run on the same ticket.

## Known failures

The project's `notes.md` has a Known failures table: Symptom, What
fixes it, Whose step. Read it in full. A row whose symptom matches an
`app.repairs` entry is the run's session's to fix by that repair; a row
whose step is the user's (`user`) and needs their hands (restart a
piece, install something) makes the session stop (step 0) or pause
(mid-run) with the row's fix in one line; a row whose fix is a choice
(apply or skip, reset or keep) is never a pause: the session takes the
default the row names, or the one that keeps testing, and the final
message names it; a row whose step is `session` is done in place by
the run's session, never a subagent, then one re-dispatch of the cases
it blocked; a row whose fix acts on a browser is for whoever drives
that browser.

A browser subagent that meets a row it cannot fix returns `STACK DOWN`
when `health` fails, and `ERROR <symptom> (Known failures: <the row's
symptom words>)` when the symptom stops every remaining case; when it
blocks only the case at hand, that case is ⬜ with the symptom as its
reason, quoting the row the same way.

Lite's own rows, true of any project, all for whoever drives the
browser:

| Symptom | Fix |
|---|---|
| A CLI command answers `does not handle the modal state` | A dialog is open (a `beforeunload` guard, a confirm): `<pw> -s=<browser> dialog-accept` (or `dialog-dismiss`, as the case needs), then repeat the command |
| A `run-code` comes back at once with no output, or the next command answers `does not handle the modal state`, after a step that leaves a page or submits | A `beforeunload` or confirm dialog opened mid-script: the CLI hands it back and the script keeps running in the browser, even when the script answers the dialog itself. End the script before the step that opens the dialog, take that step with a CLI command (`goto`, `click`), answer with `<pw> -s=<browser> dialog-accept` (or `dialog-dismiss`), then go on in a new script. Never wait for a script whose return was dropped: close the browser by name and run the case again, as After a timeout says |
| A page lands on a sign-in page after a `state-load` | The session expired or the server restarted: the whole sign-in line again |
| A command fails with `net::ERR_BLOCKED_BY_CLIENT`, the page shows that error, or the page is titled "Blocked: left this machine" | The run folder's guard stopped a navigation to a host that is not this machine (a link, a redirect, a hard-coded URL): never work around it. A step that needs that host is ⬜ with the host named; an app that sends a local flow off this machine is a finding to record |
| A page helper the config installs is missing from the page | The browser was not opened through the run folder's `pw` (its `.playwright/cli.config.json` adds the helpers to every page): close it by name and open it again with `signin.sh` (`browser.md`) |
| `pw: TIMEOUT after <n>s` (exit 142), also at the end of a `pw` call the Bash tool moved to the background | The killed script still runs inside that browser and keeps its routes: save its trace as `traces/<script>-timeout.zip`, `<pw> -s=<browser> close`, reopen it the "browser is not open" way, then bound the script's waits and run the case again (`browser.md`, After a timeout) |

And one row of lite's own for the run's session (`session`): an SQL
error that a column or a table does not exist (`column "<x>" does not
exist`, `relation "<y>" does not exist`) on a read the branch's code
makes, with no row of `notes.md` to explain it, may be a database newer
than the branch. A subagent returns it as any row (quoting
`database newer than the branch?`), and the run's session checks it as
A database newer than the branch, below, says. Not a ❌ until that
check says the branch reads a piece that exists nowhere.

## App quirks

`notes.md`'s App quirks list what a test run must know to drive the app:
overlays that catch clicks, a canvas whose text the page does not show,
virtualized lists. Every browser subagent reads them before its first case. When
the config installs a page helper (`browser.helpers`), the quirks say
what it offers and how to call it.

## Below the UI, and side channels

When the UI cannot show a result (a saved record, a background job, a
sent message), a read below the UI counts as evidence:

- **API calls** with the signed-in user's own session (`page.request`
  inside a case script carries the browser's cookies), only to
  `baseURL`.
- **A write through the app's own API** (a POST or GraphQL mutation
  through `page.request`, with the signed-in user's session) is allowed
  with either `data.belowUiWrites` setting, since any signed-in user can
  send one, but never to a real person's identity data (`rules.md`,
  Never a real person's identity data). When it carries a value no screen lets a user enter, the
  case's Data line says which value, and its failure becomes a defect
  only when the ticket, the PR, or a guard in the code names that input;
  otherwise it is a question.
- **Database reads**, when the config sets `data.dbRead`: a shell
  command prefix that runs one SQL query locally on a connection that
  cannot write (a read-only database role, or a session setting, such
  as PostgreSQL's read-only default in
  `PGOPTIONS='-c default_transaction_read_only=on' psql "$DATABASE_URL" -c`),
  so a query written by mistake fails instead of writing. A browser
  subagent runs it through the run folder's wrapper,
  `<run folder>/dbq <file> [<bind params>]`, the query written to
  `<run folder>/q-<label>-<n>.sql` with a heredoc (`browser.md`, The run
  folder), never by decoding and quoting the prefix itself. Never an
  INSERT, UPDATE, or DELETE through it.
- **Writes below the UI** only when `data.belowUiWrites` is `sandbox`
  (to a database that is not on this machine, only when
  `data.sharedDatabase` is true; it is on this machine when the write
  means `notes.md` gives and the `dbRead` command name localhost or a
  container this machine runs): then a case may write the database to set up state no screen
  can reach, names every row it wrote on its Data line, and restores what
  it changed as hygiene, never as a precondition. A failure that rests
  on such a hand-written value needs its `REACHABLE:` line
  (`run-brief.md`, mode `rerun`). With `read-only` (the default), no
  write below the UI, ever. At either value, a real person's identity
  data is never written, not even to put it back (`rules.md`, Never a
  real person's identity data).
- **External services.** `notes.md`'s External services list the
  outside services the stack reaches and whether a run may call each
  (a real third-party connection, a real inbox). A case whose result
  only a service a run may not call can show is ⬜ with that reason,
  after the code path that would call it was checked and every proof
  below the UI was tried (the outbox row, the queued job, the log line
  that shows the send).
- **Server logs**, when `notes.md` names a log file or a command for
  them: the lines from the case's start time, filtered with `grep` or
  `tail`, never a whole log. With none named, a stack the user started
  keeps its logs in their own terminal: the record says `no logs`.

## Migrations

When the branch adds a migration and the stack does not apply them on
its own, the session applies the branch's own new ones before the
cases, with `<cfg> migrate <base sha> --head <sha>` (`<sha>` is the sha under
test: step 0 item 3's, in a re-test `<head sha>`; `references/config.md`): only
with `app.migrate` in the config and writes allowed (`data.belowUiWrites`
`sandbox`, and `data.sharedDatabase` true when the database is not on
this machine; else exit 4's handling below, without running it),
only the files the branch adds, never undone, never a subagent's, and
never a question (`references/rules.md`, Running is the yes). Exit 0:
the final message's On your behalf line names them. Exit 1: the
`FAILED` migration is a finding of its own (the branch's file throws, so
a deploy would fail): a ❌ case of its own, with the loader's line and
the file's line that throws as its evidence; the cases that need its
schema are ⬜ with `migration <name> fails when applied`. Exit 2: the
environment or the config (the database, a lock, a timeout, a `pending`
list the loader cannot read), never the branch; try once more before
the first case, then the cases that need it are ⬜ with the loader's
line. A line with `after it said "FAILED ..."` is exit 1's finding when
those words are about one of the branch's migration files. When the line starts `UNKNOWN the checkout`, it is no outage but
`SKILL.md` step 4's `BRANCH CHANGED` row: do what that row says, and run
`migrate` again only once the branch is back. At step 0, the same branch
at a newer sha starts step 0 again from item 1 instead. A line
that starts `UNKNOWN what the database holds`, or a `note:` (exit 0 too)
that the database may hold another text than the branch's, is never
the branch's. With `data.dbRead`, compare the branch's file with the
database: the same, it counts as applied; delete its lines from the
`migrations.log` the line names and run `migrate` again. Otherwise its
cases are ⬜ with the line, and To do gives the line's own step. Any other exit (64, or a
signal's) is handled as exit 2. With exit 1 or 2, a line that ends `stop
it with: kill -TERM -<pid>` says part of an apply still runs: that is the
user's step, never a command of yours and no defect of the branch. Give
them the line at once, and run `migrate` again only when they say it
ended; until then exit 2's cases are ⬜ with it.
Exit 3 or 4 (no `app.migrate`, or writes not allowed): the cases that
need it are ⬜ with `migration <name> not applied`. With the base
uncertain (`SKILL.md` step 0 item 4), it does not run, since the base
may be older than migrations the branch merged in from its base: the
cases that need one are ⬜ with
`migration <name> not applied: base uncertain`. A migration that
drops or renames a column or a table, changes a type, adds NOT NULL,
or tightens a constraint breaks other branches on a shared database
until this one merges: name it on the On your behalf line. A seed is
never run.

### A database newer than the branch

The local database can carry migrations the branch does not have (the
base gained them after the branch last merged it, or another branch ran
against the same database). When one of them dropped a column or a table
the branch still reads, each read of it fails and the cases that touch
it cannot run. The run's session puts the missing pieces back and tests
the branch as it is: never a question, never a subagent's, and never a
merge, a switch or a reset (`references/rules.md`, The stack is the
user's).

**Check early.** When `notes.md` says how to list the migrations the
database has recorded and the config has `data.dbRead`, the run's
session lists them once at step 0, after the smoke, and compares them
with the branch's migration folder (`comm -23` of the two sorted name
lists). For each recorded migration the branch lacks, read what it
drops (`git log --all --oneline -1 -- '*<migration>*'` finds it); each
dropped column or table that the branch's own models still declare is
put back now, by steps 2 and 3 below, with no re-dispatch, so no chain
meets the error. With no such line in `notes.md`, nothing runs early,
and step 1 starts from the first error a chain returns.

1. **Confirm**: the error names a column or a table the branch's code
   reads, and a migration the database has recorded but the branch's
   migration folder lacks drops it (`notes.md` may say how to list the
   recorded ones; `git log --all --oneline -1 -- '*<migration>*'` finds
   where it came from). A stale build or a column the branch's own
   migration adds is not this case. When no migration drops it and none
   adds it, the branch reads a piece that exists nowhere: a finding, and
   the re-dispatch says so, so the cases judge the error as their result.
2. **Put each one back**, once, where writes are allowed (as for
   migrations, above) or a Known failures row of `notes.md` makes it the
   session's step (with a repo config, only after the yes to its writes,
   `SKILL.md` Pauses item 3), by the means `notes.md` gives: a column as nullable
   with `ADD COLUMN IF NOT EXISTS`, a table as the dropping migration's
   own undo defines it (or the branch's model, when it has no undo) with
   `CREATE TABLE IF NOT EXISTS`. Never undone. A renamed column, a
   changed type, or a removed value the branch needs stays as it is.
3. **Name it** on the final message's On your behalf line, then one
   re-dispatch of the cases it blocked.

Where writes are not allowed and no row makes it the session's, nothing
is put back: those cases are ⬜ with the error and the missing piece,
and the final message gives the put-back as the user's step.

## Data

Everything on the local stack is test data unless `notes.md`'s External
services name a real or shared system it reaches (a shared database, a
partner's system); `data.belowUiWrites: sandbox` counts as the user's
word that the database is disposable, except a real person's identity
data, which a run never writes (`rules.md`, Never a real person's
identity data). Where the notes name one, records
the run did not create and shared settings are changed only when a case
needs them, and the notes' limits hold. Create what a case needs (a
record, a setting, a second account's item) rather than reporting "no
data to test with"; for a case about files, generate realistic ones
with what the machine has (look first: `which pdfinfo pdftotext qpdf
pandoc`, and Python's standard library). Prefix the names of data you
create with your dispatch's data prefix (`LITE-C1-`) so a later step can
tell them apart, and leave the user's own data alone unless a case needs
it. A ⬜ that rests on caution about local data never stands. One that
rests on a limit the notes set stands when that limit keeps runs off
records they did not create or off a service a run may not call, and
so does the ⬜ of `rules.md`'s Never a real person's identity data
(`needs a write to a real person's <field>: ...`): it is the rule, not
caution.
Whether a run may write to the database directly never follows a
notes line: it follows `data.belowUiWrites` as the dispatch sends it
(resolved with `data.sharedDatabase`, Writes below the UI above), and a
direct write still leaves alone the records the notes keep runs off.
