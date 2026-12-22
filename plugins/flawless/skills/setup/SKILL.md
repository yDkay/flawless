---
name: setup
description: >-
  Set up the Flawless plugin for one project, once, from inside its
  checkout, for a developer testing their own branches (`dev`) or a
  tester testing others' (`qa`). It reads the repo (start scripts,
  compose files, env templates, seed files, the end-to-end suite's
  sign-in helper, an existing Playwright), asks only what it cannot see
  (how you start the app, how a test user signs in locally, which seeded
  users exist, who reads the output), writes qa.config.mjs and
  notes.md into ~/qa/<project>/, outside the repo, creates the records
  folder there, and proves the setup with the loader's check, health
  and smoke commands. Run it before the first QA run of a project on a
  machine, or when a QA skill says the config is missing or a stack
  check failed; `/flawless:setup check` re-runs the checks and changes
  nothing. It is not a QA run: it tests nothing in the app, never starts
  or stops the stack on its own, installs only into ~/qa/.runtime and Playwright's
  browser cache, and only on your yes, and never edits the repo.
argument-hint: "[dev|qa] [check]"
disable-model-invocation: true
---

# setup: one project config, written once

This skill runs only in Claude Code on the user's machine, inside the project's checkout. Anywhere else, such as claude.ai chat, Cowork, or a folder where `git rev-parse --show-toplevel` fails, say that in one line and stop.

`/flawless:setup check` changes nothing: it runs step 1, which goes on through steps 7, 7b, 5, 6 and 8 to the summary. Nothing is edited, installed, created or asked about: wherever a step says fix, install, create or offer, check mode writes a ❌ line naming it instead, unless the step names a ⚠️ line for it (steps 5, 6, 7, 7b and 8). Step 1's question whether anything should change, and its offer of a personal config in place of a repo one, are left out.

`/flawless:setup dev` or `/flawless:setup qa` answers question 5 (step 3) from the command: step 3 leaves that question out and shows the answer as a line of its table, `Default reader: <dev or qa>, from the command`. With `qa`, the name the user posts tracker comments under is still needed: ask only that part of question 5. On a home config that already exists and passes `check` (step 1), the word is the change: when the config's `audience` differs, write that key (and `tracker.qaUser` for `qa` when the config has none) with step 4's `.bak` copy, say so in one line, run `qa-config check` again (a failure goes as in step 1), and go on as if the user had said nothing else should change; on one that fails `check`, the word goes into step 1's fix. With `check`, on a repo or `QA_CONFIG` config the user keeps, or after a declined step 1 fix, the word changes nothing: the summary says which reader the config has.

Any other text after `/flawless:setup` is the user's words, and a `dev` or `qa` inside it (`start is make dev`) sets no reader. A fact in it (`start is make up`) answers the step 3 question or table line it matches: step 3 shows it as that line, `from the command`, and does not ask it. Answer a question in it at the top of the first message that can answer it (on a first setup, step 3's message, from what the survey shows), and again at the top of the summary when the checks change or confirm the answer.

Every message this skill sends, and the `notes.md` it writes, use plain, short sentences and no dashes in prose: no em dash, en dash or double hyphen.

## What this skill never does

Before your first command, read `${CLAUDE_SKILL_DIR}/references/rules.md`: it holds here too. On top of it:

- It never offers to put a config in the repo.
- It installs only what steps 6 and 8 offer, and never into the repo or a system folder.
- It never reads or prints a secret. Of any file whose name starts with `.env`, and of `cypress.env.json`, it reads the key names only and never opens the file with Read or cat; a seed password in such a file is read by `login` at sign-in time, never by you.

## The loader

