# The browser: the Playwright CLI

Read by every browser subagent (`run-brief.md` sends it here) and by the
run's own session for the run folder block below. The cases run in
headless Chromium browsers driven through the Playwright CLI the project
config names (`<cfg> where`, its `cli` field: the repo's own Playwright,
or the one `/flawless:setup` installed under `~/qa/.runtime`), never in the
desktop app's Browser pane: its screenshots land in the caller's
context, and nothing else can attach to it. Every browser command is a
Bash call through a small wrapper the run writes once, so artifacts land
in one place whatever the shell's directory is, and no command runs
longer than `PW_TIMEOUT` seconds.

**Who does what.** The run folder block below is the run's own
session's, run once at step 3 of `SKILL.md` before any dispatch (a
retest runs it for its round folder). Opening the browsers, signing in,
the case scripts, the traces, and the run record are the browser
subagents'. A subagent never starts, stops, restarts, rebuilds, or
resets anything: where this file or `stack.md` says the stack needs a
repair, it stops and returns `NOT RUN: <cases>: <code>` (`run-brief.md`'s
Limits), and the run's session acts on the code.

## The run folder, once per run

From inside the checkout (the loader finds the repo by git):

```bash
node "<skill>/scripts/run-folder.mjs" "<run folder>"
```

It reads the config through the loader and writes, in the run folder:
`pw`, the wrapper; `signin.sh`, the sign-in line below as one script;
`handles.tsv`, each seeded user's handle (`stack.md`, The seeded users);
`ready.js` (and a `ready-u<i>.js` for each seeded user whose config
entry has its own ready page), which open the ready page; `dbq`, only
when the config sets `data.dbRead`, which runs one read-only query from
a file, `<run folder>/dbq <file> [<bind params>]` (write the SQL to
`<run folder>/q-<label>-<n>.sql` with a heredoc first; `stack.md`, Below
the UI); the folders
`agents/`, `traces/`, and `.auth/` (the storage states the loader
saves, deleted when the run ends); and `.playwright/cli.config.json`, which gives every browser of
this folder the config's `browser.contextOptions` and its page helpers
(`browser.helpers`, as init scripts, so every page a browser opens gets
them), and the off-machine guard (`.playwright/local-guard.cjs`): a
page that heads to a host that is not this machine, directly or through
a redirect, is stopped before its request is sent, and the navigation
fails with `net::ERR_BLOCKED_BY_CLIENT`; a page found on such a host
anyway is replaced with a page titled "Blocked: left this machine". The `.playwright/` folder also makes the run folder the CLI's own
workspace, so a browser name reaches only the browsers opened from this
folder. It prints `pw: <the CLI's first help line>`, which must start
with `playwright-cli`, and `handles: <handle> = <user id>, ...`; exit 1 means the CLI is missing or too old (step
0 of `SKILL.md` checks this first), exit 3 that the checkout has no
config.

From here `<pw>` means `<run folder>/pw`. The wrapper needs `node` on the
Bash tool's PATH (step 0 of `SKILL.md` checks it) and `perl` for its
timer, which macOS and common Linux systems ship.

## Timeouts

The CLI's client waits for every reply with no timer of its own, so any
command, not only `run-code`, can hang. The wrapper kills a browser
command still running after `PW_TIMEOUT` seconds, 300 unless the call
sets its own (`PW_TIMEOUT=540 <pw> -s=<browser> --raw run-code --filename case-<n>.js`),
prints one line, `pw: TIMEOUT after <n>s ...`, and exits 142; any other
exit and all output are the CLI's own. Run every `<pw>` call in the
foreground with the Bash tool's `timeout` at least 30 seconds above
`PW_TIMEOUT` (330000 for the default): a call that outlives the tool's
timeout is not killed but moved to the background, where it runs on
until the wrapper kills it. The tool's ceiling is 600000, so
`PW_TIMEOUT` stays at 570 or below, and a longer script is split. A Bash
call that chains several `<pw>` calls sets the tool's `timeout` to the
600000 ceiling, or sets `PW_TIMEOUT` on each so their sum plus 30 s
stays under it. `signin.sh` bounds its own steps to fit under that
ceiling: run it with the tool's `timeout` at 600000. A case script never
runs in the background.

