# Maintaining this repo

## Layout

```
.claude-plugin/marketplace.json   the marketplace: lists the one plugin, with source "./plugins/flawless"
plugins/flawless/                 the plugin folder: the only part of the repo anyone installs, so the rest stays out of every download
  .claude-plugin/plugin.json      the plugin's manifest
  .claude-plugin/icon.png         the plugin's icon for the directory listing, 1024 px, rendered from assets/icon.svg
  README.md                       written by sync.mjs from the README.md at the repo root: the plugin directory shows it as the listing
  addons.json                     what Flawless writes on purpose for optional add-ons (Add-ons, below)
  agents/lead.md                  the step lead type of heavy-test, flawless:lead: the session's model and a one-hour prompt cache (DESIGN.md)
  skills/<skill>/SKILL.md         one self-contained folder per skill
assets/                           the README's demo videos and the icon's source (icon.svg), outside the plugin folder
shared/                           the one source of every file more than one skill uses
  manifest.json, manifest.d/*.json   which skills get a copy of which shared file
  starter-helpers/                setup's starter page helpers, one generic kept helper per file
tools/
  sync.mjs                        copies shared/ into the skills, writes each eval case's scaffold.sh and the plugin folder's README.md, and keeps .gitattributes
  cut.mjs                         the two markers of the blocks sync.mjs leaves out of the copies (below)
  ship-check.mjs                  checks that the copies work without those blocks and hold no test code (Checks, below)
  test.mjs                        runs every check of the plugin itself (Checks, below)
  eval.mjs                        runs the eval suite on a copy of the plugin folder with evals/ inside it (Evals, below)
  tests/                          the tests of shared/scripts/state.sh, and of smoke's reading of the ready page
  check-refs.mjs                  checks that numbered pointers between instruction files land on a heading
  known-broken-refs.txt           the pointers known not to land, left for a person to decide
  verdict-check.mjs               keeps the one verdict table and the files that point to it aligned
  verdict-texts.json              its stored copy of the texts that decide a verdict
  route-check.mjs                 keeps one route for each run situation two texts once sent two ways
  manifest.mjs                    reads the manifest for test.mjs and check-refs.mjs
  eval-scaffolds/                 one source per eval scaffold family, and map.json (Evals, below)
  leak-check.mjs                  refuses private names in files, messages and history
  replay-check.mjs                runs bugfix-prompt on the demo app and tests its replays (The replay check, below)
  hooks/                          pre-commit and commit-msg (git config core.hooksPath tools/hooks)
.gitattributes                    written by sync.mjs: marks every generated copy, so a code host folds them in diffs
.github/workflows/test.yml        runs tools/test.mjs on GitHub (Checks, below)
CHANGELOG.md                      what changed in each version, from 1.0.0 on (Releasing, below)
docs/                             this file, the design rules, the usage guide, the full examples, troubleshooting, what a run runs and sends, the privacy page and the effort study
evals/<skill>/<case>/             the claude plugin eval suite, outside the plugin folder (Evals, below)
```

The plugin folder holds only what a run loads. The plugin directory holds a version for a reviewer when its plugin folder has more than 512 files ([pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist), Files in the plugin folder), so the eval suite, the shared sources, the tools and the docs sit beside it. Nothing in the plugin folder may name a path outside it.

## Every skill folder stands alone

A skill must work when someone copies only its folder, so a file two skills need is not shared at runtime. One thing reaches outside a skill folder: heavy-test sends its step leads as `flawless:lead` from the plugin's `agents/`, so a copied folder's leads fall back to general-purpose and keep the 5-minute cache. A shared file lives once under `shared/`, and `node tools/sync.mjs` copies it into every skill the manifest lists, with a header line naming the source and without its marked blocks. Edit the source, never a copy: the pre-commit hook runs `node tools/sync.mjs --check` and refuses a commit where a copy differs from its source without those blocks.

A marked block is what a maintainer needs and no run does: a script's self-test, the line that runs it and the header line that describes it. It sits between `// sync: leave out from here` and `// sync: leave out to here` (`#` in a shell script), each alone on its line. The code outside the blocks must work without them, and a usage string never names the self-test flag. One script ships two self-tests, `clip-runner.mjs`: a run uses its `bug` and `pass` when every clip looks wrong (the troubleshooting tables of bug-video and pass-video), so only its `guards` part is cut. A start with no end, an end with no start, or a block inside another stops the sync before it writes anything. People then download no test code, and Anthropic's plugin directory has none to warn about.

