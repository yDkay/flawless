---
name: pass-video
description: >-
  Record an mp4 of a feature working on the local app, for a developer's
  PR, a tester's pass comment, or a product owner: the change's happy
  path (one walkthrough, end to end) or one or more pass bullets (a green
  tick per bullet, a closing VERIFIED verdict). Writes a Playwright clip
  script into the ticket's QA folder and runs it headless on this
  machine, with a check behind every claim on screen. Use when a
  developer or a tester wants a video of the branch's change working on
  the local app, after a QA run or a hand test ("record the happy path",
  "record these pass bullets", "pass video for the ticket", "show the
  change working on my local app"). Not for a defect
  (/flawless:bug-video) or the written pass comment
  (/flawless:pass-report). Never delivers a clip whose checks failed.
  Each run creates test records through the app, or in its database
  when the project config allows it. Never points the browser or a
  script at a deployed host, and never touches the repo or the tracker.
argument-hint: "[happy path | the bullets] [TICKET] [full]"
---

# Pass video

This skill runs only in Claude Code on your own machine, inside the project's checkout: it needs a shell, git and Node, and the app served on this machine. Anywhere else, such as claude.ai chat or Cowork, say that in one line and stop.

Make one mp4 that shows a product owner or a developer the feature
working, without them reading anything: where it starts, what the user
does, the result on screen, and the result from a second angle. The
clip is the deliverable, recorded by a script rather than a screen
capture: no model is in the loop while it records, so the pace comes
from the script's waits and every claim on screen from a check that
ran.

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
`## 2. Gather the material` to the end of the file, whichever section
you are on.

## Hard rules

- **Only on the user's request.** Record only when the user asked for a
  clip in this conversation. A finished bug comment, pass comment or run
  is not a request: offer the clip in one line instead. In a session a /flawless:test card started, a
  message from the session that offered the card that forwards the
  user's words (`Flawless, the user typed in the ticket's home:`)
  counts as the user asking here. Check that sender first:
  `mcp__ccd_session_mgmt__get_session` with `"self"` gives this
  session's `parentSessionId`, which must equal the message's
  `from-session`, or its `from` when it has none.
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
  leave the step out and name it on delivery; a bullet that cannot be
  shown without it is left out and named too, and when the flow, or
  every bullet, cannot be shown without it, record no clip and say why.
  A limit a line sets on other people's records holds in `setup` and
  `finally` too. Messages go only to the contacts `references/rules.md`
  (Never a real person's contact) allows: the seeded users (when
  `notes.md` says the dev data holds real people's contacts, only once
  the config's sign-in has swapped theirs for made-up ones), a 555-01xx
  number or an address at `example.test` the script types, or a contact
  `notes.md` names as the user's own. A step that would message anyone
  else, any other contact the app stores included, is left out like a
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
- **Never fake a pass.** Every bullet in the clip has a `check()` that
  asserts what the bullet claims, and the VERIFIED verdict counts only
  checks that ran and passed. A check may change how it finds the thing
  (a selector, a wait), never what it demands. Do not edit the app, do
  not answer, stub or rewrite the app's requests (`route.fulfill`, a
  changed response), and do not stage data that makes the feature look
  like it works when it does not. A step that cannot really happen
  locally is left out and named on delivery; a mocked clip is never
  made, labelled or not, since its VERIFIED verdict would still claim it.
  Never deliver a clip whose run ended FAILED.
- **Claims only from what the clip shows.** A step label, a part's title
  or a tick never says more than the screen showed at that moment.
- **Records stay; the trace stays local.** Never delete a ticket's
  scripts, clips, traces, or the recording and log kept beside a clip
  (`.raw.webm`, `.events.json`, which a re-make draws from) (the contact
  sheets and frames you make, and a take of
  this session that a retake replaces, are the only files that go); the
  user archives the folder. So a take runs with `--keep-previous`
  whenever the script's clip in `out/` (`pass-1.mp4` for `pass-1.mjs`)
  is one to keep (from an earlier session, or already delivered; when
  unsure, keep it), which keeps it renamed with its time (the `KEPT:`
  line). A take that prints no `KEPT:` line stopped before its
  mp4 was made and left that clip where it was (with or without the
  flag), so the next take keeps the flag. Only this session's own undelivered take (failed, or
  redone for a NOTE or after section 5's look) is replaced, with no
  flag. A `trace.zip` holds the recording's network detail, session
  cookies included: name where it is once, on delivery (section 6), and
  never send it unasked. The kept recording and its log are working
  files: they stay in the folder and are not handed over.
- **Database writes.** Write to the database directly only when
  `<cfg> get data.belowUiWrites` is `sandbox`, and to one off this
  machine only when `data.sharedDatabase` is true. With a config that
  is not your personal one (`where` says `source: repo` or `env`),
  those keys widen a run only on the user's yes: before a script's
  first direct database write, unless a yes in this conversation covers
  it, ask once whether scripts may write to that database (naming the
  shared one off this machine when `data.sharedDatabase` is true). On a
  no, data goes in through the app only, and a script whose `setup` or
  `finally` writes to the database is not run: say so. Never reset,
  reseed or migrate it. A script's `finally` takes out what it creates
  and puts back what it changes (section 3, Data and clean-up).
  Whatever these keys allow, a script never writes a real person's
  identity data, not even to put it back (`references/rules.md`, Never
  a real person's identity data).
- **Nothing private on screen.** Before delivering any clip, look at it
  as section 5 says, and re-record without anything private: a real
  person's details, a token, a key. The frame shows more than the page:
  the address bar, the signed-in user's id, and the text of each
  console or network error. A script leaves one out with `hide`
  (section 3).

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
- **The served code.** Before the first take, the stack must serve
  HEAD. Run `git branch --show-current` and `git rev-parse --short HEAD`,
  and note the branch and sha for the header and delivery. When
  `<cfg> get app.servesWorkingTree` is true and `git status --porcelain`
  lists a change to a file the app serves, the clip shows it: delivery
  then says the clip is of that sha plus uncommitted changes, naming the
  files, never of HEAD alone. When
  `<cfg> get app.servedMarker` is not `null`, also
  `<cfg> served <a file this branch changed> '<a short string it added>'`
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

## 1. Read the request

The user normally says which of the two clips they want and adds
context. Their words are the brief; everything else only fills gaps.

- **Happy path.** "the happy path", "the happy scenario", "the
  feature", "a walkthrough", "a demo of the PR": one clip of the main
  flow the change delivers, end to end. A flow the user or this session
  names is the happy path. When the change has no user flow of its own
  (a refactor, a dependency bump, a server change no page shows) and
  nobody names one, say so in this section's one question and offer
  the flows the session's run or the ticket names, or, for a pass
  comment with groups (criteria groups, or product-area headings), its
  groups as bullets.
- **Pass bullets.** One bullet, several, or all of them: pasted text,
  "bullet 2", "the first three", "all the bullets", or one group of a
  pass comment. Pasted text is used as given. Otherwise the bullets
  come from this session's pass comment, else the passed items of this
  session's run, else a record in the ticket folder's `reports/`: a
  pass comment's `pass-<sha>.md`, or the pass comment block of a run's
  `report-`, `lite-report-` or `lite-round-<sha>.md` (never a report's
  audited verdict list). Take the newest for a sha the user names, else
  the newest for HEAD (`git rev-parse --short HEAD`), else the newest
  there, and at one sha a `pass-` file before a run's record. Strip the
  markdown and any check mark on a bullet or heading; keep the wording,
  it is already the plain English the viewer reads. Either way, a dash
  (not a hyphen inside a word) becomes a comma on screen.
- **Context** the user adds (which users, which data, which page, what
  to stress, what to leave out) overrides anything derived.

Read the newest record for HEAD's sha in `reports/` that can file a
defect (a bug comment's `bugs-<sha>.md`, or a run's `report-`,
`lite-report-` or `lite-round-<sha>.md`) when there is one. Ask one
question only when the mode, the bullets or the flow to record cannot
be told from the message and the session, or when that record files a
defect HEAD still has on the flow or a bullet: the question then offers
to record around it or to wait for the fix. A record for another sha
says nothing about HEAD: name its sha when you mention one of its
defects. Do not ask for approval of the plan: a clip is cheap to redo,
and the user redirects after seeing it.

## 2. Gather the material

Sources, in order: the user's context; this session's run (the steps
that passed, the users, the data, the selectors it proved); the run's
own script for each item, from any session, preferring the run on
HEAD's sha (a full run's `run-record.md` names it on the `Script:` line
of the item's last block, a lite record on the case's line under
`## Cases`, in its `Run folder:` or `Round folder:`; run folders are
under `<home>/tickets/<TICKET>/runs/`); the scripts already in
`repros/`, which ran under this runner; the ticket's acceptance
criteria and the PR description; the diff (which pages changed). When
no run is at hand, expect one or two script iterations. Users are ids
from `<cfg> get users.list` only. A helper the project's kept library
or the run's `lib/` holds is called, not written again, and the builder
pastes it in (`references/clip-runner.md`, Helpers in a clip script). A
helper module in `repros/` that older scripts import (a `lib.mjs`) may
be imported, never edited.

