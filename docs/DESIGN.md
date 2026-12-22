# The QA engine: what must not change

For anyone editing `heavy-test` (and the shared engine scripts other QA
skills use), a person or an AI session asked to "make the skill do X". A
run never reads this file. Each rule below exists because a run went
wrong without it; break one and the skill still runs, but its
output stops being trustworthy, or the run stalls for hours. Ask before
changing one.

## What a run must never do

- **Write to the repo, git, the tracker, or the code host.** The working
  tree is the user's. The only exception is an in-place repair the user
  agreed to when the config was written (`app.repairs`), applied
  exactly as written, again only while it helps (at most three a run;
  lite-test once a run). A config committed in the repo was not written
  with the user, so its repairs are named and run only on their yes. A re-test for the `qa` audience may also
  fast-forward the checkout to the branch's remote head, and nothing
  else.
- **Stop to ask the user for an OK.** Running the skill is the yes to what
  dev testing needs (test records, settings and roles, the branch's own
  migrations, what the app's own calls cost), so a decision never pauses
  a run: it takes the default (do it on the dev data, stand in for an
  outside service, or ⬜ the item) and the report names it. Runs that
  asked often waited hours for an answer that was "go ahead".
  `scripts/state.sh` refuses a HOLD whose reason is not on its list, and
  `state.sh stop-check` keeps refusing a turn end on one, so a lead or a hand edit cannot turn a
  choice into a pause. The list holds only what a person does with their
  hands.
- **Reach a real person.** Shared dev data is often a copy of
  production. With real contacts in it, the config's `login` swaps the
  signed-in user's phone and email for made-up ones first, a run types
  only made-up contacts, and a code it cannot read is stood in for.
- **Write a real person's identity data.** On such a copy, a run never
  writes a government number, a birth date, a bank or card number, an
  identity document, or a field the notes name as identity data, in a
  person's row it did not create, the row of a test user it signs in
  as included, never deletes such a person's row, and never holds a
  value aside to put it back after, whatever the config's `data`
  allows. A field that only looks like
  one of these is not identity data when the notes say so. A run uses a person whose row
  already fits, one it creates, or a made-up test person the notes
  name, or the item stays untested with that reason, which no lead
  sends back to be fought.
- **Start, stop, restart, rebuild, or reset a process.** The stack is the
  user's (`app.start`). The skill checks it and asks. The one change a
  run makes is the branch's own new migrations, through `app.migrate`,
  where database writes are allowed: only the files the branch adds,
  never the base branch's held-back ones, and never undone. What is
  applied depends on what is checked out, so a run passes the commit it
  recorded, and the loader applies nothing on another one. A migration
  file can still change while it is applied, and a frozen copy to apply
  from would lack the app's database path and its `node_modules`. So the
  loader watches the files instead: after such a change it says it does
  not know what the database holds, and blames no branch for it. A process the run
  started is one the user cannot see or stop, and in an unattended
  session Claude Code also stops a background command at its time limit,
  so it could die mid-run, and a reset can wipe the user's local data.
  The one exception is diagnosis the user asks for: one piece's entry
  point started for two minutes at most to read its error, then stopped;
  a run never offers it on its own. The other is `app.restart`, the
  user's yes at setup: when its health checks fail, the session that
  owns a run starts it with the loader's `start`, in a process group of
  its own outside Claude Code's background commands, at most twice a
  run, and the final message names the command that stops it. That group
  is all the loader can see of the app: a start command that ends is not
  an app that ended while its group runs, and while it runs the loader
  stops nothing and launches no second copy, unless nothing listens at
  the app's address any more and all that still runs of the group is
  what started the server (a watcher whose server crashed): a run left
  alone gets past that. A worker or a second service still running
  beside it would run twice, so that stays the user's step. It always
  gives the command that stops the old one. An app that leaves the
  group (a container, a daemon) has no stop command to name. A partly
  up stack stays the user's, since a piece still up holds its port
  (`app.restart.starts` names the pieces the command starts, for a
  project whose database stays up in a container). `/flawless:test`
  starts the app only when the user types `stack` with it: the typed
  word is the yes for that one start, through the same loader command,
  and the card names the command that stops it. When the stack is
  partly up, the same command starts nothing and stops nothing, but
  applies the one repair of a home config whose `checks` are exactly
  the failing health checks, since the user already agreed to that
  repair at setup.
- **Touch anything but this machine.** The loader refuses a base URL that
  is not localhost, and no option lifts it. Seeded test users only, never
  a real credential.
- **Fix the app during a run.** Something broken is a finding.

## What makes a defect a defect

- **The triple bar, and reach** (`references/phase-3-audit.md`):
  reproduced twice from a reset state, attributed to this branch with
  file:line evidence against the base, and grounded in the ticket, the
  PR, unambiguous code intent, or a published standard for that kind of
  control, named with its rule (the built-in behavior browsers give a
  native element, a WAI-ARIA Authoring Practices pattern, a WCAG success
  criterion, the platform's guidelines), where nothing on record says
  this control does it another way on purpose (a record that says so
  never cancels a WCAG level the project has adopted as a target). A
  finding that misses the third leg is
  a question, never a defect, and never moves the verdict. How other
  apps behave is not a standard. A fourth leg
  holds at every `data.belowUiWrites` value: the setup
  the defect needs must be reachable through a screen (or a product API
  the ticket, the PR, or the notes name). Every claim sheet carries a
  `Reach:` line, and a `no screen` finding is kept out of the defects
  the same way on every sheet, as a ruling when it would be Serious or
  Blocker. One rule for all sheets keeps a finding from passing on one
  sheet and dropping on another. One finding has no screen by nature: a migration the
  branch adds that throws when the run applies it (the deploy would
  fail). It needs no `Reach:` and no blind re-run: it stands on the
  loader's `FAILED` line and the line of the file that throws. An error
  that reads as the environment (a lock, a timeout, a connection, an
  object already there) is never one; the loader and the project's
  apply command tell the two apart where they can.
- **Two reproductions, from reset.** A defect needs the run's failure
  and the audit's blind re-run, each in fresh browsers on fresh data.
  When the two disagree, one investigation looks for a condition the run
  met and the re-run missed; a missed condition earns one more re-run
  with it as a precondition, and anything else labels the finding
  `flaky` for the user (when the blind re-run saw what its own
  expectation says and the run held the item to another, no
  investigation: it is an ambiguous specification, a question); an
  investigation that cannot run, after a blind re-run that passed, makes
  it flaky too. `flaky` needs a pass and a fail, both seen: a failure
  whose re-check never ran (the stack down for the audit, or a re-run
  that ended in errors) keeps its ❌ as `not re-checked`, and so does one
  whose re-run with the missed condition never ran, since the first
  re-run passed without what the failure needs. It is untested and
  in front of the user as a ruling, never set aside and never counted as
  a pass. Never a second investigation.
- **Blame reads the merge base, mechanically first.** Every attribution
  compares against the merge base of `<remote>/<base>` and HEAD, and
  for a merged PR against the base it had when it merged, both from
  `scripts/base-sha.mjs` (which also reads a criss-cross history, where
  `git merge-base` alone picks one of two equally good bases by date),
  never the tip of the base branch. Once a PR
  is merged, the tip already holds the branch's own code, and a defect
  it introduced would read as already on the base. When git alone
  cannot tell the branch's commits from base work it merged in (it
  landed by a fast-forward), the base is uncertain: no migration is
  applied on its own, and no blame is definite. The same holds when the
  base could not be fetched and HEAD holds all of it as it stands here,
  since HEAD may then hold newer base work; when HEAD lacks its tip, the
  branch left the base before it, and an offline run stays certain (one
  case can then be wrong, which the pull request's first commit settles:
  another branch this one was cut from or merged landed in the base since
  the last fetch). The user's own `git fetch` settles it:
  `scripts/base-ref.sh` trusts a ref the repo's last fetch brought, since
  nothing newer came in after it, so the fetch that comes before it (its
  `--fetch`) leaves that record alone when it fails.
  Which branch is the base is never guessed from history: the one the
  user names (`base <x>`), else the PR's, else the config's. A branch
  merged into this one may be its parent or a child merged back, with the
  same commits either way, so `scripts/nearer-base.mjs` names it with both
  sizes and the user decides. A base too far shows itself in the size; one
  too near would hide the branch's own work. A re-test's delta is the
  branch's own commits, so a fix that came in through the base is not in
  it for lite and the judge; heavy compares the two diffs of the branch,
  so it can still re-test for one.
  Before any model judges blame, the attribution helper
  (`scripts/attribute.mjs`) says whether each cause line sits in a hunk
  this branch changed (`introduced`) or was already on the base
  (`unchanged since base`); only `exposed` against `pre-existing`, and
  moved code, are judged, and an attribution that contradicts the
  helper is refused. A whitespace-only edit counts as unchanged only when
  it is re-indentation or spacing between code tokens; spacing inside
  quoted text, a pattern, markup or styles goes to judgment, since
  `"not approved"` and `"notapproved"` are different values. Where
  indentation is syntax, only a change of the indentation itself is the
  branch's. A file git does not track yet is read as it would be once
  staged, so a rename blames the same lines before and after `git add`. The helper
  pins how git diffs (algorithm, context, textconv, binary detection),
  so a user's git config cannot change a verdict. Blame used to move by tiebreak votes; the
  helper settles most such cases without a vote.
- **Disagreements go to the user, never to a vote.** No check sends
  more agents to break a tie between two others. Debate and majority
  votes of one model family add cost without adding accuracy, and a
  reviewer asked to find gaps finds some even in sound work. The one
  reviewer of a Serious or Blocker defect answers yes, no, or unknown
  with evidence; a `yes` is a ruling the user makes: one plain question
  in the final message, with both readings in the record.
- **Code is read at the recorded sha.** A subagent that reads code reads
  it with `git show <sha>:<file>`, not from a working tree another
  session may be changing, and says so when the tree moved under it. A run
  of either test skill, started clean or dirty, is identified by its
  branch, its HEAD and what its working tree holds
  (`scripts/tree-id.mjs`), so an edit nobody committed, or a new
  untracked file, or one more edit in a submodule, is caught like a
  moved HEAD: heavy-test holds for the
  user, and lite-test pauses for it once. Only an edit that can change
  what the app does stops a run: files a tool or the app wrote, docs,
  tests and CI files are left out by name, and the report lists them. An
  edit made before any item ran is taken in with no stop. Code that changed since
  the run is found by comparing the tested tree with the current one
  (`git diff <old> <new>`), never a three-dot diff, which hides what a
  rebase or a reset took away.
- **Blind re-runs.** The audit re-runs each failure in a fresh browser
  against an expectation written without seeing the run's verdict.
- **Pre-existing bugs stay out of the bug comment.** For `dev` they get
  one line under "Pre-existing, not this branch"; for `qa` they are
  re-run and attributed again. A Blocker or Serious one the run saw
  also ends the run as something to act on, since a bug on the base
  has no ticket of its own: a task suggestion for `dev`, a ticket draft
  for `qa` (The ticket writer, below).
  Never a defect of this branch. A
  run looks for them on purpose only with `sweep`, bounded to 20% of
  the run's cases, at least five, and eight on a flow.
- **Questions are checked before anyone sees them.** For `dev`, the
  premise check (`references/premise-check.md`); for `qa`, the question
  gate (`references/question-gate.md`), whose default is not to send. No
  question lives inside a pass or bug comment or the bugfix prompt, unless a
  project sets `questionRoute: 'comment-tail'`: then an essential `qa`
  question rides in a `**Questions:**` tail at the end of the comment.
- **Seen means checked, bounded for the audit.** Whatever a run sees
  going wrong is either an item's ❌ or an X line the audit checks like
  any failure, never a side note or a clause of another defect: the
  defects a re-test found that a first pass missed were mostly
  sightings the run had set aside. What an audit re-run or the reviewer
  sees is always written down as an X line, and gets one re-run of its
  own only when the helper puts its code on the branch's changed path
  or it reads as a Blocker; one placed on the base is one line on the
  pre-existing list, with no chain of its own. Text that shows code or a
  placeholder value never passes, whatever the item's wording allows. A
  defect a first run had in front of it and set aside reaches the
  author only through a re-test, a round later.
- **One verdict table, and no pass over untested work.** Every run
  picks its verdict from one ordered table, first match wins
  (`comment-formats.md` 2.2): a Blocker or Serious defect gives the
  fail words; nothing tested, or more than half of the stated items or
  of all items untested, gives no verdict, never a pass word, whatever
  Minors were found; Minors, or, with at least one pass, a failure or a
  pass not confirmed or a stated item left untested, give "with notes";
  only a run with no defect, at least one pass and every stated item
  tested gives the plain pass word. With no pass and no defect from an
  item, failures not confirmed give no verdict either. A
  pass word over a handful of tested items would tell the reader the
  change works when nobody saw most of it, and nobody saw an untested
  stated behavior work. Untested is never failed. Heavy and lite share
  the table and differ only in what they count as an item.

## Depth

- **One depth, and every skip is named.** Every run sends one reviewer
  per Serious or Blocker defect and checks five passes against the
  code, a canary that widens to every pass when it finds a wrong one,
  plus every pass whose own expectation the digest could not verify.
  There was a `deep` mode (a second critic round, two checked variants
  per item, pass checks of a risk area plus a 20% sample, optionally
  aimed at folders); it was retired because its extra parts cost hours
  and found no defect the standard parts missed. The reviewer was the one part kept, because both of
  the refute pass's measured wins were on Serious defects. The Audit
  line says what the run checked, sampled, and skipped; a run never
  skips a check silently.
- **Effort follows size and risk, bounded by counts, never a clock.**
  Each kind of subagent has a count that scales with the change (one
  batch per six items, one re-run per sighting, one reviewer per
  serious sheet, capped retries, no chains), and nothing is stopped
  partway because time has passed. What a rule does not let through is
  reported as not done, never covered by more agents. Long refute
  passes and tiebreaks cost hours and changed no verdict.
- **A test plan is covered, not copied.** Every case of a ticket's or a
  PR's plan gets an item and a tag, and the run writes the item. Most
  first-pass defects come from the run's own items rather than from a
  plan's cases as written, and some plan cases are stale or cannot
  run. A tracker
  does not say who wrote a case, so no case ranks above
  another: one that disagrees with the code goes to a person as a
  Mismatch line that says where it came from.
- **Every run has variants, capped and tied to the code.** Only on items
  from the ticket, the PR, code intent, or a standard, each naming the
  code that handles its way in or the check whose other side it takes.
  A variant's source is the weaker of its parent's and its way in's:
  the parent's record grounds the result, never the way it is reached.
  The arrow keys in a group of radio buttons are the example: filed as
  grounded in the PR, whose test plan only asks for the choice to be
  saved, it leaves a tester unable to tell whether anyone would call it
  a bug. The PR sets the result, and only the radio group pattern says
  the arrow keys must reach it. A run
  keeps one per item on its finder's evidence, never an inferred one,
  at most 40 a run, and lets the audit re-check the ones that fail.
  Defects that a re-test finds and a first run missed most often sit on
  a way in or a value the run never tried. Two variants per item on a
  large PR can more than double the run's items, which is why they are
  capped.

## What the user gets

- **The pass write-up holds only what passed.** Behavior changes go
  under "Mismatch and watch out".
- **The bug write-up's body follows the audience.** `dev`: symptom only,
  no cause, no fix, no code names (those go to the bugfix prompt). `qa`: a
  one-line plain-words cause under each defect, still with no fix and no
  code names. The shapes live once, in `shared/references/comment-formats.md`.
- **Every defect says why it is a bug**, for both audiences: one line
  naming what should happen and the record, the app's intent, or the
  standard that says so, and how strong a standard is (a WCAG A or AA
  failure, or the standard way while another way still works). The
  claim sheet carries it as its Basis, from the audit's blind
  expectation, so the line is the audit's grounding, not the writer's.
  Without it, readers had to guess whether a defect came from the ticket
  or from the run's own idea of right.
- **Bugfix prompts grouped by cause, with no index**: one per cause
  group, each a file (`bugfix-prompt-<sha>-g<N>.md`), started from
  group 1's launch line in the final message or its card, with
  `fixChain=local`; one file with every group
  (`bugfix-prompt-<sha>.md`), with `handed-over`, so a tester hands over
  one file. For `dev` on every run, for `qa` on every lite-test run and
  on request after a full run, every fact labelled verified or
  `INFERENCE`. The developer fixes the
  groups as a chain in their checkout, one session per group. Each
  session replays its defects first, fixes them directly when one route
  is clearly right and stops with two or three options when routes
  differ, proves the fix with the same replay and the written steps,
  makes one local commit, gives the group's outcome on one line, and
  offers the next group as a card in the desktop app (`fixChain=local`). A
  card is a suggestion the developer clicks: nothing starts a session
  by itself, and a run never fails for lack of the tool. With
  `fixChain=handed-over` (`qa`), the one file goes to a developer on
  another machine with the written steps only: no replay command, no
  path on this machine, and no card. It names no tool, since developers
  use more than one, and their session takes one group at a time. A replay script enters a bugfix prompt
  only after it printed `REPRODUCED`: a `NOT REPRODUCED` from a script
  that never reproduced proves nothing. It may hold a real answer or
  abort a request to show a slow or failed request, and never fakes an
  answer. The re-test reads the chain (the commits that map to a defect,
  by name or by what they change, and outcome lines a thread comment quotes) as notes,
  never as verdicts, runs the replays first, and says per group what
  the chain claimed and what it found. A `REPRODUCED` replay means not
  fixed, but one whose check compares what a page helper collected only
  when the screen backs it; a `NOT REPRODUCED` one is evidence, and the
  written steps still decide (`comment-formats.md` 6.7).
- **A Scope line** in the report: what was tested, and that a clean run
  is not proof of no defect.
- **A short final message; the record holds the rest.** Long final
  messages buried the two comments the tester pastes, and testers asked
  for only what to paste. So a run writes
  two texts. The report is the whole account (the run line, what the
  run did on the user's behalf, the questions, the bugs on the base,
  the mismatches, what was blocked, the audit, the scope), and the
  record holds it. The final message (`comment-formats.md` 10) holds
  only what the user acts on: a start marker (a rule and "Start reading
  here: the run is finished."), the result as the first thing read (the
  Verdict line; a re-test's Round verdict line; lite's suggested
  Verdict line, since lite runs no audit), a few To do lines (what to
  do before pasting first), the comments in folded blocks, one line
  about the ticket file, the record's path, and last, at most three rulings, so the one
  thing only the user can decide is the last thing they read and cannot
  be missed. Each ruling is one bold yes or no question with one line on
  what each answer changes; both readings stay in the record. Defects
  that share a cause and a fix are one defect before numbering.
- **The comments are paste blocks with a fold marker.** Each comment
  is printed in its own fenced block whose opening line carries
  `fold="<Pass, Bug or Round> comment for <TICKET>"`. A display add-on
  the user may run in Claude Code (not shipped with the plugin) draws
  such a block as one row with its title, an Expand button and a Copy
  button; without it, the words after the language are ignored and the
  block is an ordinary copyable code block, so the marker costs nothing.
  Markup cannot fold a comment: the desktop app shows an HTML
  `<details>` block's tags as text (tried on 2026-11-23). The trackers'
  own folding was not used either: Linear makes a collapsible section
  only from its editor (its `>>>` shortcut or `/collapsible`), Jira
  Cloud's editor does not read pasted wiki markup such as `{expand}`,
  and neither would shorten the chat. File cards were tried first and
  dropped for the marker: a block copies in one click, where a card
  opens a panel first.
- **Plain words.** Every text a person reads is written in short
  sentences a non-native reader follows, with no code words, and passes
  `scripts/writing-check.py` before it is handed over. The script catches
  the mechanical tells (dashes, curly quotes, stock phrases); the rest is
  the writer's job.

## How the run stays alive for hours

- **One lead per step.** The orchestrator keeps the state file, its
  stop check, and the stack checks, and never reads a lead's working files,
  so its context stays small. A lead never ends its turn while a child
  runs; it sends children in the foreground or through a rolling queue
  (background children, short bounded pauses between its tool calls,
  the next child sent as each returns), which a smoke test proved on
  the harness before the skill relied on it.
- **The stack is repaired when it falls, not when a lead returns.** A
  browser subagent that finds the stack down writes a flag; the
  orchestrator watches it with a `qa-wait:` task, applies the configured
  repair at once, and the lead re-sends what the outage stopped, instead
  of losing a step's work to an outage nobody repairs until its lead
  returns.
- **Each stage is measured.** Every run writes `stages.tsv` in its run
  folder: per stage, the agents, the minutes, the cost when known, and
  what the stage changed (created, severity moved, blame moved,
  dropped). A stage that never changes an outcome is the next one to
  question.
- **The state file and the stop check** (`SKILL.md`, THE HARD RULE;
  `scripts/state.sh`). Runs used to stop after a step's deliverable, as
  if the step were the end; the state file is what keeps them going. Do
  not remove it. Until 1.0.0 a Stop hook (`guard.sh`) read the state
  file at every turn end and blocked the stop while a step was PENDING.
  The plugin directory accepts no hooks from a publisher that is not a
  Verified organization, so the hook went, and its job moved into the
  skill: before ending any turn that is not a wait or an allowed HOLD,
  the orchestrator runs `state.sh <file> stop-check`, which reads the
  same STEP lines and the same HOLD reasons the hook read, exits 1 while
  the run is mid-pipeline, and prints the hook's old instruction for
  going on. What was lost: the hook was enforced by the harness, and the
  check is only as strong as the model's habit of running it. The hook
  also saw the session's background tasks; the check cannot, so the
  model judges a wait itself. When a run is seen to stop early again,
  strengthen THE HARD RULE's wording first, and measure (the stage
  ledger, a long run on the demo app) before adding anything else.
  "The run ends only with step 4" is the protocol's goal.