To share a new file: put it under `shared/`, add it to `shared/manifest.json` (or a file in `shared/manifest.d/`) with the skills that use it, run `node tools/sync.mjs`.

A shared script that has a self-test runs it after every change. One example is the script builder that heavy-test's and lite-test's browser subagents use for every item script and for the run's shared helpers in `lib/` (`shared/manifest.d/run-helpers.json`):

```
node shared/scripts/page-script.mjs --self-test
```

The project's kept page helpers, which runs check at their start and add to at their end, have their own script (`shared/scripts/kept-helpers.mjs`), with a self-test that drives a stand-in browser:

```
node shared/scripts/kept-helpers.mjs --self-test
```

The what-matters page has its own script (`shared/scripts/what-matters.mjs`, synced by `shared/manifest.d/what-matters.json` into onboarding, which writes the page, into heavy-test, lite-test and test, which read it, and into bug-report, which reads its rules alone). Its self-test builds a throwaway repo and project home, and covers the page's checks, the match of a change to area notes, the approval, and the tally:

```
node shared/scripts/what-matters.mjs --self-test
```

The bug ticket drafts have their own script (`shared/scripts/bug-ticket.mjs`, synced by `shared/manifest.d/bug-ticket.json` into bug-ticket, which writes a draft on request, and into heavy-test and lite-test, which write one at the end of a run for each Blocker or Serious bug found on the base). Its self-test builds a throwaway project home, and covers the references, the checks a draft must pass before it is saved (a draft saved again keeps its older text, and one already in the tracker is refused), the comparison of a pasted ticket with its draft, and the count toward the bar:

```
node shared/scripts/bug-ticket.mjs --self-test
```

heavy-test's engine (the lead brief, the run and audit phases, the run, reviewer and premise briefs, the subagent rules, models, hosts, the stack and the runtime notes, with `browser.mjs` and `make-pw.sh`) lives in `shared/` too, synced into heavy-test by `shared/manifest.d/engine.json`.

The team's ticket format is a config key (`tracker.bugTicket`), so the loader's self-test covers its checks: `node shared/scripts/qa-config.mjs --selftest`. It runs the approval, `QA_CONFIG`, `QA_HOME`, `start` (its repairs included), `migrate`, `tidy` and bug ticket format cases against throwaway configs in a temp checkout and QA home.

The replay command's self-test has two forms. `node shared/scripts/replay.mjs --selftest kit` checks the copy step and `refresh` on broken copies, with no browser. `node shared/scripts/replay.mjs --selftest` builds a throwaway QA home, project config and git checkout, serves the demo page on 127.0.0.1, installs the command into a ticket folder there, and runs it: one defect that reproduces, groups, the list, and the refusals. `--verbose` prints each command's output, and a failure keeps the temp folder. It uses the Playwright of `--playwright=<dir>`, else the loader's, else the one in `$QA_HOME/.runtime` (else `~/qa/.runtime`).

The same script holds setup's warm-up (`warmup`), which fits the starter page helpers in `shared/starter-helpers/` to a new project and maps its screens (`shared/manifest.d/warmup.json` syncs both into setup). Each starter is one kept helper with its self-check, and must hold no app's names or selectors. After changing one, run the static checks on the folder, and the warm-up against the demo app with a scratch library and notes file, never the project's own:

```
node shared/scripts/kept-helpers.mjs lint shared/starter-helpers
cd ../flawless-demo && node ../flawless/shared/scripts/kept-helpers.mjs warmup --library <scratch>/helpers/page --notes <scratch>/notes.md
```

The builder's `module` mode pastes kept helpers into clip and replay scripts (`shared/manifest.d/clip-helpers.json` ships the builder to bug-video, pass-video and bugfix-prompt). Its self-test covers it. To try it on the demo app, copy a replay script to a scratch folder (a folder named like a ticket, with a `repros/` folder in it), make it call the demo's kept helpers, then build and replay the copy, never a ticket folder's own script:

```
cd ../flawless-demo && node ../flawless/shared/scripts/page-script.mjs module <scratch>/<ticket>/repros/defect-2.mjs
node ../flawless/shared/scripts/clip-runner.mjs <scratch>/<ticket>/repros/defect-2.mjs --replay
```

