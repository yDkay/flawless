---
name: bug-video
description: >-
  Record an mp4 of a defect happening on the local app, about 40
  seconds, so a developer or a product owner can watch it: the state
  before, the action, the consequence, a second angle, and a closing
  verdict with Expected and Actual. Writes a Playwright clip script per defect
  into the ticket's QA folder and runs it headless on this machine. Use
  when a tester or a developer wants a video of a defect found while
  testing a branch on the local app, often one from the bug comment
  ("record this bug for the ticket", "bug video of defect 2", "show the
  bug happening on my local app"), or the green clip of a fixed defect,
  which re-runs the same script on the fix. Not for the written bug
  comment (/flawless:bug-report) or a clip of something that works
  (/flawless:pass-video). Each run creates test records through the app,
  or in its database when the project config allows it. Never points the
  browser or a script at a deployed host, and never touches the repo or
  the tracker: it hands the user the mp4 to attach.
argument-hint: "[defect numbers or a description] [TICKET] [full]"
---

# Bug video

This skill runs only in Claude Code on your own machine, inside the project's checkout: it needs a shell, git and Node, and the app served on this machine. Anywhere else, such as claude.ai chat or Cowork, say that in one line and stop.

Make one mp4 per defect that a developer or a product owner can watch
and understand without reading anything: the state before, the action
that breaks, the consequence, and a second angle when the defect has
one. Around 40 seconds is the norm; a short clip that only flashes the
failing moment is not enough. The clip is the deliverable, recorded by
a script rather than a screen capture: no model is in the loop while it
records, so the pace comes from the script's waits and every verdict on
screen from a check that ran. The script stays with the ticket, and run
on the fix it flips the verdict from red to green.

Read before you start:

- `${CLAUDE_SKILL_DIR}/references/clip-runner.md`: the runner, the clip
  script's shape, what it prints, and what each result means.
- `${CLAUDE_SKILL_DIR}/references/commands.md`: how every shell command
  and script is written so it works on any Mac (zsh or bash, BSD or GNU
  tools).
- `${CLAUDE_SKILL_DIR}/references/rules.md`: the rules every QA skill
  keeps. They hold for the whole session.
- `${CLAUDE_SKILL_DIR}/references/config.md`: the project config and its
  loader, `node "${CLAUDE_SKILL_DIR}/scripts/qa-config.mjs"` (`<cfg>`
  below; `<home>` is the `home` that `<cfg> where` prints).

**After a compaction**, before the next action, read `rules.md`,
`commands.md`, `clip-runner.md` and the project's `notes.md` (the
`notes` path `<cfg> where` prints, when not `null`) in full again,
since none of them is re-attached, and this file from
`## 2. Write one script per defect` to the end of the file, whichever
section you are on.

## Hard rules

