# Troubleshooting

The [README](../README.md#troubleshooting) has the two problems a first run hits most: [the app does not answer](../README.md#the-app-does-not-answer) and [sign-in fails in smoke](../README.md#sign-in-fails-in-smoke). The rest are here, with what to put in an issue at the end.

## Playwright is missing

Smoke exits 1, or a clip or replay says `NOT RUN` and names Playwright or its browser. Run `/flawless:setup`, which offers the install, or run it yourself:

```bash
( mkdir -p ~/qa/.runtime && cd ~/qa/.runtime && { test -f package.json || printf '%s\n' '{"name":"flawless-runtime","version":"1.0.0","private":true}' > package.json; } && npm install --no-fund --no-audit --save-exact @playwright/test@1.66.1 && node node_modules/@playwright/test/cli.js install chromium )
```

A "Playwright requires Node.js 20" line means the Node on Claude Code's PATH is too old.

## Smoke says the ready page answered 404, and the page works

Smoke and every run's sign-in fail a ready page that answers 400 or more, whatever the page shows. Some static servers send the app with a 404 for every route but the home page (a `404.html` fallback under `serve` or `http-server`, or a catch-all route that answers 404 and sends the app). Check what the page answers:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/dashboard
```

When it is 404 and the page works, add `allowStatus: [404]` to `app.ready` in your config (or to that user's own `ready`). Every other error status still fails. `check` refuses 401, 403 and any 5xx in the list: those mean the sign-in did not hold or the app failed, and no page that works answers them.

## Smoke, a clip or a replay says the sign-in did not hold

Smoke says `the sign-in did not hold: /dashboard gives this user the same sign-in page as a signed-out visitor (/login)`; a clip or a replay says `the sign-in of owner@example.test did not hold: ...`, after it signed that user in once more at the end. The config's `login` ran without an error, and the app still treats the user as signed out. Open the app by hand as that user. Signed out too: the session is the problem (a cookie name or a seed that changed, a stale token, a user the seed no longer creates), so fix it, or the config's `login` with `/flawless:setup`. A session kept only in the browser's session storage never reaches a saved state. Signed in: your ready page looks the same to everyone, so set `ready.path` to a page only a signed-in user gets, or `ready.waitFor` to something only a signed-in user sees (the sign-out link, say).

## A clip or a replay says NOT RUN for an error page

The clip runner never draws a verdict from a page the app failed on. When a page a clip judges answers 400 or more (one `app.ready.allowStatus` does not list), or the browser shows its own error page (the dev server stopped answering), the runner opens the ready page once to see whether the app is up:

- `... and the ready page ... answered 503 too: the app or this account is down`: start the app again, or check it with `node <skill folder>/scripts/qa-config.mjs smoke`, then record or replay again. The script is not the problem.
- `... answered 500 (the app failed), so nothing was judged`: the app is up, but this page failed and the check passed on it. Read the app's server log. When the error page is what the clip is about (the defect is "Save answers 500"), list the status in the clip script's `allowStatus`, for example `allowStatus: [500]`.
- `... is the config's ready page and was not ready after <n> s`: the ready signal never showed. smoke shows why.

A check that fails on a page's own error keeps its verdict, with the status in its `DETAIL`, and a check that passes on a refused or missing page (a 403, a 404) keeps its verdict with a `NOTE`. When your app answers 404 on routes it still serves, add `allowStatus: [404]` to `app.ready` (above), so neither smoke nor the clips read those pages as errors.

## The config fails `check`

`check` lists each problem. `/flawless:setup` offers to fix a personal config, and copies it to a `.bak` file first. A config with a `models` key fails on purpose: delete the key, since every subagent runs on the session's model.

## A repo config waits for `approve`

A line such as `unapproved repo config: <file>` means the repo has a config at `.claude/qa/qa.config.mjs`, or `QA_CONFIG` names a file inside the repo, that is not approved as it is now. Loading it runs it as code, so read it first. Then `/flawless:setup` offers to approve it or to write a personal config that takes its place (with `QA_CONFIG` set, unset it instead). A change to the file needs a new approval.

## Auto mode blocks a call

In Auto mode Claude Code checks each call. A run's browsers sign in to your local app as your test users, and in our tests that needed no rule. If Auto mode does block a run's sign-in on your app, add a rule that says what it is to the `allow` list of `autoMode` in `~/.claude/settings.json`, keeping `"$defaults"` first. For the demo it would read:

```text
"Local dev sign-in: QA runs for flawless-demo sign in to its local app at http://localhost:3100 as the seeded test users member@example.com, admin@example.com, newcomer@example.com, through the app's own sign-in, from a headless Playwright browser or a script on this machine. These users, and any seed passwords they have, are test fixtures from the repo, not real accounts. This covers http://localhost:3100 only, never a host that is not localhost."
```

## No pull request is read

`gh` is missing or not signed in: run `gh auth login` (`glab auth login` for GitLab). Until then a run measures your change from the config's `git.base`; when your branch was cut from another one, add `base <branch>` to the command.

## A video says `NOT RUN` for ffmpeg

Install it with `brew install ffmpeg`.

## A run stops while you are away

- **The Mac went to sleep.** Locking the screen (the Touch ID button, or Control-Command-Q) is fine: idle sleep is what stops a run. In the Claude desktop app, turn on **Keep computer awake while Claude works** in its settings, and **Keep awake on battery power** when you are unplugged. In a terminal, start Claude Code as `caffeinate -i claude`, which keeps the Mac from idle sleep until you quit it. Closing the lid sleeps the Mac either way, unless it is plugged in with an external display.
- **It stopped on a sign-in prompt or the plan's usage limit.** Sign in again with `/login`, or wait for the limit to reset, then type `continue` in the same session: the run picks up where it stopped.

## A message from the ticket's home gets no answer

In the desktop app, a message you type in the `/flawless:test` session after the card's run started goes to the run, and the home session says it went there. When nothing comes back, open the run's session from the link: its answer may be there. A session in another permission mode holds messages from other sessions for your approval, and can let them expire, so keep the home session and its run in the same mode, or type the request in the run's session.

## Reporting a problem

Report a problem on the [issues page](https://github.com/yDkay/flawless/issues). In an issue, give the command you typed, the plugin version (`/plugin` shows it under the installed plugins, or give the commit you installed), your Claude Code version, and the last lines the run printed. Leave out anything private: your company, your app's data, tokens and passwords.