- **A card's run stays nested and reports back** (test `SKILL.md` step
  8, the run skills' Who you work for). The session where the user types
  `/flawless:test` is the ticket's home. The desktop app wakes a session
  at every turn end of a session it started, and a full run ends many
  turns, but after about six notes with no word from the user
  the app sends no more, so a note can never say a long run is over
  (probes of 2026-12-01). So the run sends the home session one message
  of its own (`send_message` to `parent`) when it finishes, stops, or
  waits on the user, and `test`'s quiet rule answers the notes. A
  finished run's message names the file that holds its final message,
  and the home session reads that file and prints it, so the comments
  to paste are in the ticket's home too. The text goes by file, not in
  the message, so that the comments arrive byte for byte. A plain
  message the user types in the home session after the click (a
  bugfix prompt, a video) goes to the run with `SendMessage`, marked as
  the user's words, since the run holds the ticket's context; the run
  checks that its parent sent it, and answers with a `done:` message
  that names its files (since 2026-12-03). A typed command runs where it
  is typed, and an answer to the run's own question (a HOLD, a pause, a
  database yes) is never forwarded: the harness does not take a peer's
  message as the user's approval. Until
  2026-12-01, `test` detached the run on its first note, which lost the
  home. For one day a `UserPromptSubmit` hook dropped the notes, which
  cost no model turn. It went on 2026-12-02: the app draws a warning
  row for every prompt a hook drops, no hook
  output hides that row, and the hook saved a few cents at most, since
  a woken home session only re-reads its cache, and its wakes keep that
  cache warm for the run's report.
