<!-- Generated from shared/references/config.md by tools/sync.mjs. Edit the source, not this copy. -->
# The project config: `qa.config.mjs` and `notes.md`

Every skill in the Flawless plugin reads one config per project. It says how to reach the app on this machine, how to sign in as a test user, and which audience its reports are for. `/flawless:setup` writes it; the other skills only read it.

## Where it lives

Two files, side by side:

- `qa.config.mjs`: values and functions that scripts read exactly (the URL, the health checks, the sign-in).
- `notes.md`: prose a person or a model reads (known failures, app quirks, words to use and avoid, high-stakes folders, the main screens).

Two places, searched in this order; the first found wins (`QA_CONFIG`, below, overrides both):

1. **In the home folder**, `~/qa/<project>/qa.config.mjs` and `notes.md`: the personal config `/flawless:setup` writes, the usual place. The `match` key names the checkout the config belongs to.
2. **In the repo**, `<repo root>/.claude/qa/qa.config.mjs` and `notes.md`, read only when no home config matches this checkout, and only once the user has approved that exact file. `/flawless:setup` never writes one.

A config is code: loading it runs it. So the loader never imports a repo config the user has not approved. Until then it reads as no config (exit 3), with an `unapproved repo config: <file>` line on stderr. `approve` records the file's sha256 in `~/qa/.approved-repo-configs`, and any change to the file, a branch's included, needs a new approval. The approval covers that one file; a config that imports other files from the repo runs those too. Home configs are the user's own, written by `/flawless:setup`, and load without one. A `QA_CONFIG` file (Reading it, below) whose real path is in the repository, inside this checkout, in its superproject when it is a submodule, or in another worktree of the same repository, is a repo config too, since the repo can set `QA_CONFIG` (a committed `.claude/settings.json` `env` block, an `.envrc`): it needs the same approval, `approve` approves it, and `where` reports it as `source: repo`. One outside the repository loads without one, as `source: env`.

`~/qa/<project>/` is also where every record of that project goes, whichever place the config is in:

```
~/qa/<project>/
  qa.config.mjs, notes.md      (the personal config)
  ledger.tsv                   one line per defect ever filed (columns below)
  by-design.md                 findings the product owner ruled "by design"
  what-matters.md              optional: what matters at this project, read by every run (below)
  areas/                       optional: one note per part of the app, read when a change touches it
  onboarding/                  optional: the papers /flawless:onboarding keeps; no run reads them
  helpers/page/                the kept page helpers runs start from and add to, one file each
  helpers/page-dropped/        kept helpers a run dropped, moved aside, never deleted
  bug-tickets/                 the bug ticket drafts for bugs with no home (below): records.tsv,
                               tickets-to-log.md (the ticket file: every draft in one file),
                               and one folder per draft, named by its reference
  tickets/<TICKET>/
    reports/                   what a run, a round or a hand test concluded: report-<sha>.md,
                               lite-report-<sha>.md, lite-round-<sha>.md, bugs-<sha>.md, pass-<sha>.md
    bugfix-prompts/            the bugfix prompts: bugfix-prompt-<sha>-g<N>.md (one per cause group, dev)
                               or bugfix-prompt-<sha>.md (one file, qa), and the lite- sets
    repros/                    bug and pass clips, their scripts, the replay scripts, and
                               groups.json, replay, .replay/ (the cause groups and the replay command)
    runs/run-<sha>/            run records, case scripts, traces
    media/                     videos read from the ticket
    superseded/                bugfix prompts and scripts a newer set of bugfix prompts replaced,
                               and clip scripts a newer one replaced
```

Nothing a skill writes sits at the top of a ticket folder. A folder an older version of the plugin wrote holds its records, bugfix prompts and replay command there; the loader's `tidy` moves them into these folders.