## One browser per seeded user

Named `lite-<TICKET>-<label>-<handle>`: your dispatch's label (`c1`,
`r2`, `t1`) and the user's handle (`stack.md`, The seeded users). Two
subagents never drive the same browser name at the same time, and a
subagent drives only the browsers its dispatch names. Opening and
signing in, in one Bash call, with the Bash tool's `timeout` at 600000:

```bash
"<run folder>/signin.sh" lite-<TICKET>-c1-owner 'owner@example.test'
```

With no sign-in (`login: null`) the one browser handle is `visitor`, and
with a sign-in but no users listed it is `user` (`stack.md`, The seeded
users): `"<run folder>/signin.sh" lite-<TICKET>-c1-visitor 'visitor'`.

It signs in through the loader as that seeded user (a fresh storage
state in `.auth/`, its file name keyed to the user), opens the browser (`--browser=chromium`, which the
CLI needs, or it looks for Google Chrome), loads the state, opens the
user's ready page, and waits for the ready signal, then up to 1.5 s
more for an app that moves on a moment later (10 s while it shows
another address, as one that restores its session does). Its last line is
`{"url":"...","onReadyPath":true}`: the ready page, not a redirect to a
sign-in page (a hash router's `/#/login` too), is the login evidence, nothing else is. Exit 2 is a failed
sign-in or a ready page that never loaded, or a refusal that names the
browser: a user not in `users.list`, a browser name that is not
`lite-<TICKET>-<label>-<handle>` for this user (take the handle from
`handles.tsv`), or a browser
already open as another user (close it, `<pw> -s=<browser> close`, then
sign in again). Otherwise run `<cfg> health` to tell a
down stack (`STACK DOWN`) from a sign-in problem (`stack.md`, Signing
in). Exit 1 is a browser that cannot start (`CHROMIUM MISSING` when the
message names a missing build); 142 a step that timed out; another exit
is the CLI's own, with its last lines on stderr. Prefix it with
`HEADED=1` only when the user asked to watch; headless is the default
and what the evidence rules assume. Never sign in any other way, and
never write out how the config's sign-in works.

Before the first case the ready page itself must load with no error
banner: one that does not is a stack problem, never a case's ❌
(`<cfg> health` tells which: a FAIL is `STACK DOWN`; every check passing
with the page failing is the sign-in traps of `stack.md` first, then
`ERROR <the banner or the failure, quoted>` when it stops every case).
A `goto` that fails because the app does not answer (the ready page's in
`signin.sh` too) leaves the browser open: close it by name
(`<pw> -s=<browser> close`) before returning `STACK DOWN`. An `open` that fails naming a missing browser build
returns `CHROMIUM MISSING`; one that cannot find the CLI, `CLI MISSING`.
Two users at once for a multi-party case are two browsers, each signed
in this way, never a sign-out.

To go back to the user's ready page in a browser already open:
`"<run folder>/signin.sh" <browser> '<user id>' --ready`.

A reply of "browser is not open" (a crash, a long gap) is not a failure:
`"<run folder>/signin.sh" <browser> '<user id>' --reuse` reopens it with
the state saved earlier for that same user (a page that then lands on a
sign-in page gets the full sign-in, without `--reuse`). It refuses,
with exit 2, a state saved for another user, one from a run folder
of an older version, which names no user, and any `--reuse` when the
config lists no users and names no default (its login function picks
the user): sign in without `--reuse`, once. Then the case's trace start line
again and the case from its first action, since its trace died with the
browser.

**After a timeout.** Exit 142 means the wrapper killed the command, not
the script: the CLI never cancels a `run-code` whose caller went away,
so the script keeps running in that browser, its routes keep holding
requests, and its calls land in the next trace. Only closing the browser
ends it. In this order: save the case's trace with the stop line
(below), prefixed `PW_TIMEOUT=60` and with its zip named
`traces/<script>-timeout.zip` (skip this when the stop times out too);
`<pw> -s=<browser> close`; then the steps above for a browser that is
not open. Then fix the script, every wait bounded and every hold
released (Holding requests, below), and run the case from its first
action. A subagent that cannot get the browser back stops and returns
`NOT RUN: <cases>: ERROR <what>`.

## Every case is a script and a trace

The trace is started and stopped inside the browser through `run-code`,
never with the CLI's `tracing-start`: that one also films the page as
JPEG frames for as long as it runs. Before a case's first action, the
start line; after its last, the stop line, which writes the whole trace
to one zip, `traces/<script>.zip` in the run folder, then deletes the
browser's working copy of it:

```bash
<pw> -s=<browser> --raw run-code "async page => { await page.context().tracing.start({ name: '<script>-' + Date.now(), screenshots: false, snapshots: true }); return 'tracing'; }"
<pw> -s=<browser> --raw run-code "async page => { await page.context().tracing.stop({ path: 'traces/<script>.zip' }); return 'traces/<script>.zip'; }" && find "$(dirname <pw>)/.playwright-cli/traces" -maxdepth 1 -type f -name '<script>-[0-9]*' -delete
```

In both lines `<script>` is the name of the script being traced without
`.js`: `case-<n>` in a run, `case-<n>-<handle>` for each browser of a
two-browser case (one pair of lines per browser), `rerun-<n>`,
`rerun-<n>-<handle>`, `rerun-x<k>`, or `rerun-x<k>-<handle>` in a
re-run, `replay-<n>`, `defect-<n>`, `defect-<n>-<handle>`,
`defect-<n>-path`, `recheck-<n>`, or `sweep-<k>` in a retest, with
`-r<j>` added for a repeat (below). Keep the timestamp in the start
line: a name used twice appends the earlier recording to the new zip.
The zip holds every action with a DOM snapshot before and after it,
every request the page made with its status and body, and the console.
It holds no picture, so a visual claim still needs its screenshot, and a
call the script makes through `page.request` is not in it, so the
script returns what that call answered. A start that answers "Tracing
has been already started" means a stop line was missed: run it with the
zip named after the case that started that trace (or
`traces/<script>-orphan.zip` when no block tells), then this case's
start line. The browser keeps the bodies it traced in a shared
`.playwright-cli/traces/resources/` that its later zips read from: never
delete it by hand while a browser is open; the output step prunes it.

The case's actions live in `case-<n>.js` in the run folder, one function
of `page` in the shape `run-code` takes, built with the script builder,
`node "<skill>/scripts/page-script.mjs" make "<run folder>" case-<n>.js - <<'EOF'`
with the inside of the function, never with `cat >`: it adds the run's
shared helpers the script calls, from `<run folder>/lib/`, and checks
the syntax (`run-helpers.md`, which says what goes in `lib/` and the
rules that keep a helper from deciding a result). Only `<pw>` changes
into the run folder, so every run folder file outside a `<pw>` call is
named by its absolute path. Run it with
`<pw> -s=<browser> --raw run-code --filename case-<n>.js` (paths inside a
`<pw>` call resolve in the run folder). The whole function the builder
writes, of which you give the lines inside the braces:

```js
async page => {
  const base = 'http://localhost:3000';            // the config's app.baseURL, written out
  const log = [];
  await page.goto(base + '/settings/profile', { timeout: 20000 });
  await page.getByRole('heading', { name: 'Profile' }).waitFor({ timeout: 15000 });
  await page.getByLabel('Display name').fill('LITE-C1-Ann');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Saved').first().waitFor({ timeout: 15000 });
  log.push('after save: ' + await page.getByLabel('Display name').inputValue());
  await page.reload();
  await page.getByLabel('Display name').waitFor({ timeout: 15000 });
  log.push('after reload: ' + await page.getByLabel('Display name').inputValue());
  const r = await page.request.get(base + '/api/me');   // the browser's own session
  log.push('API me: ' + r.status() + ' ' + (await r.text()).slice(0, 200));
  return log.join('\n');
}
```

What the function returns is the case's evidence line: measure inside
the script, return the measurements, never eyeball. Setup that later
cases reuse (a record, a setting, a second user's item) goes in
`setup-<what>.js`, so the case script stays the test. A case that uses
two browsers has one script per browser, `case-<n>-<handle>.js`. The
scripts are the case's repro: a re-run reads them for their locators, a
retest replays the re-run's script on the fix, and a clip of the defect
can start from them. Exploring a screen step by step with the CLI's own
commands (below) is fine; what proves the case is the script.

**Reaching a screen.** `notes.md`'s Screens heading maps the app's main
screens: each one's route, the roles that reach it, the nav link to it,
and what it shows once ready. Go to a screen on the map by its route
(`page.goto('<baseURL><route>')` in a script) and wait for its Ready
signs, instead of exploring to find it; the case's Where line may name
it too. Explore only for a screen the map lacks, or a part of one the
branch changes: there the branch's code wins over the map, and a map
line that turns out wrong goes in your agents file, never a ❌ by
itself.

## Acting

Find controls by role and visible name: `<pw> -s=<browser> find "Save"`
searches the current snapshot and returns the matching nodes with their
refs and, for a control with options, the options; act with `click e12`,
`fill e5 "text"`, `select e7 "Premium"`, `press Enter`,
`upload ./file.pdf`, or with a locator string
(`click "getByRole('button', { name: 'Save' })"`) for exploration and
one-off steps; inside a script the same locators are
`page.getByRole(...)`, `page.getByLabel(...)`, and
`page.getByPlaceholder(...)`. Each CLI action waits for its target and
prints the page URL, the title, a console error count, the path of a
fresh snapshot, and the Playwright line it ran. Never `cat` a snapshot
file: it is a few thousand tokens of tree, and `find` answers presence,
absence, and an option list without it. A page that renders after its
API calls answers `find` with no match right after a `goto`: wait for
its own marker in a `run-code` first. Before you hunt for a flow's
controls in the app's code, look for it in the repo's own end-to-end
tests (`grep -rn '<the flow words>'` in their folder; the Where line
often names the helper): they already hold locators that work.

A step that opens a dialog (leaving a page with unsaved work, a
confirm) ends a script: `stack.md`'s dialog row says how to go on.

Some surfaces are not plain DOM (a canvas, a map, a chart, a
virtualized list): `notes.md`'s App quirks say how to read and aim at
them, and a page helper the config installs may offer calls for it
(the quirks name them). A locator never reaches inside a canvas: aim at
it by coordinates from what the helper or the page reports, with
`page.mouse.click(x, y)` and `page.keyboard.type`.

## Evidence, text first

After the step that should change something, take the observation from
the page, never from memory: `--raw eval "document.body.innerText"`
measured inside the expression, since `eval` prints its value
JSON-encoded on one line:
`--raw eval "document.body.innerText.split('Saved').length - 1"` for a
count, `--raw eval "document.body.innerText.slice(0, 2000)"` for a
bounded read, and `| grep -q` on the raw output only for presence;
`--raw eval` for an exact value,
`find` for a message or a row, or the script's own return. Write one
sentence of what changed on the screen since the step before, from that
text, into the run record (below) before deciding the mark. Below the
UI: `requests` lists every request since the page loaded, numbered
(filter it to the app's own host with `grep -F`, since analytics calls
carry very long URLs), and `request <n>` shows one with its body, so a
failing call's error is read there, never guessed; `console error` lists
the errors, of which the ones the same page logs before the action are
not the case's. A read-only API call or database read (`stack.md`,
Below the UI) proves what the UI cannot show. A screenshot
(`screenshot --filename=case-<n>.png`, then the Read tool on
`<run folder>/case-<n>.png`) only for a visual claim, as the evidence
behind a ❌, or one orientation shot when you first enter a surface: an
image is the most expensive thing a run puts into context.

## Waiting

An action waits for its own target, nothing more. A result that arrives
later (a toast, a row after a background job, a status a job changes) is
waited for with
`run-code "async page => { await page.getByText('Saved').waitFor({ timeout: 15000 }); }"`,
or, for the slow ones, with `qa-wait.sh` in the foreground, the Bash
tool's timeout raised above the bound, which stays under 570 s:

```bash
bash "<skill>/scripts/qa-wait.sh" 300 '<pw> -s=<browser> --raw eval "document.body.innerText" | grep -q Completed'
```

It polls every 2 s until the check exits 0 (exit 0) or the bound passes
(exit 124); `--once <max> '<command>'` runs a command once, bounded.
Never wait with a fixed sleep and never by taking a screenshot. A
message that hides itself is watched from before the action: a
`run-code` that installs a MutationObserver on the region, appends every
text it shows to `window.__qaSeen`, and returns at once; then the action;
then `--raw eval "JSON.stringify(window.__qaSeen)"`. Inside a script, a
short settle (`page.waitForTimeout(500)`) after an action whose effect
no locator can wait for (a canvas, an animation) is the one fixed wait
this file allows. Inside a `run-code` function only `page` is in scope:
`setTimeout` and `URL` are not defined, so a timed wait is
`page.waitForTimeout(ms)` and a path is cut from `page.url()` with
string methods. `page.evaluate` and `page.unroute` carry no timeout, so
a script races them against one (`Promise.race` with
`page.waitForTimeout(ms)`) when they may not return.

## Holding requests

A case that holds requests with `page.route` (to catch a state mid-load)
writes the hold so it always ends: keep each held route in a list and
leave it paused, so the handler awaits nothing; bound every wait
(`Promise.race` with `page.waitForTimeout(ms)`, or a `{ timeout }`,
never `timeout: 0`); and in a `finally`, let later matches straight
through, continue every held route, and only then
`page.unroute(pattern, handler)`, itself raced against a timer.
`page.unroute` takes the handler as its second argument; an options
object there removes nothing.

```js
async page => {
  const PAT = '**/api/items*';                       // the requests to hold
  const held = []; let done = false, sawHold;
  const firstHold = new Promise(r => (sawHold = r));
  const hold = route => { if (done) return route.continue().catch(() => {}); held.push(route); sawHold(); };
  await page.route(PAT, hold);
  try {
    await page.goto('http://localhost:3000/items', { timeout: 15000 });
    const gotHold = await Promise.race([firstHold.then(() => true), page.waitForTimeout(10000).then(() => false)]);
    const shown = await page.getByText('Loading items').waitFor({ timeout: 5000 }).then(() => true, () => false);
    return JSON.stringify({ gotHold, held: held.length, shown });
  } finally {
    done = true;                                     // later matches go straight through
    for (const route of held) await route.continue().catch(() => {});
    await Promise.race([page.unroute(PAT, hold), page.waitForTimeout(5000)]);
  }
}
```

## The run record

`<run folder>/run-record.md`, one block per case, appended after the
case's last action and the health check, and before its mark is decided
(when the health check fails, no block: `run-brief.md`'s `STACK DOWN`):

```markdown
## <n>. <the case's first words>
- Browser: lite-<TICKET>-c1-owner (and lite-<TICKET>-c1-viewer)
- At: <local time the case started, date '+%Y-%m-%d %H:%M:%S'>
- Data: <names and ids created or used, and every row written below the UI>
- Observed: <the one sentence of what changed, then each exact value measured, with its condition>
- Outside the checklist: <only when the case's steps showed the app going wrong in a way the case does not claim (run-brief.md, mode run); the line left out otherwise>
- Console errors: <count beyond the page's own baseline, or the first line of each>
- Server errors: <first line of each error in the logs the dispatch names, from the At time> | none | no logs
- Script: case-<n>.js (and its setup scripts) · Trace: traces/case-<n>.zip
- Screenshot: case-<n>.png (<why one was needed>) | none
```

A re-run's block is headed `## rerun <n>. <first words>` (`## rerun
x<k>. <first words>` for a finding from outside the checklist), a
retest's `## defect <n>.`, `## recheck <n>.`, or `## sweep <k>.`; a
two-browser case names both scripts and both zips on its Script and
Trace lines. Each served-code check goes in as its own line,
`## served <time>: ok` or `## served <time>: missing`, the time in the
At line's format.

Each block goes in with one call,
`cat >> "<run folder>/run-record.md" <<'EOF'` with the whole block and
`EOF`, never line by line, so the blocks of parallel subagents never
interleave. A case that already has a block (a ⬜ you were sent to
fight, a thin ✅, a correction re-run) runs again: a new block below the
old one, its heading ending `(r<j>)` (`j` is 2 for the first repeat),
and its scripts and zips take the same `-r<j>`; so does a case whose
script, zip, or step log an earlier dispatch wrote without a block (it
stopped first). A case's last block is the one its mark rests on.

## Closing

Each browser subagent closes every browser it opened before it returns:
`<pw> -s=<browser> close` for each, by name, each name written out.
Never `close-all`: it would close browsers the user, or another session,
is driving.