- **Only on the user's request.** Record only when the user asked for a
  clip in this conversation. A finished bug comment, pass comment or run
  is not a request: offer the clip in one line instead. In a session a /flawless:test card started, a
  message from the session that offered the card that forwards the
  user's words (`Flawless, the user typed in the ticket's home:`)
  counts as the user asking here. Check that sender first:
  `mcp__ccd_session_mgmt__get_session` with `"self"` gives this
  session's `parentSessionId`, which must equal the message's
  `from-session`, or its `from` when it has none. A request for a script's verdict with no video is not a clip request: section 6
  replays it.
- **This machine only.** The runner refuses an app URL that is not
  local, a page that heads off this machine, and a `request` call to
  another host. The page's own calls to other hosts (uploads, a hosted
  API, analytics) and what the app's server reaches are not stopped.
  When the run prints `NOTE: the page sent writes to hosts off this
  machine`, name to the user at delivery each host on it that `notes.md`
  External services does not list. A host on it whose line says
  `do not call` means the take sent a write to that service: tell the
  user, deliver no clip of that take, and record again with the step
  that sent it left out as Outside services says. Never point a
  script anywhere else.
- **Outside services follow `notes.md`.** A step that makes the app
  reach an outside service (an email, an SMS, a payment, a partner's
  API, a file service) follows that service's External services line.
  A service marked `do not call`, or with no line, stays out of the
  clip (the app's own database aside: Database writes covers it):
  leave the step out and name it on delivery, and when the defect
  cannot be shown without it, record no clip and say why. A limit a
  line sets on other people's records holds in `setup` and `finally`
  too. Messages go only to the contacts `references/rules.md` (Never a
  real person's contact) allows: the seeded users (when `notes.md` says
  the dev data holds real people's contacts, only once the config's
  sign-in has swapped theirs for made-up ones), a 555-01xx number or an
  address at `example.test` the script types, or a contact `notes.md`
  names as the user's own. A step that would message anyone else, any
  other contact the app stores included, is left out like a
  `do not call` service, and no stored contact is changed to make it
  allowed.
- **Scripts and clips live in `<home>/tickets/<TICKET>/repros/`**, never
  in the repo. Do not edit, create or delete anything in the repo, and
  do not change git state.
- **Nothing leaves without the user.** Never post to the tracker or the
  code host. Hand the user the file; they attach it.
- **No sign-in code in a script.** A script names test users by their id
  in the config (`user`, `users`); the runner signs them in through the
  loader. Never type a password, never ask the user for one.
- **Never fake a reproduction.** If the script cannot reproduce the
  defect after honest attempts (section 3), say so and deliver no clip
  as evidence. Never change what the check demands to get the result
  you are after: not to get REPRODUCED now, and not to get NOT
  REPRODUCED on the fix. Never edit the app, never fake or rewrite the
  app's answers, never stage data that makes the defect appear when the
  run did not see it. For a defect the run saw, one real request may be
  sent late, have its real answer held for a while, or be aborted, as
  `references/clip-runner.md` (The clip script) allows; the check's
  label names it, and so does your delivery.
- **The check asserts the expected behaviour**, so the verdict on screen
  is true today (red) and true after the fix (green). A NOT REPRODUCED on
  the fix never decides on its own that the defect is fixed (section 6).
- **Records stay; the trace stays local.** Never delete a ticket's
  scripts, clips, traces, or the recording and log kept beside a clip
  (`.raw.webm`, `.events.json`, which a re-make draws from) (the contact
  sheets and frames you make, and a take of
  this session that a retake replaces, are the only files that go); the
  user archives the folder. So a take runs with `--keep-previous`
  whenever `out/defect-<n>.mp4` is a clip to keep (one from an earlier
  session, one already delivered, or the red clip before a green take;
  when unsure, keep it), which keeps it renamed with its time (the
  `KEPT:` line). A take that prints no `KEPT:` line stopped before its
  mp4 was made and left that clip where it was (with or without the
  flag), so the next take keeps the flag. Only this session's
  own undelivered take (failed, overlong, not reproduced, or redone for
  a WARN or NOTE) is replaced, with no flag. A `trace.zip` holds the
  recording's network detail, session cookies included: name where it
  is once, on delivery (section 5), and never send it unasked. The
  kept recording and its log are working files: they stay in the folder
  and are not handed over.
- **Database writes.** Write to the database directly only when
  `<cfg> get data.belowUiWrites` is `sandbox`, and to one off this
  machine only when `data.sharedDatabase` is true. With a config that
  is not your personal one (`where` says `source: repo` or `env`),
  those keys widen a run only on the user's yes: before a script's
  first direct database write, unless a yes in
  this conversation covers it, ask once whether scripts may write to
  that database (naming the shared one off this machine when
  `data.sharedDatabase` is true). On a no, data goes in through the app
  only, and a script whose `setup` or `finally` writes to the database
  is not run: say so. Never reset, reseed or migrate it. A script's
  `finally` takes out what it creates and puts back what it changes
  (section 2, Data and clean-up). Whatever these keys allow, a script
  never writes a real person's identity data, not even to put it back
  (`references/rules.md`, Never a real person's identity data;
  `references/clip-runner.md`, Fresh data on every run).
- **Nothing private on screen.** Before delivering any clip, look at it
  as section 4 says, and re-record without anything private: a real
  person's details, a token, a key. The frame shows more than the page:
  the address bar, the signed-in user's id, and the text of each
  console or network error. A script leaves one out with `hide`
  (section 2).

## 0. Preconditions

From inside the checkout under test, in this order, `where` first:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/qa-config.mjs" where
node "${CLAUDE_SKILL_DIR}/scripts/qa-config.mjs" health
node "${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs" --check
```

- `where` exits 3: no project config loads for this checkout. Tell the
  user to run `/flawless:setup` first (with an `unapproved repo config`
  line on stderr, setup can load the repo's config on their yes), and
  stop.
- `where` exits 1 or 4, or `health` exits 5: the config does not load,
  two configs claim this checkout, or it is not valid. Give the user
  the loader's message and point them to `/flawless:setup` (a config in
  the repo's `.claude/qa/` is the team's to fix), and stop.
- Whatever the exit, a `skipped a home config that does not load` line
  on stderr for this checkout's own file (one in
  `~/qa/<this repo's slug>/`, or one whose `match`, read as text, names
  this repo) means that personal config is broken, not missing: say so
  in one line (with `source: repo`, that the repo's config stands in
  for it), and point at `/flawless:setup`.
- `where` says `source` is `repo` or `env`: name that config file in
  one line. With `repo`, before `health`, when
  `git diff --name-only <base ref>...HEAD -- .claude/qa` or
  `git status --porcelain -- .claude/qa` lists a path, the branch under
  test added or changed that config: stop, name its `data` settings,
  and ask the user whether to use it, since its health checks run on
  this machine (a yes covers its database writes too). `<base ref>` is
  what `sh "${CLAUDE_SKILL_DIR}/scripts/base-ref.sh" <remote> <base>`
  prints, with `<remote>` and `<base>` from `<cfg> get git.remote` and
  `<cfg> get git.base`: the remote branch, else the remote's default,
  else the local branch. Exits 3 and 4 print the ref too: use it. When it
  exits 2, the `git status` check stands alone.