`ledger.tsv` is tab-separated. Its header line names seven columns, and every skill that files a defect appends one line in them: `date`, `ticket`, `sha`, `defect` (the defect's number in the report), `severity` (Blocker, Serious, Minor), `source rung` (what grounds the defect: ticket, PR, `commit` (criteria or a plan in a commit message of the branch) or `doc` (in a spec or goal document it adds or changes), the two sharing one place in this order, code intent, `rule` (a rule of the what-matters page that stood; `what-matters.md` 6.9, in the skills that read the page), `standard` (a published standard for the control, named with its rule; `comment-formats.md` 4.5, in the skills that write comments; the field holds the bare word), inferred, dev note or pass line (a re-test's grounding for a new defect), or unknown when no record gives one), `outcome` (`filed` when filed; a re-test writes `fixed`, `fixed differently`, `not fixed`, `declined`, `deferred`, `unaddressed`, `untestable`, or `new` for a defect it files; lite-test adds ` (lite)` to each, as in `filed (lite)`; bug-report writes `filed (hand)` for a defect no run filed; a run that read a what-matters page writes `held back` for a Minor the page kept out of the bug comment, and that defect's `filed` line when the user puts it back).

`what-matters.md` and `areas/` exist only once `/flawless:onboarding` has written them and the user has approved them: the page says where a miss costs most at this project, what a small problem is here, and which behaviors look wrong and are meant, and each area note says the same for one part of the app. heavy-test, lite-test and test read them as `references/what-matters.md` says, in the skills that carry it, and find them with `scripts/what-matters.mjs match`, never through the loader. A project without them runs exactly as before. `/flawless:setup` neither writes nor needs them.

`bug-tickets/` holds the drafts of tickets for bugs that are not the branch's own: a bug already on the base branch that a run found, or one a person saw by hand. `/flawless:bug-ticket` writes them on request, and heavy-test and lite-test write one at the end of a run for each Blocker or Serious bug they found on the base. Each draft has a folder named by its reference (`2026-11-12-3`) with the text as it was handed over, and `records.tsv` keeps one line per event, so a pasted ticket can be read back and the tickets pasted unchanged can be counted (`references/bug-ticket.md`, in the skills that write drafts). `tickets-to-log.md`, the ticket file, holds every draft in one file that keeps growing, the ones nobody logged yet in full, so a later skill, or the user by hand, can log them one at a time; a run's final message names it in one line instead of printing its drafts. Only `scripts/bug-ticket.mjs` writes the records and the ticket file. A draft gets no line in `ledger.tsv`.

`helpers/page/` holds the browser helpers runs keep between them (`references/kept-helpers.md` in the skills that run browsers): heavy-test and lite-test check them on the ready page at the start, copy the ones that pass into the run's `lib/`, and at the end add the run's new generic ones and drop the ones that stopped working. `/flawless:setup` gives a new project its first helpers (its warm-up keeps the starter helpers that pass their check on this app), and runs fill it from there; a helper written by hand goes in the same format and passes `kept-helpers.mjs lint`. The folder is separate from the `browser.helpers` scripts, which no run changes.

`~/qa/.runtime/` holds a Playwright install when the repo has none (`/flawless:setup` installs it there).

## Reading it

Read the config only through the loader, `scripts/qa-config.mjs`, which every skill carries and calls with Node:

| Command | What it does | Exit codes |
|---|---|---|
| `node <skill>/scripts/qa-config.mjs where` | Prints the paths as JSON: `config`; `notes` (`null` without a `notes.md`); `home` (`~/qa/<project>` expanded); `project`; `pageHelpers` (`<home>/helpers/page`, the project's kept page helpers, Where it lives; `null` without a `project`); `repoRoot`; `source` (`home`; `repo` for the repo's config or a `QA_CONFIG` file in the repository; `env` for a `QA_CONFIG` file outside it); `playwright` (the Playwright package folder the loader uses), `playwrightVersion` and `cli` (the Playwright CLI command), all three `null` when no Playwright is found; `helpers` (absolute paths) | 0 found, 3 no config for this checkout, 4 more than one home config matches, 1 the repo's config or the `QA_CONFIG` file does not load, or `QA_HOME` is refused (below) |
| `... get [key.path]` | Prints the resolved config (or one key) as JSON; functions print as `"[function]"`. Resolved means the defaults applied, `app.baseURL` without a trailing slash, and `browser.helpers` and `browser.playwright` as absolute paths. A key path may index a list (`users.list.0.id`) | 0, 3, 4, 1 the repo's config or the `QA_CONFIG` file does not load, `QA_HOME` is refused, or the key does not exist |
| `... check` | Validates the config: required keys, types, the localhost rule, and `options.fixChain: 'local'` with `audience: 'qa'`, which a QA run cannot use (`audience.md`). Also prints `warn: ...` lines, which do not fail the check (an unknown key, a missing Playwright, a base branch that does not exist, an `app.migrate.pending` that compares `"$QA_BASE"` with `HEAD` and so lists committed migrations only) | 0 valid, 1 invalid (each problem on its own line), the repo's config or the `QA_CONFIG` file does not load, or `QA_HOME` is refused, 3, 4 |
| `... browsers [--json]` | Prints the browser cap for this machine as one number (see `browser`); `--json` adds the inputs. Works without a config (the defaults) | 0 |
| `... health` | Runs every health check; prints `ok <name>` or `FAIL <name>: <output>` per line | 0 all ok, 2 any failed, 5 no usable config |
| `... smoke [user]` | Starts a headless browser, signs in, opens the ready page, waits for the ready signal, runs the probe; prints one line saying what passed or what failed (an ok line ends with a note when the page ended on another path than the ready path, which lite-test's sign-in refuses). A hash router's route (after `#/` or `#!/`) is part of the path: `/#/dashboard` that ends on `/#/home` is another path, but `/` or `/#/` names no route, so any route of that page but a sign-in one is on it. With a `login`, the address is read once the network is quiet, so an app may show its sign-in route while it restores the session. The ready page's own answer, after redirects, must be below 400 whatever the page shows, and so must the answer of a page it moves on to by itself (`location.replace`) before it is ready, or while smoke looks whether the sign-in held; `ready.allowStatus` lists the 4xx statuses an app's working page answers (a 404 fallback); `check` refuses 401, 403 and every 5xx in it, since those are a sign-in that did not hold or the app failing. A failure names the status and the path, with `(after a redirect to <path>)` when it moved; the page's other requests that fail are only listed when it is not ready. With a `login`, a ready page that gives the user the sign-in page a signed-out visitor gets fails too (`the sign-in did not hold: ...`): it moved to an address that reads like a sign-in page, or shows a password field, and a visitor with no session ends at the same address with the same fields, buttons and links | 0 ok, 1 no browser could start (Playwright or its browser missing), 2 app not answering, or sign-in failed or not held (a ready page that answers 401, 403 or 5xx, or shows the sign-in page, too), or a user `users.list` does not hold (`users`), 3 page never ready (a ready page that answers another 4xx too), 4 probe failed, 5 no usable config |
| `... login [user] --state <file>` | Signs in as the user (default `users.default`) and saves the browser storage state (cookies and local storage, plus IndexedDB when `browser.saveIndexedDB` is true) to `<file>`, for the Playwright CLI and the clip runner. The file is readable by its owner only. It opens no page to see whether the session holds: `smoke` does, for its user, and the clip runner, at the end of a clip (`clip-runner.md`, The page a check judges, in the skills that have it). The run skills' own browsers take the ready page for it, so in an app that shows its sign-in form at the ready path itself, give `ready.waitFor` (each user's own too) something only a signed-in user sees | 0, 1 no browser could start, 2 app not answering or sign-in failed, or a user `users.list` does not hold (`users`), 5 no usable config |
| `... served <file> <text>` | Runs `app.servedMarker` for a file the branch changed and a string the branch added, and says whether the app serves that text right now | 0 served, 1 not served, 2 no marker for this file (the skill's own branch and sha check then stands alone), 5 no usable config |
| `... migrate <base sha> [--head <sha>] [--dry-run] [--settle <name>]...` | Applies the migrations the branch adds since `<base sha>` (the merge base: the working tree's migration files, committed or not, as `app.migrate` below defines them) that the database has not recorded, with the config's `app.migrate`: runs `pending`, and when it names any, takes the project's lock (a folder in `<home>`, so one apply at a time per project, waiting up to 60 s), runs `pending` again under it, then `apply` with that second list, and appends each outcome to `<home>/migrations.log`, with the commit it started on. `--head` is the commit the run recorded, and every run passes it: with another one checked out it prints `UNKNOWN the checkout is not the one the run tests: ...` and applies nothing. When the commit changes while it runs (a switch, a pull) it prints `UNKNOWN the checkout moved while migrate ran: ...`: before `apply` nothing is applied; during it, what `apply` said of the names it did not apply proves nothing. A name the second list gained is `UNKNOWN` too, nothing applied. A name the base holds and the branch does not add is left out, with one `note:` on stderr. Both commands run with `NO_COLOR=1` and `FORCE_COLOR=0`. Prints `none pending`, `APPLIED <name>` per migration, `FAILED <name>: <why>` for the one that threw, or `UNKNOWN <why>` when the commands could not tell or did not finish (both words for one name among them), or when `pending` printed a list it cannot read: a line that is not one name (whitespace or a control character in it, a leading `-` or a trailing `:`, as in a status table, a header, a separator or a colour code), a name printed twice, or more than 20,000 characters. A `FAILED` line is about the given name it holds before its reason, whatever stands around it, else about every given migration whose version or path it names. A result line about none decides nothing and comes back as a `note:`; when `apply` then failed without naming one, the `UNKNOWN` line quotes it (`after it said "FAILED ..." of no migration it was given`). An `APPLIED` for one is logged `applied, not asked for`. `--dry-run` prints `PENDING <name>` and applies nothing. Applies only when `data.belowUiWrites` is `sandbox`; otherwise prints `NOT APPLIED <name> (...)`. `--dry-run` and a read-only config never take the lock. A lock is taken over when it is over 30 minutes old, or sooner when its owner ran on this machine and neither that migrate nor its `apply` runs any more. A migrate stopped by a signal stops its `apply`'s process group, logs each name as `applied` or `failed` when `apply` had printed so, else `interrupted`, and releases the lock. What an `apply` that did not apply everything leaves running, after a `FAILED` too, is never stopped and keeps the lock: while its process group runs (30 minutes at most), or, for a process that left the group and still holds the output, for `timeoutMs` more. That call says so (a `note:` beside the `FAILED` line), and so does a migrate that waited for the lock, with the group and, for a helper that applies nothing (a tunnel, a proxy), its `kill -TERM -<pid>`. The time limit ends the call 3 s after its kill, whatever still runs | 0 none pending or all applied, 1 a migration failed (a finding: the branch's own file throws), 2 the environment or the config (the database, a lock wait, a timeout, a `pending` list it cannot read), or a checkout that is not the run's (`UNKNOWN the checkout ...`: run it again only with the run's branch back), or a migration file that changed under `apply`, or a failure beside a migration the database may hold another text of (below), or a name `--settle` finds no line or no file of; never the branch's, unless a line says `after it said "FAILED ..."` about one of its files, 3 no `app.migrate`, 4 pending but writes not allowed, 5 no usable config, 64 a usage error (not exactly one base sha, or an option it does not take), 128 plus the signal's number when stopped (129 SIGHUP, 130 SIGINT, 143 SIGTERM) |
| `... start --log <file> [--asked]` | With `app.restart` set, or with `--asked` (the user asked for this one start, as `/flawless:test`'s `stack` word does; no run passes it), starts the app when its health checks fail: runs the restart command (`app.restart.command`, else `app.start`) from the repo root in its own process group, which outlives the call, with its output appended to `<file>`, then runs the health checks every 5 s until every one passes or `app.restart.timeoutMs` (300000) is up. Prints `UP already: nothing started` when every check passes first; `PARTLY UP: <the failing checks> down while the rest runs; nothing started` when some pass, since a piece still up holds its port. Partly up, it starts nothing and stops nothing, but with a home or `env` config it applies the first `app.repairs` entry whose `checks` are exactly the failing checks: its `command` from the repo root (60 s at most), then its `waitFor` every 2 s until it exits 0 or `boundSeconds` is up (480 s at most), then the health checks again. It prints `REPAIRED after <n> s: <the pieces> back with app.repairs[<i>]: <command>; nothing started or stopped` when every check passes, else the `PARTLY UP` line with the reason in place of `nothing started` (the command failed, the wait ran out, or a check still fails), and never tries a second repair. With a repo config it runs nothing, and the `PARTLY UP` line says the repair waits for the user's yes; with `app.restart.starts`, the checks it names are the ones that must all fail, and `NOT STARTED: <the failing checks> ...` when a check the command needs fails too (`app.restart.needs`, else every other check), since the command would not bring that piece up; else `STARTED pid <pid>: <command> (log <file>)`, then `UP after <n> s; stop it with: kill -TERM -<pid>`, `NOT UP after <n> s (...)` with the process left running and the same stop line, or `EXITED <code> after <n> s: <the log's last line>`. A command that exits 0 (one that starts its pieces in the background) is waited on like any other. One that exits non-zero while a part of what it started still runs in its group gets the health checks once: `UP` when they pass, else the `EXITED` line goes on with `; what it started still runs in process group <pid> without passing its health checks (...); stop it with: kill -TERM -<pid>`. When nothing is left in the group (the command handed the app to a container or a daemon), the `UP` and `NOT UP` lines end with `no stop command is known: ...` in place of the stop line. One start at a time per project: a start takes a lock in `<home>` (`.start.lock`) without waiting, and releases it once it has printed its result, while the app it started keeps running. Before its `STARTED` line it writes the command's process group into the lock, with a deadline of `app.restart.timeoutMs` plus a minute, so a start stopped by a signal leaves the lock held while that group runs, up to the deadline: the next start waits for that app instead of launching a second copy. A repair holds the lock the same way through its command and, once the command has passed, its wait, to a deadline of 60 s, its `boundSeconds` and a minute, so a start stopped during either never has the repair run again at once; a repair command that fails frees the lock as it ends. A start waiting on such a lock prints `NOT UP: the repair a stopped start ran ended without bringing it back (...); nothing started` or `NOT UP after <n> s (...): the repair a stopped start ran holds the lock (<lock>) until <local time>; nothing started`. An app a start launched is also recorded in `<home>/.start.left` while its process group runs, and the next start reads it first. While that process group still runs and is the one recorded (its leader's start time, read by `ps` in the C locale and UTC, matches; a `ps` whose output does not parse gets one `note:` line on stderr, and then the group's id and the deadline decide; with the leader gone, a process the record names as left in the group still runs there; with neither known, only up to the deadline; never one from before the machine's last boot), it launches no second copy (one exception is below the table): it prints `UP already: nothing started; a start that ended before it saw the app up launched <command in backticks> at <local time> in process group <pid>, which still runs; stop it with: kill -TERM -<pid>` when every check passes (once, and only when that start did not see it up), or `NOT STARTED: a start launched <command in backticks> at <local time> in process group <pid>, which still runs without passing its health checks (...); stop it with: kill -TERM -<pid> (-KILL when it does not end); nothing started`, or, after a `PARTLY UP` line, a `note:` with that stop command. A start that finds another start's lock starts and runs nothing: it runs the health checks every 5 s, for `app.restart.timeoutMs` at most, and prints `UP after <n> s: started by another run; nothing started` (with `; the start that launched <command in backticks> at <local time> in process group <pid> was stopped before it saw it up, so stop it with: kill -TERM -<pid>` when that start was stopped by a signal, on this line or on `UP already: nothing started`, for the first start that sees it up: no other line names that app's stop command), `NOT STARTED: the start that launched <command in backticks> at <local time> in process group <pid> was stopped, and that app still runs without passing its health checks (...); stop it with: kill -TERM -<pid>; nothing started` when the wait or the lock's deadline ends with that app still running and down, `NOT STARTED: the other run's start ended and left <command in backticks> at <local time> in process group <pid>, which still runs without passing its health checks (...); stop it with: kill -TERM -<pid>; nothing started` when it ended with a part of its app running, `NOT UP: the other run's start ended without bringing it up (...); nothing started` once that start, whose lock it saw held, has released it with the app still down (a lock it finds stale or free first it tries to take again, and then starts as usual), or `NOT UP after <n> s (...): another run is starting it (<lock>); nothing started`; it writes no log | 0 up, already, after the start, after the repair, or after another run's start, 2 not up after the start, or after another run's start, 3 `app.restart` is off and no `--asked`, 4 partly up with no repair to apply or one that did not bring it back, or a piece the command does not start is down, or an app an earlier start launched still runs without passing its checks, 5 no usable config, 64 no `--log` |
| `... approve` | Approves this checkout's repo config as it is now, without loading it: the `QA_CONFIG` file when it is in the repository, else `.claude/qa/qa.config.mjs`. Run it only on the user's yes, after they have read the file (Where it lives) | 0 approved, 3 no repo config here, or `QA_CONFIG` names a file outside the repository (which needs none) or one that does not exist, 1 `QA_HOME` is refused (nothing written) |
| `... --selftest` | Runs the approval, `QA_CONFIG`, `QA_HOME`, `start` (its repairs included), `migrate`, `tidy` and bug ticket format cases against throwaway configs in a temp checkout and QA home; prints `ok <case>` or `FAIL <case>: ...` per line, then `SELFTEST: ok` or `SELFTEST: FAILED`. For maintainers; a skill never runs it | 0 ok, 1 a case failed |
| `... tidy [<ticket folder> ...] [--dry-run]` | Moves what an older version of the plugin left at a ticket folder's top into `reports/`, `bugfix-prompts/` and `repros/` (Where it lives), and rewrites this machine's paths to the moved files inside the ticket's `.md` files, so an old bugfix prompt's launch line or a record's bugfix prompt line still names a file that exists. It acts only on a ticket folder that is `<QA_HOME>/<project>/tickets/<TICKET>`, by its real path or, when the project or `tickets` folder links elsewhere (a synced folder), by its plain path; that is not a link itself; and whose real path is not in this checkout's repository, nor in any other git work tree but one that is, holds or sits inside the QA home. Any other folder, a checkout's or a relative path that resolves outside the QA home included, is refused before anything is written. It works out every move first, and refuses the whole folder, moving nothing, when a file it would move, or a place it would write, is a link or leads out of the ticket folder. It never overwrites and never deletes: a file whose new place is taken stays where it is and is named. From an old `briefs/` folder it moves only the bugfix prompts an older version wrote there (`brief-*.md`, `briefs-*.md` and their `lite-` forms); any other file stays and is named. An old replay command (`replay` and `.replay/` at the top) is retired into `superseded/<YYYYMMDD-HHMMSS>/`, and the links to it rewritten, only once `repros/` holds a complete one (`replay.mjs`'s kit check: every file there and readable, the command executable, each matching the sha256 its `installed.json` recorded, and the copy loads). A complete one in `repros/` is kept as it is, with a `left: repros/ already holds a replay command (installed <date>, <version>), kept` line. Otherwise (none, an incomplete one, or one that records no sha256 of one of its files, as every copy before this check does) the command is installed again in `repros/` first, only by a loader copy that sits beside `replay.mjs`, `clip-runner.mjs` and `local-guard.cjs` (heavy-test, lite-test, bugfix-prompt, bug-video); its defect scripts and `groups.json` are kept. When that install fails, nothing of the old command moves: `replay`, `.replay/` and `groups.json` stay at the top and the links keep naming them, with a `left at the top: ...` line. Any other loader copy leaves them at the top for one of those; beside an incomplete one in `repros/` it says so (`repros/ holds an incomplete replay command: <why>`). The kit check runs the copy's own code from the ticket folder: `clip-runner.mjs --help` (it must print its `usage:` line), `replay.mjs --help` (its usage, exit 64), and a `require()` of its `local-guard.cjs`, which must export the guard (they write nothing; a minute's cap each). Files of the user's in the old `repros/.replay/` are never deleted: the old copy moves with them to `superseded/<stamp>/repros/.replay/` (or `repros/replay-kit-<stamp>/` when `superseded/` cannot take it), named on a `KEPT:` line, which tidy passes on. Prints one line per move and a last line per folder, `TIDY: <folder>: <n> moved` or `TIDY: <folder>: already tidy`. Any other file at the top stays there and is named. With no folder, every ticket folder of this checkout's project. `--dry-run` writes nothing and prints the same lines, each verb as `would <verb>` (`would move`, `would install`, `would rename`, `would rewrite`) and the last line as `<n> to move` | 0, also for a folder that does not exist yet; 1 a move failed, the replay command was not installed again, a copy that cannot install found an incomplete one in `repros/` beside an old one, or the folder was refused for a link (`refused: ...`), or, with no folder given, the repo's config or the `QA_CONFIG` file does not load; also 1, folder given or not, when `QA_HOME` is refused; 3 no folder given and no config for this checkout; 4 no folder given and more than one home config matches; 64 a usage error, or a folder that is not `<QA_HOME>/<project>/tickets/<TICKET>`, that is a link, or whose real path is in a checkout (a git work tree outside the QA home that does not hold it) |

A migration whose file is written again while `apply` runs (a switch there and back, an edit) is `UNKNOWN`, exit 2, whatever `apply` said of it, and the line gives the step; so is one whose file holds another text when `apply` ends than the one it was applied from (an edit after its `APPLIED` line, judged while the commit `migrate` started on is still checked out). `migrations.log` keeps a digest of the text each one was applied from and the files it names (`sha256:` and `files:` at the end of its line; line endings and blanks at line ends do not count), and logs one `migrate` was stopped on, or `apply` said nothing of, as a doubt (`interrupted, its file changed`, `not applied, its file changed`) when its file was written by then. Every later `migrate` that finds such a migration's file in the checkout, whatever the base is by then, gives a `note:` that the database may hold another text than the branch's, for a doubt or for a file that no longer holds the recorded text (an applied migration amended since), and a failure beside it is `UNKNOWN whether <name> fails by itself`, exit 2, never the branch's, on every branch: until the file holds that text again, the migration is applied again, or a person who compared the database with the file settles it with the command the note gives (`--settle <name>`, which records the file's text as the one the database holds, prints `SETTLED <name>`, and keeps watching it). Nothing is undone. So a build that writes the migration files belongs in `pending`, and a tool that rewrites them as it applies needs that off. A name that fits no file is not watched. With none pending while another `migrate` of the project applies on this machine, it waits for that one to end, up to 60 s and without the lock, and then reads what it logged; past that it prints `UNKNOWN another migrate of this project still applies ...`, exit 2.

An app a start saw up and that now fails every check gets a minute (`app.restart.timeoutMs` at most) to come back: `UP already: nothing started (it came back after <n> s)`. A piece the command needs (`app.restart.needs`, else every check outside `starts`) that is down as that minute ends gets its `NOT STARTED: <piece> down ...` line, and nothing is launched. Still down: `NOT STARTED` with its stop command, or a `note:` with that command and a new launch when nothing listened at `app.baseURL`'s address at any look of that minute, something did while it was up, and every process still in its process group was there when it was up and sits above one that has ended since (a watcher above its crashed server, and the shell or npm above it). Anything else there (a worker, a frontend server or a second service beside them, a process with nothing ended below it, one newer than the record), or a group `ps` cannot read, keeps it at `NOT STARTED`, since it would run twice beside a second copy. Which process listened is not known, so a server whose port closed while it runs reads as a watcher once a process it had started (a helper) has ended.

"No usable config" means none for this checkout, more than one, one that `check` rejects, or a refused `QA_HOME`. A wrong command line exits 64, and so does an option the command does not take (`--dryrun` for `--dry-run`): it is never ignored. A word that starts with one `-` (`-n`) is an option too, except for `smoke`, `login` and `get`, whose user id or key path may start with one. A bare `--` ends the options. More arguments than a command takes (any, for `where`, `check`, `browsers`, `health`, `start` and `approve`) exit 64 too.

A home config that does not load is skipped with a `skipped a home config that does not load: <file>: <error>` line on stderr, so a checkout whose only config is broken gets 3 from `where`, `get` and `check`, and 5 from `health`, `smoke`, `login` and `served`. Of the load failures, only the repo's config or the `QA_CONFIG` file gives 1 (`get` and `check` also give 1 for their own reasons in the table, and a refused `QA_HOME` gives 1 too).

The loader finds the repo root with `git rev-parse --show-toplevel` from the current folder, so run it from inside the checkout under test. Health checks and served markers run from the repo root, with `QA_BASE_URL` and `QA_REPO_ROOT` set. The loader needs Node 20 or newer for `smoke` and `login` (Playwright 1.63 needs it), Node 18 for the other commands, and nothing else; it imports Playwright from the install `where` names. Two environment variables exist for tests and unusual layouts: `QA_CONFIG=<file>` uses that config file, ahead of any home or repo config (one in the repository loads only once approved, as Where it lives says), and `QA_HOME=<folder>` replaces `~/qa`, so the home is always `<QA_HOME>/<project>` and the Playwright install is looked for in `<QA_HOME>/.runtime`, which a new `QA_HOME` lacks until it gets a link to `~/qa/.runtime`. A `QA_HOME` set to a folder in the repository (by the same test as for `QA_CONFIG`, whether the folder exists yet or not) is refused, since the repo can set it too and its configs and `.approved-repo-configs` would be the repo's own files: every command that reads configs, approvals or records stops with a `QA_HOME is <folder>, inside this checkout's repository` line (exit 1, or 5 where the table says no usable config; `browsers` takes its defaults), reading and writing nothing there; no Playwright is taken from its `.runtime` (the loader's, the clip runner's or the replay self-test's lookup), and `replay.mjs install` refuses it. The user unsets `QA_HOME` or points it outside the repository. With `QA_HOME` set outside the repository, a folder of it that is inside (`QA_HOME=..` holds the checkout itself) is skipped with a `skipped a home folder inside this checkout's repository: <folder>` line on stderr, so the repo's own files never read as a personal config.

## Ticket id

How every skill turns a branch into `<TICKET>`, the folder name under `<home>/tickets/`. A run settles it at its start. A skill that reads a run's output (a report, a bugfix prompt, a clip) takes a ticket the user names first, then this session's run, then the folder of this branch's newest run record (the newest `report-*.md`, `lite-report-*.md` or `lite-round-*.md` in a `reports/` folder under `<home>/tickets/` whose `**Run on:**` or `**Re-test of**` line names the branch; the ticket folder is the one above that `reports/`), and uses this rule only when none of those gives one.

A skill that writes into the ticket folder (heavy-test, lite-test, bugfix-prompt, bug-report, pass-report, bug-video, pass-video) runs the loader's `tidy` on it once the folder is settled, before it reads or writes there, so a folder an older version wrote is in the layout of Where it lives. Pass the folder as an absolute path under `where`'s `home`. Exit 64 means the path is not a ticket folder of the QA home (a relative path, a checkout's folder, a link, or a folder that leads into the repository): nothing was written, so settle the folder again and never write at that path. test, which only reads, never runs it.

Candidates, in this order, each a token that matches `tracker.ticketPattern` (any case), written the way the tracker writes it: letters upper case (`PROJ-123`), a GitHub or GitLab issue number without its `#`.

1. An id the argument or the user's words name.
2. A closing reference: for a `github` or `gitlab` tracker, the issues the PR says it closes (`gh pr view <n> --json closingIssuesReferences`; `glab api --paginate "projects/:id/merge_requests/<n>/closes_issues"`); for any tracker, an id after `Closes`, `Fixes`, or `Resolves` (any case) in the PR description.
3. The branch name's tokens, left to right. For a `github` or `gitlab` tracker, whose ids are bare numbers, only a number that starts the branch name (`123-fix-cart`, `123_cart`, `123/cart`) or one written `#123` counts, so a version digit (`v2-login`) is never an issue.
4. The branch's own commit subjects (`git log --no-merges <remote>/<base>..<head> --format=%s`), newest first.
5. Ids in the PR title, then the rest of its description.

Lookalikes that are not tickets (`sha-256`, `utf-8`, a version number) are ignored.

- **The tracker readable:** check the candidates in that order. A not-found moves to the next; among those found, the first whose links, attachments, or text carry this PR's URL or branch wins, else the first found. An issue returned under another id was moved or renamed: use the returned id.
- **Parent and child**, only when `tracker.parentChild` is true: once the lookup has returned, list the found ticket's children with the id it returned (a moved ticket's old id finds none). The child whose links carry the PR's URL, or else the one child whose title matches the PR title or the branch's words, is `<TICKET>`, and the found ticket is its parent, written `<TICKET> (child of <parent>)`. With `parentChild` false, never look for children.
- **The tracker not readable:** nothing can check a candidate, so a deliberate one wins over a branch token: the first from the argument, a closing reference, a commit subject, or the PR; else a branch token whose prefix (the letters before its number) is already known (a folder under `<home>/tickets/`, or a ticket in `<home>/ledger.tsv`). A branch token with an unknown prefix (`login-500` is a word and a number) is used only when nothing else matches, and the skill says the id is unchecked.
- **No candidate**: the branch name with every character other than a letter, a digit, `.`, `_` or `-` turned into `-` names the folder, and the skill says no ticket was found.

The skill names the rule that picked the id ("branch name", "PR description: Closes", "child of PROJ-120 by PR link"). How to read a ticket, its links, and its children is each skill's tracker reference.

## `qa.config.mjs`

An ES module whose default export is a plain object. Comments are welcome. Example for a small web app:

```js
// How the Flawless plugin tests this project on this machine. Local only.
export default {
  project: 'shop',                       // required: a lowercase slug, the folder under ~/qa/
  match: {                               // home-folder configs only: which checkout this is (either may match)
    remote: 'github.com/acme/shop',      //   the end of `git remote get-url <git.remote>`, whole path parts ('acme/shop' works too)
    path: '~/code/shop',                 //   or the repo root (or a folder that contains it)
  },
  audience: 'dev',                       // 'dev' or 'qa': the default reader when the command has no flag
  options: {},                           // optional overrides of the audience preset (references/audience.md)

  app: {
    baseURL: 'http://localhost:3000',    // required: localhost, 127.0.0.1, [::1] or *.localhost only
    start: 'npm run dev',                // required: what the user runs to start the stack
    restart: true,                       // optional: a heavy-test or lite-test run may start the app itself, with the
                                         //   loader's `start`, when its health checks fail; false (the default) leaves
                                         //   it to the user. { command, timeoutMs, starts } starts it with another
                                         //   command (one that needs no terminal window), waits longer than 300000 ms,
                                         //   or names the health checks the command brings up when it does not start
                                         //   every piece (starts: ['web', 'api'], with a database that stays up in a
                                         //   container): the start then runs when those all fail and the rest pass.
                                         //   needs: ['db'] narrows "the rest" to the checks it names, for a check
                                         //   that is neither (built files, fresh or stale while the app is down).
                                         //   The command keeps what it starts in its own process group: what leaves
                                         //   it (setsid, a daemon, a container) the loader cannot see or stop
    healthChecks: [                      // shell commands, each exits 0 when its piece is up; optional timeoutMs (20000)
      { name: 'web', command: "curl -s -o /dev/null -w '%{http_code}' http://localhost:3000 | grep -q '^[23]'" },
      { name: 'api', command: 'curl -sf http://localhost:3000/api/health' },
    ],
    ready: {                             // what a loaded page looks like right after sign-in
      path: '/',                         //   the page the smoke check opens (with a hash router its route too: '/#/dashboard')
      waitFor: 'main',                   //   a Playwright selector (CSS, or text=...) present once the app has mounted,
                                         //   best one only a signed-in user sees
      goneText: 'Loading',               //   optional: text that must disappear
      timeoutMs: 120000,
      allowStatus: [],                   //   optional: 4xx statuses the working page answers, e.g. [404] for an app served
    },                                   //   from a 404 fallback; never 401, 403 or 5xx; any other 400 or more fails it.
                                         //   smoke and the clip runner both honour it (the runner on every page a clip judges)
    async probe({ request, baseURL }) {  // optional: one signed-in call that proves the session works;
      const r = await request.get(`${baseURL}/api/me`);   //   gets { request, page, context, baseURL, user, repoRoot }
      return r.ok() || `api/me answered ${r.status()}`;   //   true passes; false or a reason string fails
    },
    servesWorkingTree: true,             // the dev server reloads the checkout, so a branch switch changes what is served
    servedMarker: null,                  // optional: ({ file, text, baseURL, repoRoot }) => shell command that exits 0 when the served app contains text from file
    repairs: [],                         // optional in-place repairs the user agreed to at setup:
                                         //   { symptom, command, waitFor, boundSeconds, checks }; skills never invent others.
                                         //   command and waitFor are shell commands run from the repo root;
                                         //   a repair that is only a bounded wait has command 'true'.
                                         //   checks (optional): the app.healthChecks names of the failing checks
                                         //   it brings back, checks: ['api'] for a repair that restarts only the
                                         //   api; the loader's start applies it when exactly
                                         //   those fail while the rest pass, and a run matches it without its symptom
    migrate: null,                       // optional, for a stack that does not migrate itself on start:
                                         //   { pending, apply, timeoutMs } shell commands run from the repo root
                                         //   with QA_BASE (the merge base sha) set. pending prints, one per line
                                         //   and each once, the migrations the branch adds that the database has
                                         //   not recorded, by file name (or folder name, where each migration is
                                         //   a folder; by its path from the repo root, where two migrations
                                         //   folders of a monorepo can hold one file name, so they never read as
                                         //   one name printed twice), never a bare version, so two files that
                                         //   share a version reach apply and fail there, the branch's to fix
                                         //   (apply takes the same names); and nothing else on
                                         //   stdout: a name holds no whitespace or control character, starts with
                                         //   no - and ends with no :, and a line that breaks this (a table, a
                                         //   header, a colour code) or a name printed twice makes migrate exit 2.
                                         //   The migrations a branch adds are the ones a run serves: the migration
                                         //   files the working tree holds and the merge base lacks, committed,
                                         //   staged, unstaged or untracked (never ignored ones), listed by
                                         //     git -c core.quotePath=false diff --no-renames --name-only --diff-filter=A "$QA_BASE" -- '<the migration files>'
                                         //     git -c core.quotePath=false ls-files --others --exclude-standard -- '<the migration files>' | while IFS= read -r f; do git cat-file -e "$QA_BASE:$f" 2>/dev/null || echo "$f"; done
                                         //   (the second leaves out a file the base has and the index lost;
                                         //   quotePath=false prints a name with accents as the database holds it)
                                         //   where <the migration files> is one quoted pathspec per migrations
                                         //   folder (a monorepo lists each), the folder with the files' own name
                                         //   pattern from the version's first character to the extension, in
                                         //   glob form so * stays in one folder: ':(glob)db/migrate/[0-9]*.rb',
                                         //   ':(glob)migrations/V[0-9]*.sql',
                                         //   ':(glob)prisma/migrations/[0-9]*/migration.sql', and where up and
                                         //   down files lie side by side (golang-migrate, sqlx) only the up ones,
                                         //   ':(glob)db/migrations/[0-9]*.up.sql'; with names that
                                         //   have no fixed start, [!.]* in front, and a file the folder keeps that
                                         //   is no migration excluded by name (':(glob)alembic/versions/[!.]*.py'
                                         //   ':(exclude)alembic/versions/__init__.py'). So an editor's swap,
                                         //   backup or lock file (.x.swp, x~, x.orig, .#x) is never one.
                                         //   --no-renames: a migration renamed or renumbered counts as added; one
                                         //   the working tree deleted is not one.
                                         //   Setup writes that scope as a comment above pending.
                                         //   apply applies exactly the names given as its arguments, in order,
                                         //   printing APPLIED <name> each, or FAILED <name>: <why> and stopping,
                                         //   on stdout or stderr, the names as given; any other line is ignored,
                                         //   and both words for one name is UNKNOWN (exit 2).
                                         //   A name the database has already recorded prints APPLIED <name>.
                                         //   It ends when its work has, and keeps what it starts in its own process
                                         //   group: a process that leaves it cannot be stopped. What a failed
                                         //   apply leaves running there keeps the next migrate waiting.
                                         //   Never a command that applies everything pending (it would apply the
                                         //   base branch's held-back migrations too). Used only while
                                         //   data.belowUiWrites is 'sandbox'; runs apply, never undo.
                                         //   timeoutMs bounds apply (default and most 300000)
  },

  users: {
    default: 'owner@example.test',       // the user a case signs in as unless the case names another
    list: [                              // seeded test users on the local stack, never real accounts. A list
                                         //   that names any, with default, is every user a QA run may sign in
                                         //   as: smoke, login and a clip script refuse another id
      { id: 'owner@example.test', role: 'owner', note: 'admin of org A' },
      { id: 'viewer@example.test', role: 'viewer', note: 'read-only member of org A' },
      { id: 'other@example.test', role: 'owner', note: 'org B, for cross-org checks' },
    ],                                   // an entry may add ready: { path, waitFor, ... } (that user's signed-in
  },                                     //   page; its keys replace app.ready's) and any other keys

  // Signs in as a seeded test user on the local stack. Receives a Playwright BrowserContext and Page
  // (and repoRoot). Returns a short description of who is signed in, or throws. Must only call the local app.
  async login({ context, page, user, baseURL }) {
    await page.goto(`${baseURL}/login`);
    await page.getByLabel('Email').fill(user);
    await page.getByLabel('Password').fill('test-password');   // a seed value from the repo, never a real password
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(`${baseURL}/`);
    return user;
  },

  browser: {
    playwright: null,                    // optional path to a Playwright package; default: the repo's, else ~/qa/.runtime
    cli: null,                           // optional Playwright CLI command; default: the same install's `playwright cli`
    memoryPerBrowserGB: 2,               // browser cap = floor((machine GB - reservedGB) / memoryPerBrowserGB),
    reservedGB: 8,                       //   then raised to min and lowered to max
    min: 2,
    max: 6,
    helpers: [],                         // optional browser scripts (paths relative to this file) run in every page
                                         //   before the page's own scripts (Playwright init scripts)
    contextOptions: {},                  // optional Playwright browser-context options, JSON values only
                                         //   (a userAgent, a viewport, a locale) for every browser the skills open
    saveIndexedDB: false,                // true when the sign-in keeps its session in IndexedDB (Firebase Auth's
                                         //   default): login then saves IndexedDB in the storage state too
  },

  git: { remote: 'origin', base: 'main' },                 // base: the branch to compare against when there is no PR
  tracker: {
    kind: 'github',                      // 'github' | 'gitlab' | 'jira' | 'linear' | 'none'
    ticketPattern: '#?\\d+',             // how a ticket id looks in branch names and PR titles (a regex source)
    parentChild: false,                  // true when criteria often sit on a child ticket of the one in the branch
    qaUser: null,                        // the tracker name or account of whoever posts QA comments (audience qa);
                                         //   null: the account the tracker's tools are signed in as
    bugTicket: null,                     // optional: how this team writes a bug ticket (below); /flawless:bug-ticket
                                         //   proposes it from the team's recent tickets and writes it on your yes
  },
  codeHost: { kind: 'github' },          // 'github' | 'gitlab' | 'bitbucket' | 'none'
  data: {
    belowUiWrites: 'read-only',          // 'read-only', or 'sandbox' when checks may write to the local database
    dbRead: null,                        // optional: a shell command prefix that runs one SQL query locally on a
                                         //   connection that cannot write (a read-only database role, or a session
                                         //   setting, such as PostgreSQL's read-only default in
                                         //   `PGOPTIONS='-c default_transaction_read_only=on' psql "$DATABASE_URL" -c`),
                                         //   so a query written by mistake fails instead of writing
                                         //   (run from the repo root, the SQL appended as one quoted argument)
    sharedDatabase: false,               // true when the sandbox database is not on this machine (a shared dev
                                         //   database) and the user allows writes to it; with false, `sandbox`
                                         //   writes go only to a database this machine runs. Database writes
                                         //   follow this key, not notes.md's External services
  },
};
```

Required: `project`, `app.baseURL`, `app.start`, and `login` (a function, or `null` when the app has no sign-in). A home-folder config also needs `match`. Everything else is optional; the defaults are the values shown above, except these:

| Key | Default |
|---|---|
| `app.healthChecks` | `[]`: `health` then runs one check of its own, named `app`, that passes when `app.baseURL` answers 2xx or 3xx |
| `app.ready` | `{ path: '/', waitFor: null, goneText: null, timeoutMs: 120000 }`: with no `waitFor` or `goneText`, ready means the page's HTML has loaded |
| `app.probe` | `null`: no probe |
| `app.restart` | `false`: runs never start the app; one that finds it down pauses until the user starts it. `/flawless:test stack` still starts it, with `app.start`, since the typed word asks for that one start |
| `app.restart.starts` | every health check: the start, a run's or `/flawless:test stack`'s, runs only when all of them fail |
| `app.restart.needs` | every health check not in `app.restart.starts`: the start runs only when all of them pass. A check in neither list decides nothing and only has to pass once the app is up |
| `app.migrate` | `null`: runs apply no migration; a migration the branch adds that the stack has not applied leaves the items that need it ⬜ (the stack's own start applies migrations in many projects) |
| `users` | `{ default: null, list: [] }` |
| `tracker.kind` | `'none'` |
| `tracker.ticketPattern` | `'#?\\d+'` for `github` and `gitlab`, `'[A-Z][A-Z0-9]+-\\d+'` otherwise |
| `codeHost.kind` | from the host of `git remote get-url <git.remote>`: `github`, `gitlab`, `bitbucket`, else `none` |

**The team's bug ticket format.** `tracker.bugTicket` is `null` until `/flawless:bug-ticket` has read a handful of the team's recent bug tickets, proposed their format, and written it here on the user's yes. `/flawless:setup` asks nothing about it, and no run proposes or writes it. Every key is optional, and a draft takes the default for whatever is left out (`references/bug-ticket.md` 6, in the skills that write drafts):

```js
    bugTicket: {
      learned: '2026-11-12',             // the day the format was read from the tracker
      fields: { Type: 'Bug', Labels: 'bug, web' },   // the tracker fields every bug ticket gets, in this order
      priority: { field: 'Priority', Blocker: 'Urgent', Serious: 'High', Minor: 'Low' },
                                         // the tracker's word for each severity; null when the team sets no priority
      title: '[Bug] {title}',            // how a title is written, with {title} where the sentence goes
      headings: { steps: 'How to reproduce', where: 'Environment' },
                                         // other names for parts of the description: what, steps, expected, actual,
                                         //   severity, why, where, developer, prompt. The order of the parts never changes
    },
```

`check` fails on a `learned` that is not a date, a `priority` without all three severities, a `title` without `{title}`, and a heading used twice.

Keep the module free of side effects when it loads (read files inside `login`, not at the top): the loader imports every home-folder config to read its `match`.

**When the dev data holds real people.** When the dev database holds real people's phones and emails, an app that sends texts or mail would reach them from a test. Then `login` (which gets `repoRoot`) swaps the signed-in user's phone and email for made-up ones before it signs in (a 555-01xx number and an address at `example.test`, unique per user, the same on every run so the app's "already taken" checks see no clash), never puts the real ones back, and fails the sign-in when it cannot. It needs `data.belowUiWrites: 'sandbox'`, and a database on this machine or `data.sharedDatabase: true` (else the sign-in fails); without `sandbox` there is no swap, and every item whose action would make the app text, mail, or call a user is ⬜ (`references/rules.md`, Never a real person's contact). Say so in `notes.md` under External services, so every run and subagent knows the stored contacts are not to be reached. On such data a run also never writes a real person's identity data, whatever `data` allows (`references/rules.md`, Never a real person's identity data, in the skills that carry it).

**How the loader uses the browser keys.** `smoke` and `login` open headless Chromium with `browser.contextOptions` and `baseURL`, add every `browser.helpers` script with `context.addInitScript`, then call `login`. Every browser a script launches (these two, the clip runner's, heavy-test's `browser.mjs`) has Chromium's sandbox on, which Playwright otherwise leaves off; on Linux it stays off, as the Playwright CLI leaves it for the run browsers. The sign-in has 90 s and the probe 60 s before `smoke` fails. A skill that opens browsers through the Playwright CLI gives them the same two things in the CLI's config file: `{ "browser": { "contextOptions": <browser.contextOptions>, "initScript": [<the helpers paths from where>] } }`. After sign-in, `smoke` opens `app.ready.path` (or the user's own `ready`), waits until `waitFor` is attached to the page and `goneText` is gone, all within `timeoutMs`, then runs the probe. `login` saves the cookies and local storage, and IndexedDB only with `browser.saveIndexedDB: true`: set it for a sign-in that keeps its session there (Firebase Auth by default), and leave it off otherwise, since Playwright saves a value that is not plain data (a CryptoKey) as an empty object, which would replace the app's own key in every browser that loads the state.

### The localhost rule

`app.baseURL` must point at this machine: `localhost`, `127.0.0.1`, `[::1]`, or a name ending in `.localhost`. The loader refuses anything else, and no option can lift it. `login` and `probe` must only call `baseURL`, apart from the contact swap's write to the app's database, within the limits When the dev data holds real people sets. In the loader's browsers, a page that heads off this machine, directly, through a redirect or in a new tab, is stopped before its request is sent (the guard in `local-guard.cjs`, which the Playwright CLI's run browsers load too; Chromium may still open a connection to that host, with no request on it), and a `request` call to another host is refused, and so is a `request` call that a redirect would send to another host: the guard follows redirects itself and checks each one before it is sent. The page's own background requests to other hosts (an upload, a hosted API, analytics, a prefetch or prerender it asks for) and its frames are not stopped: the rule keeps the run's own navigation and requests on this machine, and is not a sandbox for what the app or its server sends. A refusal fails the sign-in (exit 2 in `login` and `smoke`), the page load (exit 2), or the probe (exit 4). Users are seeded test users from the repo (seed files, fixtures, example env files), never a real person's account, and a password in the config is only a seed value.

## `notes.md`

Plain markdown with these headings. Any may be empty.

```markdown
## Known failures
| Symptom | What fixes it | Whose step |
|---|---|---|
| The page shows a blank screen after a dependency change | Restart the dev server | user |

## App quirks
- Things a test run must know to drive the app: overlays that catch clicks, a canvas, virtualized lists.

## Words
- Use: the product's own words for its objects (shown to users).
- Avoid in reports: code words a reader would not know (table names, class names).

## Stakes
- `src/billing/`: money moves here; a wrong verdict costs the most.

## Screens
Mapped by setup's warm-up on 2026-11-07 at 1a2b3c4, signed in as one test user of each role (owner, viewer), opening each route read only. Routes, and only the labels two test users see alike.
- `/projects` Projects: owner, viewer. Start page after sign-in for owner, viewer. Nav: "Projects" in nav "Main". Ready: heading "Projects", a table.
- `/settings/billing` Billing: owner (viewer gets 403). Nav: "Billing" in the side bar on `/settings`. Ready: heading "Billing", a form.

## External services
- One line per outside service the local stack reaches or needs (a payment provider, real email or SMS, a shared dev database, a partner's API, a file service): its name, what it is for, and whether a run may call it: `may call` for a sandbox or test account, `do not call` for anything real or anything the local stack cannot do. A line without either word is read as its words say. A case that needs a service a run may not call is stood in for (the app's own request to it routed in the browser, saying what that did not prove) or untestable, never failed; a service not listed is not called directly, and no run stops to ask about one. A line may say the stored contacts belong to real people (the sign-in then swaps them, above), may name the user's own phone or address a run may send to, and may mark any endpoint or flow it names `do not call`. On such data a line may also name fields that are identity data beyond those a run already keeps off, and made-up test persons whose rows a run may write. A line may name the app's own shared database, so runs leave other people's records alone; whether a run may write to it directly follows `data.belowUiWrites` and `data.sharedDatabase`, and a limit the line sets on other people's records still holds.
```

Screens is the map of the app's main screens, one line each: its route, the roles that reach it (and what another role gets instead), the nav link that leads to it, and what the page shows once it is ready. `/flawless:setup` writes it in its warm-up, by opening each route as one test user of each role (and a second user of the default role, when the config lists one), read only, and a person may add or fix lines. It holds routes and labels only, never a record's title, a person's name, a count, or an id (other than one a person put in the config's ready path or a `--route`): the warm-up maps a screen only when it is the configured ready path (the route the config gives, not the page the app redirected it to) or a `--route`, or when its route passes the route and data checks (no id, no email, no long number) and the repo gives it, or two different users' navs link to it and the repo's own source holds its path (in full, or each part of it in the app's routes, a ready path or a `--route`). A nav hint names only a page the map keeps. When the map is written again, an old line in the warm-up's own form is checked again: it goes when it holds test data, or when its route is a page the ready page was sent on to (this run's landing, or a start page shaped like an id that an older version wrote) or a page a nav gave whose path the source does not hold, and a nav hint or a "sent to" that names a page the map leaves out is made neutral; the warm-up's last line counts both. A warm-up that reached no page leaves the notes as they are, and a role whose every user's visit failed stays among the roles of a line it was on; the rest of that line is written again. The warm-up then writes a heading, a title, a link's label or a nav's name only when two different users saw the same one and the repo's own source holds it as whole words (not its seeds, fixtures, mocks, tests, snapshots or READMEs); else it writes what the screen holds (a link in the nav, a form, a table). The map is never written into the repository under test, nor through a linked `notes.md` whose real file sits in another git work tree that tracks it or does not ignore it. A run's browser subagents go to a screen on the map by its route and wait for its ready signs, instead of exploring the app to find it. The map was right when it was written: a screen the branch changes is read from the branch's code, which wins, and a line that turns out wrong is said in the run's record, never a defect by itself. Setup's warm-up rewrites the lines of the routes it maps again and keeps the others.

In Known failures, `user` is for a step a person does with their hands (restart a process, install something, check a branch out): a run pauses for it only when the stack is down. A fix that is a choice (apply this or skip it, reset or keep) is never `user`: write the default the run takes, and the run takes it.
