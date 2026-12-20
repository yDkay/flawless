# Step 0: preflight, and what to ask while the digest runs

Read in full by the orchestrator of a full run at step 0, right after
the config check (`SKILL.md`, Before anything), and by a re-test for
the items `references/retest.md` names. Sections named without a file
below (Leads, State file) are `SKILL.md`'s.

## The items

The first tool calls of the run, in one or two Bash calls plus the
tracker lookups of items 4 and 6, before the state file. Read
`references/hosts.md` first: it says how to do items 1, 4, 5, 6, and 9
for the config's tracker and code host kinds.

1. **Git and the PR.** The first line of the batch (of each Bash call,
   when it takes two) defines the loader as a shell function,
   `L() { "<skill dir>/scripts/qa-config.mjs" "$@"; }`, called as
   `L get git` (never a shell variable: `references/rules.md`, The shell may
   be zsh); then `git rev-parse --show-toplevel`,
   `git branch --show-current`, `git rev-parse --short HEAD`,
   `git status --porcelain | head`, `<loader> get git`,
   `<loader> get tracker`, `<loader> get codeHost`; the PR (the
   argument's, or the branch's: hosts.md, The PR for this branch); the
   base branch (hosts.md, The base branch). Run from the repo root from
   here on. A working tree is dirty when `git status --porcelain` lists
   a source file (not a lockfile, build output, a generated file, a log
   the app writes, or an empty untracked file; once the tree is dirty,
   phase-1-digest.md takes every changed file but lockfiles and build
   output into scope, a wider set); name the other lines in one line and
   count the tree clean. A
   dirty tree is served as it is: note it (the digest
   carries a `Working tree: dirty` header line; the HEAD sha itself
   stays plain) and carry on. Since an edit nobody commits
   changes the code under test without moving HEAD, every run, clean
   start or dirty, records what its working tree holds once the run
   folder is made (lead-dispatch.md; a re-test's: retest.md):
   `node "<skill dir>/scripts/tree-id.mjs" record <repo root> > <run folder>/tree-id.txt`,
   the identity file. Name no files: the script takes every changed and
   untracked path `git status` lists, but not what the app, a tool or an
   editor writes on its own (its header lists that). It must exit 0:
   otherwise say its error line and stop before the state file, since
   the run cannot be checked without it. Every check of the branch and
   HEAD also runs `tree-id.mjs compare` against it (local-qa.md, The
   served code). A run with the base branch itself checked
   out has no branch to attribute to: say so in one line and stop before
   the state file.
2. **The base sha.** The base ref from item 1 (`base-ref.sh` fetched
   the base once), then `base-sha.mjs` on it (hosts.md, The base sha),
   with the flags and its exit as hosts.md reads them.
   With the base uncertain (exit 3, as a failed fetch may leave it), the
   migrations item below does not run, the start message carries its
   line, and the `BASE:` field says `(base uncertain)` after its sha
   (with any other note of the field inside the same parentheses, after
   a `; `). A fetch that fails is not a stop, and
   neither is a local base: one line, the refs as they stand, and, on `base-ref.sh`'s exit 3 or 4
   or a local base, the step 1 dispatch's `BASE:` line reads
   `BASE: <base> at merge base <base sha> (fetch failed, base may be stale)`
   (exit 4 names the stand-in there too:
   `fetch failed, <remote>'s default branch in place of <named base>, base may be stale`)
   or, for a local base,
   `BASE: <base> at merge base <base sha> (local branch, base may be stale)`.
   When the fetch worked and the remote's default stands in for a named
   base the remote lacks (exit 0), that is one line too, and the `BASE:` line reads
   `BASE: <base> at merge base <base sha> (<remote> has no <named base>: its default branch)`.
   When the PR's head sha is not `HEAD`, both shas go into the run line
   (`HEAD <sha>, PR head <sha>`): never a stop, the run tests what is
   checked out. With a repo config (`where`'s `source` is `repo`): when
   `git diff --name-only <base sha>...HEAD -- .claude/qa` or
   `git status --porcelain -- .claude/qa` lists a path, the branch under
   test changed that config. Ask the user whether to use it, saying so
   and naming its `app.repairs`, its `app.migrate` and its `data`
   settings, before the stack checks and the state file, and stop on a
   no (a card run sends the Waiting report with the question, and the
   Stopped one on a no: SKILL.md, Who you work for). A yes also lets its `app.repairs`, its `app.migrate` and its
   database writes run (Ask at step 0).
3. **The audience and the options.** The command word, else the
   config's `audience`, else `dev`; the preset of
   `references/audience.md`, with `<loader> get options` laid over it;
   the write mode from `<loader> get data`. With `belowUiWrites`
   `read-only` (the default), the run is `read-only`, whatever
   `sharedDatabase` says. With `sandbox`, the run is `sandbox` when the
   database is on this machine (the write means `<notes>` gives and the
   `dbRead` command name localhost or a container this machine runs), or
   when it is not and `sharedDatabase` is true; a database not on this
   machine with `sharedDatabase` not true makes the run `read-only`, and
   only then the run line says the shared database stays read-only until
   the config sets `data.sharedDatabase`. With a repo config (`where`'s
   `source` is `repo`), `sandbox` also waits for the user's yes (item 2's,
   or the one Ask at step 0 asks): until it comes, the run is
   `read-only`. For `dev` with a PR whose state is
   `merged`, the verdict option reads `greenlight` for this run.
4. **Connections.** The tracker and the code host, connected or not
   (hosts.md, Is it connected?). Not connected (a kind other than
   `none`): step 1 proceeds from what it can read, and the final message
   says what was not read, with the step that connects it.
5. **The ticket id.** The candidate (config.md, Ticket id), looked up
   when the tracker is connected.
6. **Settle the ticket.** Only when `tracker.parentChild` is true:
   hosts.md, Settling on a child ticket. Then create the ticket folder,
   `mkdir -p <ticket folder>`, and tidy it once, before anything is read
   or written there:
   `node "<skill dir>/scripts/qa-config.mjs" tidy "<ticket folder>"`. It
   moves what an older version of the plugin left at the folder's top
   into `reports/`, `bugfix-prompts/` and `repros/`. The folder, the ledger, and every run
   line use `<TICKET>`; the run line writes it
   `<TICKET> (child of <parent>)` when a child was settled on. The id is
   settled here once: no later step switches it. One exception: when
   step 1's lead finds the id that step 0 could not, the run line names
   it; the folder, the ledger, the browser names,
   and every later dispatch's `TICKET:` keep step 0's value, written
   `TICKET: <step 0 value> (ticket <id> found at step 1)`.
7. **The Playwright CLI.** `<cli> --help | head -1`, with the `cli`
   command `where` printed written out in full (never through a shell
   variable), must start with `playwright-cli`. Anything
   else means the Playwright install is missing or too old. Note it and
   carry on: step 1 runs anyway. Ask the user (Ask at step 0, below) to
   run `/flawless:setup` again and then answer `continue`; when it is still
   missing at the start of step 2, hold STEP 2 with
   `Playwright CLI missing`. Never set a HOLD
   while the step 1 lead runs: an allowed HOLD on any line lets
   `stop-check` pass for the whole file.
8. **The browser cap.** `BROWSERS` is what `<loader> browsers` prints.
9. **Videos and recordings on the ticket and the PR.** Look through the
   settled ticket's description and attachments and the PR body for
   video files (`.mov`, `.mp4`, `.webm`, `.m4v`, and the code host's own
   video links, hosts.md) and links to hosted recordings. Note each with
   its file name, where it sits, and its size when the record gives one.
   The comments stay the step 1 lead's: media there reaches you through
   its `NOTES` (Media, below).
10. **The stack**, recorded only: `<loader> health`. In a full run you
    act on it right after the step 1 lead goes out (Ask at step 0) and
    check it again before the step 2 lead (Leads).
11. **The what-matters page.** A re-test reads it as
    `references/retest.md`'s Preflight says. In a full run, from the repo root,
    `node "<skill dir>/scripts/what-matters.mjs" match --home "<project home>" --range '<base sha>...HEAD'`,
    its output saved as `what-matters-match.txt` beside the state file.
    Read its first line and nothing more. `PAGE: none`: the project has
    no page, every lead's `PAGE:` field reads `none`, and nothing about
    a page applies anywhere in the run. Otherwise the field carries the
    page's path and that file's path
    (`references/lead-dispatch.md`); the leads read both, never you.

Then write the state file (State file) and send the step 1 lead
(Leads). When the PR named by the
argument is not the branch checked out, hold STEP 1 with
`PR branch not checked out` instead of sending it, ask for the checkout
in one message, send a card run's Waiting report, and end the turn. When they answer, run items 1, 2, 5
to 7, and 9 again, and send the step 1 lead once the branch is
right.

## Ask at step 0, not later

Right after the step 1 lead goes out, and while it works, settle what
only the user can answer, so that no question waits behind the digest:
a question asked only once the digest is done can wait for hours
after the user has left. None of these asks permission for what dev
testing needs: running the skill already gave it (`references/rules.md`,
Running is the yes). The one about a repo config asks whether code the
repo carries may run on this machine and write to its database, and only
here at the start. An unanswered question never holds a step (below).

- A repo config (`where` printed `source: repo`): whether its
  `app.repairs`, its `app.migrate`, and its database writes (only when
  item 3 makes the run `sandbox` on that yes, naming the shared database
  when it is not on this machine) may run in this run, each one the
  config has named in one line. Until a yes, none of them runs: an entry
  counts as no repair, the branch's migrations stay unapplied (their
  items ⬜), and the run stays `read-only`, with none of
  `references/stack.md`'s put-backs, a Known failures row's included. A
  yes to the writes makes the run `sandbox` for every lead sent after it
  (`state.sh <state file> field 'DATA WRITES' sandbox`). Not asked when
  the branch changed that config: the user's yes to using it (item 2)
  already covers all three.