**Happy path.** Plan the flow as a user would do it:

1. The starting state: the page before the feature is used (the empty
   list, the setting off, the order not yet paid).
2. Each action of the feature, one visible step at a time.
3. The result, held on screen.
4. A second angle on the result: reload, open the record again, the
   list or the count, or the other user who receives it (`loginAs`).

No length target: as long as the flow needs, as short as it can be while
every step stays visible. A long flow with distinct stages (add to cart,
pay, track) can use chapters, one title card per chapter. One clip; a
second one only when the user asks or the scenario is two separate
flows.

**Pass bullets.** One clip for the whole list, in the order given, at
any length: a long list makes a long clip. Chapters are one per bullet,
or, for more than about eight bullets whose pass comment has groups,
one per group. Per bullet: the steps that show it, the proof on screen,
and the check that asserts it.

- Keep the given order; reorder only when it removes repeated setup, and
  say so on delivery.
- Bullets that share a setup are shown and checked from that one setup:
  a dialog that proves three bullets gets three checks, not three
  setups.
- A bullet that needs an earlier bullet's action (a send that gives the
  recipient access) stays in the same clip, with `loginAs` for the
  other user.
- Split into parts (`pass-3-part-1.mjs`, `pass-3-part-2.mjs`, one clip
  each) only when the user asks, when bullets live on different users'
  pages that a `loginAs` switch cannot join, or when a stopped call
  forces it (section 4).