- A `FAIL` from `health`: the app is not up. Ask the user to start it
  (`<cfg> get app.start` says how) and wait. Never start, restart or
  repair the stack yourself, except the bounded diagnosis start
  `references/rules.md` allows when the user asks for it.
- A `FAIL` from `--check`: give the user the line. A missing Playwright,
  Chromium or ffmpeg is theirs to install (the Chromium and ffmpeg lines
  name the command; `/flawless:setup` installs Playwright into
  `~/qa/.runtime`).
- **The served code.** Before the first take, and before a green take
  on a new commit, the stack must serve HEAD. Run
  `git branch --show-current` and `git rev-parse --short HEAD`, and note
  the branch and sha for the header and delivery. When
  `<cfg> get app.servesWorkingTree` is true and `git status --porcelain`
  lists a change to a file the app serves, the clip shows it: delivery
  then says the clip is of that sha plus uncommitted changes, naming the
  files, never of HEAD alone. When
  `<cfg> get app.servedMarker` is not `null`, also
  `<cfg> served <a file this branch (or the fix) changed> '<a short string it added>'`
  (a new label or the text inside a new string literal, in a file the
  app serves, never a whole line, since a dev server or bundler
  rewrites lines). Exit 1: the stack serves other code; ask the user to
  let it reload and wait, never record. Exit 2 (no marker for that
  file), or no marker at all: when `<cfg> get app.servesWorkingTree` is
  false, ask the user in one line to confirm the running build is from
  HEAD and record only on a yes; otherwise say on delivery that the
  clip assumes the stack serves the checkout as it stands.

Then read `notes.md` (the `notes` path from `where`, when it exists):
**App quirks** says how to drive the app, **Words** says which words the
clip's on-screen text uses, **External services** lists the outside
services the stack reaches and whether a run may call each.

**The ticket.** In this order, the user's words first:

1. A ticket the user names (the id written as the tracker writes it),
   or the ticket folder of a QA run in this session.
2. Else this branch's newest run record names the folder, since a run
   may have settled on another id than the branch carries. With
   `<branch>` from `git branch --show-current`, this prints the newest
   record; the folder above its `reports/` folder is the ticket folder:

   ```bash
   find "<home>/tickets" -mindepth 3 -maxdepth 3 -type f -path '*/reports/*' \( -name 'report-*.md' -o -name 'lite-report-*.md' -o -name 'lite-round-*.md' \) -exec grep -l -F -e '**Run on:** `<branch>`' -e '**Re-test of** `<branch>`' {} + | tr '\n' '\0' | xargs -0 -r ls -t | head -1
   ```

3. Only with none, `references/config.md`'s Ticket id, the rule the QA
   runs use, which also says what to tell the user.

Before you read or write anything in the ticket folder, tidy it once,
which moves what an older version of the plugin left at its top into
its folders:
`node "${CLAUDE_SKILL_DIR}/scripts/qa-config.mjs" tidy "<home>/tickets/<TICKET>"`.

## 1. Gather the material

For each defect, before writing a line:

1. **Which defects.** The user's own selection (defect numbers or a
   description) picks which. The defects and their numbers come from
   the first of these that exists: this session's bug comment; this
   session's report; a record in the ticket folder's `reports/` (a bug
   comment's `bugs-<sha>.md`, or a run's `report-`, `lite-report-` or
   `lite-round-<sha>.md`), the newest for a sha the user names, else
   the newest for HEAD (`git rev-parse --short HEAD`), else the newest
   there; the failed items of this session's run. Keep the source's
   numbers (`defect-1` is its defect 1); a described defect that source
   does not hold takes the next free number (section 2). Ask only when
   it is unclear which defect the user means.

   When the newest re-test round record, of any sha, that rules on the
   defect rules it FIXED or FIXED DIFFERENTLY (a later round leaves a
   closed defect out), take the head it tested (the `at HEAD <sha>` of
   its `**Run on:**` line, or of a `lite-round-` record's
   `**Re-test of**` line; never an anchor sha). When
   `git merge-base --is-ancestor <that sha> HEAD` exits 0, HEAD holds
   the fix and the defect should no longer show here: say so, and offer
   the green clip (section 6) when `repros/defect-<n>.mjs` once
   reproduced it (a red clip of it sits in `out/`, as `defect-<n>.mp4`
   or a kept `defect-<n>.<time>.mp4`, or `groups.json` lists the defect
   outside `noReplay`); else say a red clip needs a commit before the
   fix, which is the user's to check out. Otherwise say in one line that
   the round ruled it fixed at that head, and record red.
2. **The title.** When a bug comment or a report names the defect, the
   clip's `title` is `Defect <n>: ` and that defect's headline, word for
   word: its `###` heading without the severity dot, the number,
   markdown marks and a round tag such as `(new since the fix)`,
   capitals as written. The headline was weighed against the evidence,
   so other words can claim more, or less, than the comment does. A
   defect from a report's sheet or a pre-existing list:
   `Defect <n>: ` and the sheet's or item's headline without its tag.
   Write a title of your own, `Defect <n>: <what goes wrong>`, only when
   no comment or report names the defect.