- **Every wait is bounded** (`scripts/qa-wait.sh`), and a background wait
  is labelled `qa-wait:` so the orchestrator knows it is a wait.
- **A run folder belongs to one run** (`scripts/new-folder.sh`). It is
  made in one step and never taken over: nothing on disk tells a run that
  ended from one that waits for its user in another session, and two runs
  in one folder mix their cases, times and tree record.
- **Caps the harness and the machine impose.** At most 20 subagents in
  flight for the whole session (19 for a lead); at most the loader's
  browser cap of headless browsers open at once, because a dev stack and
  many browsers together starve the machine and the app. The one way
  past it is an item that needs more users' pages alive at once (a live
  update another user's page must show): it runs alone, one browser per
  user it names, and the step's notes say so. Closing a page it needs
  would turn a broken live update into a pass.
- **Leads keep a one-hour cache.** A lead waits on its subagents for 5
  to 60 minutes at a time, and a subagent's prompt cache lasts five
  minutes, so each wait made the lead write its whole context (about 400k to
  500k tokens) again, a large share of every token a long run wrote to
  the cache. So the leads go out as the plugin's
  `flawless:lead` (`agents/lead.md`), which differs from general-purpose
  only in its short body and `experimental.cacheTtl: 1h`. No other kind
  gets the hour: most never wait, and a one-hour write costs twice the
  input price against 1.25 times. A copied skill folder has no agent
  file, so its leads fall back to general-purpose
  (`references/lead-dispatch.md`). A user's `subagentPromptCacheTtl`
  setting, or its environment variable, wins over the file, and Claude
  Code drops the hour while usage credits pay.
