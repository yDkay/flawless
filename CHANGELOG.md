# Changelog

What changed in each version of Flawless, newest first. To get a new version, see [Updates](README.md#updates).

Entries start with version 1.0.0.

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
