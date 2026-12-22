<!-- Generated from shared/references/clip-runner.md by tools/sync.mjs. Edit the source, not this copy. -->
# The clip runner

`<this skill's folder>` below is the folder of the skill that ships this file, the one whose `references/` holds it. Write it out as an absolute path in every command.

`<this skill's folder>/scripts/clip-runner.mjs` records one clip from one clip script: an mp4 of a defect happening (bug mode) or of something working (pass mode). The bug-video and pass-video skills record with it; heavy-test, lite-test and bugfix-prompt replay with it when they write bugfix prompts (A replay script). No model drives the runner while it records. The pace comes from the script's waits, so a clip is repeatable, and the same script run again on a fix records the green clip. The page is recorded clean, and the clip's frame (the address bar, the steps, the timeline, the verdict) is drawn around it afterwards, in one of two layouts (What the viewer sees); the clean recording stays beside the clip, so the same take can be drawn again in the other layout (Re-making a clip). With `--replay` the runner runs the same script for its verdict only, usually in seconds, with no video (Replay mode), and the replay command in a ticket folder runs one defect's script or a whole cause group's (The replay command).

The runner reads every project fact through the config loader beside it in `scripts/` (`scripts/qa-config.mjs`, see `config.md`): the app's local URL, the Playwright install, the ready signal, and a signed-in browser state for each test user. No clip script and no line of the runner holds a project's sign-in.

## Commands

Run every command from inside the checkout under test: the loader finds the project from the current folder.

```bash
node "<this skill's folder>/scripts/clip-runner.mjs" --check                 # is everything a clip needs in place?
node "<this skill's folder>/scripts/clip-runner.mjs" --selftest              # record the bundled demo page (no app, no config)
node "<this skill's folder>/scripts/clip-runner.mjs" <script.mjs> [flags]    # record one clip
node "<this skill's folder>/scripts/clip-runner.mjs" <script.mjs> --replay   # replay it: the verdict only, no video
node "<this skill's folder>/scripts/clip-runner.mjs" --remake <clip.mp4> [--layout=side|full]   # draw a recorded clip again
```

`--check` prints an `ok` or `FAIL` line per part: the config, with an `ok` line each for the app URL being local, whether the config has a sign-in (it does not sign in; `<cfg> smoke` does) and the clip folder, or one `FAIL config` line in place of those four; Playwright; the browser, only when Playwright loaded; ffmpeg; and the frame page (`scripts/clip-frame.html`, beside the runner). Exit 0 when all are ok, 3 otherwise. `--check --replay` leaves out the ffmpeg and frame lines, since a replay makes no video.

`--selftest` records two clips of the bundled demo page (`scripts/clip-demo/`, a small task list with one planted defect) into a temp folder (or `--out=<dir>`). The self-test needs no config; inside a checkout that has one, it uses the Playwright the loader names. When the bug clip ends with `RESULT: REPRODUCED` and the pass clip with `RESULT: VERIFIED`, the last line is `SELFTEST: ok` and the exit is 0; otherwise `SELFTEST: FAILED` and exit 1. `--selftest bug` or `--selftest pass` records only that clip. `--selftest --replay` (or `--selftest bug --replay`) replays the same scripts with no video and expects the same results. `--selftest` (or `--selftest guards`) also runs the runner's own guards on throwaway scripts against the demo page: a check that finishes no `expect()` (empty, its `expect` in a branch not taken, or not awaited, inside a `toPass` too) is a `SCRIPT ERROR` in both modes, as is a check error the script caught, while real assertions still verify and reproduce; a start page that is the ready page and never gets ready is `NOT RUN`; and, when recording, a recorder that does not start leaves the earlier clip and everything beside it, a finished clip replaces them, is drawn in the layout asked for and keeps its recording and log, `--remake` draws that recording in the other layout beside the clip and refuses a clip with no recording, and `--keep-previous` keeps the earlier files under their time. `--selftest --layout=full` records the same clips in the full layout. The two demo scripts are also worked examples of both modes.

Flags for a clip:

| Flag | What it does |
|---|---|
| `--layout=side` or `--layout=full` | The clip's layout (What the viewer sees). Without it: the project's `options.clipLayout` (`audience.md`), else `side` |
| `--headed` | Shows the browser while it records |
| `--slow=<ms>` | Playwright's slowMo (default 300) |
| `--size=WxH` | The page's size (default 1280x720, or the script's `viewport`). The clip is larger: the frame goes around the page |
| `--keep-previous` | Keeps the last clip, its trace, its recording and its log, renamed with the time the clip was made (`defect-1.20260101-101500.mp4`), instead of replacing them |
| `--no-trace` | No trace.zip |
| `--gif` | Adds a 20 second gif teaser |
| `--out=<dir>` | Writes the clip there instead of `out/` next to the script |
| `--playwright=<dir>` | Uses this Playwright install first |
| `--replay` | Runs the script for its verdict only, with no video (Replay mode) |
| `--help` | Prints the usage |

## What it prints

The run logs `[clip] ...` lines (each step, each check, the sign-ins by user id only), then:

```
RESULT: REPRODUCED | NOT REPRODUCED | VERIFIED | FAILED | SCRIPT ERROR | NOT RUN
DETAIL: <the check's label, the first line of what it found and its Received or Error line, or the error>
CHECK: passed · <label>                      (pass mode, one line per check that ran; the check that stopped the run prints CHECK: FAILED · <label>)
VIDEO: <path>.mp4 (<seconds> s, <MB> MB)     (", a check failed: not for delivery" after a FAILED run, ", not for delivery" after a SCRIPT ERROR; a NOT RUN makes no clip)
VIDEO: none (the run stopped before recording started)
LAYOUT: side | full
GIF: <path>.gif                               (with --gif)
TRACE: <path>.trace.zip
RUNNER: verdict logic <n>                     (the version of the rules that make the verdict; see The replay command)
```