- **One model: the session's.** Every lead and every subagent runs on
  the session's model; no dispatch sets a `model` or an agent type with
  its own (`references/models.md`). The lead type sets none. The skills take no model word, and
  the config has no `models` key: `check` fails on one until it is
  deleted, so no run silently ignores a routing the user thinks is on. An
  empty or incomplete try goes once more to the same model, and then the
  work is blocked (a step lead gets two more tries). Refused work is
  never sent again, in any words: it is blocked at once, and the rest
  goes on (a refused step lead's step carries on in a fresh lead,
  without what it was handling). Each judgment of cause or blame stays its own
  small dispatch (the attribution, the reviewer), so one failed dispatch
  costs one small piece of work, never a step.
- **Ask for evidence, not reasoning.** Never ask a subagent to write out
  its own reasoning or thinking; ask for the evidence, the fields and the
  decision. Prompts that ask a model to write out its reasoning are
  refused, and Anthropic's advice for that refusal is to change the
  prompt, which this rule does. Never start a subagent's file name with
  `report`, `summary`, `findings`, or `analysis`, names Claude Code keeps
  for the main session.
- **Returns live on disk.** A subagent writes its return as the last
  block of its agents file, after a `RETURN` line, touches its `.done`
  marker, and replies with only its `FILE:` line; the sender reads the
  block with `scripts/returns.sh`, which refuses a block whose `FILE:`
  line names another file, so a stale or copied return is never read as
  this dispatch's. A refused reply is checked on disk
  first. Most costly stops landed on a helper's last
  reply, after its work was saved, and were redone in full.
