# Changelog

What changed in each version of Flawless, newest first. To get a new version, see [Updates](README.md#updates).

Entries start with version 1.0.0.

## 1.0.3 (2026-12-22)

**Action needed**

Your project's `qa.config.mjs` and `notes.md` are in `~/qa/<project>/`.

- Start your app and run `/flawless:setup` once in each project you set up with an earlier version. Say yes to what it offers:
  - Playwright 1.66.1 for the copy in `~/qa/.runtime`, with a fix for a Chrome bug attackers have used. If your repo has its own Playwright, update that one yourself;
  - "Warm up again?", which replaces an old notifications helper and maps your screens again;
  - a new `app.migrate.pending`, if it asks: the one an earlier setup wrote misses migrations you have not committed.
- After the warm-up, look over the screen lines in `notes.md` that it did not touch, and delete the `notes.md.*.bak` files beside it: older ones may hold a test user's name or a record's page.
- A saved clip or replay script may now stop with `SCRIPT ERROR`, because it uses the old notifications helper or breaks a stricter rule. Ask Claude to fix it, then record or replay it again.
- When your config lists test users in `users.list`, every user you name must be in it.
- If `smoke` now fails:
  - your working page answers 404 on purpose: add `allowStatus: [404]` to `app.ready`;
  - it says the sign-in did not hold, and your user is signed in: point `app.ready.path` at a page only a signed-in user gets, or `app.ready.waitFor` at something only they see.
- If `smoke` passes and notes that the page ended on another address, set `app.ready.path` to that address. An app with addresses such as `/#/home` may see this for the first time.
- If you wrote your own `app.migrate` commands: `pending` prints one migration name per line and nothing else. `apply` prints `APPLIED <name>` for each, or `FAILED <name>: <why>` and stops. A build that writes migration files goes in `pending`, not in `apply`.
- Leave the code alone while a run works, or keep coding in a second checkout. A run now notices an edit to code the app serves, and pauses.
- A bugfix prompt you already handed out keeps the older replay rules until the next run or re-test of its ticket.

**New**

- Add `base <branch>` to a run to measure from another branch than your config's base. With no pull request, a run also names a nearer branch that was merged into yours.
- `migrate` remembers the text of each migration it applied, and does not blame your branch when one was edited since.

**Fixed**

- **Clips and replays:** a verdict comes only from a real comparison, on a page the app served. A lost sign-in, an error page, a broken locator or a stopped app no longer reads as "fixed" or as "still broken". Switching users starts the next one on a clean page.
- **Verdicts:** a failure that could not be checked again counts as untested, not as passed. The quick and the full run use the same rules.
- **Blame:** the base of a branch is right after a merge, or is marked uncertain, and then nothing is blamed on the branch for certain. Your git settings, renames, odd file names and spacing no longer mislead it.
- **Your checkout:** a fetch no longer moves a local branch or tag, and a re-test no longer overwrites a file that git ignores.
- **Starting the app:** `start` no longer launches a second copy of an app that is slow, failing its checks or partly up. It gives you the stop command when it knows one.
- **Migrations:** two runs on one machine no longer apply the same one twice, and `migrate` applies only what your branch adds, uncommitted ones included.
- **Test users:** one the app refuses, other than the default user, blocks only its own checks, not the whole run. In the quick run, each user has a browser of its own.
- **Your data:** a page that redirects to another host is stopped before the request is sent. Media downloads check every redirect, and reach a private network only for your own code host or, with your yes, a server beside it. The screen map leaves out names, emails and record pages, and setup's survey hides the secrets it recognises in scripts.
- **Your files:** `tidy`, trace pruning, media downloads and the warm-up no longer delete or overwrite a file they should keep.
- **Setup:** the Playwright install works on a clean machine.
- **Commands:** a mistyped option of the config commands is refused instead of ignored, and a wait ends at its limit.
- **Safety scan:** the plugin no longer ships most of its own tests, so the plugin directory has less to warn about.

## 1.0.2 (2026-12-15)

**Fixed**

- `plugin.json` no longer names the icon file, which the plugin directory's safety scan refused. The icon stays at `.claude-plugin/icon.png`, where the directory finds it. Nothing changes in a run.

## 1.0.1 (2026-12-14)

**Fixed**

- The plugin has a square PNG icon, which the plugin directory needs for its listing.
- Small changes for the plugin directory's safety scan, none of which changes what a run does: a self-test's stand-in app uses a localhost address, a config lookup no longer calls its variable `key`, one self-test no longer uses `eval`, and the step lead's cache setting is in quotes.

## 1.0.0 (2026-12-14)

The first public release.

**New**

- `/flawless:setup` writes the config for a project and proves it by signing in as a test user.
- `/flawless:test` recommends a run for the branch, and in the desktop app offers a card that starts it.
- `/flawless:lite-test` is the quick run, and `/flawless:heavy-test` the full run for a large or risky change. Both test the branch in headless browsers against your local app, re-run every failure, and say whether the branch or the base caused it. Add `retest` to check the fixes.
- `/flawless:bug-report` and `/flawless:pass-report` write the bug or pass comment after a hand test.
- `/flawless:bugfix-prompt` writes prompts for fresh Claude sessions that fix the bugs.
- `/flawless:bug-ticket` writes a tracker ticket for a bug the base branch already has.
- `/flawless:bug-video` and `/flawless:pass-video` record a short video of a bug, or of the feature working.
- `/flawless:onboarding` learns one project in depth, for later runs.