`KEPT:` lines name what `--keep-previous` kept; they print only once the new clip's mp4 is made, since the earlier clip is not touched before then. `WARN:` names on-screen text with a dash. `NOTE:` names a bug clip under 20 seconds, a pass clip with chapters past about 2 minutes, a ready signal that did not show on a start page other than the config's ready page (The page a check judges), a check that passed on a page that answered a 4xx while the app is up (`NOTE: check "<label>" passed on a page that <path> answered <status> ...`: the verdict stands, judged on that page), a check that compares a value the script may have read on a page in error (`... cannot tell whether it came from there`), a sign-in page met as a user whose sign-in the runner cannot judge (`... cannot tell whether the sign-in holds (<why>)`), a check that looked inside a frame on a page where a frame answered an error, a Playwright whose reads the runner cannot watch (a check on a plain value is then judged on the first page and the pages opened since the step before it), a promise the script left running (one of its own Playwright calls, not a runner call or an `expect()`) that failed after a check reached its verdict (`NOTE: a promise the script left running failed after a check reached its verdict, and is not the result: ...`), the hosts off this machine that the page sent writes to or held a live connection with (`NOTE: the page sent writes to hosts off this machine: <hosts>`, a live connection tagged `(live connection)`), or what the earlier user's page sent as it left at a `loginAs()` that had no answer in 10 s (`NOTE: loginAs("<user>"): what the earlier user's page sent as it left (<paths>) had no answer in 10 s ...`).

| Exit | Result | What to do |
|---|---|---|
| 0 | `REPRODUCED` or `NOT REPRODUCED` (bug mode), `VERIFIED` (pass mode) | Judge the result (the skill says how) |
| 1 | `FAILED` (pass mode): a check did not hold | Read `out/<name>.failed.aria.txt` and `.failed.png` |
| 2 | `SCRIPT ERROR`: a step or a wait failed, a check's locator did not resolve, a check caught a failing `expect()` or compared nothing, an `expect()` or a `check()` the script did not await, an error of the script's own before any check reached a verdict, or the script broke a rule of the runner (even when the script caught the error) | Read `out/<name>.error.aria.txt` and `.error.png`, fix the script |
| 3 | `NOT RUN`: something outside the script is missing (a valid config, Playwright, the browser, ffmpeg, the app, a sign-in that works and holds), the app was down or failed on the page a check judged, or its ready page never got ready (The page a check judges), or the mp4 could not be made (the detail keeps the verdict and the clean recording's path). A NOT RUN after recording started makes no clip: the earlier clip keeps its name, and `DETAIL` names the kept clean recording | Fix the environment or ask the user; the script is not the problem |
| 64 | A usage error | Check the command |

The `.aria.txt` file holds the page URL and the accessibility tree where the run stopped. Read it before the screenshot.

## Files

The script lives in `<project home>/tickets/<TICKET>/repros/` (the loader's `where` prints `home`). The runner refuses a script or an output folder inside the repo. Each run writes into `out/` next to the script. The same script's earlier clip, trace, gif, recording and log are replaced only once the new clip's mp4 is made (the new files are made under hidden `.<name>.partial.*` names first), so a run that stops before that (the recorder or trace does not start, the script breaks first, the frame or ffmpeg fails, or the run is cut short) never costs a clip already handed over, with or without `--keep-previous`. A finished clip replaces them whatever its result, so a clip to keep needs `--keep-previous`:

```
tickets/<TICKET>/
  repros/
    replay, .replay/                          the replay command and its copies (The replay command)
    groups.json                               the cause groups that replay group reads (The group file)
    defect-1.mjs, pass-1.mjs, happy-path.mjs  the clip scripts
    out/
      defect-1.mp4, defect-1.trace.zip        the clip, and the trace for a developer (network, DOM, console)
      defect-1.raw.webm, defect-1.events.json the clean recording and the run's log, kept for --remake
      defect-1.full.mp4                       the same take drawn in the other layout (Re-making a clip)
      defect-1.error.png, .error.aria.txt     where a SCRIPT ERROR stopped
      pass-1.failed.png, .failed.aria.txt     where a FAILED check stood
      defect-1.replay-error.png, .aria.txt    where a replay's SCRIPT ERROR stopped (.replay-failed for FAILED)
      defect-1.replay-reproduced.png, .aria.txt  the page a replay's check judged when it printed REPRODUCED
```

The clip names the script's `ticket` (else the ticket folder's name) and the script's file name, with the branch and the commit it was recorded on.

The log (`.events.json`) holds what the frame is drawn from: the steps, the checks and their results, the page addresses as the clip shows them, the user ids, the time of each click and of each typing (never what was typed), and the console and network errors of the page. It stays in the ticket folder with the recording. Recording and `--remake` need `clip-frame.html` beside the runner; the runner's copy in a ticket folder's `.replay/` has none, and only replays.

## The clip script

An ES module whose default export describes the clip. The script never imports Playwright (the ticket folder has no `node_modules`); `run` receives everything the script needs.

```js
// PROJ-123 defect 1: <one line on what the clip shows>.
export default {
  kind: 'bug',                                   // 'bug' or 'pass', required
  title: 'Defect 1: saving a task with a comma drops it',
  expected: 'The task is listed and a "Saved" message shows',          // bug mode: the verdict's two lines
  actual: 'Nothing happens: no task, no message',
  user: 'owner@example.test',                    // a test user id from the config; omit for users.default
  start: '/tasks',                               // the first page, joined to the app's URL
  run: async ({ page, step, check, pause, expect }) => {
    await step('Open Tasks');
    // ...
  },
};
```

| Field | Meaning |
|---|---|
| `kind` | `'bug'` or `'pass'` |
| `title` | The clip's title, on the title card and above the page. Bug: `Defect <n>: <what goes wrong>`. Pass: `<TICKET>: <the feature in plain words>` |
| `steps` | Optional, and not shown: the clip lists the steps as they ran, in the words of the `step()` labels. A replay script keeps it (A replay script) |
| `chapters` | Pass mode with bullets: the bullets, each a part of the clip, one `chapter()` each |
| `expected`, `actual` | Bug mode, required: one plain sentence each, shown with the verdict |
| `ticket` | The ticket named on the clip; defaults to the ticket folder's name |
| `user` | The test user the clip starts as: an id from the config's users. Omitted: the config's `users.default`. `false`: start signed out |
| `users` | Every other user id the clip switches to with `loginAs()`. Each is signed in before recording starts, so the clip has no sign-in wait |
| `start` | The first page (default `/`) |
| `setup` | `async ({ page, context, request, baseURL, expect, stamp }) => {}`: data preparation the viewer does not see. It runs signed in as `user`, before recording starts. Its return value is dropped: keep what `run` needs in a variable at the top of the module. `start`, `steps` and `chapters` are read as written, so a record that `setup` makes is opened in the first step, and step labels name it in general words |
| `viewport` | The page's size, `{ width, height }`, default 1280x720. 1440x900 for editor-heavy pages. The frame goes around it |
| `tickHold` | How long a passed check shows green, default 1800 ms |
| `hide` | What the frame leaves out, when it would put something private on screen: any of `'address'` (the page address past the host), `'user'` (the signed-in user's id) and `'errors'` (the texts of the console and network errors). What is hidden never reaches the clip's log |
| `caption`, `playerPad` | No longer read: an older script that sets them records as any other |
| `stepPause`, `settle`, `slowMo` | Pacing: 900 ms before each step, 1200 ms after, slowMo 300 |
| `ready` | `false` skips the wait for the config's ready signal on the start page. The wait is also skipped when `user` is `false`, and `loginAs()` never waits for the ready signal. On the config's ready page (`ready.path`, the user's own when the users list gives one; a hash router's route and the query count), asked for or landed on, the runner waits the config's `timeoutMs`, as smoke does, and a miss (the `waitFor` never showed, or the `goneText` stayed) is `NOT RUN`. On another start page it waits at most 20 s and a miss is a `NOTE`: the run goes on, so a defect that leaves part of a page loading is still judged (The page a check judges). On another route of the ready page's own document (`/#/tasks` for `/`), where a dead API looks the same, the runner first opens the ready page itself: when that never gets ready either, `NOT RUN`. Set `false` only when the claim is the ready page itself never getting ready |
| `allowStatus` | The error statuses (400 to 599) a page of the clip may answer because the Expected or the Actual is that error page: a refused page (403), a removed record (404, 410), a validation page a form post answers (400, 422), the failing page (5xx). A page with a status listed here is judged as any page. Allowed means may, not must: the same script judges the fixed branch's working page too. Without it, an error page is judged by the rules of The page a check judges |
| `helpers` | `false` skips the config's `browser.helpers` scripts (added to every page by default) |

### The page a check judges