The clip runner's source has a third self-test, `guards`, and runs it with the other two when `--selftest` names none (`node shared/scripts/clip-runner.mjs --selftest guards [--replay]` runs it alone). It checks the runner's own guards on throwaway scripts against the demo page: a check that finishes no `expect()` (empty, its `expect` in a branch not taken, or not awaited, inside a `toPass` too) is a `SCRIPT ERROR` in both modes, as is a check error the script caught, while real assertions still verify and reproduce; a start page that is the ready page and never gets ready is `NOT RUN`; and, when recording, a recorder that does not start leaves the earlier clip and everything beside it, a finished clip replaces them, is drawn in the layout asked for and keeps its recording and log, `--remake` draws that recording in the other layout beside the clip and refuses a clip with no recording, and `--keep-previous` keeps the earlier files under their time.

## Nothing private, ever

This repo must never name a company, a person, a ticket, a private host or route, an email, or a key. The pre-commit and commit-msg hooks run `tools/leak-check.mjs`, which reads a word list kept outside the repo (`~/qa/.leak-words`, or `$QA_LEAK_WORDS`); without that file the check fails closed. Before the repo's visibility changes, run the history scan:

```
node tools/leak-check.mjs --history
```

## Checks

`node tools/test.mjs` runs every check of the plugin itself, prints one line per check with its seconds, and exits 1 when one failed. The quick group, run by default: the sync check, the ship check (below), the leak checks (`--all`, then `--history`, about 50 seconds), every script self-test that needs no browser, run on the sources (the copies carry none, and the sync check proves the rest of each copy equals its source), the tests of `state.sh`, the reference check, the verdict check, the route check, the check of the Playwright install command (setup and `docs/TROUBLESHOOTING.md` print the same line, and its seed of `package.json` runs offline in a folder named `.runtime`), `claude plugin validate --strict --profile directory plugins/flawless` (the directory's own checks that this command runs), `claude plugin validate --strict .claude-plugin/marketplace.json`, and the no-cost load of every eval case (Evals, below). `--browser` adds the self-tests of the clip runner, the replay command and the off-machine guard (`local-guard.cjs`, both its uses: the loader's browsers and the CLI's run browsers, against a loopback stand-in for another host), and `tools/tests/smoke-status.mjs` (the loader's `smoke` and lite-test's ready scripts against a test app on 127.0.0.1, where an error ready page and a lost sign-in must fail), which start Chromium, with a QA home that holds only a link to your Playwright install (`$QA_HOME/.runtime`, else `~/qa/.runtime`), so no project's config loads. `--list` prints the checks and runs nothing, and `--only <name>` runs one. Every check runs from the repo root, with its scratch files in a temp folder the command removes.

The self-tests are listed by hand in `tools/test.mjs`, with a short list of the files that only name a self-test flag. A script under `shared/scripts/`, or a skill's own script, that holds `--self-test` or `--selftest` and is in neither list fails the check, and so does a listed file that is gone: add a new self-test there.

`tools/ship-check.mjs` reads what ships against its source. It fails on a copy that does not parse, that uses a name only a cut block defines, that exports other names than its source, or that still holds a self-test (`clip-runner.mjs` alone may, by name); on a marker in the plugin folder or inside a string of a source; and on any file but an image of 256 KiB or more, since the plugin directory's validator reads no further. `node tools/test.mjs` prints the largest file's size beside the check. It knows a self-test by its name (`selfTest`, `self_test`) or its flag, so keep to those. It sees names alone: a cut assignment, object entry or class method that run code needs passes, and so does a shell variable set both in a cut block and outside it. It needs `node --expose-internals`, for the JavaScript parser inside Node.

The leak checks need the word list and fail without it, as the hooks do. Where the environment variable `CI` is set and there is no list, they print as skipped. Wherever `claude` is not on the PATH, the three checks that run it print as skipped.

A contributor without the word list runs the checks with `CI` set, so the two leak checks print as skipped and every other check runs:

```
CI=1 node tools/test.mjs
```

The hooks still refuse a commit without the list, so a contributor leaves `core.hooksPath` unset. The owner runs the full suite, leak checks included and without `CI`, before every release.

`state.sh` has no self-test of its own: `tools/tests/state.test.sh` calls the real script from outside, with built state files in a temp folder, so it never reaches a run's state. A case marked `finding` records what a script does where a document says otherwise: when the script or the document changes, change the case with it.

`tools/verdict-check.mjs` keeps the verdict rules in one place. Every run picks its verdict from the ordered table of `comment-formats.md` 2.2, and heavy-test's audit step 7 and lite-test's `output.md` 1 only say what an item, untested, passed, stated and a defect are for them. The check splits each text that decides a verdict (that section, heavy-test's step 7 up to the rulings and its paragraph on items left `not re-checked`, and lite-test's verdict bullet) into bullets, rows and paragraphs, and fails on any that is not in its stored copy, `tools/verdict-texts.json`, or that the copy holds and the text no longer does. It also holds the table's words and lite-test's Source values with which of them are stated, runs a model of the table over a list of scenarios (`--print` shows each scenario and its words), fails on an unknown line that names a verdict in those places and in `phase-2-run.md`, and fails on a second verdict table in any source file. It stores, the same way, the texts that classify an item before the verdict counts it (heavy-test's audit step 3, from "Two reproductions from reset" through On return and the bullets that weigh each ❌, ⬜ and thin ✅; the run brief's `REPEAT ON FAIL` bullet; lite-test's step 5 re-run lines), and models that classification from an item's raw events (its run's mark, its re-run, the investigation, a second run) with `classify()` and `classifyLite()`: over every combination of events a category counted as passed needs a pass among them, and the event scenarios go from events to the verdict's words. After a change made on purpose, run `node tools/verdict-check.mjs --write` and read the diff of `tools/verdict-texts.json` before committing it; when a row changes, change the model and the scenarios in the script too, and when a classification text changes, change `classify()` and its event scenarios with it. It cannot catch a rule restated without verdict words outside those texts, such as `docs/DESIGN.md`'s summary, or a change of meaning in a file it does not read.

`tools/route-check.mjs` keeps one route for each run situation that two instruction texts once sent two ways, or to an end the run does not have: another user's account on the ready page (⬜ for that user's items, never a stack HOLD that `state.sh` would refuse, in heavy-test and lite-test), a lead's `stack` return that comes back for the same reason (not sent a third time), lite-test's two diagnostic paths for a smoke failure (an `answered <status>` line is A ready page that answers an error; Does the branch break the app is for step 0 and the other lines, with the same evidence), the heavy sign-in's read of the ready page's status, and the sign-in lines of heavy-test, lite-test and the kept helpers (no page of the app opens before the sign-in state is loaded). Four rules keep the folder of a run and of a re-test round, in lite-test and heavy-test, made by `new-folder.sh` and never taken over. Each rule names the part of a source that routes it, the words that must be there and the words that must not be back. When a rule fails after a change made on purpose, read the texts it names, and when the situation still has one route, change the rule with them.

`tools/check-refs.mjs` finds each pointer from one instruction file to a numbered section of another (`comment-formats.md` 4.5, section 8 of `comment-formats.md`) and checks that it lands on a heading of that file, looked up in the skill that reads it. A pointer in a shared file is looked up in every skill that gets that file: it passes when one of them has the heading, and the command, run on its own, prints a note for the others. A pointer that does not land, and that a person should decide on, goes in `tools/known-broken-refs.txt`, one per line with its file, line, target and reason. The check fails on any other such pointer, and on a line of the list that no longer matches one, so move a line number there when an edit moves the pointer. `node tools/check-refs.mjs --all` prints every pointer it read.

`.github/workflows/test.yml` runs `node tools/test.mjs` with Node 20 on macOS and on Ubuntu, on a push to `main`, on a pull request, and by hand. It holds no secret, so the leak checks and the `claude` checks print as skipped there: run them here before a push. A third job, on Ubuntu, runs setup's own Playwright install line, read from setup's `SKILL.md` with `--with-deps` added for the system libraries, with a home of its own outside the checkout, then runs `node tools/test.mjs --browser`. So a change to that line is tested as users run it. All three jobs must pass.

## The card run's report

A run started from the `/flawless:test` card is known by its title, `<run> for <TICKET>` (test `SKILL.md` step 8). The run's report starts with the same title (the run skills' Who you work for), and `test` reads it by that start: change them together. A finished run's report names the file that holds its final message, `step-4-final.md` or `final-message.md` in the run folder, and `test` reads only a file with one of those names under the project's `tickets/` folder.

## Trying a change

Install the plugin from this folder once:

```
claude plugin marketplace add <path to this repo>
claude plugin install flawless@flawless
```

A marketplace added from a folder is read in place: an edit, committed or not, reaches every session that starts after it, or one that runs `/reload-plugins` (checked on Claude Code 2.1.304, where `claude plugin update` says so and changes nothing). So a session started while you edit runs the half-edited skills.

## Evals

`evals/` holds a `claude plugin eval` suite of 26 cases. They are for the four skills that need no browser, test, bug-report, pass-report and bugfix-prompt, and for the writing part of bug-ticket: five cases each and six for bug-report. bug-ticket's cases run with no project config, so no bug is reproduced in them: they grade the draft's layout, one ticket per cause, the not-reproduced label, the reference line, the prompt with no path of this machine, a match that becomes a still-happens comment, and a branch's own bug that gets no ticket. Its reproduction, its tracker reads and the read-back are tried on the demo app. Each case builds a small git checkout with its `scaffold.sh`, then runs three times with the plugin and three times without it, so the report shows what the plugin adds. The three cases that replay an earlier conversation (`history.jsonl`) run with the plugin only.

`claude plugin eval` reads cases only from inside the plugin folder it is given, and `evals/` sits outside `plugins/flawless/`. So `node tools/eval.mjs` copies the plugin folder and `evals/` (without `evals/results/`) into one folder under the temp folder, runs `claude plugin eval` there with every argument you give it, and sends the results to `evals/results/` unless you name `--output-dir`.

Run it from the repo root, on the Claude subscription only, never on API billing. Unset the two API variables for both commands, and stop when the first one prints an `apiKeySource`:

```
env -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN claude auth status
env -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN node tools/eval.mjs --trust-plugin --scaffold --allow-tools Bash Write Edit "Edit(~/qa/**)" -j 3 --no-publish --max-cost-usd 75 --judge-model sonnet
```

Before a run, and after writing or changing a case, check that every case loads, at no cost: a `--case` filter that matches no case makes the eval load every case file, print a line with a cross for each one that fails, and run none.

```
env -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN node tools/eval.mjs --trust-plugin --no-scaffold --no-publish --case 'zz-no-such-case-zz'
```

All good is the line `No eval cases found matching --case ...` and no line with a cross. `node tools/test.mjs` runs the same load, as `evals-load`.

`"Edit(~/qa/**)"` is what lets a skill save its files. A run has its own private home, so `~` there is a throwaway folder and your real `~/qa` stays out of reach, which was tested on Claude Code 2.1.314: a Write to the real folder is refused with this grant in place. Without the grant, a Write under `~/qa` is refused too, and the skill falls back to printing only, which the `saved-*` graders catch. Graders read only the workspace and refuse a link out of it, so they cannot open those files: the `saved-*` graders read the run's record instead, each Write that succeeded and the paths the hand-over names. Do not link `~/qa` into the workspace to get around that. Claude sees that the folder sits inside the checkout, and the skill's rule against touching the repo stops it saving (2 of 6 tries that ran the skill, on 2026-10-31).

`--judge-model sonnet` grades the LLM graders with Sonnet instead of the default haiku. On 2026-10-28 haiku failed bug-report's plain-words grader on comments with no code words in them, unanimously, while Sonnet passed the same case 3 of 3.

`--scaffold` runs each case's `scaffold.sh` as you, outside the eval's sandbox, so read a new or changed script first. The scripts only build a git repository inside the run's own folder, with no network. They are written by `node tools/sync.mjs` from `tools/eval-scaffolds/`: one source per family, and `map.json`, which gives each case its source and the flags that differ from it. Edit the source or the map, never a case's `scaffold.sh` (the sync check refuses one that differs), run `node tools/sync.mjs`, and check that every case still builds the same commits. The 21 Classbook cases share one source with five flags at its top, and fixed dates make their shas repeat. The fifth flag, `BASE_BUGS`, gives main two more old bugs, and only one bug-ticket case turns it on. `--tag <skill>` runs one skill's cases.

One run is 147 agent runs. Before bug-ticket's five cases were added it was 117 and took about 50 minutes: on 2026-10-21 it cost $43 at list price, which on the Max plan counts against the plan's usage and is not billed; bugfix-prompt was about half of it. The exit code is 1 whenever a case scores under 1.0. Results go to `evals/results/`, and each case with a history leaves a session log, named after its session id, in its own folder. Git ignores both. The logs hold this machine's paths and your account's email, and `leak-check.mjs --dir evals` fails on them, so delete them after a run:

```
find evals -name '????????-????-????-????-????????????.jsonl' -delete
```

A failed LLM grader needs a second look before you trust it, in either direction. Votes are not independent: on 2026-10-31 the same reply failed `right-branch` 3 to 0 in one run and passed it 3 to 0 in the next. To test a reply or a wording, make a throwaway case whose scaffold copies the stored reply (`evidence` in `aggregate-result.json`) and whose prompt says to print it whole, with one grader per wording. The eval's own judge then grades that exact text, for about 50 cents.

Run it before you raise `version`, and after a change to one of these five skills or to a shared file they copy. For a typed case, read the score with the plugin, not the delta: without the plugin the command does not exist.

An eval run cannot test a replay. Its shell sandbox stops Chromium from starting and refuses local connections, tested on Claude Code 2.1.314 on macOS, and the docs keep a scaffold to files and git state. So every eval of bugfix-prompt ends with its replay scripts written and none run, and no grader reads what was saved. The replay check below covers that half.

## The replay check

`tools/replay-check.mjs` runs bugfix-prompt for real, on a fresh clone of the demo app with a throwaway QA folder, and judges what it left without a model. It takes one run's ticket folder from the demo, plus one fix per cause group as a patch. Keep the patches outside this repo, with the demo's answer key, since they name the planted defects.

```
env -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN node tools/replay-check.mjs --ticket <demo ticket folder> --demo <demo checkout> --fix <group 1 patch> --fix <group 2 patch>
```

It checks the saved set, then runs every replay itself: each defect must reproduce on the app as tested, twice with no restart between, and after each fix, only the fixed groups may stop reproducing. A replay that can never pass or never fail shows up here, and on no eval. It copies the project's kept page helpers too, so the skill can build its scripts from them. An `INFO` line says how many scripts hold pasted helpers, and each one that does must rebuild unchanged, so a hand edit of the pasted block fails. `--audience qa` does the same for the one file a tester hands over, and also checks that it names nothing on this machine. `--keep` keeps the throwaway folder, and a failed check keeps it too. `--reuse <folder>` runs the checks again on a kept folder with no Claude and no cost. Stop anything on the app's port first.

Run it after a change to bugfix-prompt, to `comment-formats.md` 6.3, to the clip runner or the replay command, or to the builder's `module` mode.

## Add-ons

Optional add-ons live in their own repository and change how Claude Code shows a run. Flawless works fully without them. An add-on relies only on what `plugins/flawless/addons.json` lists under `writes`, each entry a name and the one place that defines it. Its add-on check reads that file from the installed Flawless to tell whether this version writes what each add-on reads.

So a change to something listed there changes the entry with it. Renaming or dropping an entry, or changing what it means, breaks the add-ons that read it: raise `contract` too, in the same commit. Adding an entry is safe.

## Releasing

Raise `version` in `plugins/flawless/.claude-plugin/plugin.json` with every release. Anyone who installs from GitHub gets a new version only when that string changes; a commit that keeps it stays invisible to them.

Each release gets a git tag `v<version>` on the released commit, made when the release is pushed.

From 1.0.0 on, every release gets an entry at the top of `CHANGELOG.md`, newest first: a `## <version> (<YYYY-MM-DD>)` heading, then short plain-words bullets under **Action needed** (only when users must do something, such as a renamed command), **New** and **Fixed**. Nothing before 1.0.0 is logged.

Not built yet: once 1.0.0 is out, the pre-commit hook should refuse a commit that changes `version` in `plugin.json` when `CHANGELOG.md` has no heading for that version.

## Moving to a new Playwright

Bump the setup skill's Playwright pin only after the clip runner self-test and a QA run pass on the new version.

- **The version**: a stable patch release whose Chromium (`packages/playwright-core/browsers.json` at its tag) holds every fix Chrome's release blog marks as exploited in the wild.
- **The tests**: the browser group on the new version, on the old one and on 1.63, the oldest supported, since a repo brings its own Playwright; and `clip-runner.mjs --selftest` without `--replay`, the form that records.
- **The places that state it**: setup's `SKILL.md`, in the install line and in the rule that offers an update to an older install; `docs/TROUBLESHOOTING.md`, the same install line; `docs/WHAT-IT-RUNS.md`. `shared/references/clip-runner.md` names the versions known to work.
- **Node**: since 1.65 Playwright tests only on Node 22 and newer, though its packages still accept Node 20. The browser job in CI runs on Node 20 and shows whether it still works there.

## Moving the Python pins

Setup's file tools are pinned to exact versions that install from wheels on Python 3.9 to 3.14. macOS's own `python3` is 3.9, which the newest Pillow and pip no longer support, so Pillow has one pin for 3.9 and one for 3.10 and newer. Move a pin only after `pip install --dry-run --report` on each of those Pythons resolves every package to a wheel.
