<!-- Generated from shared/references/phase-2-run.md by tools/sync.mjs. Edit the source, not this copy. -->
# Phase 2: run the digest

| Section | What it holds |
|---|---|
| Hard constraints, Context discipline, The turn rule | the rules this step keeps |
| Stack | the orchestrator's part: a lead skips it |
| The browser: the Playwright CLI | the wrapper, the sign-in line, scripts and traces, the run record; also read by the run subagents and a re-test |
| 1 to 3 | locate the checklist, verify it against the code, dispatch the run subagents |
| 4 | fight every white box |
| 5 | caused by this branch, or already broken? |
| 6 and 7 | the verdict list, and the hand-off |

This file is read by the step 2 lead of a `heavy-test` run, after
`references/lead-brief.md` and `references/local-qa.md`, which holds the
served-code check, the sign-in, the users with their browser names, the
headless-browser traps, and the Known failures this file relies on.
Read it in full and follow it to its end without stopping: this step
starts with the first tool call below, not with a message. Where a line
below says to set a STEP line to HOLD and ask, to flip a STEP line, to
publish, to read the next phase's file, or to check or repair the stack,
the lead brief's table says what you do instead. Every subagent below
goes out as the brief's "How your subagents go out" says (in one
message, or through its rolling queue). This file's browser section is
also read by the subagents that drive the browsers (through
`references/run-brief.md`) and by a re-test.

Run the QA checklist and return the verdict list. This session checks
the ground and dispatches run subagents that drive the browsers and
write the run record (step 3 below); it never runs an item itself, it
never checks or repairs the stack (the orchestrator does, by
`references/stack.md`), and it builds the verdict list from what they
return. You test the change the way a careful QA engineer tests a PR
(in `dev` the user wrote it; in `qa` the user is that engineer), and you
inherit the QA role: you do not fix anything during the run.
The verdict list is the only deliverable of this step; it feeds the
audit (phase 3) and, through the audit, the report phase.

## Hard constraints

`references/rules.md` holds for this step and for every subagent it
sends. In short:

- Do not edit, create, or delete any file in the repo. Do not change git
  state: no commit, push, checkout, stash, branch. Reading code and
  read-only git commands (`git diff <base sha>...HEAD`,
  `git show <base sha>:<file>`) are fine.
- Do not write to the tracker or the code host: no comments, labels,
  approvals. Read-only lookups only (`references/hosts.md`).
- **The app at the config's `app.baseURL`, on this machine, only.** A
  browser signs in through the loader, as a seeded test user of the
  config's `users`, through the app's local sign-in. Never drive
  tests against a deployed environment.
- Never ask the user for their own passwords and never type real
  credentials. The config's seeded test users are the only accounts.
- Do not silently "fix" the app or the stack to make a test pass. If
  something is broken, that is a finding, not an obstacle.

## Context discipline

A run must not eat the session's context, and screenshots and
unfiltered output are what eat it. Subagents may read what their items
need, since their transcripts never enter this context; what has to last
through the run and its audit is this session's context.

- **Browser work runs in run subagents.** This session never opens a
  browser and never writes or runs an item script: run subagents do
  (step 3), each reading `references/run-brief.md` in full first. The
  text-first and filter rules below reach them through that brief.
- **Text-first verification.** The rules are the browser section's
  (Evidence, text first, below); they reach the run subagents through
  the run brief. This session takes no screenshot and opens no snapshot.
- **Filter Bash at the source.** Pipe anything verbose through `head`,
  `tail`, or `grep` in the same invocation. Read line ranges, never whole
  files. Logs: the last ~50 lines raw first, wider greps only when
  something looks off.