A verdict never comes from a page the app failed on. The runner reads each page's last document answer (the start page, a `goto`, a link, a redirect, a page that moved on by itself, `loginAs()`'s page, a popup or a page the script opened), as the loader's smoke reads its ready page (a popup's answer is its own, whatever its address reads by then and whatever another tab at that address got), and notes a navigation the app never answered, which leaves the browser's own error page (a dev server that died mid-run). A status below 400 is served; so is one the config's `app.ready.allowStatus` lists (a 404 fallback that serves the app, the user's own `ready` when the users list gives one), and a page with a status the script's `allowStatus` lists is judged as any page. A page with no HTTP answer (the demo's `file://` page) has no status to read.

A check is judged on the pages it read, through an `expect()`, a plain read (`count()`, `isVisible()`, `evaluate()`) or its `at`, each as it was at that moment, closed or left since or not; a page it never read does not count, and a check that read none is judged on the first page. A failed page it waited out does not count either: a try that `toPass` or `expect.poll` gave up, or a plain read of an address it read again once the page worked, unless it compared what the first read gave. A value it compares that none of its own reads gave came from elsewhere: the failed page where a step read that very value counts, else the pages the check opened itself (a `goto()`'s status). Where the runner cannot tell (a value worked out before the check, or a `true` or `false` beside the check's own reads), the verdict stands with a `NOTE`.

Read the value under test inside the check, through a locator. The runner does not see a read through `page.frame()` or an element handle, and it judges a page, not the frames in it: a check whose locator looks inside a frame, on a page where a frame answered an error or did not load, gets a `NOTE` with the frame's path (and its host, when it is not the app's own). The start page is judged before anything runs.

- **The browser's own error page**: no app answered it. `NOT RUN`, whatever the check found.
- **A 401 in a signed-in clip**: the sign-in did not hold. `NOT RUN`, unless the script's `allowStatus` lists 401.
- **A sign-in that does not hold**: an app that lost the session answers with no error. It sends the user to its sign-in page, leaves a button off a public page, or returns an empty list. So once the script has ended, the runner signs the user in again, apart from the clip, and opens the ready page beside a signed-out visitor. It asks this once per user: for every user the clip was signed in as when the result is good news (`NOT REPRODUCED`, `VERIFIED`), and for any result when the clip met a sign-in page as that user (its address reads so, hash route included, or it shows a password field), on the start page, on a page a check read, or on one still open when the script ends.
  - Both get the same sign-in page: `NOT RUN`.
  - The user gets another page: the result stands, as for a sign-out clip, or a page that sends a signed-in user to sign in. A clip that takes a user's access away puts it back in its `finally`, before this is asked; for a user who has none to begin with, set `user: false` and sign in in the script.
  - It cannot tell (the second sign-in fails, as with a one-time link, or the ready page is the same for everyone): the result stands, with a `NOTE` when the clip met a sign-in page, else with a plain `[clip] could not tell ...` line when the ready page is the same for everyone. So give the config a `ready.path` only a signed-in user gets, or a `ready.waitFor` only a signed-in user sees.
- **Any other error status**: the runner asks whether the app is up. A "down" answer ends the run; an "up" answer is reused for 30 s, then asked again:
  - signed in (or in a project with no sign-in), on a page that is not the ready page: it opens the user's ready page in a browser of its own, loaded with the same sign-in (IndexedDB too, when the config's `browser.saveIndexedDB` is set; the clip's pages see none of its writes), and checks it as smoke does: the page stays on the ready path, a hash router's route included (another address counts once the network is quiet, 10 s at most, since an app may show its sign-in page while it restores the session; a move to a sign-in page is a lost sign-in, and one to an address that only reads like one (a home route named `session`) only when a signed-out visitor gets the same page, as smoke asks it; a move elsewhere says to set `ready.path` to the signed-in page, and the runner cannot tell whether the app is up), its answer, the ready signal within the config's `timeoutMs`, then for up to 1.5 s no move to a sign-in page or an error. A frame of it that does not load says nothing of the app;
  - signed out by the clip (`user: false`, `loginAs(false)`), or on the ready page itself (whose own error the ready page cannot tell from the app being down): it runs the config's health checks, as the loader's `health` runs them. On the ready page, a health check may read that same failing page: there any HTTP answer from the server counts as up, and only a connection that fails is down.
- **The app is down** (that check fails): `NOT RUN`, nothing judged, both answers in `DETAIL`. Start the app again (or check it with the loader's smoke or health) and replay; the script is not the problem.
- **The app is up**: the page answered the error on its own.
  - A check that failed there keeps its verdict (`REPRODUCED` or `FAILED`), and `DETAIL` ends `| <path> answered <status> (...)`: a page's own error can be the defect, the ready page's included.
  - A check that passed on a 4xx keeps its verdict, with a `NOTE` naming the status: a refused (403), missing (404) or invalid (422) page is an answer the app chose, so a fixed authorization defect replays `NOT REPRODUCED`. The verdict stands; a comment or a Replay line that reports it says it was judged on a page the app answered that status.
  - A check that passed on a 5xx is `NOT RUN`: a failed page proves nothing a check could pass on. So is a check that reached no verdict there; on a 4xx that stays the script's `SCRIPT ERROR`.
- **A step** that broke on the browser's error page, on a 5xx, on a 401 in a signed-in clip, or while the app is down, is `NOT RUN`. A step that broke on a 4xx the app chose stays a `SCRIPT ERROR`.

On the start page this happens before recording starts, so a `NOT RUN` there leaves an earlier clip as it was; the runner reads the start page again after the ready wait, since the page may have moved on. A start page that answered an error on its own while the app is up goes on, and its checks follow the rules above.

The start page then waits for the config's ready signal (`ready` above): on the config's ready page, a miss after the config's `timeoutMs` is `NOT RUN`, the app did not finish loading, as smoke would say, unless that page answered an error of its own while the app is up; on another start page it is a `NOTE` (on another route of its document, only when the ready page itself gets ready).

A defect whose Expected or Actual is an error page ("Save answers 500", "a viewer is refused the admin page") lists that status in `allowStatus` and checks what the page shows; its replay on the fix judges the working page with the same script.

`run` receives:

| Name | What it is |
|---|---|
| `page`, `context` | The recording page and its browser context. `page.goto('/path')` joins the app's URL |
| `request` | The context's request helper (signed in as the current user), limited to this machine |
| `baseURL` | The app's URL |
| `expect` | Playwright's `expect` |
| `step(label, fn?)` | One visible action, listed as a step of the clip (numbered again from 1 under each chapter). Pauses before and after. Without `fn` it only shows the step, where the viewer looks and nothing is clicked |
| `check(label, fn, { at }?)` | Asserts a claim with `expect()`. The label shows while the check runs, and in pass mode stays in the list with its tick. `at` is a locator for the place on the page the claim is about (`{ at: page.getByRole('list') }`): the clip draws a box there when the check is judged (What the viewer sees). Without it the box goes on what the check's last `expect()` looked at, when that is on the page. A callback that returns with no `expect()` finished inside it (an empty one, one whose every `expect` sits in a branch not taken, or one that does not `await` its `expect`) asserted nothing: a `SCRIPT ERROR`, never `VERIFIED` or `NOT REPRODUCED`. So is one that catches a failing `expect()` and goes on. Inside `expect(fn).toPass()` (and `expect.soft(fn).toPass()`), the failed tries are retried and do not count: the `toPass` counts only as what its last finished try proved. A `toPass` that passed on a try that finished no `expect()` (or did not await one, or caught a failing one) is a `SCRIPT ERROR`. A `toPass` that failed is judged by its last finished try: a real mismatch there is the verdict; an action's error there (a click that timed out, a strict mode violation in `textContent()`, a typo), or no try finished before the `toPass` timed out (give the `expect()` inside a shorter timeout than the `toPass`), is a `SCRIPT ERROR`. So are an `expect.poll()` whose callback never returned a value in time and an `expect(promise).resolves` whose promise rejected: nothing was compared. `expect(fn).not.toPass()` is refused, since any error in `fn` makes it hold: put the negative inside `fn`. An error `check()` raises stays the run's result even when the script catches it |
| `chapter(title)` | Starts a part of the clip: a title card over the page, `<n> of <total>`, and the part's own steps in the list; step numbers restart under it |
| `loginAs(user, start?)` | Switches to another test user listed in `users` (or `false` to sign out) and opens `start` (default: the script's `start`) in `page`, with nothing left of the earlier user. Every other tab closes (Signing in) |
| `pause(ms)` | Holds the screen |
| `readout(title, value, { hold, kicker }?)` | A labelled panel over the page, "The app's own answer", that shows a value the app returned (an API answer, a stored value), for a claim whose proof is not on the page. `hold` defaults to 3500 ms. Pass only the values the claim needs, never a token, a key, a password or a session value. |
| `stamp` | The local time as `MM-DD HH:MM:SS`, to keep test data names unique across runs |

A script never fakes the app's answers: no `route.fulfill` with a body, a status, headers or a file of its own, and no changed response, since the verdict would then claim what the app did not do. Three things a bug script may do to one real request of the app, to show a defect the run saw, each by a route that picks out that one request: its URL and method, and, when the app sends many operations to one URL (GraphQL, JSON-RPC), its body (the operation name and a field only that request carries). Every other request the route catches goes on unchanged with `route.fallback()`:

- **Send it late**, to open a timing window the run used: `route.continue()` after a wait.
- **Hold the real answer**, for a slow-answer defect: `const response = await route.fetch();`, a wait, then `await route.fulfill({ response })`. The server's own answer reaches the page later, unchanged, and `fulfill` gets no other field.
- **Abort it**, for a failed-request defect: `route.abort()`, which the page sees as a request that failed on the network.

The `check()` label says which, for how long, and on what request, such as `With the save answer held 3 s: the total shows once`, so the replay's `DETAIL` line and the clip, while the check runs, say it. A bug clip's verdict shows only `expected` and `actual`, so `expected` opens with the same condition (`With the save answer held 3 s, the total shows once`). Say so on delivery.

A native browser dialog (`alert`, `confirm`, `prompt`) is dismissed unless the script handles it, and the recording never draws it. In the step that opens one, keep its text and accept it: `page.once('dialog', async (d) => { dialogText = d.message(); await d.accept(); })`; when the text matters, show it in the same step with `readout('The browser asked', dialogText, { kicker: 'Browser dialog' })`. A defect whose expected behavior is a dialog is checked on the text the handler kept.

### Helpers in a clip script

The project keeps page helpers that earlier runs checked on this app (its kept library, the `pageHelpers` folder of the loader's `where`), and a run keeps its own in `<run folder>/lib/`. A clip script calls them too. They are pasted into the script, never imported: the script must run on its own later, in a fix session, after the library has changed.

To see what a script can call, one line per helper with its header (its arguments, what it returns, what it reads):

```bash
node "<this skill's folder>/scripts/page-script.mjs" helpers [--run "<run folder>"]
```

Write the script calling the helpers it needs, without declaring them. Then build it, from inside the checkout, after every edit and before every take or replay:

```bash
node "<this skill's folder>/scripts/page-script.mjs" module "<home>/tickets/<TICKET>/repros/defect-3.mjs" [--run "<run folder>"]
```

Name `--run` when you start from a run's script that holds `// ---- lib/` lines (A replay script, Start from the run's script): `<run folder>` is that script's folder, and each helper then comes from its `lib/`, the version the run used, else from the kept library. The builder pastes every helper the script calls, and every helper those call, into one block after the header comment, between `// ---- helpers pasted by page-script.mjs` and `// ---- end of pasted helpers ----`, headers kept and self-checks left out. A rebuild replaces only that block. It prints one line:

- `built defect-3.mjs: helpers readRows, toCents from the kept library; syntax ok` (exit 0), or `helpers none`.
- `SYNTAX ERROR defect-3.mjs: <message> at line <n> of defect-3.mjs` (exit 1): fix that line, build again.
- `NAME CLASH`, `OFF` (a kept helper that failed the run's start check), `FAKES AN ANSWER` or `RETIRED` (a helper Flawless took back) (exit 1): the line says what to change. The script is left as it was. For `RETIRED`, write that part in the script under another name, or ask the user to run `/flawless:setup` and say yes to Warm up again (it fits the new one), then build again. A script an older build made with that helper is a `SCRIPT ERROR` until it is built again.

The rules:

- **Call a helper rather than writing its locators again.** A helper's locators already worked on this app.
- **Never edit the pasted block.** A helper that does not work in a clip is replaced by the script's own code under another name. Build again, and the block leaves the old helper out.
- **Only `check()` judges.** A helper finds, waits and collects. Call one in a step, and assert there that it found something (`expect(rows).not.toBeNull()`, a `SCRIPT ERROR` when it did not). Never call one inside `check()`: a helper that finds nothing there fails the check's `expect()`, which reads as `REPRODUCED`. A value a helper read in a step is what the check compares against, never the value under test. The check reads the value under test itself, through a locator assertion with its short timeout (`toHaveText`, `toHaveCount`), or `expect.poll` over what a watcher started in a step collected, so the page can settle first. A check on a plain value a step read judges the page before the settle wait, and a value that shows a moment late reads as `REPRODUCED`.
- **No helper fakes an answer.** The builder never pastes one that calls `route.fulfill`. A hold, a late send or an abort the script needs is its own code (The clip script).
- A script that imports a helper module in `repros/` (a `lib.mjs`) still runs as it is. Keep the import and never edit that module.

### Bug mode

Exactly one `check()`, at the end, asserting the **expected** behavior with `expect()` and a short timeout (2 to 5 s). When its `expect()` fails, the result is `REPRODUCED` and the verdict is red, `BUG REPRODUCED`, with Expected and Actual. When it passes, the result is `NOT REPRODUCED` and the verdict is green, Actual "as expected": what a re-run on the fixed branch should show. Give the check `at`, the place where the proof should be (the list a saved item should be in, the total that should change): a missing thing has no place of its own for the box. A second `check()`, no `check()`, a `step()` after the check, or a runner call not awaited (a `step()`, `check()`, `chapter()` or `loginAs()` still running when the next one starts, or when the script returns; one inside another, such as a `loginAs()` inside a `step()`, is fine) is a `SCRIPT ERROR`. So is any other error inside the check (a typo, a refused URL, an action that timed out): only an `expect()` that compared the page and failed is a verdict, so a broken script never counts as a reproduction. Any error the runner raises (a broken rule, a check that is no verdict, a page the app failed on) stays the run's result even when the script catches it, so a `try` around `check()` never turns it into a verdict. A locator that did not resolve compared nothing: one that matched two or more elements for a one-element matcher such as `toHaveText` or `toBeVisible` (a strict mode violation, common once a fix adds a second row), or a selector that does not parse. It is a `SCRIPT ERROR` whose `DETAIL` says `the locator did not resolve: <reason>`; make the locator find the one element the check is about. A matcher that cannot read the element it found (`toBeChecked` on a button, `toHaveValue` on a heading) compared nothing either: `the check could not run: <reason>`. An element that is not there at all is still a verdict, so a "should show" defect stays `REPRODUCED`. A check that catches a failing `expect()` and goes on hid it: a `SCRIPT ERROR` too, never `NOT REPRODUCED`. For something that may or may not show, read it with `isVisible()` or `count()`. A defect that is "X shows when it should not" is checked as `await expect(x).not.toBeVisible()` or `toHaveCount(0)`. "X does not show" on a page the app failed on (a 5xx, the browser's error page) is `NOT RUN`, never `NOT REPRODUCED`, and any check on a page that answered an error while the app's ready page fails too is `NOT RUN` (The page a check judges). When the Expected or the Actual is an error page (a refused page, 403; a removed record, 404; a validation page a form post answers, 400 or 422; the failing page, 5xx), list its status in `allowStatus`. Inside `expect(fn).toPass()`, give the `expect()` its own shorter timeout (`toPass({ timeout: 5000 })` around `expect(x).toHaveText('Saved', { timeout: 1000 })`): one that waits as long as the `toPass` never finishes a try, a `SCRIPT ERROR`. An `expect` inside a `step()` that fails is a `SCRIPT ERROR`, not a verdict: use `expect` in a step only for a wait or a precondition that must hold.

### A replay script

A bugfix prompt's writer (`comment-formats.md` 6.3, in the skills that write bugfix prompts) writes one bug-mode script per defect, to be replayed, under the name a bug clip uses, `repros/defect-<n>.mjs`, so a bug clip can later record from it too. Bug mode's rules hold, and these:

- **The header** is one comment line, `// <TICKET> defect <n>, written for replay on <short sha>: <what goes wrong, one line>.`, then one line per row the script writes or changes, when any.
- **The title** is `Defect <n>: ` and the bug comment's headline, word for word (markdown marks and a record's round tag such as `(new since the fix)` aside). `steps` are the defect's Steps in short plain words, the same as the `step()` labels. `expected` and `actual` are one plain sentence each, naming only what the check asserts; a hold, late send or abort opens `expected` with the check label's words.
- **The same script runs on the fix.** No step depends on the defect being there (no click on a button the fix removes): only the `check()` judges, with a short timeout (2 to 5 s), so the replay prints `REPRODUCED` before the fix and `NOT REPRODUCED` after it.
- **Wait for state, not for time.** A replay drops the clip's pace (Replay mode), so each step waits for what the next one needs (`await expect(locator).toBeVisible()`). A `pause()` goes only where the defect needs time to show (a save that answers late, a value that comes back a second later).
- **Fresh data on every run**, named with `stamp`. Data goes in through the app's own pages, or its API on this machine through `request`; straight into the database only when the config's `data.belowUiWrites` is `sandbox`, and into one that is not on this machine only when `data.sharedDatabase` is true. An existing record the script changes is put back in a `finally`, through a path the defect does not touch when the change itself goes through the broken code; when no such path exists, the header says what stays changed while the defect is there (`on unfixed code her limit stays at a hundredth`). Never reset, reseed, or migrate. When the project's `notes.md` says the dev data holds real people's contacts, their identity data is real too: a script never writes an identity field in a person's row it did not create (a government number such as a social security, tax, passport or driver's license number, a birth date, a bank account or card number, or a stored document that proves identity (a scan of a passport, an ID card or a driver's license), whether the value is plain, encrypted or hashed, and any field `notes.md` names as identity data; a field that only looks like one of these is not, when `notes.md` says so), the row of a user it signs in as included (the sign-in's contact swap makes only its contacts up), unless `notes.md` names that row as a made-up test person; a row of its own that holds identity data, added under such a person (a made-up identity document), counts as writing it. It never fills an empty one, never changes, empties or moves one, never copies one into another row or table, and never deletes such a person's row: not in the database, not through the app's pages or API, not in `setup`, not to hold a value aside, and not in the `finally` that puts records back. `data.belowUiWrites` set to `sandbox` does not lift this. A defect that needs such a field in a given state runs on a person whose row is already in that state (found with one read that returns which rows fit, never the value), on a person the script creates with plainly made-up values, or on a made-up test person `notes.md` names. With none of these, no script is written for it, and none already there that writes such a field is run again: a bugfix prompt's defect goes into its group's `noReplay`, its Replay line reading `NO REPLAY: needs a write to a real person's <field>: no person in that state, and none could be created` (for a deletion, `<field>` is `row`), and no clip is recorded, with that line as the reason.
- **It cleans up after itself**, so it can run first, last, and again in a re-test with the same result, and leaves the next check the data it found. A record the script creates is taken out again in a `finally`, after the check: deleted, or put in a state that no longer counts (an expense against a limit rejected or withdrawn) when the app has no delete, through `request` as the signed-in user, so no step shows after the check. When only another user or a page can undo it, the script also undoes an earlier run's leftovers before its first step (in `setup`, or a first step that says so), and its header says the last run's record stays. When the defect itself breaks the way back (the put-back goes through the broken save, or the state meant to no longer count still counts), change no existing record where one of the script's own, named with `stamp`, can stand in; otherwise the header says what each run leaves while the defect is there, so the fix session and the re-test read past it.
- **The users** are ids from the config: `user`, and every user `loginAs()` switches to, in `users`.
- **An error page in the Expected or the Actual** (a viewer refused the admin page, 403; a removed record, 404; a form post answered 400 or 422; the failing page, 5xx): list its status in `allowStatus`, so the replay judges it before the fix and after it. A defect that leaves part of a page loading starts on a page that is not the config's ready page, or sets `ready: false` when it is (`ready`).
- **Start from the run's script.** The run kept one for the defect, a function of `page` whose locators and steps already worked on this app. A bugfix prompt's Scripted run line names it when there is one; else a full run's `run-record.md` does, on the `Script:` line of the item's last audit block (in a round, of the defect's block), and a lite run's record under `## Cases`: a first run's on the re-run's line under the defect's case (`rerun-<n>.js`, in its `Run folder:`), a round's on its `defect <n>.` line (`defect-<n>.js`, in its `Round folder:`). Its actions go into `step()` calls and its last assertion becomes the one `check()`. Its `lib/` helper calls stay calls, built with `--run` (Helpers in a clip script).
- **A timing or network defect** may send a real request late, hold the real server answer for a while, or abort the request (The clip script), and the check's label says when it holds or aborts. Faking an answer stays banned: `route.fulfill` passes on only the response `route.fetch()` got, unchanged.

### Pass mode

A pass clip needs at least one `check()`; with `chapters`, at least one in every chapter and one `chapter()` per listed chapter. A clip that misses one is a `SCRIPT ERROR`, so a clip never claims what it did not assert. A passed check gets a green tick in the list (in the full layout, the strip above the page turns green), and a green box where it looked, for `tickHold`. The first check whose `expect()` fails stops the run (any other error inside a check is a `SCRIPT ERROR`, a locator that did not resolve and a failing `expect()` the check caught among them, as in Bug mode): `FAILED`, exit 1, a red `NOT AS EXPECTED` verdict with what the failed check got, and a red box where it looked. All passed: `VERIFIED` in green, with every check ticked. A failed check the script caught keeps the result `FAILED`, and its `DETAIL` names the first check that failed, whatever passed after it. A wait of the script's own (a `waitForEvent`, a `waitForResponse`) that a failed check skipped and that fails as the browser closes leaves `FAILED` as it is, with a `NOTE`; an `expect()` left running, or any such error before a check reached a verdict, is a `SCRIPT ERROR`. Never wait inside a step for what a check will assert: a missing claim must end FAILED, not SCRIPT ERROR. Wait for the page around it.

## Replay mode

`--replay` runs a clip script for its verdict only, usually in seconds. It is how a fix is proved: a fix session replays the defect's script first, which prints `REPRODUCED`, and again after the fix, which prints `NOT REPRODUCED`. A replay reads the same clip script; there is no second format.

A replay keeps the config, the sign-in of every user, the start page and its ready signal, `setup`, every `step()` and `check()` with the same rules (one check at the end of a bug script, a check in every chapter of a pass script), `loginAs()`, the script's own `pause()` calls, and every rule of This machine only. A script that breaks a rule fails the same way in both modes, and a page the app failed on, or the app being down, is `NOT RUN` in both (The page a check judges).

A replay drops the screencast, the frame and everything it shows (the title card, the list of steps, the part cards, the ticks, the verdict), the readout panel (a `readout()` prints its first lines as a `[clip]` line instead), the log, the trace, ffmpeg, slowMo, and the pauses before and after each step. It waits the script's `settle` (default 1200 ms) once before each `check()`, so the check judges the page as long after the last action as the clip's check does. Without that wait, a check that something does not show could pass before it shows.

What it prints:

```
RESULT: REPRODUCED | NOT REPRODUCED | VERIFIED | FAILED | SCRIPT ERROR | NOT RUN
DETAIL: <the check's label, the first line of what it found and its Received or Error line, or the error>
CHECK: passed · <label>                      (pass mode, as in a clip)
TIME: <seconds> s (a replay, no video)
RUNNER: verdict logic <n>
```

There is no `VIDEO`, `LAYOUT`, `GIF` or `TRACE` line. The exit codes are a clip's (What it prints): 0 for `REPRODUCED`, `NOT REPRODUCED` or `VERIFIED`, 1 `FAILED`, 2 `SCRIPT ERROR`, 3 `NOT RUN`. A replay never writes, renames or removes a clip's files. Where it stopped goes to `out/<name>.replay-error.png` and `.replay-error.aria.txt` (a `SCRIPT ERROR`) or `out/<name>.replay-failed.*` (a `FAILED` pass check), and the page a `REPRODUCED` check judged to `out/<name>.replay-reproduced.*`.

`--headed`, `--slow=<ms>` (slowMo, 0 by default in a replay), `--size=WxH`, `--out=<dir>` and `--playwright=<dir>` work as in a clip. The video flags (`--layout`, `--no-trace`, `--gif`, `--keep-previous`) do nothing. A replay needs the same Playwright as a clip, and no ffmpeg.

A replay runs faster than its clip. A script that reproduces in the clip but not in the replay leans on the clip's pace in some step: add a wait there (an `expect` for the state the next step needs, or a `pause`), then replay again. The other way round, a timing defect that reproduces in the replay but not in the clip needs its actions in one step or a lower `slowMo`. The demo bug script replays in about 6 s, most of it the script's own 2 s pause and its check's 2 s timeout.

## The replay command

The replay command runs the replays of one ticket. Its copy lives in the ticket folder's `repros/`, beside the scripts it replays, with the runner and the loader it needs, so a plugin update never changes them in the middle of a fix. The copy step, run from a skill that ships `scripts/replay.mjs` (heavy-test, lite-test, bugfix-prompt and bug-video; pass-video ships none), takes the ticket folder:

```bash
node "<this skill's folder>/scripts/replay.mjs" install "<home>/tickets/<TICKET>"
```

It writes:

```
tickets/<TICKET>/repros/
  replay                                       the command: one shell line that runs .replay/replay.mjs
  .replay/
    replay.mjs, clip-runner.mjs, qa-config.mjs, local-guard.cjs
                                               exact copies of the skill's scripts
    installed.json                             when, from which folder, the plugin version, the runner's verdict logic,
                                               and the sha256 of each script and of the command
```

It copies the four scripts from the folder it runs from, so a skill that installs the replay carries all four side by side in its `scripts/`. It refuses any folder but `<QA home>/<project>/tickets/<TICKET>` (by its real path, or by its plain path when the project or `tickets` folder links elsewhere), a ticket folder or a `repros/` that is a link, and a folder whose real path is in a checkout (exit 64), and creates that folder and its `repros/` when they are missing. It also refuses a command, a `.replay/` or a file in it that is a link (exit 64). Run again, it replaces the copies with the skill's current ones. It stages the new copy beside the old one (`repros/.replay.new-<pid>-<random>/`), checks that it loads, and only then swaps it in, so a copy step that stops part way (a full disk, a folder it cannot write, Ctrl-C, a kill) never leaves a mix of two versions: the old copy, or the new one. The swap is two renames; a copy step killed between them leaves no `.replay/` (the command then prints `RESULT: NOT RUN` and the refresh line), and the next copy step or refresh puts the old copy back before it decides, and clears what the stopped step left. It writes into no file that is already there, and runs one at a time per ticket folder (`repros/.replay.lock`; a lock whose process is gone is taken over). It prints `INSTALLED: <ticket folder>/repros/replay` and a `USE:` line, exit 0, or `RESULT: NOT RUN` (exit 3) when one of the four scripts is not beside it or the copy could not be made.

The copies stay as they were installed until a new set of bugfix prompts installs them again, so a ticket folder can hold a runner whose verdicts are older than the skill's. The runner names its rules' version on its `RUNNER: verdict logic <n>` line (`node clip-runner.mjs --version` prints only that line). A re-test refreshes the copy before it replays:

```bash
node "<this skill's folder>/scripts/replay.mjs" refresh "<home>/tickets/<TICKET>"
```

It first checks that the copy is complete: the command, `replay.mjs`, `clip-runner.mjs`, `qa-config.mjs` and every file `installed.json` names are there, readable and not empty, the command is executable, each matches the sha256 `installed.json` recorded for it (a copy from 1.0.2 or before recorded none), and the copy loads (its runner prints its `usage:` line on `--help`, its `replay.mjs` prints its usage, and its `local-guard.cjs`, when it has one, loads and exports the guard). An incomplete copy is installed again: `REPAIRED: <command> (<what was wrong>)` after the copy step's lines. A copy that records no sha256 of one of its files or of the command (every copy installed before this check records none) is never trusted as complete, and is installed again: `REFRESHED: <command> (verdict logic <old> to <new>)`, or `(it recorded no sha256 of <its files, or their names>; installed again with them)` when its runner is as new. A complete copy's runner version (1 for a runner from before the line) decides the rest: one older than the skill's is installed again, `REFRESHED: <command> (verdict logic <old> to <new>)`; one as new prints `CURRENT: <command> (verdict logic <n>)` and is left as it is. A ticket folder with no copy prints `NO KIT: ...` and is left alone, all exit 0. It writes only the four scripts, `installed.json` and the command, never a defect script or `groups.json`, and prints a `RETIRED: <script> holds <helper> ...` line for each script built with a helper Flawless took back (its replay is a `SCRIPT ERROR` until it is built again, after setup's warm-up). A file of the user's in the old `.replay/` (a note, `.DS_Store`) is never deleted: the old copy moves with it to the ticket folder's `superseded/<stamp>/repros/.replay/` (or to `repros/replay-kit-<stamp>/` when `superseded/` cannot take it), and a `KEPT: <names> ...` line names each; a move that fails never fails the refresh. The copy step and refresh wait at most 45 s for another one in the same ticket folder (a lock whose process is gone, or that is empty and a few seconds old, is taken over), then print `RESULT: NOT RUN`; when what stands in the lock's place is no lock, or cannot be read or removed, that line names it and why. It refuses what the copy step refuses (a link, exit 64), and a copy step that fails prints `RESULT: NOT RUN` (exit 3) and leaves the old copy as it was. A ticket folder's command whose loader does not load prints `RESULT: NOT RUN` and the refresh line that mends it (exit 3).

Run the command from inside the checkout under test:

```bash
"<home>/tickets/<TICKET>/repros/replay" 3          # replay repros/defect-3.mjs (also: defect-3, or a script path)
"<home>/tickets/<TICKET>/repros/replay" group 2    # replay every defect of cause group 2, in the file's order
"<home>/tickets/<TICKET>/repros/replay"            # list the defect scripts and the groups
```

Flags after the defect or the group go to the runner (`--headed`, `--slow=<ms>`, `--size=WxH`, `--out=<dir>`, `--playwright=<dir>`). Before it replays anything, the command checks that this checkout belongs to the ticket folder's project (the loader's `home`), so a defect never replays against another app. Each replay is one runner run with `--replay`, whose lines pass through, with its result on a channel of its own, so no line a script prints is read as the verdict. A group that found a user's sign-in to hold does not ask again for its next defects. Then the command prints one line per defect, and for a group one more:

```
DEFECT 3: REPRODUCED | NOT REPRODUCED | SCRIPT ERROR | NOT RUN    the replay's RESULT
DEFECT 4: NO REPLAY (...)                    groups.json marks it noReplay: listed, not run in a group
DEFECT 5: NO SCRIPT (<path>)                 there is no repros/defect-5.mjs
GROUP 2: 1 REPRODUCED, 1 NOT REPRODUCED, 1 NO REPLAY (7.4 s)
```

A group's runs follow each other, one browser at a time. A stop before any replay (no config, the wrong project, no `groups.json`, a `groups.json` that is not valid) prints `RESULT:` and `DETAIL:` lines like the runner's.

The re-tests of heavy-test and lite-test run `replay group <N>` for each group with an open defect before any browser re-check, and read the `DEFECT` lines as heavy-test's and lite-test's `comment-formats.md` 6.7 says.

| Exit | Meaning |
|---|---|
| 0 | Every replay printed a verdict: `REPRODUCED` or `NOT REPRODUCED` (`VERIFIED` for a pass script). 0 does not say which: read the `DEFECT` lines |
| 1 | A pass script's check failed (`FAILED`) |
| 2 | A `SCRIPT ERROR` in a replay, or a `groups.json` that is not valid (the `DETAIL` names the rule it breaks) |
| 3 | `NOT RUN`: a replay could not run, a listed defect has no script, there is no `groups.json`, or this folder is not a checkout of the ticket's project |
| 64 | A usage error: a bad argument, a group the file does not have, or replaying from a skill's copy instead of the ticket folder's |

A group exits with the highest exit of its defects. A `NO REPLAY` defect adds nothing to it.

`node "<this skill's folder>/scripts/replay.mjs" --selftest` checks the copy step and the command. It runs only from bug-video's copy, the one that ships both `replay.mjs` and `clip-demo/`. In a temp folder, it builds a throwaway QA home, project config and git checkout, serves the demo page on 127.0.0.1, installs the command into a ticket folder there, and runs it: one defect that reproduces, a group of one that reproduces and one that does not, a group whose one defect is `noReplay`, the list, and the refusals (no script, no such group, outside the checkout, a folder outside the QA home, a defect in two groups). It prints an `ok` or `FAIL` line per case, then `SELFTEST: ok` with exit 0, or `SELFTEST: FAILED` with exit 1 and the temp folder kept. `--verbose` prints each command's output. It uses the Playwright of `--playwright=<dir>`, else the loader's, else `~/qa/.runtime`.

## The group file

`replay group <N>` reads `<ticket folder>/repros/groups.json`. The bugfix prompt writer writes it with the bugfix prompts (`comment-formats.md` 6.2, in the skills that write bugfix prompts): one file per ticket folder, replaced with each new set of bugfix prompts, the earlier one moved into the ticket folder's `superseded/`. Its `set` names the set whose files are in the ticket folder's `bugfix-prompts/`.

```json
{
  "sha": "4f9c2e1",
  "set": "bugfix-prompt-4f9c2e1",
  "groups": [
    { "group": 1, "defects": [1, 3] },
    { "group": 2, "defects": [2, 4], "noReplay": [4] }
  ]
}
```

| Key | Meaning |
|---|---|
| `sha` | Required. The set of bugfix prompts the groups belong to: the part of its name after `bugfix-prompt-`, the run's short sha with the record's suffix when it has one (`4f9c2e1`, `4f9c2e1-2`, `4f9c2e1-r2`) |
| `set` | Optional, and written with every new set. The set's name, its file names without `-g<N>` and `.md` (`bugfix-prompt-4f9c2e1`, `lite-bugfix-prompt-4f9c2e1-r2`), so two sets at one sha, a lite run's and a full run's, are told apart. An older file names an index file instead, under `index` (`bugfix-prompts-4f9c2e1.md`), read the same way, or neither |
| `groups` | Required. One entry per cause group, at least one |
| `group` | The group's number, a whole number from 1, each used once: the `<N>` of `replay group <N>` and of the group's bugfix prompt |
| `defects` | The group's defect numbers, as the report numbers them, each in exactly one group. Defect `<n>` replays `repros/defect-<n>.mjs` |
| `noReplay` | Optional. The defects of this group whose replay did not print `REPRODUCED` when the bugfix prompt was written, or was not run then, or took longer than a re-test waits for a group (`comment-formats.md` 6.3, in the skills that write bugfix prompts), or would reach an outside service its `notes.md` line forbids or that has none (bugfix-prompt's The replays drive the app), or would need a write to a real person's identity data (A replay script, Fresh data on every run). Their bugfix prompt keeps their steps; the command lists them as `NO REPLAY` and never runs them in a group, since a `NOT REPRODUCED` from them proves nothing. `replay <n>` still runs one by itself: a fixing session that sees it print `REPRODUCED` before any change may use it, except for a defect kept out for an outside service or for a real person's identity data, which a fixing session never replays (`comment-formats.md` 6.5) |

A file that breaks a rule in this table is a `SCRIPT ERROR` (exit 2) whose `DETAIL` names the rule. No other key is read, and `set` (or an older `index`) is only printed and compared: a group's first line names it, `(groups.json, <set>)`, in place of `(groups.json, run <sha>)`.

## Signing in

The runner signs each user in before recording through `qa-config.mjs login <user> --state <file>`. The state files (cookies and local storage, plus IndexedDB when the config sets `browser.saveIndexedDB`) go to a private temp folder that is deleted after the run. `user` and every id in `users` must be users the config lists (in `users.list`, when it names any, or `users.default`): a script that names another, such as one saved before the config dropped that user, is a `SCRIPT ERROR` before anyone signs in; write it again for a listed user. The recording context starts from the state of `user`. `loginAs()` replaces the whole browser state with the named user's: every tab leaves the earlier user's document while that user is still signed in, so what a page sends as it goes (an autosave or a read receipt, by `sendBeacon` or a keepalive `fetch` on `pagehide` or `visibilitychange`) is that user's, as from their own browser; the switch waits for those answers, a service worker's too (0.3 s more per switch, at most 10 s, with a `NOTE`); then the other tabs close, what the origins on this machine stored is cleared (a page on another host, shown in a frame, keeps its session storage and caches), the user's saved state is written once, so a sign-out flow is not masked by a token that comes back, and `start` opens as a new document; `loginAs(false)` writes nothing. Using a tab it closed, or dismissing the question of a page that asks before it is left (or, with a dialog listener, leaving it unanswered for 10 s), is a `SCRIPT ERROR`; a check after a `start` that never opened (a download) is `NOT RUN`. Its empty pages, shown until `start` answers, fire the page's own events (`load`, `request`): count those after the switch. A sign-in that fails is `NOT RUN`, and so is a clip whose user's sign-in does not hold (The page a check judges).

A session kept only in session storage is not in the storage state, so the clip starts signed out (and the runner says that the sign-in did not hold); one kept in IndexedDB is in it only when the config sets `browser.saveIndexedDB: true`. When a clip opens signed out although `user` is set, that is the reason: say so to the user rather than signing in inside the script.

## This machine only

The app URL must be `localhost`, `127.0.0.1`, `[::1]` or a name ending in `.localhost`, or the runner stops with `NOT RUN`. A `page.goto` to another host is refused before it happens. A page that heads off this machine, directly, through a redirect or in a popup, is stopped before its request is sent, and ends the run as a `SCRIPT ERROR`. The request helper (`request`, `page.request`, `context.request`) refuses other hosts. The page's own background requests to other hosts (third-party assets and frames, a prefetch or prerender, an upload, a hosted API, analytics) are not stopped; a write among them (a fetch, an XHR, a beacon, a form post in a frame) or a live connection to another host is named after the run in a `NOTE:` line.

## What the viewer sees

The page is recorded clean, with only the pointer and the click marks on it. The frame is drawn around the recording afterwards, from the run's log, so nothing the frame shows ever covers the app, and the same take can be drawn in either layout.

Both layouts show:

- **Title card**: the clip's first picture, and what a tracker shows before it plays. `BUG` or `PASS` with the ticket, the title, then the branch and commit, who is signed in, how many steps or parts, and the length.
- **Address bar**: the page's address, which follows every page the clip opens. A value in a query string or a fragment that could be a secret (a token, a key, a code, any long value) shows as `•••`.
- **Who is signed in**: the test user's id from the config, which changes at each `loginAs()`. A project with no sign-in shows none. Beside it, the page's size. A script's `hide` leaves out the user, the address past the host, or the error texts.
- **Pointer and click marks**: Playwright's pointer moves to each click, with a ring where it clicks and an outline on what it touches. There is no text label on the page.
- **Where the check looked**: when a check is judged, a box on the page at the check's `at` (else at what its last `expect()` looked at). Red, with the rest of the page dimmed, when the check failed; green when it held. The box carries no label, so it covers nothing beside the place. No box when the place is not on the page.
- **Timeline**: the steps (or a pass clip's parts) as numbered pieces, the check, and the result in its color, with a line that moves as the clip plays. Under it a dot for each page opened, click, typing and check, and, when there are any, a red mark for each console or network error.
- **Console and network errors**: an uncaught error, a console error, or a request of the app that failed or came back 400 or higher, while the clip records, with its text (`POST /api/tasks 500`). They are named for what they are, not judged: on a clip of a refusal, the 422 is the claim. A dev build's framework warnings are left out, and a repeat shows once.
- **Part card** (`chapter()`) and **the app's own answer** (`readout()`): drawn over the page for as long as they hold, the one thing that covers it.
- **Verdict**: `BUG REPRODUCED` with Expected and Actual in red, `NOT REPRODUCED` or `VERIFIED` in green, `NOT AS EXPECTED` in red with what the check got, held 4.5 s (longer in pass mode, by the number of checks) on the picture the last check judged. The clip stops there: what a script does after its last check, such as putting records back, is recorded but never shown.

The two layouts place them differently:

- **`side`** (the default): the steps in a list beside the page, as they ran, the current one lit and the earlier ones ticked; a pass clip of bullets lists its bullets, with the current one's steps hanging under it, and folds each bullet to one ticked row when it is done. A pass clip without parts that has more than one check is listed the same way: each check is a row, the steps that ran before it (since the check before) hang under it while they run, and a finished check folds to its tick. The verdict sits under the list, the title above the page, the timeline under it. The page takes about three quarters of the width: the clip is 1728x972 for a 1280x720 page, and reads best in full screen.
- **`full`**: the page takes the whole width. A strip above it shows `Step 3 of 6` and the step, turns green for a passed check, and becomes the verdict, with Expected and Actual. The title card lists the steps, and the timeline is a thin strip at the bottom, where a paused player's controls cover nothing that must be read. The clip is 1280x920 for a 1280x720 page, and reads best played small, inside a ticket.

A project's default is `options.clipLayout` (`audience.md`); `--layout` picks the layout for one clip.

## Re-making a clip

`--remake` draws a recorded clip again from the clean recording and the log kept beside it (`<name>.raw.webm`, `<name>.events.json`), with no script, no app and no sign-in. It takes about as long as the clip runs.

```bash
node "<this skill's folder>/scripts/clip-runner.mjs" --remake "<home>/tickets/<TICKET>/repros/out/defect-1.mp4" --layout=full
```

In the other layout it writes the clip beside the first, as `defect-1.full.mp4` (or `defect-1.side.mp4`), and leaves the first as it was. Without `--layout`, or in the clip's own layout, it replaces the clip. A clip kept by `--keep-previous` is re-made from its own name (`defect-1.20260101-101500.mp4`). `--gif` adds the gif. It prints:

```
REMADE: the <result> clip, in the <layout> layout
VIDEO: <path>.mp4 (<seconds> s, <MB> MB)
LAYOUT: side | full
```

Exit 0. A clip with no recording beside it (one recorded before recordings were kept) prints `RESULT: NOT RUN` with the reason, exit 3: record it again. The verdict is the recording's own; a re-made clip judges nothing again. A new take of the script removes the other-layout clip of the earlier take.

## Needs

- Node 20 or newer.
- A Playwright with the screencast API (1.63, 1.64 and 1.66 are known to work; from 1.64 on it draws the click ring and the outline, 1.63 keeps its plain pointer and a text label of each action). The runner tries `--playwright=<dir>`, then the install the loader names, then `~/qa/.runtime` (never one under a `QA_HOME` the loader refuses, `config.md`), and takes the first that can record. A repo pinned to an older Playwright is skipped, and the runner uses `~/qa/.runtime`, which `/flawless:setup` can install.
- Chromium for that Playwright. When Chromium is missing, the runner prints the install command.
- `clip-frame.html` beside the runner, to record or re-make a clip (bug-video's and pass-video's `scripts/` hold it). A replay needs none.
- ffmpeg with the libx264 encoder on the PATH or in `/opt/homebrew/bin`, `/usr/local/bin` or `/usr/bin` (macOS: `brew install ffmpeg`; Linux: the distribution's package). Playwright's own ffmpeg only writes webm. A replay needs no ffmpeg.

The trace is recorded without screenshots on purpose: trace screenshots share the page's screencast and shrink the clip.