- **Browser helpers are shared inside a run, and never judge.** Every
  script a browser subagent runs is built by one script
  (`scripts/page-script.mjs`), which pastes in the run's shared helpers
  from `<run folder>/lib/`, and every later browser dispatch is told
  what `lib/` holds, since parallel groups otherwise write the same
  request listeners and screen navigators again. A helper finds, waits, and collects; every check stays in the
  item's own script. A helper is never changed to make an item pass,
  and one that fails on a screen the branch changed is first a
  sighting, checked like any other. A `lib/` file is never rewritten: a
  fix is a new helper under a new name, so two groups in flight never
  overwrite each other, and a built script holds the helpers it used,
  so it replays on its own. A blind re-run that fails on a value a
  shared helper read reads it once more without the helper, since the
  run may have used the same one.
- **Kept helpers are checked before a run leans on them, and never
  learned from a changed screen.** Each project keeps the helpers runs
  wrote in `~/qa/<project>/helpers/page/`, so a run stops writing the
  same glue again. Every kept helper carries a self-check that only
  reads; a run checks them all on the ready page before its first
  browser dispatch, and one that fails is off for that run, so no item
  leans on it. At its end a run gives back its new generic helpers, at
  most 10, the library capped near 600 lines, and drops the ones that
  failed and were not fixed (`scripts/kept-helpers.mjs`). It never
  keeps a helper whose `Touches:` files the branch changes, and never
  drops one for failing there: the branch may never merge, and other
  branches still have the old screen. A helper holds no test data and
  no person's data, and the outcome goes in the run's record, never in
  a comment.