3. **The steps that reproduce it**, as they were done: the page, the
   URL, the test user (an id from `<cfg> get users.list`, never any
   other account), the data (a record's name, a setting). The best start
   is the run's own script for the defect, from any session (run
   folders are under `<home>/tickets/<TICKET>/runs/`), found as
   `references/clip-runner.md`'s Start from the run's script says (A
   replay script), preferring the run on HEAD's sha that saw the defect
   (a re-test round on a fix shows the fixed behavior); and the scripts
   already in `repros/`, which ran under this runner. A helper the
   project's kept library or the run's `lib/` holds is called, not
   written again, and the builder pastes it in
   (`references/clip-runner.md`, Helpers in a clip script). A helper
   module in `repros/` that older scripts import (a `lib.mjs`) may be
   imported, never edited. A script `/flawless:bug-ticket` wrote to
   reproduce a bug seen by hand (its hand-over names the path, under
   `<home>/bug-tickets/`) is a start too: copy it into `repros/` under
   this defect's number, and leave the original where it is. When no
   run is at hand, derive the steps from the
   defect text, the ticket and the diff, and expect one or two script
   iterations.
4. **The selectors.** Prefer what the run proved, and accessible names
   (`getByRole`, `getByLabel`, `getByText`, `getByPlaceholder`). Read the
   app's markup only when nothing accessible exists.
5. **Expected and actual**, one plain sentence each, in the same simple
   words as the comment and the product's own words from `notes.md`.
   They show with the verdict, which a product owner reads, and name
   only what the check asserts. A hold, late send or abort the script makes
   opens `expected` with the same words as the check's label. When the
   defect hits two users or two places, read the first value in a step
   and assert both in the check; `expected` names both, and `actual`
   says only what one failing assertion proves, since one is enough for
   REPRODUCED.

## 2. Write one script per defect

File: `<home>/tickets/<TICKET>/repros/defect-<n>.mjs`, with `n` the
defect's number in the comment; a defect no comment numbers takes the
next free number, said on delivery. Before writing, list the folder
(`mkdir -p` it when it is missing).
When `defect-<n>.mjs` exists, read its header comment:

- Same defect, and the script still loads and shows it the same way:
  edit it.
- Same defect, now another way, or the script no longer loads: move it
  into `<home>/tickets/<TICKET>/superseded/<YYYYMMDD-HHMMSS>/`
  (`mkdir -p`, then `mv`; moving is not deleting) and write the new one
  as `defect-<n>.mjs`, since a re-test runs only that name.
- Another defect under that number: ask the user which number this one
  carries; never overwrite.

When `<home>/tickets/<TICKET>/repros/groups.json` lists defect n,
`defect-<n>.mjs` is also the fix chain's replay script, which the
replay command runs again (`references/clip-runner.md`, The group
file). Whether you edit it or write a new one, let each step wait for
the state the next one needs, and give it this skill's
`recorded red on` first line: the full re-test records its clip only
from a script whose first line says so (or an older one with no sha),
where `written for replay on` marks a bugfix prompt's.

Write the script with a quoted heredoc (`<<'EOF'`, so the shell leaves
its backticks and `${...}` alone) to its absolute path, the header's sha
from `git rev-parse --short HEAD` at the time. Template:

```js
// PROJ-123 defect 1, recorded red on <short sha>: the task count keeps a deleted task.
// Creates one task, Order paper <stamp>, which its own steps delete.
export default {
  kind: 'bug',
  title: 'Defect 1: The task count does not go down after a delete',   // the comment's headline, word for word
  steps: [
    'The owner adds a task',
    'Note the count above the list',
    'Delete the task',
    'The task leaves the list',
    'Look at the count again',
    'Sign in as the viewer and open the list',
  ],
  expected: 'The count above the list goes down by one after a delete, for the owner and for the viewer',
  actual: 'The count still includes the deleted task',
  user: 'owner@example.test',              // test user ids from the config
  users: ['viewer@example.test'],          // everyone loginAs() switches to
  start: '/tasks',
  run: async ({ page, step, check, pause, loginAs, expect, stamp }) => {
    const name = `Order paper ${stamp}`;   // fresh data on every run
    const row = page.getByRole('row', { name });
    const count = page.getByRole('status', { name: 'Task count' });
    let before;
    let ownerAfter;
    await step('The owner adds a task', async () => {
      await page.getByLabel('New task').fill(name);
      await page.getByRole('button', { name: 'Add' }).click();
      await expect(row).toBeVisible();
    });
    await step('Note the count above the list', async () => {
      before = parseInt(await count.innerText(), 10);   // "3 tasks" reads as 3
      expect(before).toBeGreaterThan(0);
    });
    await step('Delete the task', async () => {
      await row.getByRole('button', { name: 'Delete' }).click();
    });
    await step('The task leaves the list', async () => {
      await expect(row).toHaveCount(0);
    });
    await step('Look at the count again', async () => {
      await count.scrollIntoViewIfNeeded();
      await pause(2000);
      ownerAfter = parseInt(await count.innerText(), 10);
    });
    await step('Sign in as the viewer and open the list', async () => {
      await loginAs('viewer@example.test');
    });
    await check('The count went down by one', async () => {
      expect(ownerAfter).toBe(before - 1);
      await expect(count).toHaveText(new RegExp(`^${before - 1}\\b`), { timeout: 4000 });
    }, { at: count });                     // where the proof should be: the clip boxes it under the verdict
  },
};
```