- **No polling.** You wait for your subagents as the lead brief says,
  and you never poll. `<run folder>/alerts.log` is the orchestrator's
  log of its stack checks (`references/stack.md`); you read it once your
  run subagents have returned (step 3's Waiting).

## The turn rule: one turn from checklist to verdict

**Between locating the checklist and delivering the complete verdict
list, you may not end an assistant turn.** Ending a turn is the failure
mode of this step: finishing a sub-step, posting a progress note, and
stopping as if a checkpoint were a deliverable. It is not. The verdict
list is the only deliverable, and only the output file that carries a
mark for every item may end the step. Until then you do not stop,
except to return a HOLD or a stack repair to the orchestrator (both
below; `references/lead-brief.md`). Mechanically:

- Never end the turn after verifying the checklist (step 2). The
  corrected items are a note, not an approval gate; dispatch the run
  subagents at once, without waiting for a go-ahead.
- "One item at a time" is the run subagents' order: each takes its items
  in list order, and the moment an item's mark is decided its next tool
  call starts the next item (the run brief). It never means one item per
  turn.
- Progress notes are text between tool calls, and nobody reads them:
  while any item lacks a mark, the next thing you do is a tool call.
- The second pass over ⬜ items (step 4) happens without a stop too:
  the run subagents fight their own before they return, and this
  session's one re-dispatch of a weak reason follows at once.
- Blocked ≠ done. A blocked item gets ⬜ with its reason and the run
  moves on. Even the stack dying mid-run does not end the step: the
  orchestrator repairs it (in place, or through the user's step) and
  sends you again, or it stays down and the remaining items become ⬜,
  and the complete list still goes out.
- Before you stop, check: is the full verdict list, every item marked,
  in the output file? If not, you are mid-run: make the next tool call.
- Waiting is not stopping. You wait for the subagents you sent (the
  step 2 re-verification, the run subagents of step 3, the step 5
  attributions) as the lead brief says, and carry on when they return.
- A HOLD is for a blocker that stops every remaining item (step 1;
  `references/lead-brief.md`). A single item that needs the user is
  never a HOLD; it is ⬜.

## Stack

The stack's checks and repairs are not in this file: they are in
`references/stack.md`, read only by the owning session (the
orchestrator in a full run, the re-test session in a re-test). It holds
the ground check (`<loader> health` and `<loader> smoke`), the in-place
repairs the config lists in `app.repairs`, the HOLD with the user's
exact step for everything else, the stack dying mid-run (When it fails),
Waits, and Server errors. A step's lead never reads or runs that file:
the lead returns `STATUS: stack`. Wherever this skill says "the Stack
section", it means that file. `<baseURL>` is the config's `app.baseURL`
(`<loader> get app.baseURL`), the user's local stack, started with the
config's `app.start` before the run.

The sign-in (the loader's `login`, and the sign-in line below), the
users with their browser names and which of them is in another organization, and
the traps that look like a failed sign-in are all in
`references/local-qa.md`, read before this file. Do not re-derive them
here.

## The browser: the Playwright CLI

The items run in headless Chromium browsers driven through the project's
Playwright CLI (the `cli` command that `<loader> where` prints, which
`/flawless:setup` installs and checks), never in the desktop app's Browser
pane: its screenshots land in this context, and nothing can attach to
it. Every browser command is a Bash call through a small wrapper the run
writes once, so artifacts land in one place whatever the shell's
directory is, and no command runs longer than `PW_TIMEOUT` seconds.

**Who does what.** The "Once, before item 1" block below is this
session's (in a full run the step 2 lead's; the audit's lead reuses the
step 2 lead's wrapper), run before any dispatch, and the HOLDs this
section names are this session's to raise (a lead returns them to the
orchestrator, which sets them). Opening the browsers, signing in, the
item scripts, the traces, and the run record are the run subagent's
(step 3; this session appends only a subset re-run's heading, step 1).
The audit's re-run and sweep subagents follow the same rules for their
own browsers, and all of them read this section through
`references/run-brief.md`. A subagent never sets a STEP line, never
applies a repair, and never starts, stops, restarts, rebuilds, or resets
anything: where this section or `local-qa.md` says to, it stops and
returns `NOT RUN: <items>: <code>` (the codes are in the run brief, and
step 3 below maps each one), and this session acts on the code. In a
re-test, the re-test session plays both parts: it writes the wrapper,
drives its own browsers, and sets its own HOLDs.

`<loader>` is `"<skill dir>/scripts/qa-config.mjs"` (an executable Node
script), run from the repo root (every Bash call here starts there;
`cd "<repo root>" &&` first when unsure).

**Once, before item 1.** The run folder is your dispatch's
`RUN FOLDER`: `<ticket folder>/runs/run-<sha>/`, or `run-<sha>-2/`,
`-3` after an earlier run on that sha (SKILL.md, Paths and names used
everywhere). `<sha>` is the short HEAD when the run starts, the one
step 6's `Run on:` line carries. A subset re-run keeps the folder and
the wrapper. From the repo root, write the wrapper and prove it:

```bash
bash "<skill dir>/scripts/make-pw.sh" "<run folder>"
```

It writes `<run folder>/pw`, which runs the project's Playwright CLI
from the run folder and kills any command still running after
`PW_TIMEOUT` seconds, creates the run folder's `state/` (the users'
sign-in files) and `traces/`, and prints the first line of the CLI's
help. From here `<pw>` means that wrapper's absolute path. Exit 0: the
wrapper answered as the CLI (its line starts with `playwright-cli`).
Exit 1 means the first line does not start with `playwright-cli`: the
CLI is missing or too old. Exit 1, or exit 2 with the line
`make-pw: the loader names no Playwright CLI`, is
`HOLD (Playwright CLI missing)`, with the step: run `/flawless:setup` again,
which installs one. Any other exit 2 (the loader could not be read, or
the run folder could not be written): `HOLD (config unusable)` with the
line make-pw printed, and the step of step 1's `HOLD (config unusable)`:
run `/flawless:setup`, or fix what `<loader> check` prints
(`references/stack.md` has the row). The wrapper needs `node` (18 or
newer) on the Bash tool's PATH, for the loader, and `perl` for its
timer, which macOS and the common Linux distributions ship. An `open`
that fails naming a missing browser build, or a `<loader> login` that
exits 1 (no browser could start), is `HOLD (Chromium build missing)`.
Its step: run `/flawless:setup` again, or `node <playwright>/cli.js install chromium`
with the `playwright` folder `<loader> where` prints; the run
never starts that download. Both HOLDs are raised by this session: a
run subagent whose `open` shows the CLI missing returns `CLI MISSING`,
one whose `open` or `login` shows a missing browser build returns
`CHROMIUM MISSING`, and this session raises the matching HOLD with the
same step (step 3's return rules).

**The kept helpers.** Once the wrapper answers, and before the first
dispatch, check the project's kept page helpers and copy the ones that
work into `lib/` (`references/kept-helpers.md`, At the start of a run):

```bash
node "<skill dir>/scripts/kept-helpers.mjs" check "<run folder>"
```

with the Bash tool's timeout at 600000. It signs in and runs its checks
in a browser of its own, which it closes, and prints one line per
helper and a last `kept helpers:` line. Its result never holds the run:
put each `OFF` and `not checked` line under your `NOTES`, and go on.
The step 4 keeper names them in the record. A lead sent again, or a
subset re-run, runs it too: on a run folder already checked it changes
nothing.

**Timeouts.** The CLI's client waits for every reply with no timer of
its own, so any command, not only `run-code`, can hang. The wrapper kills
a browser command still running after `PW_TIMEOUT` seconds, 300 unless
the call sets its own
(`PW_TIMEOUT=540 <pw> -s=<browser> --raw run-code --filename item-<n>.js`),
prints one line, `pw: TIMEOUT after <n>s ...`, and exits 142; any other
exit and all output are the CLI's own. Run every `<pw>` call in the
foreground with the Bash tool's `timeout` at least 30 seconds above
`PW_TIMEOUT` (330000 for the default). A call that outlives the tool's
timeout is not killed but moved to the background; there it runs until
the wrapper kills it, and its task output then ends with the TIMEOUT
line (After a timeout, below). The tool's ceiling is 600000, so
`PW_TIMEOUT` stays at 570 or below, and a longer script is split. A
Bash call that chains several `<pw>` calls (the sign-in line, the
reopen steps) sets the tool's `timeout` to the 600000 ceiling, or sets
`PW_TIMEOUT` on each so their sum plus 30 s stays under it. An item
script never runs in the background; a `qa-wait.sh` check may call
`<pw>`, since each call ends by itself.

**One browser per user**, named `qa-<TICKET>-<name>`, `<name>` the
user's slug (`references/local-qa.md`, The users): `qa-PROJ-123-owner`,
`qa-PROJ-123-viewer`. Only when more than one run group runs at the same
time (step 3), group `<k>` uses `qa-<TICKET>-g<k>-<name>` instead. Two
subagents never drive the same browser name at the same time, and a
subagent drives only the browsers its dispatch names. Opening and
signing in, in one Bash call, the sign-in line:

```bash
B=qa-<TICKET>-<name> && <loader> login <user> --state "<state file>" && <pw> -s=$B open --browser=chromium && <pw> -s=$B state-load "<state file>" && <pw> -s=$B goto '<baseURL><ready path>'
```

The sign-in line needs no step for the project's page helpers: `make-pw.sh`
also wrote `<run folder>/.playwright/cli.config.json`, which the CLI
reads from the run folder, so every browser the wrapper opens already
carries the config's `browser.contextOptions` and runs every script of
`browser.helpers` in each page, the same as the loader's own sign-in.
It also loads the off-machine guard (`.playwright/local-guard.cjs`): a
page that heads to a host that is not this machine, directly or through
a redirect, is stopped before its request is sent, and the navigation
fails with `net::ERR_BLOCKED_BY_CLIENT`. A page found on such a host
anyway is replaced with a page titled "Blocked: left this machine".

`<user>` is the user's `id` in the config's `users.list`. `<state file>`
is the one the dispatch names: `<run folder>/state/<name>.json`, or
`<run folder>/state/g<k>-<name>.json` for a parallel group's browser, so
two groups never write one file at the same time;
`<run folder>/state/audit-<name>.json` (`audit-g<k>-<name>.json`) for
the audit's re-run and sweep browsers, and
`<run folder>/state/retest-<name>.json` for a re-test's. `<ready path>` is the
config's `app.ready.path`, or the user's own `ready.path` when its entry
in `users.list` has one. `--browser=chromium` is not optional: without
it the CLI looks for Google Chrome. `open` gets no address: a page of the
app opened before the state is loaded stays the signed-out visitor's. The
`login`'s exit 0 means signed in and saved; the ready page shows whether it holds, nothing else does.
Never narrate how the sign-in works. Its
exit 2 means the app does not answer or the sign-in failed: run
`<loader> health`; a `FAIL` line is `STACK DOWN`, all `ok` is
`ERROR sign-in failed for <user>` (local-qa.md's Known failures has the
row). Its exit 1 is `CHROMIUM MISSING`; its exit 5 (no usable config) is
`ERROR no usable config`. Before the first item the page must load
ready (the config's `app.ready` signal) with no error banner, and
answer no error status (400 or more) except one the user's allowed
statuses list, as the loader's smoke requires. The allowed statuses are
the user's `ready.allowStatus`, else `app.ready.allowStatus` (a 404
fallback page): a dispatch gives them on a line of their own,
`ALLOWED STATUSES: <user> <statuses>; ...` (`ALLOWED STATUSES: owner
404`), or `ALLOWED STATUSES: none`, never inside the ready path, which
the sign-in line pastes into `goto` as it is; a session that signs in
itself reads them with `<loader> get users` and `<loader> get
app.ready`. A page
that shows the ready signal can still answer 401, 403 or 500, so read
its status once it is ready:
`<pw> -s=$B --raw eval "performance.getEntriesByType('navigation')[0]?.responseStatus || 0"`
(the answer of the page the browser is on, after any redirect). `0`
means the browser cannot tell (no navigation entry, or a browser that
does not report it): then the ready signal decides. A page that is not
ready, shows an error banner, or answers an error status its allowed
statuses do not list is a stack problem, never an item's ❌. `<loader> health` with
a `FAIL` line is `STACK DOWN`; every check `ok` with the page failing
is `ERROR <the banner, the status, or the failure, quoted>`. The ground check's X
line (Before step 2) is the one item whose subject is the ready page:
its action is `<loader> smoke <user>`, whose line is its evidence. A `goto` that fails
because the app does not answer leaves the browser open: close
it by name (`<pw> -s=<browser> close`) before returning `STACK DOWN`.
Two users at once for a multi-party item are two browsers, each signed
in this way, never a sign-out; which user belongs to another
organization is in local-qa.md, The users. A state file is reused by that user's browser
for the rest of the run. A reply of "browser is not open" (a crash, a
long gap) is not a failure. Reopen it in this order:
`<pw> -s=<browser> open --browser=chromium`;
`state-load "<state file>"` (the file its sign-in line saved);
`goto '<baseURL><ready path>'`; the item's start line again; then the
item from its first action, since its trace died with the browser
before its zip was written. A page that shows the user signed out (a
session that expired) gets the whole sign-in line again, once. Add
`--headed` to every `open`
only when the user asked to watch; headless is the default and what the
evidence rules assume.

**After a timeout.** Exit 142 means the wrapper killed the command, not
the script: the CLI never cancels a `run-code` whose caller went away, so
the script keeps running in that browser, its routes keep holding
requests, and its calls land in the next trace. A `goto`, a
`page.unrouteAll`, or a new trace leaves it running; only closing the
browser ends it. In this order (the three steps take about 7 seconds):

1. Save the item's trace with the stop line (below), prefixed
   `PW_TIMEOUT=60`, its zip named `traces/<script>-timeout.zip` (only
   the zip's name changes: the find in the stop line keeps `<script>`),
   since its last call, or the one with no end, is where the script
   stuck. Skip this when the stop times out too.
2. `<pw> -s=<browser> close`.
3. The reopen steps above (`open`, `state-load`, `goto`, any observer
   script the item relies on, the item's start line).

Then fix the script, every wait bounded and every hold released
(Holding requests, below), and run the item from its first action. A
subagent that cannot get the browser back stops and returns
`NOT RUN: <items>: ERROR <what>`; in a re-test, the items that need that
browser are ⬜ with the error, however many they are.

**Every item is a script and a trace.** The trace is started and stopped
inside the browser through `run-code`, never with the CLI's
`tracing-start`: that one also films the page as JPEG frames for as long
as it runs, and nothing turns the film off. Before an item's first
action, the start line; after its last, the stop line, which writes the
whole trace to one zip, `traces/<script>.zip` in the run folder, then
deletes the browser's working copy of it:

```bash
<pw> -s=<browser> --raw run-code "async page => { await page.context().tracing.start({ name: '<script>-' + Date.now(), screenshots: false, snapshots: true }); return 'tracing'; }"
<pw> -s=<browser> --raw run-code "async page => { await page.context().tracing.stop({ path: 'traces/<script>.zip' }); return 'traces/<script>.zip'; }" && find "$(dirname <pw>)/.playwright-cli/traces" -maxdepth 1 -type f -name '<script>-[0-9]*' -delete
```

In both lines `<script>` is the name of the script being traced without
`.js`: `item-<n>`, `item-<n>-<name>` for each browser of a two-browser
item (one pair of lines per browser), `audit-item-<n>`
(`<script>-again` for a second run, `audit-item-<n>-why` for an
investigation, `audit-item-<n>-cond` for its re-run, `audit-item-S<i>` for a sweep case),
the re-test's `item-defect-<n>`. Keep
the timestamp in the start line: a name used twice appends the earlier
recording to the new zip. The zip holds every action with a DOM snapshot
before and after it, every request the page made with its status and
body, and the console. It holds no picture of what a canvas draws (a DOM
snapshot shows the canvas blank), so a visual claim still needs its
screenshot. A call the script makes through `page.request` is not in it
either, so the script returns what that call answered. A start that
answers "Tracing has been already started" means a stop line was
missed. Run the stop line first, with the zip named after the item that
started that trace: the run record's last item block without a Trace
line (a `## served` line is no block). When no block tells, name it
`traces/<script>-orphan.zip` with this item's `<script>`. Then this
item's start line. Never mix these lines
with the CLI's `tracing-start` or `tracing-stop` in one browser: each
fails on a trace the other started. The browser keeps the bodies it
traced in a shared `.playwright-cli/traces/resources/` that its later
zips read from: never delete it by hand while a browser is open, since
its later zips then lose the bodies without an error; the report phase
clears it. Every zip stays until the report phase prunes them. The
item's actions live in `item-<n>.js` in the run folder: one function of
`page` in the shape `run-code` takes. Build it with the script builder,
`node "<skill dir>/scripts/page-script.mjs" make "<run folder>" item-<n>.js - <<'EOF'`
with the inside of the function, never with `cat >`: it adds the run's
shared helpers the script calls, from `<run folder>/lib/`, and checks
the syntax (`references/run-helpers.md`, which says what goes in
`lib/` and the rules that keep a helper from deciding a result). Bash
starts at the repo root and only `<pw>` changes into the run folder, so
every run folder file outside a `<pw>` call is named by its absolute
path. Run it with `<pw> -s=<browser> --raw run-code --filename item-<n>.js`:
paths inside a `<pw>` call resolve in the run folder, the zip path too,
since the wrapper starts the browser there. The whole function the
builder writes, of which you give the lines inside the braces:

```js
async page => {
  const log = [];
  const total = () => page.getByRole('status', { name: 'Cart total' }).innerText({ timeout: 5000 });
  log.push('before: ' + await total());
  await page.getByRole('button', { name: 'Add to cart' }).first().click();
  await page.getByText('Added to cart').waitFor({ timeout: 10000 });
  log.push('after add: ' + await total());
  log.push('badge: ' + await page.getByRole('link', { name: /Cart/ }).innerText({ timeout: 5000 }));
  return log.join('\n');
}
```

What the function returns is the item's evidence line: measure inside
the script, return the measurements, never eyeball. Setup an item needs
and later items reuse (a record, a setting, a second party) goes in
`item-<n>-setup.js`, or `setup-<what>.js` when several items share it,
so the test script stays the test. An item that uses two browsers has
one script per browser, `item-<n>-<name>.js`. The scripts are the item's
repro: the audit reads them for their locators and helper calls, the
re-test may replay them as a second run, and a repro clip starts from
them. The CLI's recorder (`recording-start`) is not used: its output
cannot always replay, and it says nothing the script does not.

**Acting.** Most of a page is DOM: panels, dialogs, menus, lists,
forms, the toolbar. There, find controls by role and visible name:
`<pw> -s=<browser> find "Save"` searches the current snapshot and
returns the matching nodes with their refs and, for a control with
options, the options. Act with `click e12`, `fill e5 "text"`,
`select e7 "Premium"`, `press Enter`, `upload ./file.pdf`, or with a
locator string (`click "getByRole('button', { name: 'Save' })"`) for
exploration and one-off steps. Inside a script the same locators are
`page.getByRole(...)` and `page.getByPlaceholder(...)`. Each CLI action
waits for its target and prints the page URL, the title, a console error
count, the path of a fresh snapshot, and the Playwright line it ran.
Never `cat` a snapshot file: it is a few thousand tokens of tree, and
`find` answers presence, absence, and an option list without it. When a
whole screen state matters, save
`--raw snapshot --filename=item-<n>-after.yml` in the run folder and
`diff` it against a before file taken the same
way, both by absolute path
(`diff "<run folder>/item-<n>-before.yml" "<run folder>/item-<n>-after.yml" | head -40`).

Some surfaces show nothing to the snapshot: a canvas, a custom input,
a list that renders only the rows on screen. `<notes>` App quirks says how this app's such surfaces are
read and aimed at, often through a helper script of the config's
`browser.helpers`; the helper runs in every page the wrapper's browsers
open (the CLI config file above), and its header lists its calls.
Follow the note: read inside `page.evaluate` in a script or through
`--raw eval`, click a point with `page.mouse.click(x, y)`, and type
with `page.keyboard.type`, since a `page.locator` never reaches such a
surface. With no such note, read what the page does expose (text,
attributes, the network, a value the app stores), and take a screenshot
only where the claim is visual.

**Evidence, text first.** After the step that should change something,
take the observation from the page, never from memory. On a surface the
snapshot cannot see, through a helper or `--raw eval`. Elsewhere:
`--raw eval "document.body.innerText"` measured inside the expression,
since `eval` prints its value JSON-encoded on one line
(`--raw eval "document.body.innerText.split('Saved').length - 1"` for a
count, `--raw eval "document.body.innerText.slice(0, 2000)"` for a
bounded read, and `| grep -q` on the raw output only for presence);
`--raw eval` for an exact value (a count, a data attribute,
`el => getComputedStyle(el).fontWeight` with a ref); `find` for a
message or a row. Write one sentence of what changed on the screen since
the step before, from that text, into the run record (below) before
deciding the mark. Below the UI: `requests` lists every request since
the page loaded, numbered, and `request <n>` shows one with its body, so
a failing API call's error is read there, never guessed;
`console error` lists the errors. A screenshot
(`screenshot --filename=item-<n>.png`, then the Read tool on
`<run folder>/item-<n>.png`) only for a visual claim or as the evidence
behind a ❌: an image is the most expensive thing a run puts into this
context.

**Waiting.** An action waits for its own target, nothing more. A result
that arrives later (a toast, a row after a background job, a record
leaving a pending state) is waited for with
`run-code "async page => { await page.getByText('Saved').waitFor({ timeout: 15000 }); }"`.
For the slow ones, use a `qa-wait.sh` call (`references/stack.md`,
Waits: exit 0 once the check passes, 124 at the bound) whose check reads
the value with `<pw> --raw eval`:

```bash
bash "<skill dir>/scripts/qa-wait.sh" 300 '<pw> -s=<browser> --raw eval "document.body.innerText" | grep -q Completed'
```

In a subagent, and in a re-test session, the `qa-wait.sh` call runs in
the foreground, its bound under 580 s and the Bash tool's timeout
raised above the bound (the tool allows at most 600000 ms); only the
orchestrator of a full run waits in the background, on a task whose
description starts with `qa-wait:`.
Never wait with a fixed sleep and never by taking a screenshot. A
message that hides itself is watched from before the action: a
`run-code` that installs a MutationObserver on the region, appends every
text it shows to `window.__qaSeen`, and returns at once; then the
action; then `--raw eval "JSON.stringify(window.__qaSeen)"` reads what
showed. A `run-code` blocks until its function returns, so one that
waits ten seconds sees nothing of an action sent after it. Inside a
script, a click or a keystroke on a surface that offers no element to
await (a canvas, a custom input: `<notes>` App quirks) is
followed by a short settle (`page.waitForTimeout(500)`) before the next
read; that is the one fixed wait this section allows.

**Holding requests.** An item that holds requests with `page.route` (to
catch a state mid-load) writes the hold so it always ends. Keep each held
route in a list and leave it paused, so the handler awaits nothing; bound
every wait (`Promise.race` with `page.waitForTimeout(ms)`, or a
`{ timeout }`, never `timeout: 0`); and in a `finally`, let later matches
straight through, continue every held route, and only then
`page.unroute(pattern, handler)`, itself raced against a timer.
`page.unroute` takes the handler as its second argument: an options
object there removes nothing and leaves the route on the page for later
items; `page.unrouteAll({ behavior: 'ignoreErrors' })` drops them all.
Three traps hang a hold: a handler that awaits a release promise (a
request matched after the last release stays held), no `finally` (a
failed step leaves the holds on the page), and the closing
`page.unroute`, which Playwright sends with no timeout. `page.evaluate`
has no timeout either. The shape, with a condition that may never come
(`<baseURL>` written out):

```js
async page => {
  const PAT = '**/api/orders**';                     // the requests to hold
  const held = []; let done = false, sawHold;
  const firstHold = new Promise(r => (sawHold = r));
  const hold = route => { if (done) return route.continue().catch(() => {}); held.push(route); sawHold(); };
  await page.route(PAT, hold);
  try {
    await page.goto('<baseURL>/orders', { timeout: 15000 });
    const gotHold = await Promise.race([firstHold.then(() => true), page.waitForTimeout(10000).then(() => false)]);
    const shown = await page.getByText('Loading orders').waitFor({ timeout: 5000 }).then(() => true, () => false);
    return JSON.stringify({ gotHold, held: held.length, shown });
  } finally {
    done = true;                                     // later matches go straight through
    for (const route of held) await route.continue().catch(() => {});
    await Promise.race([page.unroute(PAT, hold), page.waitForTimeout(5000)]);
  }
}
```

**The run record** is `<run folder>/run-record.md`, one block per item,
appended after the item's last action and the health check (the run
brief's "After every item") and before its mark is decided (on a failing
health check, no block: the run brief's `STACK DOWN`):

```markdown
## <n>. <the item's first words>
- Browser: qa-<TICKET>-<name> (and qa-<TICKET>-<name2>)
- At: <ISO time the item started>
- Data: <names and ids created or used; under DATA WRITES: sandbox, every row written outside the app, by table and id>
- Observed: <the one sentence of what changed, then each exact value measured, with its condition>
- Outside the checklist: <only when the item's steps showed the app going wrong in a way the item does not claim (the run brief's mode `run`): the starting state, the actions, what the screen showed; the line left out otherwise>
- Console errors: <count, or the first line of each>
- Server errors: <first line of each error a server response carried during the item, from `requests` and `request <n>` (an error body, a 5xx), and from a log only where `<notes>` says where it lives> | none
- Script: item-<n>.js (and its setup scripts) · Trace: traces/item-<n>.zip
- Screenshot: item-<n>.png (<why one was needed>) | none
```

A two-browser item names both scripts and both zips:
`- Script: item-<n>-<name>.js, item-<n>-<name2>.js (and their setup scripts) · Trace: traces/item-<n>-<name>.zip, traces/item-<n>-<name2>.zip`,
and an audit block the same with `audit-item-<n>`. Each served-code
check a subagent runs goes in as its own line,
`## served <ISO time>: ok` or `## served <ISO time>: missing` (the run
brief's Served code).

Each block goes in with one call,
`cat >> "<run folder>/run-record.md" <<'EOF'` with the whole block and
`EOF`, never line by line, so the blocks of parallel subagents never
interleave. `Server errors:` comes from what the browser saw; a log is
read only where `<notes>` says where it lives, never a terminal the user
keeps. Every item a dispatch lists runs. An item with no block yet keeps
the plain names. One that already has a block (an earlier dispatch's, a
fought ⬜, an item of a subset re-run, an item re-run after
`HOLD (branch changed)`) runs again under a new block below the old
one. Its heading ends `(r<j>)` (`## <n>. <first words> (r2)`): `j` is 2
for the first repeat, then the next number not yet used for that item.
Its scripts, zips, and step log take the same `-r<j>`. An item's last
block is the one its mark rests on. The audit's blocks carry their own
headings (the run brief).

`run-record.md` also tells a run subagent where its interrupted work
stopped, and that is all it tells it: a heading already there
(`grep -n '^## <n>\. ' "<run folder>/run-record.md"`) never lets it
skip an item its dispatch lists. In a subset re-run only the blocks
below its `subset re-run at <new sha>` heading count for where that
work stopped,
and a dependency's Data and Script lines are read from its last block
wherever that sits.

The verdict list (step 6) keeps its exact shape; the run record is where
the evidence lives, and the audit's thin-✅ rule reads it: an item whose
Observed line is empty or generic ("looked fine") is re-run there.

**Each run subagent closes its browsers** before it returns
(`references/run-brief.md`), so a browser lives only as long as its
group; a re-dispatch opens it again with the sign-in line. The audit
opens its own (`qa-<TICKET>-audit-<name>`, or
`qa-<TICKET>-audit-g<k>-<name>` for a parallel audit group), which close
the same way, and the report phase closes by name any still open at the
end. Never `close-all`: it would close browsers the user may be driving
elsewhere.

## 1. Locate the checklist

The checklist is always this run's step 1 digest, the file your
dispatch names (`step-1-digest.md`). Run that list, in its order, with
its wording. If that file is missing or empty, raise
`HOLD (digest missing)` and ask the user to paste the step 1 digest back
(a lead returns it, `references/lead-brief.md`). The orchestrator quotes
their paste in the `RESUME` it sends you again; write it to
`step-1-digest.md` before anything else. Never invent a list and run it
unannounced. When phase 3's stale guard sends a subset of the
checklist's items back (with the note "subset re-run"), re-verify and
run only those. Append the heading `## subset re-run at <new sha>` (the
short HEAD the subset runs on, its fresh `Run on:` sha) to the run
record in one `cat >>` call. Dispatch only those items the way step 3
below does, with that heading in the dispatch, and check their coverage
below it. Substitute the new verdicts into the whole list under a fresh
`Run on:` line, and the subset re-run's `OUTSIDE` lines into "Found
outside the checklist" as phase 3's stale guard says, and carry on with
the audit that asked: nothing is written as a deliverable or returned,
there is no step 7 hand-off and no STEP flip, and the audit is still in
progress.

The digest carries execution context inside each bullet: the mechanism
the test guards, preconditions, where the evidence lives. That context
decides how an item is tested and what proof is collected, which is why
the run subagents read the whole numbered checklist (step 3); it is not
extra test steps, and verdicts attach to the tests themselves.

Before step 2, check the ground once. First the stack: `<loader> health`
from the repo root. Any `FAIL` line (exit 2) means the stack needs the
orchestrator now, not after a subagent has read the diff: return
`STATUS: stack` with the `FAIL` lines, and the orchestrator checks the
stack by `references/stack.md`, repairs it in place or asks the user,
and sends you again. When your dispatch already says `STACK: down`,
every item is ⬜ with "stack was down" instead. When it says
`ready page: <status> for <user>` (one entry per user), that user's
sign-in cannot reach a ready page (`references/stack.md`, When it
fails): send no item that needs that user, so no subagent opens it and
no `ERROR` re-dispatch follows. An entry that ends `: migration <name>
not applied` makes each such item ⬜ with `migration <name> not
applied`, and nothing more. An entry that ends `: account` (a 401 or
403 that is that user's account, the codes below) makes each such item
⬜ with `the ready page answers <status> for <user>: re-seed <user> or
fix its users.list entry`, and nothing more. Any other makes each ⬜ with `the ready page
answers <status> for <user>`, and gives that user one X line under
"Found outside the checklist", in step 6's form: `X<k>. Signed in as
<user>, open the ready page <ready path>, then check the status it
answers (<loader> smoke <user> prints it). (seen by the ground check)
❌`, with two indented lines: `Expected below 400, got <status> (<the
smoke's line>)`, and `Log: <the log lines alerts.log holds for it>` (or
`Log: none`). Step 3 attributes it as any X line, from those lines. Exit 5 (no usable
config) is `HOLD (config unusable)`, with the step: run `/flawless:setup`, or
fix what `<loader> check` prints. Then the branch: the digest's title
must name the branch that is checked out (`git branch --show-current`),
or a PR whose head branch is the checked-out one (`references/hosts.md`,
The PR for this branch). If it names another one, the stack is serving
code the digest does not describe, and re-verifying cannot fix that:
raise
`HOLD (branch not checked out)` and ask the user to check it out (a lead
returns it). This skill never checks out.

## 2. Verify the checklist against the code first

**Skip this step when the stale guard passes**: the checklist is the
step 1 digest, produced in this run, and the current HEAD
(`git rev-parse --short HEAD`) still matches the `HEAD:` line in its
header (a prefix match: the two may differ in length), and
`tree-id.mjs compare` names no edit (local-qa.md, The served code). A digest without
that line is always re-verified; that costs one subagent and nothing in
this context. This run's digest was verified adversarially in pipeline
step 1; a second look adds ritual, not independence (the audit, phase 3,
is the independent check). Go straight to step 3.

Otherwise (new commits moved HEAD, or an edit, which before any item ran
is kept with no HOLD), `renew` the identity file (after an edit the run is
a dirty one from here on) and check every item against the
branch's actual diff, `git diff <base sha>...<sha>`, `<sha>` the HEAD
sha this run records, plus the edits as they are now. Checklists drift: an
item may test behavior the branch does not change, describe a button
that got renamed mid-review, or miss that scope was cut. Running a wrong
item wastes the whole pass and produces a false ❌. Run the check in one
fresh-context subagent, so the diff and file reads stay out of this
session. Its dispatch carries:

- the list;
- the repo path;
- `<sha>` and whether the working tree was clean or dirty when the run
  started;
- the base sha `<base sha>` and the base branch's name;
- the PR number when there is one;
- the run brief's code-read rule (Reading code) in its own words, whose
  `BRANCH CHANGED` return maps as step 3 maps that code;
- the conventions of phase 1's steps 6 and 7b, in its own words, as
  four bullets:
  - a **Regression:** bullet's code intent is the base's own behavior,
    read at the merge base (`git show <base sha>:<file>`);
  - an expected result whose source is `ticket`, `PR`, `commit or
    doc`, or `standard` is never
    rewritten toward the code, and that item runs as written and is
    expected to fail;
  - no expected result is rewritten to accept broken output in text the
    UI shows a reader (markup or code shown as text, a placeholder
    value, lost or garbled text; never an API, database, or log read or
    a view meant to show code);
  - a variant's expected result is its parent's, never rewritten toward
    a check in the code that makes its way or its data behave
    differently, unless the ticket, the PR, a commit message, a comment
    at the check, or a test that pins that side says so, naming the
    variant's own way in or data.

Its dispatch names the agents file where it writes its evidence,
`<run folder>/agents/run-checklist-verify.md`, with `-r<j>` added when
that path already exists (a subset re-run). The run folder is the one
the browser section names (above); in a subset re-run it is the first
run's. `mkdir -p` its `agents/` first. It returns only the corrected
list plus one line per change (`none` when nothing changed), then
`FILE: <that path>`. No brief file carries these rules, so its dispatch
states them in its own words: the return block after a `RETURN` line,
the closing `.done` marker and the one-line `FILE:` reply of SKILL.md's
Subagent returns paragraph, and its refused-write fallback (touch the
marker, return everything inline, in full, say so in one line, never
write the file some other way). A refusal notice is checked on disk
first; a return with a field missing is re-dispatched as that paragraph
says, and a refused one with no complete block on disk never is.

- Fix wording that no longer matches the code (real labels, real routes).
- Drop items that test things this change does not touch. A variant
  (flow name ending `(variant: <kind>)`, phase 1 step 7b) goes with its
  parent: dropping the parent drops its variants. Keep a variant's
  `(variant: <kind>)` tag as it is, since the numbering of step 3 and
  the audit read it.
- If you correct anything, name each corrected item, what changed, and
  why, one line each, under `NOTES` in your return, so the user sees it
  with the verdict list. Then continue straight into step 3.

## 3. Dispatch the run subagents

Run subagents run the items, in the CLI browsers of the browser section
above: each item scripted, traced, and with its evidence written to the
run record before its mark is decided. Before the first dispatch:

1. Confirm the stack is healthy (`<loader> health` all `ok`; the run
   subagents check the page).
2. Run the "Once, before item 1" block and see its wrapper answer (a
   subset re-run keeps the wrapper and only proves it again,
   `<pw> --help | head -1`).
3. Create an empty `<run folder>/alerts.log` (`touch`) when it does not
   exist.
4. Pick the served-code marker (below).
5. Number the checklist 1 up as step 2 left it (corrected or not), in
   list order.

Those numbers name the items in every dispatch, block, and return from
here on. The digest holds variants (`phase-1-digest.md`, step 7b). A
bullet whose flow name ends `(variant: <kind>):` takes no number of its
own but its parent's, the nearest bullet above it that is not a variant,
with `v1`, `v2` added in list order (`7v1`, `7v2`). Its files and block
use that id where an item's use its number (`item-7v1.js`,
`## 7v1. <first words>`). Write the numbered checklist once to
`<run folder>/checklist.md`: the digest's
header lines, What it's for, the Watch out and Mismatch lines, and every
item with its number. The run subagents read it there, so no dispatch
carries it pasted in. A subset re-run (step 1) goes through this same
dispatch and keeps the first run's item numbers, but writes the
checklist again, only the touched items in the wording its
re-verification left, to `<run folder>/checklist-<new sha>.md` and names
that file instead.

**The served-code marker.** `references/local-qa.md`, The served code,
says how the pair is picked: one file the branch changed and a string
the branch added to it, checked once here with
`<loader> served <file> <text>`. Exit 0: that pair goes into every
dispatch. Exit 2 for every file tried, or `<loader> get app.servedMarker`
printing `null`: the marker is `none`, and the git check stands alone.
Exit 5: `HOLD (config unusable)`, as in step 1.
Exit 1: the app does not serve the branch's code now, and no item can
run until it does: `HOLD (branch changed)` before any dispatch, as the
codes below say. When the config's `app.servesWorkingTree` is false,
the app serves a build older than the branch, and the user's step is to
rebuild or restart it with the config's `app.start`.

**Groups.** The default is one run subagent for the whole list, in list
order. A variant always runs in its parent's group, right after it,
since it reuses the parent's setup, and a variant that runs as another
user brings that user into the group when you split. Split into several
groups only when their items use disjoint users, or the same user with
nothing another group's items create, change, or read (a record, a
setting, a list, a count, a notification); items that share any of that
stay in one group, in list order. When unsure, one group: a split whose
groups share state gives false results, and no saved hour is worth one.
The groups also fit the browser cap: each gets a share, `BROWSERS: <m>`
in its dispatch, and the shares in flight add up to at most your
dispatch's `BROWSERS:` (`references/lead-brief.md` says how a share is
sized). When the split finds more disjoint sets than that allows, merge
sets into fewer groups, or queue the extra groups through the lead
brief's rolling queue, each going out as a share frees; an item needing
more browsers at once than the whole cap goes alone
(`references/lead-brief.md`). Merging is safe: a group runs its items
one after another and closes a user's browser once its remaining items
no longer need that user, so two disjoint sets in one group need no
larger share than their largest item. Too many groups at once open more
browsers than the machine holds: it swaps hard, and the app's own
resources give out partway through the run,
which turns healthy items into false failures. Parallel groups take the
group browser names of the browser section (`qa-<TICKET>-g<k>-<name>`),
their own state files, and their own data prefix, and share one
`traces/` folder, which is safe because every zip is named after its
script.

**Dispatch.** Each group is one subagent, sent with the Agent tool, the
groups side by side (in one message, or through the rolling queue,
`references/lead-brief.md`), general-purpose type, no worktree. Its
prompt opens "Read `<skill dir>/references/run-brief.md` in full first
and follow it, in mode `run`", then the fields below, and nothing of
this session's own:

- the numbered checklist's path, `<run folder>/checklist.md`, and this
  group's item numbers;
- `SKILL DIR: <skill dir>` (absolute), the repo root, `NOTES:` the
  `<notes>` path (or `none`), `<baseURL>`, and each of the group's
  users' `<ready path>`, each a bare path;
- `ALLOWED STATUSES:` each of those users whose `ready.allowStatus`
  (else `app.ready.allowStatus`) lists any, with them
  (`ALLOWED STATUSES: owner 404`), or `none`;
- the branch, the HEAD sha this run records (the served-code check and
  every code read compare against it), whether the working tree was
  clean or dirty when the run started (your dispatch's
  `WORKING TREE:`, with its identity file), the base sha `<base sha>`, the served-code marker
  pair (above) or `none`, and the ticket id;
- the run folder and `<pw>`;
- the browser names: with one group, one for every user in the config's
  `users.list` (the subagent opens only those it needs); with several,
  one for every user the group's items may need; each with its user id
  and its state file, and marked not open (every browser subagent closes
  its own before it returns); `--headed` only when the user asked to watch
  (your dispatch's `HEADED: yes`);
- `BROWSERS: <m>`, the group's share of the browser cap (Groups, above);
- `LIB:`, the run's shared helpers so far, as `references/lead-brief.md`
  says (Browser subagents and `lib/`);
- the data prefix every record the group creates starts with:
  `QA-G<k>-`, `QA-G1-` when one group runs;
- `DATA WRITES: read-only` or `sandbox`, as your dispatch has it, and,
  when the config sets one, the `data.dbRead` command
  (`<loader> get data.dbRead`);
- `<run folder>/alerts.log`;
- the agents file, `<run folder>/agents/run-group-<k>.md`, with `-r<j>`
  added whenever that path already exists (a re-dispatch, a subset
  re-run), so no dispatch writes a path an earlier one wrote;
- for a subset re-run, its `subset re-run at <new sha>` heading;
- for a re-dispatch, the earlier agents file path, the item numbers
  whose blocks hold data this group's items need, the setup scripts to
  reuse, and, for a ⬜ being fought, its reason and what was tried.

A run subagent does the first pass and fights every ⬜ (step 4) before
it returns. Its return is one line per item and nothing else:

```text
<n>. <the item's first words> | <✅, ❌ or ⬜> | <one clause> | <script>, trace <name>
```

The clause is, for a ❌, `Expected X, got Y (where)`; for a ⬜, the
reason a skeptic would accept; for a ✅, the value measured. `<name>` is
the trace's name, its zip's file name without `.zip` (`item-3`). An item
whose steps showed the app going wrong outside its claims carries, under
its line,
`OUTSIDE <n>: <the block's heading> | <the starting state, then the actions> | Expected <X>, got <Y> (<where>)`
(the run brief's mode `run`); step 5 takes those. A subagent that stops
early adds `NOT RUN: <item numbers>: <code>`. The return ends with
`FILE: <agents file>`. Trace names for pruning come from these lines and
the run record's Trace lines, never from a directory listing. The
techniques that turn a ⬜ into a verdict (other users in a
second browser, email, below the UI, test data, pre-existing behavior,
the app's quirks, and the rule for an item that needs the user) are in
`references/run-brief.md`.

**Waiting** for run subagents happens as the lead brief says, and
nothing touches the stack while a subagent is mid-item, except the
orchestrator's repair after a stack flag (`references/stack.md`). Once
they have returned, explain once what broke, as
`references/stack.md`'s Server errors section says, from the run
record's `Server errors:` lines and `alerts.log`: the explanation, in
plain language, goes under `NOTES` in your return, and a stack problem
that stopped items goes under `BLOCKED` with what `alerts.log` showed.

**Media notes.** When your `INPUTS` name a media reader's notes file
(one or two, each handled the same way), read it once: before the first
dispatch, or, when it is marked `(read it when it exists)` and does not
exist yet (the reader is still running), once your run subagents have
returned. You never read the media itself (`references/lead-brief.md`).
Then set what the notes show against the verdicts: each
failure or difference a demo shows (a spinner that never ends, a label
that reads otherwise) gets one line under `NOTES` saying whether the run
saw the same, and on which item; what the demo shows working needs no
line. A `USER` line saying what a recording shows (one the run could not
watch) is set against the verdicts the same way.

**On return.** Run the served-code check once (`references/local-qa.md`,
The served code: the git check, and the marker when there is one); a
miss is `HOLD (branch changed)`. Then check coverage: `run-record.md`
has a block for every item of the group
(`grep -n '^## <n>\. ' "<run folder>/run-record.md"`; for a subset
re-run, only below its `subset re-run at <new sha>` heading; for an item
that already had a block, a new `(r<j>)` one), and the return has one
line per item. Items a return left out go to a fresh run subagent with
the re-dispatch fields, after the mapping below when the return carried
a code. A return with no item lines at all (empty or an error, with no
complete block on disk), or with a named field missing, is re-dispatched
as SKILL.md's "Subagent returns" says, and its items are ⬜ only when
the last try fails too. A return that is only the refusal notice, with
no complete block on disk, is never re-dispatched: its items are ⬜,
`refused by the model`. A return that has item lines but stopped early is
mapped by its code (below); a second stop on the same items (a served
code check that then passes is none) makes them ⬜ with the reason. The codes map this way:

- `STACK DOWN` (`<loader> health` printed a `FAIL` line, the app did
  not answer, or every signed-in call failed): the lead brief's Stack
  down mid-step. The orchestrator repairs while you wait, and you
  re-dispatch the missing items; only when that wait ends without a
  repair do you return `STATUS: stack` with the missing items, and the
  orchestrator runs `references/stack.md`'s When it fails and sends you
  again. Never mark an item ❌ for a dead stack: items that cannot run
  because it stayed down are ⬜ with "stack was down".
- `BRANCH CHANGED` (the served-code check found another branch or sha,
  or the marker not served, or a code read found the tree changed under
  it): run local-qa.md's served-code check yourself. It passes: send the
  rest again. Else `HOLD (branch changed)`, as that section says.
- `CLI MISSING`: `HOLD (Playwright CLI missing)`; `CHROMIUM MISSING`:
  `HOLD (Chromium build missing)`; each with the step the browser section
  gives. `ERROR no usable config`: `HOLD (config unusable)`, as in step 1.
- `ERROR`, or a ⬜, whose reason is a user's ready page failing (at the
  sign-in line or before the first item) while `<loader> health` passes,
  and that no Known failures row matches: run `<loader> smoke <user>`
  yourself, once per user. An `answered <status>` line that
  `references/stack.md`'s ready page bullet takes, under its conditions
  (a 401 or 403 only when the diff touches that route, its guards,
  roles, permissions or the sign-in): send the rest of the `NOT RUN`
  line again, without that user. That user's items are ⬜, and your
  return carries `BLOCKED: ready page: <status> for <user>: <the smoke's
  line>`, which adds that user to every later lead's `STACK:`. When the
  log lines `<notes>` names for that moment name a column or a table a
  migration of the branch adds, and your `MIGRATIONS:` line does not
  list it as applied, the items are ⬜ with `migration <name> not
  applied`, no X line is filed, and the `BLOCKED` line ends `: migration
  <name> not applied`. Otherwise they are ⬜ with `the ready page answers
  <status> for <user>` and get the X line as Before step 2 says, its
  `Log:` line from those log lines. A 401 or 403 the bullet does not
  take is that user's account: a step for the user's hands (a re-seed,
  or that user's entry in `users.list`) that blocks only that user's
  items, never a HOLD and never a pause. Send the rest of the `NOT RUN`
  line again, without that user; that user's items are ⬜ with `the
  ready page answers <status> for <user>: re-seed <user> or fix its
  users.list entry`, no X line is filed, and your return carries
  `BLOCKED: ready page: <status> for <user>: account: <the smoke's
  line>`, which adds that user to every later lead's `STACK:`. Only
  when that user is the default user (`<loader> get users.default`),
  whose page every ground check opens, return `STATUS: stack` with the
  smoke's line: the ground check fails then too, and `stack.md`'s
  Everything else holds on it. Any other result: the code it is, as
  below.
- `ERROR <symptom> (Known failures: <the row's symptom words>)`, or a ⬜
  whose reason quotes such a row: once every subagent in flight has
  returned, the row's fix. A row whose step is the driver's is applied
  in the re-dispatch; any other row (the user's, or a symptom an
  `app.repairs` entry matches) goes back to the orchestrator as
  `STATUS: stack` with the row, and the orchestrator applies the repair
  in place or asks the user, then sends you again. Then one re-dispatch
  of those items; still failing, ⬜ with the symptom. When your
  `RESUME` says no pause for that row, there is no `stack` return and
  no re-dispatch: those items are ⬜ with the row at once
  (`lead-brief.md`, When you stop).
- Any other `ERROR <what>`: one re-dispatch of the missing items, then ⬜
  with that reason.

A HOLD is raised once the subagents in flight have returned. With parallel
groups, a `HOLD (branch changed)` from one group covers them all, since
they run on the same served code. When the user answers, the missing
items go to a fresh run subagent. After an answered
`HOLD (branch changed)`, or a miss that was gone when you looked, that subagent also re-runs, under the run
record's `(r<j>)` rule, every item whose `At:` is after the last passing
check before the miss, since those may have run on other code. The last
passing check is the last `## served <ISO time>: ok` line before the
`missing` one; on a miss found by the on-return check, it is that
group's last passing check. With parallel groups, the other groups'
items after the miss re-run too. When the user answers with the branch
back at a newer sha (they pulled or committed), or kept their edits,
that is new code, never
a loop on `BRANCH CHANGED` (local-qa.md, The served code). Before any
re-dispatch, step 2 runs again against it (the stale guard:
the checklist re-verified against the moved diff), and that sha and the
new identity file become
the recorded ones every later dispatch carries. The earlier items kept
edits touch run again here too. The verdict list's
`Run on:` line keeps the sha this run started at, so the audit's stale
guard (phase 3 step 1) re-runs the earlier items the new commits touch.
The return lines are what step 6 is built from: the mark, and for a ❌
or ⬜ its clause as the indented line.

## 4. Fight every white box

Every run subagent, after its first pass, retries each of its ⬜, at
most twice, by a route the earlier tries did not use (the run brief):
it never reports the first pass and stops. A ⬜ that
survives must carry a reason a skeptic would accept: "needs the user's
phone", not "could not test". A permission denial is one: a ⬜ that
reads `blocked by a permission denial: <the command>` is never sent to
be fought, since a refused tool call is never tried again in other words
or through another tool, and the command goes in your `BLOCKED` lines so
the user can allow it and re-run. Read each ⬜'s clause on its return line;
one a skeptic would not accept goes, once and in the same turn, to a
fresh run subagent told to fight it, with step 3's re-dispatch fields
(the earlier agents file holds what was tried). A ⬜ whose reason is
`needs <user>, not in my dispatch` is re-dispatched with that user's
browser named; one whose reason quotes a Known failures row gets that
row's fix first, as step 3 maps it. Under `DATA WRITES: sandbox`, a ⬜
whose reason is caution about the local database is never accepted: it
goes back to be fought. A ⬜ that reads
`needs a write to a real person's <field>: ...` is not caution but the
rule of `references/rules.md` (Never a real person's identity data):
like a permission denial, it stands and is never sent to be fought. The
fresh subagent's line replaces the ⬜; a ⬜ it returns stands, with its
reason.

## 5. Caused by this branch, or already broken?

For every ❌, and every `OUTSIDE` line (below), a fresh-context
subagent decides whether the change caused it (send them side by side;
the diff and file reads stay in the subagent): an `attribution` dispatch
(`references/models.md`), re-dispatched on a retry as that file says. Its dispatch passes:

- the item's text and its return clause;
- the heading of its last block in `<run folder>/run-record.md` (the
  subagent reads that block and the scripts the block names, since this
  session holds only the clause);
- the run folder and the repo root;
- the recorded HEAD sha `<sha>` and whether the working tree was clean
  or dirty when the run started;
- the base sha `<base sha>` with the base branch's name;
- its agents file, `<run folder>/agents/run-attribution-<n>.md`, with
  `-r<j>` added when that path already exists (a subset re-run);
- the attribution helper's command,
  `node "<skill dir>/scripts/attribute.mjs" --repo <repo root> --base <base sha> --head <sha>`
  (`--worktree` in place of `--head <sha>` after a dirty start, and
  `--base-uncertain` added when your dispatch's `BASE:` field says
  `base uncertain`, which the dispatch then names too).

It returns only `ATTRIBUTION: branch-caused or pre-existing`,
`HELPER: <the helper's RESULT line>`, and
`EVIDENCE: <one line, file:line>`, then `FILE: <that path>`. No brief
file carries its rules, so its dispatch states them: the return block,
the closing `.done` marker, the one-line `FILE:` reply, and the
refused-write fallback of SKILL.md's Subagent returns. It decides by:

- The cause first: the file:line on the failure's path where the state
  first goes wrong, found by reading the diff
  (`git diff <base sha>...<sha>`) and the code around it.
- The helper before any judgment: it runs the helper on that file:line.
  `introduced` means the line is in a hunk this branch changed:
  `branch-caused`, with no further judgment. `unchanged since base` or
  `needs judgment` (moved code, lines deleted right at the cause, a
  file the branch deleted, spacing that may carry meaning, a file with
  no line diff, a moved-code test that is incomplete (`branch-caused`
  unless the line looks moved from a file it left out), or a base that
  is uncertain, where a hunk may be base
  work the branch merged in and `<base sha>` may be older than the true
  base, so it first reads where the line came from, as
  `references/hosts.md` (The base sha) says):
  does the same failure happen without
  the change? For moved code the helper names an edited copy's base
  line: when the failure comes from what the edit changed (an argument,
  a value, where or when the step runs), it is `branch-caused`. Compare against the base at the merge base, read-only
  (`git show <base sha>:<file>`), never the tip of `<remote>/<base>`
  (once a PR is merged the tip holds the branch's own code,
  `references/hosts.md`, The base sha) and never by checking branches
  out. When the base reaches the old line the same way, it is
  `pre-existing`; when only a hunk of this branch reaches it (an
  exposed fault), it is `branch-caused`. `error` (a cause line the
  helper could not find at head): pick the cause line again once and
  run the helper again; a second `error` goes into `HELPER:` as is, and
  the return counts as one that contradicts the helper (below).
- It reads the branch's code by the run brief's code-read rule (Reading
  code), which its dispatch states. When the run started clean: at the
  recorded sha (`git show <sha>:<file>`), never the working tree; when
  a file it needs differs from `<sha>` in the working tree, and no `skip`
  line of `<run folder>/tree-id.txt` covers it, it returns only `NOT RUN: BRANCH CHANGED` and its
  `FILE:` line. When the run started dirty: it first checks that the
  branch and HEAD are the recorded ones and that the tree matches its
  identity file (`tree-id.mjs compare` prints `same`; a mismatch is the
  same return), then reads the working tree. That return maps as step 3's
  `BRANCH CHANGED` does.

A return whose `ATTRIBUTION` contradicts the helper (`pre-existing` with
a HELPER of `introduced`) is re-dispatched once with the mismatch named;
when it contradicts it again, the finding stays on the main list with the
sub-line `attribution not decided in the run`, and the audit decides it.

Pre-existing failures leave the main list and move to their own
section, "Pre-existing, not this branch". The rule is "remove things
that were not caused by this branch": the verdict on the branch must not
be polluted by old bugs, but the old bugs still get reported. What the
section holds depends on your dispatch's `preexisting` option:

- `preexisting=note`: one line per issue, with how you know it predates
  the change (step 6's template).
- `preexisting=rerun`: the section is not final. Phase 3 re-runs every
  entry of it blind, like a ❌, and attributes it again (base, branch,
  or exposed); a Blocker or Serious one gets a claim sheet and, once
  settled, a ticket draft or a task suggestion for the user (phase 4,
  by `baseBugs`); one attributed to
  the branch or exposed returns to the main list as a ❌. So each entry
  carries its item number and the item's text, and its run record block
  stays as the item's evidence (step 6's `preexisting=rerun` template).

**What the run saw outside the checklist.** Every `OUTSIDE` line a run
subagent returned gets the same dispatch, sent with the ❌ ones (a
subset re-run's `OUTSIDE` lines are the audit's, by phase 3's stale
guard). Two lines with the same actions and the same result, seen in
two items, are one finding, sent once and kept under the first of those
items in list order. Its dispatch passes the `OUTSIDE` line in place of
the item's text and return clause, and the block heading that line
names, telling the subagent to read that block's
`Outside the checklist:` line; the rest as above, with the agents file
`<run folder>/agents/run-attribution-<n>-outside<m>.md` (`<m>` 1 up for
the item's findings, `-r<j>` added as above). A branch-caused one goes
under "Found outside the checklist" in the verdict list (step 6); a
pre-existing one goes to the Pre-existing section, like a pre-existing
❌. With `preexisting=rerun` it goes in as its X line, never as
`Item <n>:`, since phase 3 re-runs every entry there from its own text,
and the item it was seen during tests something else. One whose
attribution fails every re-dispatch goes under "Found outside the
checklist" too, with a second
sub-line, `attribution not decided in the run`, and the audit decides
it, so a bug the run saw outside its items never reaches the report
only as an unaudited line under Blocked.

## 6. The verdict list

Return **the same list**: same order, same wording (as corrected in step
2), with the mark appended at the end of each line. Keeping the list
identical is the point: the audit and the user compare it line by line
against the digest.

```markdown
**Run on:** `<branch>` at HEAD `<short sha>`

- <Original item text, unchanged.> ✅
- <Original item text, unchanged.> ❌
  - Expected <X>, got <Y> (<where, e.g. the exact screen or step>).
- <Original item text, unchanged.> ⬜
  - <Why it cannot be tested here, one line.>

**Found outside the checklist:**

- X<k>. <The starting state, then the actions, written as an item is: the user, the mode, the surface, each step; then `then check <what to look at>`, naming the thing to watch, never its outcome.> (seen during item <n>, block `<heading>`) ❌
  - Expected <X>, got <Y> (<where>).

**Pre-existing, not this branch:**

- <One line per issue, plus how you know it predates the change.>

**Verdict:** <one of the verdict option's two run verdicts: review-gate, Ready for review / Fix before review; greenlight, Greenlight / Return to author; or a none line of the rules below>, <one clause of why>.
```

With `preexisting=rerun`, the Pre-existing section reads instead:

```markdown
**Pre-existing, not this branch:**

- Item <n>: <Original item text, unchanged.> ❌
  - Expected <X>, got <Y> (<where>); pre-existing: <the attribution's evidence line, file:line>.
- X<k>. <Written as under "Found outside the checklist".> (seen during item <n>, block `<heading>`) ❌
  - Expected <X>, got <Y> (<where>); pre-existing: <the attribution's evidence line, file:line>.
```

Rules:

- "Found outside the checklist" holds step 5's branch-caused `OUTSIDE`
  findings and those whose attribution failed, numbered `X1` up in the
  order of the items they were seen during, and is left out when there
  are none. With `preexisting=rerun`, one count runs across this section
  and the pre-existing X lines, so an X number names one finding
  wherever it moves. A line's text is the starting state, the actions,
  and what to look at, never what happened: the audit hands it to a blind
  expectation the way it hands an item's test sentences, and the
  `then check` clause keeps that expectation on the thing that went
  wrong. What happened is the indented line, built from the `OUTSIDE`
  line's `Expected ... got ...` part. The block heading in the
  parentheses is the one the `OUTSIDE` line named. Each counts as a ❌ in
  the Verdict line. An X line never joins a subset re-run (it is not in
  `checklist.md`; the audit re-runs it at HEAD).
- Every ❌ gets exactly one indented line: expected vs got, plus where
  (an X line whose attribution failed carries a second,
  `attribution not decided in the run`, and the ground check's X line
  its `Log:` line, Before step 2). Full repro steps belong in the
  report phase, not here.
- Every ⬜ gets exactly one indented reason line.
- With `preexisting=rerun`, a pre-existing entry keeps its item number
  (step 3) and the item's text, so the audit can re-run it; a
  pre-existing finding outside the checklist keeps its X number and its
  X line for the same reason.
- The evidence behind every mark is in the run record (the browser
  section), never in this list: the audit reads both.
- The Verdict clause counts the items left untestable
  (`3 of 12 untestable`) whenever there are any. When no item could be
  tested at all (every item ⬜), the line reads
  `**Verdict:** none, nothing could be tested`, with the reason. When
  some could, but more than half of the items whose `Source:` is the
  ticket, the PR, or a commit or doc, or that carry a `Plan case:`
  sentence, or more than half of all items, are ⬜, a pass word (Ready
  for review, Greenlight) gives way to
  `**Verdict:** none, most of the change could not be tested`, and
  that line's clause gives `<u> of <N> untestable`, then
  `<s> of <S> items on what the ticket, the PR, a commit or doc, or a test plan case states not tested`,
  then each cause in the product's words with the numbers of every ⬜
  item it left untested. `Fix before review` and `Return to author`
  stay as they are, their clause too. Count the numbered items of the
  checklist, variants included, each by its mark here, wherever its
  line sits (a pre-existing one was seen failing, so it counts as
  tested); X lines are not items. Exactly half is not more than half.
  This is only the run's draft: the audit re-checks the marks and
  settles the verdict by the one ordered table (`comment-formats.md`
  2.2, through its step 7), whose rows 2 and 3 count differently
  (a failure the audit could not re-check counts as untested there).
- The `Run on:` line is the stale guard's anchor for the audit: take the
  branch from `git branch --show-current` and the sha from
  `git rev-parse --short HEAD` when the run starts.
- No em dashes anywhere in the output: a comma, a colon, or a new
  sentence instead.
- The file that carries the verdict list must contain the complete
  list: the audit acts on that list alone.

## 7. Hand off

Write the verdict list to `<run folder>/step-2-verdicts.md` with the
Write tool, and nothing else in that file, then append this step's
stage lines (`references/lead-brief.md`, The stage ledger). Then return, as
`references/lead-brief.md`'s "Your return" says: `STATUS: done`, the
path, the `SUMMARY` counts, and your `NOTES` and `BLOCKED` lines. The
orchestrator publishes the list, flips STEP 2, and sends the step 3
lead; the verdict list is the only deliverable of this step, not the
run's end.