Below, `qa-config <command>` means:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/qa-config.mjs" <command>
```

Run it, and every other command of this skill, from the repo root (`git rev-parse --show-toplevel`). Playwright 1.63 needs Node 20 or newer. With an older `node`, installing a newer one (or prefixing the calls with the user's version manager) is the user's step; until then, step 6's installs and the smoke check are ❌ lines naming it.

## Step 1: Is there a config already?

`qa-config where`:

- Exit 0: a config exists. Show its path and run `qa-config check` (step 7's first call); then, by what you find:
  - `source: repo`: say in one line that it loads because no personal config matches this checkout, and that it is the team's to change: a personal config this skill writes for this checkout takes its place (offer that: on yes, steps 2 to 7, with its values as the proposals). When stderr also has a `skipped a home config that does not load` line that is this checkout's, the repo's config is standing in for a broken personal one: offer that fix first, as Exit 3 says. When `printenv QA_CONFIG` prints a path, the file is the one `QA_CONFIG` names, approved earlier: say instead that it loads because `QA_CONFIG` names it and that no personal config is read while `QA_CONFIG` is set, so unsetting it (a shell, an `.envrc` or a `.claude/settings.json` `env` block may set it) is the user's step; offer no personal config. Otherwise the rest of step 7.
  - `source: env`: the file `QA_CONFIG` points at, outside the repository, the user's to change (as for exit 1). Then the rest of step 7.
  - A home config whose `check` fails: show the lines and offer to fix them under step 4's rules; then step 7 again. On a no, a ❌ line.
  - A home config whose `check` passes: the rest of step 7, then ask whether anything should change, with question 10 in the same message when the config has no `app.restart` key (step 4 writes the answer, `.bak` copy first). No: step 5, as below. Yes: steps 2 to 7, with the existing values as the proposals. A reply that describes how the user starts the app differently from `app.start` is a question to answer, not a change: show both, say what the config's command adds, and change it only on an explicit yes.

  On each of these paths, step 5 then runs in the `home` folder `where` prints, then step 6 unless it ran (step 7's item 3 again after an install there), step 8 and the summary.
- Exit 4: more than one home config claims this checkout. Show their paths and ask which one belongs here; the others' `match` is the fix, edited only on the user's yes, `.bak` copy first; then step 1 again. On a no, a ❌ line, then step 8 and the summary.
- Exit 1: the repo's config (`<repo root>/.claude/qa/qa.config.mjs`) or the file `QA_CONFIG` points at does not load. Show the error as a ❌ line naming what fails, and never edit either file. With a `skipped ...` line that is this checkout's, offer to fix that file, as Exit 3 says; else, for the repo's config, offer a personal config, which takes its place: on yes, go on to step 2. For the `QA_CONFIG` file, say that fixing it or unsetting `QA_CONFIG` is the user's step. When the error is `QA_HOME is <folder>, inside this checkout's repository`, unsetting `QA_HOME` or pointing it outside the repository is the user's step, and nothing else is offered: step 8 and the summary. Otherwise step 8 and the summary.
- Exit 3: no config yet, unless stderr has a `skipped a home config that does not load: <file>` line. Read each such file as text: when its `match` names this repo's remote (`owner/repo`) or this checkout's path, or it sits in `~/qa/<this repo's slug>/`, it is this checkout's config and it does not load: show the error and offer to fix it in that file under step 4's rules, never by writing a new project folder; then step 1 again. On a no, a ❌ line, then step 8 and the summary. When unsure, show the path and ask. When stderr has an `unapproved repo config: <file>` line, the repo has a config whose current content is not approved at this path, and loading it runs it as code. Say so in two lines with the path. Then read that file and the `notes.md` beside it as text and show, in a few lines, what loading them runs and allows: each health check, repair, served-marker and `app.migrate` command, the hosts and files `login` and `probe` reach, any import of another file or statement outside the exported object, the database writes its `data` allows, and every External services line that says `may call`. Then offer two choices: write a personal config (the rest of this skill, which may read the repo's file as text for its values), or load the repo's as it is: the user reads it first, and only on their yes, `qa-config approve`, then step 1 again. When the line after it says `QA_CONFIG` names the file, no personal config is read while `QA_CONFIG` is set: the first choice is unsetting `QA_CONFIG` instead (the user's step; a shell, an `.envrc` or a `.claude/settings.json` `env` block may set it), then step 1 again. Otherwise go on.

In `check` mode, exit 3 with no skipped file that is this checkout's is the whole answer: say there is none yet and that `/flawless:setup` writes it, or, with an `unapproved repo config` line, that the repo's config waits for the approval `/flawless:setup` offers (when the line after it says `QA_CONFIG` names the file, add that unsetting `QA_CONFIG` is the other way); then stop. A skipped file that is this checkout's is a ❌ line with its error.

## Step 2: Read the repo

```bash
node "${CLAUDE_SKILL_DIR}/scripts/explore.mjs"
```

It prints one JSON object, the survey, and changes nothing. In the scripts and Procfile lines it prints, a value set inline that it recognises is `<hidden>` (`API_KEY=<hidden>`), except a port, a host and a mode (`PORT=3001`); `hiddenValues` says where. Never read such a value from the file: propose a start command by its script's name (`npm run dev`, or `bin/dev` for a Procfile), never a line holding `<hidden>`, and never copy a value it still shows into the chat, the config or `notes.md`. Then read, in as few calls as you can:

- what starts the app, beyond the scripts and Procfiles the survey prints: a Makefile target's recipe, and the README or local development docs (grep them for `localhost`, `dev`, `compose`), never copying a value they set inline (a password, a token) into the chat, the config or `notes.md`;
- the sign-in helpers it lists, which show how the repo's own tests sign in locally;
- the seed files that create users, for their emails and roles. When the survey's `filesFound` is above the 40 it lists, also look for the users seed by name (`find` for seed files whose name says user, admin or account);
- the Playwright or Cypress config, for its base URL.

Check which tracker tools this session has: `ToolSearch` with `linear`, then `jira`, each with `max_results` 3. GitHub and GitLab issues come through `gh` and `glab`.

The survey's emails and answering ports are hints: an answering port may belong to another app on this machine.

## Step 3: Show what you found, ask what you cannot see

One message. First a short table, one line per fact: the app's local URL (from the end-to-end config, the dev script, or a port that answers), how it seems to start, the services it needs (compose services, ports), the Node version it wants, the package manager, the seeded users found, the code host and default branch, the shape of a ticket id, the tracker tools connected, the Playwright install.

Then the questions, numbered, each with a proposed answer so the user can reply "all fine" or change one:

1. How do you start the app locally? The command you run from the repo root.
2. Its URL? It must be on this machine: `localhost`, `127.0.0.1`, `[::1]` or a name ending in `.localhost`.
3. How does a test user sign in locally? Propose the recipe of `${CLAUDE_SKILL_DIR}/references/sign-in-recipes.md` that matches the repo's sign-in helper; when nothing matches, ask them to name the helper file or describe the sign-in.
4. Which seeded users exist, what is each one for (an admin, a read-only member, someone in another org), and which is the default? Propose from the seed files, only accounts the seeds create on the local stack. When a seed creates accounts that look like real people's, ask before listing them and prefer generic test users.
5. On this project, are you mostly a developer (`dev`: you test your own branch before review) or a tester (`qa`: you test other people's branches and post comments)? Say that the answer becomes the default of every Flawless skill here, so they need not type the word each time, and that a `dev` or `qa` word in a command still overrides it for that one run. Propose `dev`. For `qa`, also the name they post tracker comments under, proposed from the tracker tool's signed-in user when one is connected.
6. What does the local stack reach that is real or shared: does the app, from the browser or from its server, write to a service that is not on this machine (a shared dev database or API, real email or SMS, a partner's system, a file service)? What can it not do locally (payments, a third-party sign-in), and which local failure do you hit often? All go in `notes.md`, the services it reaches under External services, each with whether a run may call it (`may call` or `do not call`, as the user says); "none" is fine.
7. Which tracker holds this project's tickets? Ask it only when the survey left it unclear: ids of two shapes, no ids at all, or no tracker tool connected for the ids found.
8. What may a run do to the app's database? Say that a run never stops to ask for an OK, so this is the one place it is settled. Propose: writes allowed (`data.belowUiWrites: 'sandbox'`) for a database on this machine; for a shared one, only when the user says it is a disposable dev database (`data.sharedDatabase: true`), else read-only. When writes are allowed and the stack does not apply migrations on its own start, propose that runs apply the branch's own new migrations (`app.migrate`), and say which: the migration files the working tree adds since the merge base, committed or not, since a run tests the working tree as it is. When the database runs on this machine, also propose `data.dbRead`, a query command on a connection that cannot write, as `references/config.md` describes it. And ask whether the dev data is a copy of real people's data (real phones and emails): then the sign-in will swap each test user's contacts for made-up ones before every run (`references/config.md`, When the dev data holds real people). The swap needs writes allowed: when the user keeps a database of real people's data read-only, say in one line that every test whose action would make the app text or mail a user is then left untested, and propose allowing writes.
9. Which code host serves the remote: GitHub, GitLab, Bitbucket or none? Ask it only when the survey's `git.codeHost` is `none` although there is a remote.
10. May a run start the app itself when it finds nothing of it running, at its start or after a crash (`app.restart`)? Propose yes, as recommended: a run left alone, overnight say, then gets past a crash instead of waiting until the user is back. It runs answer 1's command from the repo root, in a process of its own that keeps running after the run, only when every health check fails, at most twice in a full run and once in a lite run, and the final message gives the command that stops it. When answer 1 does not start every piece the health checks cover (a database, a queue or an emulator that stays up in a container, a sign-in the user does by hand), say so and propose the checks it does start as `starts`: the start then runs when those all fail and the rest pass, and a run never tries to start the others. A check that is neither (files the command builds, which may be fresh or stale while the app is down) is left out of both lists by also writing `needs`, the checks the command needs up. When answer 1 opens a terminal UI or waits for input (a `tui` script, a prompt), propose a command that needs no terminal window (for turbo, `--ui=stream`). No keeps the start the user's: a run that finds the app down waits for them.

## Step 4: Write the config and notes

The project name is the existing config's `project`, else a lowercase slug of the repo name (the last part of the remote, else the folder name). When `~/qa/<slug>/` already holds a config whose `match` fits another repo, pick another slug and say so.

Read `references/config.md` in full, then write `qa.config.mjs` from its example, with the required keys, the keys whose values differ from the defaults, and a short comment on every value that is not obvious. Write `login`, `ready`, `probe` and the health checks from `references/sign-in-recipes.md`, and for each other long-running piece answer 1 starts (a worker), one check the piece itself answers when it has one: its port, its health URL, or a heartbeat file it writes, by its age (`find tmp/worker.beat -mmin -1 | grep -q .`); never its process name or a pid file, and none when it has none. So `start` sees a piece left running and launches no second copy beside it. Also:

- `app.start` is answer 1, word for word.
- `match.remote` is the owner and repo part of the survey's `git.remotes` entry for `git.remoteForConfig` (`acme/shop`); with no remote, `match.path` is the repo root instead, and `git.remote` stays out.
- `audience` from answer 5, always written, `dev` too; `tracker.qaUser` from answer 5 for `qa`. `git.remote` and `git.base` from the survey's `git.remoteForConfig` and `git.defaultBranch`; with no default branch, the base is the one of `main` and `master` the repo has, proposed in step 3's table (both or neither: asked there). `tracker.kind` and `tracker.ticketPattern` from the survey or question 7; `codeHost.kind` from answer 9 when it was asked.
- `app.restart` from answer 10, always written: `true` on yes, `{ command: '<the command>' }` when it differs from answer 1 (with `timeoutMs` when the user says the app takes over five minutes to come up, and `starts: [<the health check names>]`, with `needs` where answer 10 called for it, when the command does not start every piece the health checks cover; each can stand without `command`), `false` on no.
- `data` from answer 8. `data.dbRead` takes its connection from the shell, or from `.env` loaded inside the command (`set -a; . ./.env; set +a; ...`), never read by you. A client that runs only inside a container would be a container command, which `references/rules.md` forbids: go through the repo's own database driver instead (with `node` in a Node repo, its virtualenv's `python` in a Python one), or leave `data.dbRead` out, with a ⚠️ line saying why. `app.migrate` only on its yes, as the example's comment describes it: its `pending` starts from the migrations the branch adds as `references/config.md` defines them, `git -c core.quotePath=false diff --no-renames --name-only --diff-filter=A "$QA_BASE" -- '<the migration files>'` (committed, staged and unstaged) plus `git -c core.quotePath=false ls-files --others --exclude-standard -- '<the migration files>' | while IFS= read -r f; do git cat-file -e "$QA_BASE:$f" 2>/dev/null || echo "$f"; done` (untracked, and not on the base), where `<the migration files>` is a quoted glob pathspec per migrations folder, the folder with the files' own name pattern (`':(glob)db/migrate/[0-9]*.rb'`; the forms for other layouts are in `references/config.md`), so an editor's swap or backup file never counts; it prints each file name (or folder name, where each migration is a folder) once, never a bare version, and only the ones the database has not recorded. Write the scope as the comment above `pending` (`// the migration files the working tree adds since the merge base, committed or not`). Its `apply` goes through the project's own migration library.
- Real people's data (answer 8): `references/config.md` and `references/sign-in-recipes.md`, When the dev data holds real people.

Write `notes.md` with the five headings of `references/config.md`: Known failures (what the user named and what the README documents, one row each, with whose step it is), App quirks (from the sign-in helper and the user: a canvas, a popover, a slow first load), Words (the product's names for its objects, from the README or the UI text in the repo), Stakes (folders where a wrong verdict costs most, when the user names any), External services (answer 6).

Write both into `~/qa/<project>/` without asking. Before the first write over a file that existed before this run (either of these, or a config step 1 edits), copy it to `<name>.<YYYYMMDD-HHMMSS>.bak` in the same folder and say so in one line. When `notes.md` exists, keep every row and line it has and only add or change what the user agreed to.

Then `qa-config check`. It passes only on `valid: <the file you wrote>` (its `warn:` lines are step 7's); anything else (`check`'s problem lines, a `skipped ...` line naming your file, or a `valid:` line naming another file) is a problem in your file: fix it and run `check` again, at most three rounds. A problem only the user can settle (a base URL that is not on this machine) is a question to them, never a guess. Still failing after three rounds: a ❌ line with the lines that remain and what you tried, then step 8 and the summary.

## Step 5: The records folder

Create what is missing in `~/qa/<project>/` (the ledger, the by-design list and `tickets/`), never touching what is there:

```bash
H=~/qa/<project> && mkdir -p "$H/tickets" && { test -e "$H/ledger.tsv" || printf 'date\tticket\tsha\tdefect\tseverity\tsource rung\toutcome\n' > "$H/ledger.tsv"; } && { test -e "$H/by-design.md" || printf '# Behaviors the product owner ruled by design (read by later QA runs of this project)\n' > "$H/by-design.md"; }
```

In `check` mode a missing piece is a ⚠️ line, never a ❌.

A config with no `notes.md` beside it (`where` prints `notes: null`) is a ⚠️ line; for a home config, offer to write it as step 4 does, asking question 6 first.

## Step 6: Playwright

`qa-config where` names the install (`playwright`, `playwrightVersion`, `cli`):

- `null`: no Playwright in the repo or in `~/qa/.runtime`. Offer in one line to install one (the package in `~/qa/.runtime`, the Chromium build of a few hundred megabytes in Playwright's browser cache, `~/Library/Caches/ms-playwright` on macOS and `~/.cache/ms-playwright` on Linux, or the `PLAYWRIGHT_BROWSERS_PATH` folder when that is set; a few minutes). On yes, run it in the foreground with the Bash timeout at 600000:

  ```bash
  ( mkdir -p ~/qa/.runtime && cd ~/qa/.runtime && { test -f package.json || printf '%s\n' '{"name":"flawless-runtime","version":"1.0.0","private":true}' > package.json; } && npm install --no-fund --no-audit --save-exact @playwright/test@1.64.1 && node node_modules/@playwright/test/cli.js install chromium )
  ```

  On no, say that the smoke check and every browser step of the QA skills wait for it, and give the command.
- Below 1.63: on a home config, offer the same pinned install into `~/qa/.runtime` and set `browser.playwright: '~/qa/.runtime'` in it. On no, or on another config, a ❌ line naming this fix.
- At 1.63 or newer but below 1.64.1, with `where`'s `playwright` inside `~/qa/.runtime` (an install an earlier setup made): its Chromium build misses Chrome security fixes, among them one attackers have used. Offer in one line to update it to the pinned version with the same command (it replaces the package there and adds the newer Chromium build). Yes: run it in the foreground with the Bash timeout at 600000. No: a ⚠️ line naming the command. A repo's own Playwright in this range stays as it is: the repo pins it.
- At 1.63 or newer, the Chromium build missing (`node "<where's playwright>/cli.js" install --dry-run chromium` names a chromium `Install location:` that does not exist, or smoke exits 1 and names it): offer `node "<where's playwright>/cli.js" install chromium` (smoke's message prints it). Yes: run it in the foreground with the Bash timeout at 600000. No: give the command.

## Step 7: Prove it

The loader calls, in order:

1. `qa-config check`, which must pass for a home config. Show each `warn:` line it prints and fix it under step 4's rules, as an offer on a config this run did not write; a Playwright one is step 6's. Any other warning left as it is, on any config or in `check` mode, is a ⚠️ line.
2. `qa-config health`. Every line `ok`: the stack is up. Every check `FAIL`, or only the app's own processes failing (its web server, API or workers) while the passing checks do not need the app (a remote database, files on disk): the stack is most likely not running. Ask the user to start it with their `app.start` command and to say when it is up, then wait for their answer without polling. In `check` mode, or when the user cannot start it now, it is a ❌ line naming `app.start` instead. Some other `FAIL`: name the failing pieces with their lines. When a failing check is itself wrong (a wrong port, a command that can never pass), fix the check and run `health` again. Exit 5: the config fails `check` (step 1 named it), so `health` and `smoke` wait for that fix.
3. `qa-config smoke`, only once `health` is all `ok`, with the Bash timeout at `app.ready.timeoutMs` (for `smoke <id>`, that user's own `ready.timeoutMs` when it has one; for plain `smoke`, the default user's) plus 250000, at most 600000. Never write a ready timeout above 350000. Exit 0 proves the setup, unless its line ends with `note: the page ended on ...`: do what the note says (in the signed-in user's own `ready` when it has one) and run smoke again. On exit 2 or 3, run `health` again first: failing now, item 2 applies, and `login` and `ready` stay as they are. Then, by exit code:
   - 1: no Playwright or no Chromium build: step 6, unless the user said no there. Playwright's "requires Node.js 20" line: the shell's Node is too old (The loader). Any other message (Playwright does not load, Chromium did not start): a ❌ line with it;
   - 2: the app does not answer, or the sign-in failed: read the message. Not answering although `health` passed: compare `app.baseURL` with the health checks. The sign-in tried to leave this machine: make `login` stay on `baseURL`, or, when the app signs in only on another host, `references/sign-in-recipes.md`, When there is no local way in. A message about the page after the sign-in (`did not open`, `the page tried to leave this machine`): check `ready.path` first. `the sign-in did not hold`: the ready page gave the user a signed-out visitor's sign-in page, so fix `login`; only when the user is signed in there, set `ready.path` to a page only a signed-in user gets, or `ready.waitFor` to something only a signed-in user sees. The ready page `answered 401` or `403`: the sign-in did not hold, or this user may not open `ready.path` (give it a page this user may open). It `answered 500` (or another 5xx): the app failed on that page, a fact to report with its server log, not a setup step. Else compare `login` with the repo's sign-in helper, fix `login`, run again;
   - 3: the page never got ready. The ready page `answered 404` (or another 4xx): `ready.path` is no page of the app, so pick one that answers below 400. Only when the app's working pages answer 404 themselves (served from a `404.html` fallback, or a catch-all that sends the app with a 404), and a `curl -s -o /dev/null -w '%{http_code}'` of the page proves it, add `allowStatus: [404]` to that `ready`. Otherwise, from the URL it ended on and the failed requests in the message, fix `ready` (a wrong selector, a missing `goneText`); a page that did not load in time needs a larger `timeoutMs`. A check that ran past its own time limit hung outside the page (the browser's start or close): run it once more, and a second time is a ❌ line with the message;
   - 4: the probe failed: fix the probe, unless the message points at the app itself (its API answering 500), which is the stack's and the user's.
4. With `app.migrate`, once `health` is all `ok`: `qa-config migrate <base sha> --dry-run`, which applies nothing. The sha is what `node "${CLAUDE_SKILL_DIR}/scripts/base-sha.mjs" '<git.remote>/<git.base>'` prints (`'<git.base>'` alone with no remote), the base every run takes: exit 0, the base is known; exit 3, the base is uncertain and the printed sha a guess, so run the proof and say on its line that it rests on a guessed base; exit 4 (no base: this checkout sits on the base branch's own line, as on a first setup on `main`), run it with the sha `git rev-parse HEAD` prints (`migrate` takes only a sha), where the branch adds no migration, and say on its line that it proves only that `pending` runs; exit 2 (an error), skip the proof, with one ⚠️ line naming the exit and its stderr note. Exit 0 proves it only when its list matches the migration files the branch adds since that sha, the same list `pending` starts from (`git -c core.quotePath=false diff --no-renames --name-only --diff-filter=A <sha> -- '<the migration files>'`, which counts staged and unstaged files too, plus the untracked ones the base lacks, from `git -c core.quotePath=false ls-files --others --exclude-standard -- '<the migration files>' | while IFS= read -r f; do git cat-file -e "<sha>:$f" 2>/dev/null || echo "$f"; done`): each one is on a `PENDING` line, or the database has already recorded it (the project's own read-only status command says so), and every `PENDING` line names one of them (a file name, or its folder name where each migration is a folder). `none pending` while the branch adds a migration the database lacks, or a `PENDING` line that matches none of those files, is a wrong `pending`, the config's to fix. With no added file, exit 0 proves only that `pending` runs: say so on its ✅ line. Exit 2: read its `UNKNOWN` line; a wrong `pending` (one that exits non-zero, or prints a line that is not one name, a name twice, or too much) is the config's to fix, and a database that does not answer, or a timeout, is a ❌ line.
5. With `data.dbRead`, once `health` is all `ok`: a container command there is step 4's case and is not run; else run it with `'SELECT 1'` appended. Exit 0 proves it. Otherwise fix it, or take it out as step 4 says; left failing, in `check` mode too, it is a ⚠️ line.

Fix only a home config, under step 4's rules: what another config would need is a ❌ line naming it. A failure of the app itself is a fact to report, not a setup step. After three rounds on the same failure, stop fixing it: a ❌ line with the message and what you tried. Items 1 and 5 name their own ⚠️ lines.

When `users.list` holds more than one role, the plain `smoke` covers the default user's role; then run `qa-config smoke <id>` for the first listed user of each other role.

## Step 7b: Warm up

The warm-up gives the project a first library of checked page helpers and a map of its main screens, so the first QA run starts from them instead of finding its way. It runs once per setup, after the last run of step 7: when step 1 asks whether anything should change, after that answer and the steps it leads to; when step 6 installs Playwright and smoke then passes, after that. It runs only when `health` was all `ok` and `smoke` passed for every user step 7 checked. Otherwise it does not run, and its summary line is a ⚠️ naming the check that failed.

Below, `warmup` means:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/kept-helpers.mjs" warmup
```

1. **Which applies.** `warmup --dry-run` writes nothing and prints two lines. The first says the warm-up `runs by itself` (the project's `helpers/page/` folder is missing or empty) or is `offered` (it already holds helpers). The second says what the Screens heading of `notes.md` maps now. In `check` mode stop here: the summary line repeats which applies, a ✅ when the library holds helpers and a ⚠️ ("no kept page helpers yet: `/flawless:setup` warms them up") when it holds none.
2. **Offered:** run nothing now. The summary's last line offers it: "Warm up again? It adds the starter helpers your library lacks and maps the screens again." When the `offered` line says a yes replaces a helper Flawless took back, the offer says so too: "It also replaces <name>, which Flawless took back." On a yes, run `warmup --again` as item 3 says and report its last line.
3. **Runs by itself:** run `warmup` in the foreground with the Bash timeout at 600000. Add a `--route <path>` for each main screen step 2 found in the repo's router or nav (a path such as `/settings`, never one with an id or a parameter in it). The script also follows the links the nav shows and the routes it finds in the repo's own files. It signs in as the default user and as the first listed user of each other role, and opens each route read only, a page load and never a click. When the config lists a second user of the default role, it signs in as that one too (unless the warm-up has run four minutes already) and opens only the screens the default user reached, with at most a minute of page loads, so the map can keep the labels two users share. It fits the starter helpers to the app (the notifications of its UI library, the test id attribute of its own tests), runs each one's self-check on the ready page as the default user, and keeps the ones that pass in `helpers/page/` with `Checked on <sha>`. A starter whose check fails is left out with one line. Then it writes the Screens heading of `notes.md`: one line per screen with its route, the roles that reach it, the nav link to it, and what ready looks like. Routes and labels only, never a record's value: a screen is mapped only when it is the configured ready path (not the page the app redirects it to) or a `--route`, or when its route has no id or test data in it and the repo gives it, or two different users' navs link to it and the repo's own source holds its path; an old map line with test data, for a page the ready page was sent on to, or for a page a nav gave whose path the source does not hold, goes, and its `Warm-up:` line counts the lines it left out or changed. A heading, a title or a label is written only when two different users saw the same one and the repo's own source holds it; a greeting or test data is left out. It copies `notes.md` to a `.bak` first. The map is never written into the repository under test, nor through a linked `notes.md` whose real file sits in another git work tree that tracks it or does not ignore it: its `screens:` line says the map was not written, and why.

The warm-up asks nothing else, and never stops setup. Its last line, `Warm-up: ...`, is the summary line: 🔧 when it kept helpers or mapped screens and none of the ⚠️ cases holds, ⚠️ when it says `not done`, kept none, mapped none, or `map not written`, with its reason. Never edit the library or the Screens heading by hand to make up for a left-out helper or a missing screen: runs fill both as they go.

## Step 8: The rest of the machine

From the survey when step 2 ran, else from read-only commands: read the version file directly and run step 2's tracker `ToolSearch` here. One line each:

- Node: two facts. The shell this session runs in: `node --version` must be 20 or newer; below 20 is ❌. The app's own Node: the version file (or package.json's `volta.node` or `engines.node`), for the terminal that runs `app.start`. A gap between the two is fine and ✅; when the app wants an older Node than 20, say so and leave the shell alone.
- Dependencies: `node_modules` (or the stack's own equivalent) present. Missing: the user's install command.
- `.env`: present when a template exists. Missing: the user creates it (from the template, or from a teammate when it holds secrets).
- Docker: running, when the stack has compose files. Not running: the user starts it.
- The code host CLI signed in: `gh` for GitHub, `glab auth status` for GitLab. Not installed: the user installs it (`brew install gh` or `brew install glab` on a Mac). Not signed in: `gh auth login` (or `glab auth login`, with `--hostname <the remote's host>` for a self-hosted GitLab). Without it the QA skills read no PR (nor a GitHub or GitLab tracker's tickets). Bitbucket (`codeHost.kind: 'bitbucket'`): there is no CLI; run `ToolSearch` with `bitbucket` once. Pull request read tools found: ✅. None: ⚠️, the QA skills then work from the branch and the ticket without the PR.
- The tracker: connected in this session or not (step 2); a GitHub or GitLab tracker on the code host is the code host line's. Not connected: how to connect it (its MCP server or plugin).
- `perl` and `python3` present.
- The file tools: the Python environment of `references/commands.md` (Python), in `~/qa/.runtime/python`. Check it with `~/qa/.runtime/python/bin/python3 -I -c 'import pypdf, pdfplumber, pypdfium2, reportlab, PIL, openpyxl, docx'`. It passes: ✅. It is missing, or an import fails: offer in one line to make it (packages from PyPI into that folder only, about a minute). On yes, run this in the foreground with the Bash timeout at 600000, then the check again:

  ```bash
  python3 -m venv ~/qa/.runtime/python && ~/qa/.runtime/python/bin/python3 -m pip install --disable-pip-version-check --quiet pip==26.0.1 && ~/qa/.runtime/python/bin/python3 -m pip install --disable-pip-version-check --quiet pypdf==6.20.1 pdfplumber==0.11.8 pypdfium2==5.14.0 reportlab==5.0.1 'pillow==11.3.0; python_version < "3.10"' 'pillow==12.3.0; python_version >= "3.10"' openpyxl==3.1.5 python-docx==1.2.0
  ```

  When `venv` or `pip` fails, show its last lines. On no, after a failure, and in `check` mode it is a ⚠️ line with the command, never a ❌.
- Memory: `qa-config browsers --json`, the browser cap the QA skills will use. Below 3: runs will be slower.
- The permission mode: QA runs make hundreds of tool calls, so they suit Auto mode, and their browsers' sign-in to the local app as the seeded users needs no rule there. With `app.migrate` or writes to a shared database, which Auto mode blocks by default, check `~/.claude/settings.json` (read only: this skill never writes a settings file) for an `autoMode.allow` entry that covers that database. Print only that list, never the whole file: `node -e 'const s=require(require("os").homedir()+"/.claude/settings.json");for(const r of (s.autoMode&&s.autoMode.allow)||[])console.log(r)'`. Missing: print this rule, filled in, as one JSON string in a fenced code block (in double quotes, any `"` or `\` in a filled-in value escaped), for the user to add to the `allow` list of `autoMode` in `~/.claude/settings.json`, keeping `"$defaults"` first:

  > QA dev database: QA runs for <project> write test records to, and apply the checked-out branch's own new migrations (through the Flawless loader's qa-config.mjs migrate command) to, the development database <its host or name>, <on this machine / which the user says is a disposable dev database>, not production. This covers that database only, never a production one.

## Step 9: The summary

One message:

- One checklist line per item of steps 5 to 8 and one for step 7b, and one per ❌ or ⚠️ line another step names, each marked ✅ ready (an item the project does not use, such as Docker with no compose file, is ✅ with "not used"), 🔧 done now (say what ran), ❌ a QA run cannot work until the user acts (the exact step), or ⚠️ works with a caveat. A check that could not run because an earlier one failed is ❌ naming that one. A missing Auto mode rule for the dev database, and a tracker or code host tool not connected, are ⚠️.
- The verdict, one line: "Ready: the QA skills can run on <project>" when no line is ❌, else "Not yet: <the ❌ items>"; when a ⚠️ item should come first, a second line names it.
- When Ready, one line on what to type next: `/flawless:lite-test` on a branch (about 30 minutes), `/flawless:heavy-test` for a large or risky change (hours), or `/flawless:test` to have one picked.
- Where things are: the config and notes paths (in the repo for a repo config), the records folder in `~/qa/<project>/`, and the kept page helpers in its `helpers/page/`.
- The sign-in in plain words, one line ("signs in as <default user> through the app's own local sign-in"), then the users with their notes, and the start command to run before every QA run.
- What a run does without asking, one line from the config and `notes.md`: "Runs never stop to ask: they write test records <to the database on this machine / to the shared dev database / nowhere directly (read-only)>, change settings and roles as tests need and put them back, <apply the branch's own new migrations, >and <make up the contacts of the users they sign in as>. Never production."
- Three reminders: the QA skills check the stack, and <with `app.restart`: start the app themselves only when nothing of it runs, naming the command that stops it / without it: never start it, so start it first>; a run's subagents all go out on the session's model, so pick the session's model before a long run; a clean QA run tested the cases it lists, which is not proof that the change has no defect.
- When step 7b was offered, its offer, as the last line.

End the turn after the summary.