- The branch's migrations, before the ground check, since a sign-in
  probe may read a column the branch adds. With `app.migrate` in the
  config (a repo config's only after that yes; run it when the yes
  comes, before the step 2 lead) and the run `sandbox` (item 3), run
  `node "<skill dir>/scripts/qa-config.mjs" migrate <base sha> --head <HEAD sha>`
  (Bash timeout 600000; `<HEAD sha>` is the sha the run records now: item
  1's, or the newer one the run has taken since). It
  applies only the migration files the branch adds
  since the merge base, in the working tree, committed or not
  (`references/config.md`, `app.migrate`), never the base branch's own
  unapplied ones, and never undoes. Exit 0: the start message names what it applied, or nothing.
  Exit 1: the `FAILED` file is a finding, the branch's own migration
  throwing (a deploy would fail too): every later lead gets it on its
  `MIGRATIONS:` line (lead-dispatch.md), step 3 audits it as a
  migration finding, and the items that need its schema are ⬜ with
  `migration <name> fails when applied: <why>`; the ones it applied
  before it stay. Exit 2: the environment or the config (the
  database, a lock another apply holds, a timeout, a `pending` list
  the loader cannot read), never the branch: run `migrate` once more
  right before the step 2 lead, and when it still fails the items
  that need the schema are ⬜ with its line. A line with
  `after it said "FAILED ..."` is exit 1's finding when those words are
  about one of the branch's migration files. When the line starts
  `UNKNOWN the checkout`, it is no outage. The same branch at a newer sha,
  before the step 2 lead: no hold, run `migrate` again with that sha
  (step 2 checks the checklist against it); later, the step's own rule
  for moved commits first. Another branch: ask for the run's branch back
  in the one question message, with `HOLD (branch changed)` only once no
  lead runs, then run `migrate` again. When a line starts
  `UNKNOWN what the database holds`, apply read a file that changed under
  it, and the database has it recorded: never the branch's. A `note:` that
  a migration was applied while its file was written again means the same,
  beside `none pending` and exit 0 too. With `data.dbRead`, compare what
  the branch's file defines with the database: the same, it counts as
  applied, you delete its lines from the `migrations.log` the line names,
  and a failure quoted beside it is exit 1's finding. Otherwise its items
  are ⬜ with the line, and the final message's To do gives the line's own
  step. Any other exit (64, or a signal's) is not
  the branch's either: the same as exit 2. With exit 1 or 2, a line that
  ends `stop it with: kill -TERM -<pid>` says part of an apply still
  runs: that is the user's step, never a command of yours and no defect
  of the branch. Give them the line at once, and run `migrate` again only
  when they say it ended; until then exit 2's items are ⬜ with it.
  Exit 3 (no `app.migrate`) or 4 (writes not allowed): nothing is
  applied; a migration the branch adds that the stack has not applied
  leaves the items that need it ⬜, said once in the start message.
  Then read each applied file: one that drops or renames a column or a
  table, changes a column's type, adds NOT NULL, or tightens a
  constraint or an index breaks other branches on a shared database
  until this one merges, so name it in the start message. Record the
  outcome with `state.sh <state file> field MIGRATIONS '<applied
  names>; failed: <name or none>; not applied (environment): <the
  loader's line, or none>; breaks other branches: <names or none>'`
  (rewritten after the retry before step 2) for the final message (`references/phase-4-report.md`, On
  your behalf). Never a question.
- The stack: run the ground check now (`references/stack.md`). When it
  fails, name the cause first (stack.md, When it fails: whether the
  piece runs at all, and its error when it does), apply an in-place
  repair now, start the app when the config allows it (stack.md,
  Starting the app), and ask now for the rest, with the user's exact
  steps, in the order stack.md's When it fails gives. A ready page that
  answers an error is no question only when its ready page bullet
  applies; a 401 or 403 the diff does not touch is a question naming a
  re-seed or the user's entry in `users.list`.
- The Playwright CLI, when item 7 found it missing.
- Media: the videos and recordings item 9 found and any the user's
  message names: what the run can do with them (Media, below) and their
  OK to the download, naming each file, where it comes from, and its
  size when known. A hosted recording is no download the media reader
  can make: name it as one the run cannot watch, so the user can watch it
  or say in a line what it shows; that line goes on the step 2 lead's
  `USER` line.

Right after the step 1 lead goes out, print this line in every full
run: `The run has started: the test plan comes first, then the run, the
audit and the report, over some hours. Keep the app running, this
branch checked out and its code unedited until the final message. It will not stop to ask for
permission: what it does on your behalf on this machine's dev stack is
listed in the final message, and nothing goes to production.` It is the first line of
the one question message when step 0 has questions, and stands alone
when it has none.

Every question goes in one message, and the turn ends: the step 1 lead
is in flight, so that turn end is a wait, and no STEP line goes
on HOLD. An answer is acted on when it comes (SKILL.md, Waiting).

When the step 1 lead returns while a question is still open, publish
the digest, flip STEP 1 as usual, and go on: an unanswered question
never holds a step. Each takes its default. Media is not downloaded (the
items that need it run from the ticket's words, and the final message
names the files not watched). The Playwright CLI is checked again before
the step 2 lead; still missing, it is the `Playwright CLI missing` HOLD,
a tool only the user can install. The stack is `references/stack.md`'s.
With nothing to ask,
print the start line, end the turn, and wait for the lead.

## Media

Screenshots and other images on the ticket and the PR are the step 1
lead's: it reads them itself (hosts.md, Media on the ticket), and fetches
without asking only from the code host's own hosts and the tracker's
upload host (hosts.md, Comments, reviews, and the PR's media). Videos and
recordings, and an image on any other host, need a download, and a
download needs the user's OK in chat, naming the files, where they come
from (the host, for one on another host), and their sizes when known: ask
at step 0 for what item 9 found and what their message names; media
found only later, in the comments, comes in the step 1 lead's `NOTES`,
and you ask for it when you publish the digest, leaving out what step 0
already asked about. On their OK, send one media reader: the Agent tool,
in the background, general-purpose type, no worktree, no `model`,
description `Media reader for <TICKET>`. Its prompt holds:

- the ticket and the files;
- the folder they go to, `<ticket folder>/media/`, the only place it
  writes besides its agents file;
- how to fetch them (hosts.md, Media on the ticket, for the config's
  tracker and code host): only with
  `node "<skill dir>/scripts/fetch-media.mjs"`, `<skill dir>` written out
  as an absolute path, the links written to its links file with the
  Write tool, `--video` for videos and recordings; a link on another
  host the user said yes to by name in a call of its own, its links
  file holding that link alone, with `--approved` (the script refuses
  `--approved` for a file of more than one link); never a `curl` or CLI
  command with a link in it;
- how to read them: `ffprobe` for the length, `ffmpeg` for a frame
  every 2 s plus the scene changes at about 1280 wide, the frames read
  in order with the Read tool; with no `ffmpeg`, it returns that, and
  installing ffmpeg is the user's step;
- what to write, per file: the surface, the role, each step with its
  time, what the screen shows, and what the comment around it says it
  shows;
- the rules of `references/rules.md`;
- its agents file, `<run folder>/agents/digest-media.md`, and the rules
  of SKILL.md's Subagent returns for a dispatch with no brief file;
- its return: one line per file with its length and what it shows, then
  `FILE:` and that path.

It runs once for what step 0 asked about, and at most once more,
described `Media reader for <TICKET> (2)` with the agents file
`digest-media-2.md`, when the digest's `NOTES` bring media from the
comments and the user OKs those. With no step 0 reader, the digest-time
one is the first, with the plain description and `digest-media.md`. Its
notes go to the step 1 and step 2 leads as `references/lead-dispatch.md`
says, and no lead
downloads or reads videos or recordings itself
(`references/lead-brief.md`).