Then build it, after every edit and before every take, and go on only
once it prints `built` (`references/clip-runner.md`, Helpers in a clip
script, which says when to add `--run`):

```bash
node "${CLAUDE_SKILL_DIR}/scripts/page-script.mjs" module "<home>/tickets/PROJ-123/repros/defect-1.mjs"
```

Rules for the script:

- **Five to twelve steps**, one user action each. Each `step()` label
  is a line of the clip's list of steps: plain English, no selectors,
  no code words, no dashes. `steps` lists the same labels in order, for
  whoever reads the script; the clip shows the labels as they ran.
- **Point the check at the place.** Give `check()` an `at` locator for
  where the proof should be on the last page (the count, the list a
  saved row should be in, the field that should have cleared): the clip
  draws a red box there under the verdict, and a green one on the fix.
  A thing that is missing has no place of its own, so name what should
  hold it. Leave `at` out only when the proof is not on the page.
- **Leave out of the frame what would be private** with
  `hide: ['user']`, `['address']` or `['errors']` (any of the three):
  the signed-in user's id, when it is a real person's email or phone
  (a project whose `notes.md` says the dev data holds real people's
  contacts); the page address past the host, when a path names a real
  person or carries a secret the runner did not mask; the console and
  network error texts, when one of them does. What is hidden never reaches the
  clip's log either.
- **Show the whole story around the failing click**, in four parts:
  the state before (open the list, show the value that will be
  affected); the action that triggers the defect; the consequence, held
  on screen for a couple of seconds (`pause(2000)`); and, where the
  defect has one, a second angle (reload the page, open the record
  again, switch to the other user, look at the list or the count). When
  the contrast explains the bug, add a control first: the same action
  in the case that works, then the case that breaks.
- **The same script must run on the fix.** Step labels say what the user
  does or looks at, never the verdict ("Look at the count again", not
  "The count is wrong"), and no step depends on the defect being there
  (no click on a button the fix removes): only the `check()` judges.
- **Exactly one `check()`, at the end**, as `references/clip-runner.md`'s
  Bug mode says: it asserts the expected behaviour with a short timeout,
  and only a failing `expect()` in it is REPRODUCED; any other error
  there is a SCRIPT ERROR, a locator that matched two elements or does
  not parse and a failing `expect()` the check caught among them. An
  error `check()` raises stays the result even when the script catches
  it, so never wrap `check()` in a `try`, and await every `check()`.
  No verdict comes from a page the app failed on (clip-runner.md, The
  page a check judges): when the Expected or the Actual is an error page
  (a refused page, 403; a removed record, 404; a form post answered 400
  or 422; the failing page, "Save answers 500"), list its status in
  `allowStatus` (`allowStatus: [500]`), so the same script judges the
  fix's working page too. Inside `toPass`, give the `expect()` a shorter
  timeout of its own than the `toPass`. A result that disappears (a toast, a
  snackbar) is checked on a lasting sign of the same behavior (the
  record, the list, a status line), named in `expected` and in the
  check's label.
- **Every `step()` does one visible thing.** Let the app settle inside
  the step (`await expect(locator).toBeVisible()` is a wait;
  `waitForTimeout` is a last resort). The runner already pauses before
  and after each step.
- **A defect inside a short window** (a race with an autosave, a double
  submit): put the actions that must land inside it in one step,
  labelled as the one thing the user does (`Click Save twice in a
  row`), and lower `slowMo` in the script (`settle` and `stepPause`
  only change the time between steps). A hold or late send (Hard rules)
  widens a window; the pace can still close it. When the clip and its
  replay disagree, in either direction, the pace is the first suspect.
- **A native browser dialog** (`alert`, `confirm`, `prompt`) is handled
  in the step that opens it, as `references/clip-runner.md` (The clip
  script) shows: the recording never draws one, and unhandled it is
  dismissed.
- **Aim for 30 to 60 seconds; 60 is a soft cap.** Plan the length
  before the first take: about 3 seconds per step, plus the app's own
  waits (a reload, a save or a user switch often adds 5 to 10 seconds),
  plus about 7 seconds for the title card and the verdict (up to 12 in
  the `full` layout, whose title card lists the steps). Cut waste (extra key presses, long
  waits, repeated steps) in the script before recording; section 4
  holds the take to this plan. Under 20 seconds the clip is probably
  skipping context. Never rush the steps or drop the control or the
  second angle to get under 60: when the story needs the time, one
  longer clip is fine. Split into two scripts only when the defect has
  two stories that read better apart (one per page, say).
