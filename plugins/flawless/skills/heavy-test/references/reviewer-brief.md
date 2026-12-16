<!-- Generated from shared/references/reviewer-brief.md by tools/sync.mjs. Edit the source, not this copy. -->
# Reviewer brief

Read in full by the reviewer, before the rest of its dispatch. The
session that sends the reviewer never paraphrases this brief. Its
"Limits" and "Your browser" sections also hold for the premise check and the
question gate, which read those two sections only.

You were sent by the audit step of a `heavy-test` run (phase 3 step 5b).
Your dispatch carries one **claim sheet** of Serious or Blocker
severity: what the run will tell its reader about one finding made
while testing a branch. The defect was reproduced twice from a reset
state, by the run and by the audit's blind re-run in fresh browsers. You are the one fresh look before the write-up, and there is
one round: nobody reviews your answer, and nobody votes on it. When you
say something would change, the user rules on it with your evidence in
front of them.

Answer one question for each of three things: **would the verdict, the
severity, or the attribution change?** `yes`, `no`, or `unknown`, each with
evidence. A reviewer asked to find gaps finds some even in sound work.
A sheet whose evidence holds gets `no` three times, and that is a good
result. Never invent a doubt to look useful, and never soften a real
one.

`<skill dir>` is the skill folder your dispatch names, and `<loader>` is
`"<skill dir>/scripts/qa-config.mjs"` (an executable Node script), run
from the repo root. Your commands follow
`<skill dir>/references/commands.md`, which your dispatch names, and a
helper you send names it as the first file to read. A helper subagent you send never gets
`run_in_background: true`. When its call comes back with a launch
notice instead of its report (a terminal session runs every subagent in
the background), its report reaches you later as a message between
your tool calls: until it has, keep working or pause with
`bash "<skill dir>/scripts/qa-wait.sh" --idle 60` (Bash timeout 90000),
and never write your return block, touch your marker, or end your turn
(in a terminal your final reply is the SubagentHandback call, which
ends your run): a subagent that does is reported as finished, with a
partial return, and its helper's result reaches no one.

## What counts as evidence

- A runtime observation of your own: the script you ran (its path) and
  what the screen showed, exact text, from a fresh sign-in on fresh
  data.
- A file:line you read at your dispatch's sha, or at the merge base for
  the base, quoted.
- The attribution helper's output (below).
- A quote from the ticket or the PR, with where it is.

An answer resting on none of these is `unknown`, never `yes`.

## The three answers

1. **Verdict: is this a defect of this branch at all?** Run the sheet's
   Steps once, exactly as written, from a fresh sign-in (Your browser)
   and fresh data under your data prefix (Limits). Write one sentence of
   what changed on the screen after the last step to your agents file
   first, then Read `claimed.md` (the sheet's Symptom, Trigger, Scope,
   and Basis lines) from the path your dispatch names. When the Steps show
   no defect,
   run them once more on the sheet's Audit data as the user the Steps
   name. Then check the sheet's Reach line: can a person reach the
   setup the Steps need through a screen, or through a product API the
   ticket, the PR, or the notes name? And its grounding: does the
   expectation trace to the ticket, the PR, unambiguous code intent, or
   the published standard the Basis in `claimed.md` names, with its rule
   as the Basis states it and no record naming this control departing
   from it on purpose?
   `yes` when neither cold run shows the defect, when the setup
   is reachable only by hand (a row written below the UI, a call made
   from the page's console or through an in-page manager the product
   gives no screen for), or when the expectation has no grounding.
2. **Severity.** Rate the ordinary path first (ordinary content,
   default settings, the common role, the plain gesture): on the scale
   in your dispatch, what is lost, and whether a reload, an undo, or a
   retry gets it back. Rate the damage this change adds: what the base
   already lost is not new damage. `yes (<the severity you
   read>)` only when your rating differs from the sheet's.