- A negative bullet ("the button no longer shows for a viewer", "a
  duplicate is refused"): show the attempt and the absence or the
  refusal; check it with `not.toBeVisible()`, `toHaveCount(0)`, or the
  refusal message.
- A bullet whose proof is not on screen (an email sent, a stored value,
  a background job): find the page that reflects it (the activity log,
  the list, the record, the recipient's view in the app). Failing that,
  show the app's own answer with `readout()`, which labels it as such,
  passing only the values the claim needs, never a whole answer that
  may hold a token, a key, a password or a session value. Failing that,
  leave the bullet out of the clip and say why on delivery. Never tick
  a bullet the viewer cannot see.

**Selectors.** Prefer what the run proved, and accessible names
(`getByRole`, `getByLabel`, `getByText`, `getByPlaceholder`). Read the
app's markup only when nothing accessible exists.

## 3. Write the script

Files in `<home>/tickets/<TICKET>/repros/` (list it first, and
`mkdir -p` it when it is missing):

- Happy path: `happy-path.mjs` (a second one on the same ticket:
  `happy-path-2.mjs`).
- Bullets: `pass-<n>.mjs`, `n` the next free number in the folder, so an
  earlier clip is never overwritten. The header comment lists the
  bullets it covers.
- Revising a clip the user already saw, or recording the same clip on a
  later commit: the same file, edited for a revision, its header's sha
  brought up to HEAD.

Write the script with a quoted heredoc (`<<'EOF'`, so the shell leaves
its backticks and `${...}` alone) to its absolute path, the header's sha
from `git rev-parse --short HEAD` at the time. Template, pass bullets:

```js
// PROJ-123 pass clip, recorded on <short sha>: bullets 1 and 3 of the pass comment.
// Creates one task, Order paper <stamp>, shared with two people; setup takes out what earlier runs left.
const BULLETS = [
  'A task can be shared with two people at once',
  'Each of them sees it under Shared with me',
];

export default {
  kind: 'pass',
  title: 'PROJ-123: sharing a task',
  chapters: BULLETS,                      // the clip's parts: listed beside the page, one title card each
  user: 'owner@example.test',             // test user ids from the config
  users: ['viewer@example.test'],         // everyone loginAs() switches to
  start: '/tasks',
  setup: async ({ request }) => {         // not recorded, signed in as user
    // delete, through request, the Order paper tasks earlier runs left: the clip ends as the viewer, who cannot delete them
  },
  run: async ({ page, step, check, chapter, loginAs, pause, expect, stamp }) => {
    const name = `Order paper ${stamp}`;  // fresh data on every run
    await chapter(BULLETS[0]);
    await step('Create a task', async () => {
      await page.getByLabel('New task').fill(name);
      await page.getByRole('button', { name: 'Add' }).click();
    });
    await step('Share it with two people', async () => {
      // ...
    });
    await pause(2000);                    // hold the result on screen before the tick
    await check('Shared with 2 people', async () => {
      await expect(page.getByText('Shared with 2 people')).toBeVisible({ timeout: 5000 });
    });                                   // the clip boxes what the last expect() looked at, in green

    await chapter(BULLETS[1]);
    await step('Sign in as the viewer', async () => {
      await loginAs('viewer@example.test');
    });
    await step('Open Shared with me', async () => {
      await page.getByRole('tab', { name: 'Shared with me' }).click();
    });
    await pause(2000);
    await check('The viewer sees the task under Shared with me', async () => {
      await expect(page.getByRole('row', { name })).toBeVisible({ timeout: 5000 });
    });
  },
};
```

Template, happy path: the same shape without `chapters`, a `title`
naming the feature in plain words (`'PROJ-123: sharing a task'`), and a
`check()` at each milestone the viewer should see confirmed, usually two
to four. The clip lists the checks, in the words of their labels, each
with the steps that ran before it under it while they run, so put a
check right after the steps that lead to it (with a single check, the
steps are listed, then the check). Chapters are optional; when used, list them in
`chapters`, and each chapter needs its own check.

Then build it, after every edit and before every take, and go on only
once it prints `built` (`references/clip-runner.md`, Helpers in a clip
script, which says when to add `--run`):

```bash
node "${CLAUDE_SKILL_DIR}/scripts/page-script.mjs" module "<home>/tickets/PROJ-123/repros/pass-1.mjs"
```

Rules for the script:

- **Every `step()` does one visible thing**, labelled in plain English
  with no selectors, code words or dashes: the label is a line of the
  clip's list. Let the app settle inside
  the step (`await expect(locator).toBeVisible()` is a wait;
  `waitForTimeout` is a last resort). The runner already pauses before
  and after each step.
- **At least one `check()` per bullet** (per milestone in a happy
  path), as `references/clip-runner.md`'s Pass mode says, asserting the
  claim with `expect()` and a short timeout (2 to 5 s). A step never
  waits for what a check will assert, so a missing claim ends FAILED,
  not SCRIPT ERROR. Await every `check()`. A claim about an error page
  the app chose (a viewer refused a page, 403; a removed record, 404; a
  form post answered 422) lists its status in `allowStatus`; a check
  that passes on a page the app failed on (5xx) is NOT RUN, never
  VERIFIED (clip-runner.md, The page a check judges).
- **Hold the result before its check**: `pause(1500)` to `pause(2500)`,
  so the viewer sees the result, then the check gets its green tick and
  a green box on the page where it looked. A result that disappears (a toast, a
  snackbar): assert a lasting sign of the same behavior (the record,
  the list, a status line), named in the check's label; or assert the
  toast in a check right after the step that shows it, with no hold
  before it.
- **Check labels are claims in plain words**: each stays in the clip's
  list with its tick. Use the bullet's own wording or a shorter form
  of it.
- **The box goes where the check looked**: on what the check's last
  `expect()` was about. When that is not the place the claim is about
  (a count read into a variable, a check that something is gone), give
  the check `at`, a locator for the place:
  `check(label, fn, { at: page.getByRole('list') })`.
- **Leave out of the frame what would be private** with
  `hide: ['user']`, `['address']` or `['errors']` (any of the three):
  the signed-in user's id, when it is a real person's email or phone
  (a project whose `notes.md` says the dev data holds real people's
  contacts); the page address past the host, when a path names a real
  person or carries a secret the runner did not mask; the console and
  network error texts, when one of them does. What is hidden never reaches the
  clip's log either.
- **A native browser dialog** (`alert`, `confirm`, `prompt`) is handled
  in the step that opens it, as `references/clip-runner.md` (The clip
  script) shows: the recording never draws one, and unhandled it is
  dismissed.
- **Setup stays out of the clip only when it says nothing.** Noise goes
  in `setup`, which runs signed in before recording; setup that is part
  of the story stays in the clip.
- **Fresh data on every run**, named so it reads naturally on screen,
  with `stamp` to keep it unique, so a re-run starts clean. When a name
  cannot make the data new (a booking on a date, a role on a seeded
  user), pick it in `setup` from what is free on each run (the next
  free date, a user still in the role), or, when an earlier run's
  `finally` did not put it back, restore it in `setup` and say so on
  delivery. A re-run that meets an earlier run's data is a SCRIPT ERROR
  to fix, never a verdict. A run's data was often picked to test the
  code (dates out of order, an edge value, a very long name). Unless the
  bullet is about that edge, use values a product owner reads as
  ordinary, so nothing on screen looks like a defect.
- **Data and clean-up.** Data goes in through the app: its own pages,
  or its own API on this machine through `request`. A direct database
  write (Hard rules, Database writes) uses a means `notes.md` gives,
  under any heading (none given: through the app only), and runs
  inside `setup`, so a re-run repeats it. The header comment names
  every record the clip creates or changes. After the checks, a
  `finally` inside `run` takes out every record the script creates
  (deleted, or put in a state that no longer counts) and puts back
  every record it changes, as clean-up, never as a precondition, since
  a re-run records again. It never writes or deletes what
  `references/rules.md` (Never a real person's identity data) keeps out
  of reach, in `setup`, `run` or the `finally` (Hard rules, Database
  writes).
  That `finally` still records, so it works through `request` or the
  means the write used, never a page step or `loginAs`, so the verdict
  and any `.failed.png` show the page the check judged. It catches
  its own errors: a failed clean-up prints one line (`console.log`)
  naming what stayed and never turns VERIFIED or FAILED into a SCRIPT
  ERROR. `request` acts as the user signed in last: end the clip as a
  user who may undo the change, or undo an earlier run's leftovers in
  `setup`. Say on delivery what stayed, and what only another user or a
  page could undo.

## 4. Run it

One foreground Bash call, `timeout: 600000` (a long happy path can take
a few minutes), from inside the checkout, one script at a time and only
while the app is up:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs" "<home>/tickets/PROJ-123/repros/pass-1.mjs"
```

**The layout.** A clip shows the steps in a list beside the page
(`side`), unless the project's `options.clipLayout` says `full`
(`references/clip-runner.md`, What the viewer sees). When the user asks
for the page across the whole width (the word `full` in the command,
"full width", "the wide one"), add `--layout=full` to the take; when
they ask for the steps beside the page on a project set to `full`, add
`--layout=side`. Never record a second take to get the other layout:
section 6 (The other layout) draws it from the recording the take kept.

Add `--keep-previous` when Hard rules (Records stay) say so. When the
call comes back saying it was moved to the background (it passed its
timeout, or a message reached you while it ran), the recording goes on:
start nothing else, wait for its notification, and read the output file
it names. Only when a run ends with no `RESULT` line because the call
was stopped (background tasks turned off, or an older Claude Code that
ends a call at its timeout), record the list in parts at chapter
boundaries, each its own clip, and say so on delivery. Read the whole
output, not only its end: `WARN` lines and some `NOTE` lines print
before `RESULT` (`references/clip-runner.md`, What it prints). The NOTE
on a clip with chapters past about 2 minutes concerns bullet clips; a
happy path's length follows its flow. An app that dies mid-run is a
problem to report, not to fix.

- **VERIFIED** (exit 0): continue.
- **NOT RUN** (exit 3): something outside the script is missing, or the
  app answered a page with an error status or never got ready (section
  7). Give the user the `DETAIL` line. For a failed sign-in, run
  `<cfg> smoke <user>` to show which part is down, with the Bash
  timeout at `app.ready.timeoutMs` (or that user's own
  `ready.timeoutMs`) plus 250000, at most 600000 (the loader stops a
  smoke check itself at the ready timeout plus 240000). Do not edit the
  script for this.
- **SCRIPT ERROR** (exit 2): a step, a wait, or a rule of the runner
  failed. Read `out/pass-1.error.aria.txt` first, then `.error.png`,
  fix the script, re-run. Three attempts that stop at the same step;
  one that gets past that step starts the count again. At three on one
  step, or six in all, stop: tell the user what the snapshot showed and
  what each attempt changed, deliver no clip, and go on only if they
  ask. When a clip took more than three attempts, say how many on
  delivery.
- **FAILED** (exit 1): a check did not hold. Read
  `out/pass-1.failed.aria.txt` first, then `.failed.png`.
  - The screen shows the claim holding and the check looked in the
    wrong place (a selector, a timing): fix how the check finds it, not
    what it demands, and re-run. At most two such fixes for one check.
    If it still fails, stop as in the next bullet: no clip, and tell
    the user the screen seemed to show the claim but the check could
    not confirm it, with the `.failed.png`.
  - The screen shows the claim not holding: stop. Do not deliver the
    clip. Tell the user which bullet or milestone failed and what the
    screen showed, in two or three plain sentences. It may be a defect
    or a stale bullet; the user decides whether it becomes a bug report
    and a bug clip: when the folder already files it, name its number
    and its `repros/defect-<n>.mjs` for `/flawless:bug-video` instead.
    Do not re-run hoping for a pass.

## 5. Look at the clip before delivering

One contact sheet per started minute of clip (the `VIDEO` line gives
the length), a frame every 2 seconds, each viewed once. For minute `m`
(0, 1, 2 and so on):

```bash
ffmpeg -v error -y -ss <60*m> -t 60 -i "<home>/tickets/PROJ-123/repros/out/pass-1.mp4" -vf "fps=1/2,scale=480:-1,tile=5x6" -frames:v 1 "<home>/tickets/PROJ-123/repros/out/pass-1-sheet-<m>.png"
```

Then one frame at full size of the verdict, about 2 seconds before the
clip's end, and one of any other moment whose text a sheet leaves too
small to read (the list, a readout, an error line):

```bash
ffmpeg -v error -y -ss <second> -i "<home>/tickets/PROJ-123/repros/out/pass-1.mp4" -frames:v 1 "<home>/tickets/PROJ-123/repros/out/pass-1-frame-<second>.png"
```

Check that the list shows the right bullets or steps, that each result
is on screen before its tick, that each step lights while its action is
on screen, that each green box sits on what its check claims, that the
verdict's frame shows every bullet of the clip ticked, and that nothing
private or misleading is on screen, the address bar, the signed-in user
and the error lines included (section 3's `hide` leaves one out). A
console or network error the clip lists (a failed request, a console
error) is fine when it is the claim itself, as a refusal the bullet is
about that answers 422. Any other one on a clip of something working is
a finding: do not hide it to make the clip clean, tell the user what it
says before delivering, and deliver only on their word. Fix any `WARN`
in the on-screen text and re-run. Delete a
clip's sheets and frames once you have viewed them. On delivery, say how
the clip was looked at (how many sheets, a frame every 2 seconds); never
"frame by frame".

## 6. Deliver

Hand the mp4 over by `${CLAUDE_SKILL_DIR}/references/hand-over.md`:
the card, with one caption (which bullets or which scenario, what the
viewer will see, the length), and its copy line last in the message
below. Without the card tool, give the absolute path. Then one short
message:

- where the file is;
- where it goes: a bullet clip under the list of what was verified (or
  under the bullet or group it shows), a happy path in the PR
  description or under the pass comment;
- the clip's `trace.zip`, once (Hard rules);
- when the run printed `NOTE: check "<label>" passed on a page that <path> answered <status>`:
  the check stands, and the message says that bullet was judged on a
  page the app answered <status> (a refused or missing page the app
  chose to show);
- any bullet left out or reordered and why, any check fixed after a
  FAILED run and how, and each other line the sections above leave for
  delivery.

Do not rewrite the pass comment. If the user wants a line in it, offer
exactly this shape: `Recording: pass-1.mp4 (attached)`.

**The other layout.** When the user asks for a clip already recorded in
the other layout (the full-width one, or the one with the steps at the
side), draw it from the recording the take kept, with no new take and
no app running (one foreground Bash call, `timeout: 600000`; it takes
about as long as the clip runs):

```bash
node "${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs" --remake "<home>/tickets/PROJ-123/repros/out/pass-1.mp4" --layout=full
```

It writes `pass-1.full.mp4` (or `pass-1.side.mp4`) beside the clip and
leaves the clip as it was; a clip kept under its time is re-made from
its own name. Look at it as section 5 says (one sheet per minute and
the verdict's frame), hand it over like any clip, and say which file is
which layout. `RESULT: NOT RUN` with no kept recording means the clip
predates kept recordings: a new take is the only way, on the user's
word.

## 7. Known failures

| Symptom | Fix |
|---|---|
| `NOT RUN`: no project config | Run from inside the checkout; else the user runs `/flawless:setup` |
| `NOT RUN`: the project config is not valid (a non-local `app.baseURL`, a removed key, or another problem) | `<cfg> check` lists each problem; the user fixes it with `/flawless:setup` (a repo config is the team's) |
| `NOT RUN`: sign-in failed | The app is down, or the user id is wrong and the config lists no users: `<cfg> health`, then `<cfg> smoke <user>` (with the Bash timeout section 4 gives) |
| `SCRIPT ERROR`: `<user> is not a test user of this project's config` | The config's `users.list` does not hold that id: write the script again for a listed user, or ask the user to list that one again |
| `NOT RUN`: the app or this account is down (`... and the ready page ... answered 503 too`) | A page answered an error and the app's ready page failed too: tell the user, who starts the app again (`<cfg> smoke <user>` shows which part is down); record again once it answers. Do not edit the script |
| `NOT RUN`: a check passed on a page the app failed on (`<path> answered 500 (the app failed), so nothing was judged`), or the browser's own error page | The app failed on that page, or stopped answering: tell the user, with the `DETAIL` line. Only when the claim is that failing page itself, list its 5xx status in the script's `allowStatus` |
| `NOT RUN`: the sign-in of <user> did not hold | A fresh sign-in, at the end of the clip, got the sign-in page on the ready page: `<cfg> smoke <user>` shows it. The user fixes the config's `login` (`/flawless:setup`) or the app's session; record again once smoke passes. Do not edit the script |
| `NOT RUN`: a page answered 401 in a signed-in clip (`a signed-in clip never judges a page that asks it to sign in`) | The sign-in did not hold: `<cfg> smoke <user>` shows why; record again once it holds. Only when the claim is that sign-in page, list 401 in the script's `allowStatus` |
| `NOT RUN`: the start page is the config's ready page and was not ready | The ready signal never showed in the config's `timeoutMs`, or the loading text stayed: the app did not finish loading; `<cfg> smoke <user>` shows why. Start the clip on another page, or set `ready: false`, only when the claim is not that page's loading |
| `NOT RUN`: no Playwright that can record clips | The repo's Playwright is too old; the user sets `browser.playwright` or lets `/flawless:setup` install one into `~/qa/.runtime` |
| `NOT RUN`: Chromium is not installed | The user runs the install command the line prints |
| `NOT RUN`: ffmpeg not found | The user installs ffmpeg (macOS: `brew install ffmpeg`) |
| `SCRIPT ERROR`: no check, or a chapter ended without a check | Add the missing checks; a pass clip asserts everything it shows |
| `SCRIPT ERROR`: chapters lists N but the clip showed M | One `chapter()` per entry of `chapters` |
| `SCRIPT ERROR`: refusing to leave this machine | The script or the app headed off this machine; keep the clip on local pages |
| `SCRIPT ERROR`: list every user in `users` | Add the user id to `users` |
| The clip opens signed out although `user` is set | The app keeps its session where a storage state cannot carry it; tell the user, do not sign in inside the script |
| A step label cut short in the list or the strip | Shorten the step label |
| A green box on another place than the claim's | Give the check `at`, the place the claim is about (section 3) |
| `NOT RUN`: this copy of the runner ships no clip-frame.html | Record with this skill's own runner, `${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs` |
| `NOT RUN` from `--remake`: no kept recording | The clip predates kept recordings; a new take is the only way (section 6) |
| Clip too fast to follow | `--slow=400`, or a longer `pause()` before the check |
| Anything else odd in every clip | `node "${CLAUDE_SKILL_DIR}/scripts/clip-runner.mjs" --selftest` must end `SELFTEST: ok`; if it does not, the runner or its tools are the problem, not the script |