- **Setup stays out of the clip only when it says nothing.** Creating
  the record is often part of the story; put it in `steps` unless it is
  noise. Noise goes in `setup`, which runs signed in before recording.
- **Fresh data on every run**, named so it reads naturally on screen,
  with `stamp` to keep it unique, so a re-run on the fix starts clean.
  When a name cannot make the data new (a booking on a date, a role on
  a seeded user), pick it in `setup` from what is free on each run (the
  next free date, a user still in the role), or, when an earlier run's
  `finally` did not put it back, restore it in `setup` and say so on
  delivery. A re-run that meets an earlier run's data is a SCRIPT ERROR
  to fix, never a verdict.
- **Data and clean-up** follow `references/clip-runner.md`'s A replay
  script (Fresh data on every run, It cleans up after itself), since the
  replay command and every re-test run this same `defect-<n>.mjs`
  again. On top of them: a direct database write (Hard rules, Database
  writes) uses a means `notes.md` gives, under any heading (none given:
  through the app only), and runs inside `setup`, so a re-run repeats
  it; the header comment names every
  record the clip creates or changes; the `finally` still records, so
  it works through `request` or the means the write used, never a page
  step or `loginAs`, and the verdict holds the page the check
  judged; `request` acts as the user signed in last, so end the clip as
  one who may undo the change, or undo an earlier run's leftovers in
  `setup` or in a first step that says so; and the `finally` catches
  its own errors: a failed clean-up
  prints one line (`console.log`) naming what stayed and never turns a
  verdict into a SCRIPT ERROR. Say on
  delivery what stayed, and what only another user or a page could
  undo.
- **A defect the report rules pre-existing** sets
  `ticket: '<TICKET> (pre-existing)'`, so the clip does not claim it
  for the branch.

## 3. Run it