- **Setup warms a new project up, read only.** After its proof, setup
  keeps the starter helpers the plugin ships (`shared/starter-helpers/`,
  generic, with no app's selectors) that pass their check on the app,
  fitted to its UI library's notifications and its test id attribute.
  It also writes `notes.md`'s Screens map by opening each main route as
  one test user of each role: a page load, never a click, and never a
  route that signs out, deletes, or names an API, an id or a parameter.
  It runs by itself only on an empty library, asks nothing else, and
  never stops setup (`kept-helpers.mjs warmup`, setup's step 7b). The
  map holds routes, and only the labels two different test users see
  alike and the repo's own source holds, since one user's screen can
  show their own name and seed data is shared. A route is held to the
  same: the repo gives it, or two different users' navs link to it and
  the repo's own source holds its path, since a customer both users see
  in the side bar is shared, not the app's. The map is never written
  into the repository under test, nor through a linked `notes.md` whose
  real file sits in another git work tree that tracks it or does not
  ignore it. A run goes to a mapped screen by its route instead of
  exploring to find it; a screen the branch changes is read from the
  branch's code, which wins over the map.
- **Clip and replay scripts paste the helpers they call, never import
  them.** Bug clips, pass clips and bugfix prompt replays call the kept
  helpers, or a run's `lib/` ones, and the same builder
  (`page-script.mjs module`) pastes each into one marked block of the
  script. A replay runs later in a fix session, after a plugin update or
  a library change, so nothing it needs lives outside its file. The
  block is never edited: a helper that does not fit is replaced by the
  script's own code. No helper is called inside the one `check()`, where
  finding nothing would read as a reproduced defect, and no helper
  answers a request itself (`route.fulfill`); `kept-helpers.mjs` and the
  builder refuse one. Clip scripts never add to the library.
- **Portable shell.** No `sed -i ''`, `stat -f`, or `sysctl` in engine
  steps: they break on Linux, and a broken STEP flip breaks the stop check.

## The project config

Every project fact reaches the engine through the loader
(`scripts/qa-config.mjs`) and the project's `notes.md`, never through
text in a skill. The contract is `shared/references/config.md`:

- `qa.config.mjs` holds what scripts read exactly: the base URL (local
  only), the start command (told to the user, run only with
  `app.restart` or a typed `/flawless:test stack`), the health
  checks, the ready signal, the sign-in function, the seeded users, the
  browser keys, git, tracker and code host kinds, and whether checks
  may write to the local database.
- `notes.md` holds what a person or a model reads: known failures and
  whose step fixes them, app quirks, the product's words and the words to
  avoid, high-stakes folders, and the outside services the local stack
  reaches, with whether a run may call each.
- Records go to `~/qa/<project>/`: one ledger and one by-design list per
  project, so one project's rulings never suppress another's defects.

- `what-matters.md` and `areas/`, when the user has approved them, hold
  what the project's people care about (The what-matters page, below).

A skill adds no project fact of its own. When a run needs a fact the
config does not hold, the fix is a config key (a contract change) or a
`notes.md` heading, not a line in a phase file. Tracker and code-host
specifics live in one place, `references/hosts.md`, keyed by kind.

## The what-matters page

Optional, and off until the user approves one: a project with no page
runs exactly as it did before the page existed, and no text of a run
names one. `shared/references/what-matters.md` is the contract.

- **Only a person's word can make a run look less.** A line that tells
  a run a kind of problem does not matter, a behavior is intended, or
  what a severity means here comes from an interview answer, a ruling
  of the user, or an accepted by-design entry. What a reader of the
  code, the history or the tracker worked out can add depth and never
  take any away. A model that reads a quiet folder as unimportant would
  otherwise cut the very tests that find the bug nobody expected, and
  first-pass recall is the bar this plugin is held to.
  `scripts/what-matters.mjs lint` enforces it by the source each line
  carries, so the rule does not rest on a model's care.
- **Only a person's word can ground a bug, and only while it holds
  up.** A Must hold line is a rule a product person stated, and a run
  may file a defect on it where the ticket is silent. Without it, a
  break of a rule the owner had stated ended as a question, and most
  questions are never sent. A false bug costs the user more than an
  unsent question, so three checks guard it: the rule is at most six
  months old; no record of the change says otherwise, read at the
  start, before any case is picked; and the base keeps the rule, read
  only when a finding would rest on it, so a run pays for that check
  only when it matters. A rule that fails one grounds nothing, the
  finding is the question it would have been, and the report names
  the rule. `lint` requires an interview or a ruling source with
  a date it can have been said on for every rule, and `match` says which are fresh. A defect
  that rests on a rule alone is named in the final message, so the
  user looks twice before posting it. bug-report applies the same
  three checks to a defect found by hand, and uses nothing else of the
  page.
- **A re-test reads the rules, and holds nothing back.** A round
  tests the fix commits, so the page adds no case to it and moves no
  run size: the cases the page added in the first run come back when a
  fix touches them. What a round takes from the page is what decides
  whether a finding is a bug. A filed defect that rests on a rule is
  read against the rule as it stands now, and when the rule is due or
  gone the defect gets no verdict and the user is told, since holding a
  developer to a rule nobody stands behind any more costs the tester
  their word. A new finding may rest on a rule by the same three
  checks, and the reader that lists what the fix changed beyond the ask
  gets the rules, so a fix that breaks one is seen. A new Minor the
  page calls small is filed and marked, never held: a round keeps no
  held-back list. A Minor the first run held back was never filed, so
  it is not re-tested (`what-matters.md` 6.10).
- **It proposes, the user approves.** `/flawless:onboarding` writes a
  draft; only the script's `approve` turns it into the page, and a run
  reads nothing that is not approved. A run never writes the page: it
  offers at most three ready `note` commands (heavy-test and lite-test
  in the record, counted in the final message), and only when the page is
  wrong, a Blocker or a Serious defect sat where the page says nothing,
  or the user ruled in that session.
- **The bar does not move.** A page line is not a record that grounds a
  defect, it never removes a case, and it never holds back or lowers a
  Blocker or a Serious defect. A defect counts as a Minor the page
  covers only by its label on the scale alone, so a line cannot lower a
  defect and then hide it.
- **Nothing is hidden.** A Minor the page held back is written in full
  in the record with the line that held it, counted in the final
  message, and filed on `put back <n>`. A project that wants every
  Minor filed sets `pageMinors: 'mark'`. Every run that read a page
  writes one fixed tally line, which `/flawless:onboarding gain` adds
  up for the page as it was last approved: what the page added, what it held back, and what a later round
  still called a miss.
- **Areas are product parts with folders.** A script matches the
  changed files to each note's folders, the longer path winning, and a
  run also opens a note whose words the ticket uses. A model never
  guesses which part of the app a file belongs to.
- **The page never names a run.** It marks an area `deep`, `normal` or
  `light`. `test` keeps the ladder of first-pass runs in one
  list and lets the page move a pick along it: up when a deep area is
  hit, one step down only when every counted source file sits in a
  light area, no Stakes folder is hit and no changed function is widely
  used. A run added to the ladder changes that list and nothing else.
- **The deep read reads one commit, through git, and never the app.**
  The user keeps working in the checkout while 15 to 20 readers read,
  so a reader that read the working tree would mix branches. Onboarding
  opens no browser and no database, so it also runs with the stack down.
- **The loader does not know the page.** Runs find it with
  `what-matters.mjs match`, so the script every run calls first did not
  change to carry an optional feature.

## The ticket writer

`/flawless:bug-ticket`, and the drafts a `qa` run ends with for the
bugs it found on the base. `shared/references/bug-ticket.md` is the contract.

- **It reads the tracker and never writes it.** "What a run must never
  do" holds here too: a draft is text the user pastes. Filing is the
  end goal, and a project earns it. `scripts/bug-ticket.mjs` counts the
  tickets pasted with no change to the title or the description, read
  back through the reference line every draft ends with. A changed
  ticket sets the count to zero, and the records note what changed.
  The count is a hint, not a gate: the user decides by how the tickets
  read, so it stays quiet and is said once, when it reaches 20. It is a
  script's, never a model's impression, and only the script writes the
  records.
- **A draft is judged once, and only its text.** The tracker's fields
  are the team's to change, and markup, spacing and attached pictures
  are what a tracker changes by itself, so none of them counts. A
  character of inline code, or a `_` or `*` inside a word, is text, so it does. An edit
  someone makes later never moves the count, and the user's word wins
  over a read-back. A count that fell for reasons the user did not
  cause would never reach the bar.
- **Only a bug with no home.** A bug the branch caused stays in the bug
  comment, where it counts against the change that made it. A ticket
  for it would put one bug in two places.
- **One ticket per proven cause.** A guess never joins two bugs: with
  no proven cause, each bug is a ticket of its own.
- **A bug seen by hand is reproduced once first**, before its ticket
  or its still-happens comment is written, on whatever is checked out,
  with the clip runner in replay mode, and the skill never switches
  branches. One that was not reproduced says so in fixed words, which
  the script requires on both, so neither claims more than was seen.
- **The prompt in a ticket is the tester's version.** Written steps and
  no path of this machine, since a ticket is read on other machines.
  The script refuses a draft that holds such a path.
- **Already known comes first.** The project's own records, then the
  tracker. A likely match becomes a short still-happens comment for the
  ticket that exists, also only text to paste. An earlier draft not
  pasted yet is still the project's own file: a later time that learns
  more about its bug saves it again with both times' facts, the older
  text kept beside it, so one ticket gets pasted, not two. A draft
  already in the tracker is never rewritten; the save refuses it.
- **The team's format is learned once, by the command, and lives in the
  config** (`tracker.bugTicket`). Setup asks nothing about it, and a
  run never proposes it, since a run cannot stop to ask.
- **Every draft goes to one growing file, never the chat.** The
  project's ticket file (`bug-tickets/tickets-to-log.md`) holds every
  draft, the ones nobody logged yet in full, so bugs on the base stop
  getting lost in a long chat message, and a later skill can log them
  one at a time once the user allows it. The script writes it again from
  the drafts after every change, so it never drifts from them, and a run
  says in one line how many it added. Logging is not built: no skill
  writes to a tracker.
- **What a run hands over for a bug on the base depends on who reads
  it** (`baseBugs`). A tester does not fix the base: they open a
  ticket, so a `qa` run adds the ticket's text to the ticket file, a
  bugfix prompt inside it. A developer can fix it in a session of its own, so a `dev`
  run ends with a task suggestion, a prompt to copy and a card to start
  it, whose prompt says the fix goes on its own branch from the base,
  never on the branch under test. A developer who wants a ticket for
  one asks `/flawless:bug-ticket`.

## The two audiences

The same run serves the author before review (`dev`) or a tester
reporting back (`qa`). `shared/references/audience.md` maps each to a
preset of options (voice, verdict words, delivery, bug body, bugfix prompt,
fix chain, pass layout, questions, pre-existing handling, what a bug on the base becomes, the re-test's record,
notes, and head). Phase files branch on the option, never on the
audience word, so a project can override one option without a new
audience. A step that needs neither runs for both: the re-test runs the
bugfix prompts' replays before any browser re-check, and records a bug clip
only from a script `/flawless:bug-video` wrote. The method underneath is the same for both: the bar, the
blind re-runs, the audit, and every rule above.

## Where each rule lives

Each rule has one home; a copy of it elsewhere drifts. The base ref (the
remote base branch, else the remote's default, else the local base
branch) and whether it is confirmed: `scripts/base-ref.sh`. The stack checks
and repairs: `references/stack.md`. The runtime knowledge every browser
subagent reads: `references/local-qa.md`. The browser and the run
record: the browser section of `references/phase-2-run.md` and
`references/run-brief.md`. How scripts are built and what a run's
shared helpers may do: `shared/references/run-helpers.md`; the
project's kept helpers, their check and their keeper:
`shared/references/kept-helpers.md`; setup's warm-up: its step 7b and
`kept-helpers.mjs warmup`; the Screens map: `references/config.md`;
helpers in clip and replay scripts: `shared/references/clip-runner.md`
(Helpers in a clip script). Step 0: `references/step-0.md`; the lead
dispatch: `references/lead-dispatch.md`; models and retries:
`references/models.md`; the count limits, the rolling queue, and the stage
ledger: `references/lead-brief.md`. The audit:
`references/phase-3-audit.md`, with the reviewer's own rules in
`references/reviewer-brief.md`. The outputs:
`references/phase-4-report.md`, with the comment shapes in
`comment-formats.md`. The what-matters page, its notes, their sources, and how a
run may use them: `shared/references/what-matters.md`; the deep read
that writes them: the onboarding skill. The ticket drafts, their
records and the count toward filing: `shared/references/bug-ticket.md`
and `scripts/bug-ticket.mjs`; the command around them, the reproduction
of a bug seen by hand and the team's format: the bug-ticket skill. The
subagent rules and the caps on what runs at once:
`shared/references/subagents.md`.
Files more than one skill uses (the loader, the
engine scripts, the contracts) live once under `shared/` and are copied
into each skill by `node tools/sync.mjs`; edit the source there, never a
copy.

## Before you merge a change

Run `/flawless:setup` on a small project, then one `/flawless:heavy-test` run on a
small PR, and read its output against the rules above. A change to a
shared script also needs one run of every skill that uses it (the
manifest lists them), and its self-test when it has one
(`node shared/scripts/attribute.mjs --self-test`). A change to the audit is
measured on a planted-defect branch, the old version
against the new.