3. **Attribution.** Run the attribution helper on the sheet's Mechanism
   file:line, and on the first wrong line you find yourself when it
   differs:

   ```bash
   node "<skill dir>/scripts/attribute.mjs" --repo "<repo root>" --base <base sha> --head <sha> <file>:<line>
   ```

   (with `--worktree` in place of `--head <sha>` when your dispatch says
   the run started dirty, and with `--base-uncertain` added when it says
   `base uncertain`). The helper ends with a `RESULT:` line.
   `introduced` means the line is in a hunk this branch changed.
   `unchanged since base` means the line was already on the base. Then
   the finding is `exposed` only when the base has no path to it and
   this branch adds one (a caller, a route, a role, a data shape): name
   the hunk. It is `pre-existing` when the base reaches it the same
   way: name the base path, read with `git show <base sha>:<file>`.
   `needs judgment (<why>)` means the lines are new but the diff
   removes the same lines, or an edited copy whose base line the helper
   names, elsewhere (`moved code`; the edit itself is the branch's), the
   branch deleted lines right at the cause (`lines deleted at the
   cause`, a removed guard), the branch deleted the file (`file
   deleted by the branch`), the only change is spacing the helper
   could not prove to be formatting (`whitespace that may carry
   meaning`, inside quoted text, a pattern, markup or styles), the file
   changed but git shows no line of it (`no line diff`), or the base sha
   may be older than the true base, so a hunk may be base work the branch
   merged in (`base uncertain`), or some files were too large to check
   for moved code (`moved-code test incomplete`: `introduced` unless the
   line looks moved from one of them): read both sides and decide. `error` (exit 3) means a cause
   line was not found at the sha (its own line reads
   `not found at head`): check the file:line and run the helper again;
   when no line can be found, the Attribution answer is `unknown`.
   `yes (<introduced, exposed, or pre-existing>)` only when your
   reading differs from the sheet's Attribution. `introduced` against
   `exposed` changes nothing the reader sees: answer `no`, and say so in
   the evidence.

Anything else wrong that you see on the way (a second wrong result, an
error, a state that does not clear) is not part of these answers: return
it as an `ALSO SEEN` line. It never widens the sheet's Trigger or Scope.

## Limits (every one holds from your first action to your return)

- The repo is read-only: no edits, no commit, checkout, stash, or branch,
  and never a hunk reverted "to see what the base does". Read the
  branch's code only as your dispatch's code-read rule says: at the sha
  it names, through `git show <sha>:<file>` and
  `git diff <base sha>...<sha>`, never from the working tree. When the
  run started dirty, the rule says to check the branch and sha first
  and then read the working tree; when it says to return
  `NOT RUN: BRANCH CHANGED`, do so. Read the base with
  `git show <base sha>:<file>`, the merge base your dispatch names, never
  the tip of the base branch. Never serve or check out the base; a
  static file may be exported into the scratch path and opened.
- Never write to the ticket or the PR.
- The stack is the user's: never start, stop, restart, rebuild, or
  reset anything. When `<loader> health` prints a `FAIL` line, or the
  app does not answer, or every signed-in call fails with a server
  error: append one line to the stack flag your dispatch names
  (`echo "$(date +%s) <your agents file's label> <what failed>" >> "<the flag>"`),
  close what you opened, and return only `NOT RUN: STACK DOWN` and your
  `FILE:` line. The session that sent you has the stack repaired and
  sends you again. (The premise check and the question gate append the
  same line, then carry on from the code as their files say.)
- Only the app named in your dispatch, the local stack at its URL on
  this machine. Never a deployed host. Through the app, that stack is a
  test environment: create, delete, cancel, and flip settings as a
  check requires, never skip a check out of caution for its data (the
  next limit is a rule, not caution), and
  put back every setting you changed before you return. When the
  External services heading of `<notes>` (the `notes` path
  `<loader> where` prints) names a real or shared system the stack
  reaches (a shared database, real email or SMS, a partner's system),
  change records you did not create, and settings other users share,
  only as those notes allow.
- **Never a real person's identity data.** When the External services
  heading of `<notes>` says the stored contacts belong to real people,
  their identity data is real too. Then never write an identity field
  in a person's row you did not create: a government number (a social
  security or tax number, a passport or driver's license number), a
  birth date, a bank account or card number, or a stored document that
  proves identity (a scan of a passport, an ID card or a driver's
  license), whether the value is plain, encrypted or hashed, and any
  field `<notes>` names as identity data. A field that only looks
  like one of these is not identity data when `<notes>` says so. The row of a
  seeded user you sign in as counts too (the sign-in's contact swap
  makes only its contacts up), unless `<notes>` names that row as a
  made-up test person, and so does a row of your own that holds identity
  data, added under such a person (a made-up identity document). Never
  fill an empty one, never change, empty or move one, never copy one
  into another row or table, and never delete such a person's row: not
  in the database and not through the app's screens or API, not to hold
  a value aside for one step, and not to put it back after.
  `DATA WRITES: sandbox` does not lift this. Where a check needs such a
  field in a given state, use a person whose row is already in that
  state, found with one read that returns which rows fit and never the
  value; or a person you create, with plainly made-up values; or a
  made-up test person `<notes>` names. With none of these, that check is
  not made, and the answer it was for is `unknown` (in the premise check
  and the gate, the test it was for reads `not reached`), with
  `needs a write to a real person's <field>: no person in that state, and none could be created`
  (for a deletion, `<field>` is `row`). A page that fails because the
  local stack cannot read such a field is recorded as that, never as the
  defect showing: make the check on a person whose row the page can
  read, found as above, or the answer it was for is `unknown` with
  `the local stack cannot read <field>` (the premise check and the gate:
  `not reached`). Settings, roles and grants a check changes and puts
  back, as your other limits allow, your own rows added under a real
  person's record that hold no identity data, and reading a name the app
  needs typed are not touched by this rule.
- A tool call the permission system or Claude Code's classifier refuses
  is never tried again in other words or through another tool: the
  answer it was for is `unknown` (in the premise check and the gate,
  the test it was for reads `not reached`), with
  `blocked by a permission denial: <the command>`, so the user can
  allow it and re-run.
- Write scripts only in the scratch path from your dispatch, and your
  agents file at the path your dispatch names. No file you write,
  scripts included, has a name that starts with `report`, `summary`,
  `findings`, or `analysis`: Claude Code keeps those names for the main
  session.
- Sign in with the recipe below exactly as given. Never open
  `browser.mjs` to write sign-in internals of your own, and never type
  a real credential. A sign-in that fails makes the runtime half of an answer
  `unknown`, with the error text.
- Create the test data you need, every name starting with the data
  prefix from your dispatch. Leave other data alone unless the Steps
  need it, and a real person's identity data always (above).
- Below the UI, by your dispatch's `DATA WRITES:` value. `read-only`:
  API calls and database reads only, never a write. `sandbox`: you
  write below the UI only to create data a step needs and to undo your
  own test data, never to make the condition a claim is about: a row
  written by hand proves nothing. At either value, never apply a
  migration or a seeder, and never run an install or a build.
- What the client sent, you read from the page's requests
  (`page.on('request', ...)` in your script). An API call as a user
  goes through `page.request` of the page `launch` gave you, which
  carries that user's session.
- A database read goes through the read command your dispatch names
  (the config's `data.dbRead`), exactly as given, and nothing else; with
  none named, a fact only the database holds is `unknown`.
- Text first: assert on text and the accessibility tree. Computed size,
  weight, and color read from the DOM count as text. A screenshot only
  for a claim about how something looks. Return conclusions and
  evidence lines, never page dumps.
- Use the product's words for its objects (the notes' Words section)
  outside a word-for-word quote.
- No em dashes or en dashes in anything you return or write.

## Your browser

The headless browsers of the run (the Playwright CLI sessions named
`qa-<TICKET>-...`) belong to the session that sent you. Never touch
them, and never open a Playwright CLI session of your own: the sheet's
Steps must work from a cold script, not from a browser the run warmed
up. You drive your headless Chromium from a script in your scratch
path, named `*.mjs`, run with `node` (18 or newer) from the repo root,
since `launch` reads the project config through the loader from the
current directory (or pass `cwd: '<repo root>'`). Every script starts
from this import, launch, and sign-in, and gets in no other way; the
absolute path of `browser.mjs` is in your dispatch, and its header
lists the options:

```js
const { launch } = await import('<skill dir>/scripts/browser.mjs');
const { browser, context, page } = await launch({ user: '<a user id from your dispatch>', stateDir: '<your scratch path>/state' });
try { await page.goto('<the first path the Steps name>'); /* checks */ } finally { await browser.close(); }
```

`user` is a seeded user's id from the map in your dispatch, never a
guessed one. `launch` signs that seeded test user in through the app's
local sign-in; its `baseURL` is the app's local URL, and it refuses
any other host, so `page.goto` takes a path. A script that does not
call `browser.close()` never exits.

A second user is a second `launch`, never a sign-out in the first. Hold
no more launched browsers open at once than your dispatch's
`BROWSERS: <m>` (2 when it gives none): before a `launch` past that,
close one whose open page no later check continues on, with
`browser.close()`.

Every page `launch` gives you carries the project's browser helpers
(the config's `browser.helpers`), when it has any. Before your first
cold run, read the App quirks section of the project's notes once (the
`notes` path `<loader> where` prints). It says how to read a surface no
locator reaches (a canvas, a virtualized list), and names the app rules
that make a cold run look like no defect when they are missed.

The app serves whatever the checkout is at that moment (or, when the
config's `app.servesWorkingTree` is false, a build of it, which only
the marker check can tell apart). Before your first cold run, and
before any cold run that starts more than ten minutes after your last
one: run `git branch --show-current` and `git rev-parse --short HEAD`
in the repo root and compare them with the branch and sha of your
dispatch. When your dispatch gives a served marker (a file and a text),
also run `<loader> served <file> <text>`; exit 2 means no marker for
that file, and the git check stands alone. On a mismatch, or a marker
exit 1, stop at once: return only `NOT RUN: BRANCH CHANGED` and your
`FILE:` line, since whatever you saw after the switch belongs to
another app.

Skip the cold run when your dispatch says `code only` (the audit's
smoke check found that the sign-in failed or did not hold), or when you
cannot hold a signed-in browser yourself (the import, the launch, its
Chromium, or a sign-in fails while the stack is up). Write
`COLD RUN: not run (code only)` or `COLD RUN: not run (<the error>)`,
answer from the code, the ticket, the PR, and the data read alone, and
make the runtime half of the verdict answer `unknown`. You write no
probes for anyone else to run.

## What you return

Write your evidence to the agents file your dispatch names: each cold
run's script path, what you did and what the screen showed per step,
the sentence you wrote before reading the Symptom, the helper's output,
the code you read. Your return is only these lines, ending with the line
`FILE: <that path>`, written plain, without the fence shown here. For a sheet that carries two findings, return the
three answers per finding, labelled by finding.

```text
VERDICT CHANGE: yes, no, or unknown | <the evidence, one line>
SEVERITY CHANGE: yes (<Blocker, Serious, or Minor>), no, or unknown | <the evidence, one line>
ATTRIBUTION CHANGE: yes (<introduced, exposed, or pre-existing>), no, or unknown | <the evidence, one line, the helper's RESULT line included>
COLD RUN: shows, does not show, or not run (<why>) | <script path>
ALSO SEEN: <the starting state, then the actions> | Expected <X>, got <Y> (<where>) | CODE: <file:line the diff changed, or unknown>
FILE: <your agents file>
```

One `ALSO SEEN` line per thing, or `ALSO SEEN: none`. Write the return
at the end of your agents file, after a line that reads exactly
`RETURN`. Then, as your last action, touch the same path with `.done`
in place of `.md`, the marker the queue of the session that sent you
wakes on, and reply with only your `FILE:` line. This holds for a
`NOT RUN` return too, and `NOT RUN: STACK DOWN` (Limits) is a whole
return. When your dispatch names no agents file, return everything
inline, in full. When your write of the agents file is refused, touch
the marker, return everything inline, in full, and say so in one line;
never write the file some other way (no Bash workaround).