One foreground Bash call per script, `timeout: 600000`, from inside the
checkout, one script at a time and only while the app is up:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs" "<home>/tickets/PROJ-123/repros/defect-1.mjs"
```

**The layout.** A clip shows the steps in a list beside the page
(`side`), unless the project's `options.clipLayout` says `full`
(`references/clip-runner.md`, What the viewer sees). When the user asks
for the page across the whole width (the word `full` in the command,
"full width", "the wide one"), add `--layout=full` to the take; when
they ask for the steps beside the page on a project set to `full`, add
`--layout=side`. Never record a second take to get the other layout:
section 5 (The other layout) draws it from the recording the take kept.

Add `--keep-previous` when Hard rules (Records stay) say so. When the
call comes back saying it was moved to the background (it passed its
timeout, or a message reached you while it ran), the recording goes on:
start nothing else, wait for its notification, and read the output file
it names. Read the whole output: `RESULT`, `DETAIL`, `VIDEO`, `LAYOUT`
and `TRACE` come at the end, while `WARN` lines and some `NOTE` lines come
before and as the steps run. An app that dies mid-run is a problem to report, not
to fix.

- **NOT RUN** (exit 3): something outside the script is missing, or the
  app answered a page with an error status or never got ready (section
  7). Give the user the `DETAIL` line. For a failed sign-in, run
  `<cfg> smoke <user>` to show which part is down, with the Bash
  timeout at `app.ready.timeoutMs` (or that user's own
  `ready.timeoutMs`) plus 250000, at most 600000 (the loader stops a
  smoke check itself at the ready timeout plus 240000). Do not edit the
  script for this.
- **SCRIPT ERROR** (exit 2): a step, a wait, or a rule of the runner
  failed. Read `out/defect-<n>.error.aria.txt` first, then `.error.png`
  (after `--replay`, `.replay-error.*`), fix the script, re-run. Three attempts that stop at the
  same step; one that gets past that step starts the count again. At
  three on one step, or six in all, stop: tell the user what the
  snapshot showed and what each attempt changed, deliver no clip, and
  go on only if they ask. When a clip took more than three attempts,
  say how many on delivery.
- **NOT REPRODUCED** when the defect should be there: the steps or the
  data differ from the run (when a replay of this script printed
  REPRODUCED, the pace: section 2, A defect inside a short window).
  Compare with the run's evidence, fix the steps, the data or how a
  locator finds things, never what the check demands, and re-run once.
  If it still passes, tell the user the script does not reproduce the
  defect and what you saw, rename that clip
  `out/defect-<n>.not-reproduced.mp4`, and say so. Never deliver that
  clip as evidence of the bug.
- **REPRODUCED**: continue.
- **The replay.** When the ticket folder's `repros/groups.json` lists
  this defect (the replay command runs this file), or the user asks for
  a replay, run
  the same script once more with `--replay`, in the same kind of call:
  it must print the clip's `RESULT`. When it does not, the script leans
  on the clip's pace (`references/clip-runner.md`, Replay mode): add a
  wait for state in that step and run both again, inside the attempt
  count above. A user who asks to replay first gets the `--replay` run
  before the first take.

## 4. Look at the clip before delivering

One contact sheet per started minute of clip (the `VIDEO` line gives
the length), a frame every 2 seconds, each viewed once. For minute `m`
(0, 1, 2 and so on):

```bash
ffmpeg -v error -y -ss <60*m> -t 60 -i "<home>/tickets/PROJ-123/repros/out/defect-1.mp4" -vf "fps=1/2,scale=480:-1,tile=5x6" -frames:v 1 "<home>/tickets/PROJ-123/repros/out/defect-1-sheet-<m>.png"
```

Then one frame at full size of the verdict, about 2 seconds before the
clip's end, and one of any other moment whose text a sheet leaves too
small to read (the list of steps, a readout, an error line):

```bash
ffmpeg -v error -y -ss <second> -i "<home>/tickets/PROJ-123/repros/out/defect-1.mp4" -frames:v 1 "<home>/tickets/PROJ-123/repros/out/defect-1-frame-<second>.png"
```

Check that the title card's title is the comment's headline (section
1), that the list shows the right steps and each one lights while its
action is on screen, that the failing moment is on screen before the
verdict, that the box under the verdict sits on the place the check is
about (no box, or a box on another place: give the check an `at`,
section 2, and re-run), that nothing private or misleading is on screen,
the address bar, the signed-in user and the error lines included
(section 2's `hide` leaves one out), and that the length fits section
2's plan: a take past 60
seconds whose sheets show waste the plan did not call for (a long hold,
a repeated step, a slow wait) is cut once and re-recorded; one whose
length the story needs is delivered with one line on why. Fix any
`WARN` in the on-screen text and re-run. A console or network error
the clip lists is the app's own (a failed request, a console error):
keep it, and say on delivery when one shows that the comment does not
mention. The clip stops on the picture the check judged, so what the
script's `finally` does afterwards never shows. Delete a clip's sheets
and frames once
you have viewed them. On delivery, say how the clip was looked at (how
many sheets, a frame every 2 seconds); never "frame by frame".

## 5. Deliver

Hand each mp4 over by `${CLAUDE_SKILL_DIR}/references/hand-over.md`:
the card, one caption per clip (which defect, what the viewer will see,
the length), and each clip's copy line last in the message below.
Without the card tool, give the absolute paths. Then one short message:

- where the files are;
- where each clip goes: a red clip under its defect's heading in the
  bug comment (`drag defect-1.mp4 into the comment, right under the
  defect's heading`); a green clip under that defect's line in the
  re-test round comment when one is coming, else in the PR for `dev` or
  on the ticket for `qa` (the user's word, else `<cfg> get audience`);
  a defect no comment lists, in the ticket opened for it, or, with
  none, say it waits for one;
- the `out/` folder, once, as the place of each clip's `trace.zip`
  (Hard rules);
- each line the sections above leave for delivery.

Do not rewrite the bug comment and do not add steps to it. If the user
wants a line in it, offer exactly this shape:
`Recording: defect-1.mp4 (attached)`.

**The other layout.** When the user asks for a clip already recorded in
the other layout (the full-width one, or the one with the steps at the
side), draw it from the recording the take kept, with no new take and
no app running (one foreground Bash call, `timeout: 600000`; it takes
about as long as the clip runs):

```bash
node "${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs" --remake "<home>/tickets/PROJ-123/repros/out/defect-1.mp4" --layout=full
```

It writes `defect-1.full.mp4` (or `defect-1.side.mp4`) beside the clip
and leaves the clip as it was; a clip kept under its time is re-made
from its own name. Look at it as section 4 says (one sheet per minute
and the verdict's frame), hand it over like any clip, and say which
file is which layout. `RESULT: NOT RUN` with no kept recording means
the clip predates kept recordings: a new take is the only way, on the
user's word, and only where the defect still shows.

## 6. Re-running on the fix

The scripts stay in the ticket folder. First compare
`git rev-parse --short HEAD` with the sha in the script's header (a
header with no sha predates that line: name HEAD and ask the user
whether this checkout holds the fix). The same commit and a clean
working tree (`git status --porcelain` prints nothing): tell the user
this checkout does not hold a fix yet and ask before recording;
bringing the fix in is their step. Then section 0's served check, on a
file the fix changed.

When the user asks only whether the defect still happens, with no
video, replay the script instead (one foreground Bash call,
`timeout: 600000`). Section 0's check for it is `--check --replay`,
which needs no ffmpeg:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs" "<home>/tickets/PROJ-123/repros/defect-1.mjs" --replay
```

or `"<home>/tickets/PROJ-123/repros/replay" 1` when the ticket folder
has the replay command. A replay creates test records as a clip does.
Give the user its `RESULT` and `DETAIL` lines, read as below (NOT
REPRODUCED never decides on its own that the defect is fixed), and make
no video.

When the fix lands and the user wants the green clip, run the same
script from the fixed checkout, with `--keep-previous` whenever Hard
rules (Records stay) call for it, as while `out/defect-<n>.mp4` is
still the red clip, which keeps it next to the new one:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs" "<home>/tickets/PROJ-123/repros/defect-1.mjs" --keep-previous
```

Sections 0, 3, 4 and 5 apply: the sheets show the expected result
before a green verdict, and delivery places the clip as section 5
says for a green clip, next to the kept red clip when there is one
(`defect-1.<time>.mp4`, the `KEPT:` line). For a script older than
these rules:

- A title that is not `Defect <n>: ` and the comment's headline stays
  as written, so the red and green clips match: skip section 4's title
  check and name the difference in one line on delivery.
- A check label that does not name a hold, late send or abort the
  script makes gets it named before the take, which changes nothing the
  check demands; `expected` stays as written, so the clips match.
  Delivery says the label changed and names the hold.

On the result:

- **NOT REPRODUCED** on the fix is the green clip, extra evidence the
  user can attach. It never decides on its own that the defect is
  fixed: say so, and when the contact sheet and the result disagree,
  ask the user to walk the steps once by hand; what they see decides.
  For a defect that depends on timing, say that a hand walk at normal
  speed may miss it.
- **REPRODUCED**: the script still sees the defect. Tell the user, with
  the clip.
- **SCRIPT ERROR** because the fix moved a control, or because the
  check's locator now matches more than one element
  (`the locator did not resolve: strict mode violation`): change how the
  script finds it, never what the check demands, and say so. Section
  3's three attempts apply.

## 7. Known failures

| Symptom | Fix |
|---|---|
| `NOT RUN`: no project config | Run from inside the checkout; else the user runs `/flawless:setup` |
| `NOT RUN`: the project config is not valid (a non-local `app.baseURL`, a removed key, or another problem) | `<cfg> check` lists each problem; the user fixes it with `/flawless:setup` (a repo config is the team's) |
| `NOT RUN`: sign-in failed | The app is down, or the user id is wrong and the config lists no users: `<cfg> health`, then `<cfg> smoke <user>` (with the Bash timeout section 3 gives) |
| `SCRIPT ERROR`: `<user> is not a test user of this project's config` | The config's `users.list` does not hold that id: write the script again for a listed user, or ask the user to list that one again |
| `NOT RUN`: the app or this account is down (`... and the ready page ... answered 503 too`) | A page answered an error and the app's ready page failed too: tell the user, who starts the app again (`<cfg> smoke <user>` shows which part is down); record again once it answers. Do not edit the script |
| `NOT RUN`: a check passed on a page the app failed on (`<path> answered 500 (the app failed), so nothing was judged`, or the browser's own error page) | The app is up but that page failed: tell the user, with the `DETAIL` line. Only when the Expected or the Actual is that error page, list its status in the script's `allowStatus` |
| `NOT RUN`: the sign-in of <user> did not hold | A fresh sign-in, at the end of the clip, got the sign-in page on the ready page: `<cfg> smoke <user>` shows it. The user fixes the config's `login` (`/flawless:setup`) or the app's session; record again once smoke passes. Do not edit the script |
| `NOT RUN`: a page answered 401 in a signed-in clip (`a signed-in clip never judges a page that asks it to sign in`) | The sign-in did not hold: `<cfg> smoke <user>` shows why; record again once it holds. Only when the claim is that sign-in page, list 401 in the script's `allowStatus` |
| `NOT RUN`: the start page is the config's ready page and was not ready | The ready signal never showed in the config's `timeoutMs`, or the loading text stayed: the app did not finish loading; `<cfg> smoke <user>` shows why. Set `ready: false` only when the defect is that page never getting ready |
| `NOT RUN`: no Playwright that can record clips | The repo's Playwright is too old; the user sets `browser.playwright` or lets `/flawless:setup` install one into `~/qa/.runtime` |
| `NOT RUN`: Chromium is not installed | The user runs the install command the line prints |
| `NOT RUN`: ffmpeg not found | The user installs ffmpeg (macOS: `brew install ffmpeg`) |
| `SCRIPT ERROR`: refusing to leave this machine | The script or the app headed off this machine; keep the clip on local pages |
| `SCRIPT ERROR`: list every user in `users` | Add the user id to `users` |
| The clip opens signed out although `user` is set | The app keeps its session where a storage state cannot carry it; tell the user, do not sign in inside the script |
| A step label cut short in the list or the strip | Shorten the step label |
| No box under the verdict, or a box on another place | Give the check `at`, the place the claim is about (section 2) |
| `NOT RUN`: this copy of the runner ships no clip-frame.html | Record with this skill's own runner, `${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs`; the ticket folder's copy only replays |
| `NOT RUN` from `--remake`: no kept recording | The clip predates kept recordings; a new take is the only way (section 5) |
| Clip too fast to follow | `--slow=400`, or a `pause(800)` after the key step |
| Anything else odd in every clip | `node "${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs" --selftest` must end `SELFTEST: ok`; if it does not, the runner or its tools are the problem, not the script |
