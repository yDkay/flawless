# What it runs, sends and fetches

The full text behind the [README](../README.md#safety)'s safety summary. [PRIVACY.md](PRIVACY.md) is the privacy policy, with the full detail: who receives what, what is pruned and when, how secrets stay out, and how the fix cards work.

In short:

- **Only your local app.** Browsers and scripts go to `localhost`, `127.0.0.1`, `[::1]` or a `.localhost` name. The config loader refuses any other address, and a guard stops a page that heads to another host, directly or through a redirect, before its request is sent.
- **Nothing is posted or pushed.** Comments, ticket drafts, bugfix prompts and videos are files and paste blocks, and you send them. A run never edits or commits to your repo.
- **Your records stay on your machine.** What the skills read goes to the model, as in any Claude Code session, and nothing else leaves: no telemetry.
- **Test users only.** The skills sign in only as your seeded test users, through your app's own local sign-in, and keep passwords and your own tokens out of chat and records. The test users' saved sign-in states and the traces hold their session cookies, so treat `~/qa` as sensitive and never attach a trace to a ticket ([PRIVACY.md](PRIVACY.md#data-handling)).
- **Running a skill is the yes.** A run never stops midway to ask for your OK, and Claude Code still checks every tool call in your permission mode. It pauses only for something your hands must do, such as restarting the app. Starting it agrees to what testing on your dev stack needs: test records, settings and roles changed and put back, your branch's own new migrations when your config has `app.migrate`, and what your app's own calls cost while it is tested. You set the limits once, in `/flawless:setup`, and the final message lists what the run did on your behalf.
- **No real people.** Production is never touched, and no real person gets a text or an email: when your dev data is a copy of real people's, the sign-in first swaps the test users' contacts for made-up ones.

## What it runs

- **Its own scripts**, from the plugin folder, with `node`, `sh` and `python3`: the config loader, the git helpers, the browser wrapper and its guard, the clip and replay runner, the setup survey (read only) and warm-up (it opens your app's main pages as your test users, read only), the scripts behind the what-matters page and the ticket drafts, small wait, state and trace pruning helpers (the pruning refuses any folder outside `~/qa`), a media fetcher, and a plain-English check.
- **What Claude writes during a run.** This part is not a fixed list. Claude writes a Playwright script per test case and small `node` and `python3` helpers, and runs one-off shell commands to check results: reading files, traces and logs, comparing outputs, and looking at what your app stored. These can use other tools on your machine, such as `unzip`, `jq`, `docker ps`, or your project's local `psql` or `aws`.
- **Your config's code**, each exactly as written: its sign-in, probe and health checks, the page helpers in `browser.helpers`, the `app.servedMarker` check, the SQL reads of `data.dbRead`, the repairs in `app.repairs`, and the two commands of `app.migrate` (only the files your branch adds, never undone). The config is a JavaScript module, so read it as you would any script. A config committed to a repo at `.claude/qa/` never loads until you approve that exact file, and a change to it needs a new approval. The approval covers that file only, not the files it imports or the `notes.md` beside it.
- **Your app's start command**, only if you said yes to `app.restart` in setup, or when you type `/flawless:test stack`. With `app.restart`, a run starts your app when nothing of it answers, at most twice a run, in a process that keeps running afterwards, and its final message gives the command that stops it. With `stack`, `/flawless:test` does the same once, before it judges the branch; when only some pieces of your app are down, it starts nothing and instead runs the one repair in `app.repairs` whose `checks` name exactly those pieces, from your own config (a repo's config needs your yes first). It never stops a process. Otherwise the command is only shown to you.
- **Tools on your machine**: `git`, `gh` or `glab`, Playwright's CLI with headless Chromium, `ffmpeg` and `ffprobe` for clips and ticket videos, `curl` for health checks and media downloads, `perl` for timers, and `lsof` and `ps` to see what serves your app. A ticket video becomes stills, one every 2 seconds plus each scene change, that Claude reads in order.
- **Claude Code subagents**, on your session's model.
- **File cards and a copy line.** The bugfix prompt file you hand to a developer, and each bug or pass video, come to you as a file card in the desktop app, in the session that made them and, for a run started from the card, in the session that offered the card too. So that the card opens, it first asks the app to add that ticket's folder under your QA home (`~/qa/<project>/tickets/<ticket>/`) to the session, once per ticket folder in a session, and never any other folder. The session can then open and edit files there, as it can in the project folder. The app asks you first, unless your permission mode skips such questions. On macOS each also gets a one-line command, `sh "<plugin folder>/skills/<skill>/scripts/copy-file.sh" '<the file>'`, which the desktop app shows with a Run button. When you run it, it replaces what your clipboard holds with that one file, so Cmd+V attaches the file to a ticket or a pull request comment. Flawless never runs that line and never writes your clipboard itself.
- **Fix session cards**, and a task card for a Blocker or Serious bug the base already has, in the desktop app with `dev`. A card starts a session only when you click it.
- **No hooks and no commands on your PATH.** A long run keeps itself going by checking its own state file before each turn ends (`state.sh stop-check`), and every skill stops at once in claude.ai chat or Cowork.
- **A run started from the card reports back** to the session that offered the card, through the desktop app's own session tool: one short message when it finishes (the suggested verdict, what waits on you, where the comments and files are, the file that holds its final message, which that session reads and prints, and the files it hands you as cards there), when it stops, and each time it waits on you. A run you typed sends none.

## What it sends and fetches

| What | Where it goes |
|---|---|
| The session's content: the diff, the ticket, the pull request, your app's pages and screenshots, command output and SQL results | Anthropic, as in any Claude Code session. |
| Browsers and clip scripts | Your local app only. A page that heads to another host, directly, through a redirect or in a new tab, is stopped before its request is sent. The browser may still open a connection to that host first (over https, a TLS hello that names it), with no request on it. Requests the page itself makes (a font, an image, a frame, a prefetch or prerender it asks for, your app's own calls to outside services) go out as they do when you click through it. |
| A card run's report | The session that offered the card, in the desktop app on your machine. |
| `git fetch` | Your git remote, to read the base branch and the branch's pushed head. |
| `gh` or `glab` | Your code host's API: the pull request, its comments, reviews and CI checks, issues (one, a search, or the recent bug ones), the signed-in user's name. |
| `gh api` or `glab api` | A private image or file linked in a pull request or an issue, through the code host's own CLI, only after a plain download of it from the code host was refused. The CLI goes through a filter that lets it reach only your code host, its API and its upload storage, through your own proxy when your environment sets one. |
| `curl` | Images linked in the ticket or the pull request, saved to the ticket's `media/` folder by the media fetcher, without asking only from your code host and your tracker's upload host. A link on any other host, and a video, is downloaded only after you say yes. Redirects are followed one at a time, each checked like a link before anything is sent to it: one to another host is asked about too, except a redirect from GitHub or Bitbucket Cloud to the storage where they keep uploaded images (`github-production-user-asset-6210df.s3.amazonaws.com`, `bbuseruploads.s3.amazonaws.com`), and one to plain http, a port or a user name is never followed. A link you said yes to is followed through its redirects to any host, with the other checks, so a video reaches its download host. A link with a quote, a `$`, a bracket, a space or another character outside a safe set is never downloaded, and no link's text is put in a shell command. |
| Connectors | Linear or Jira for the ticket, for a search for a ticket about the same bug and for the project's bug tickets, and Bitbucket for its pull requests, through the connectors you set up in Claude Code. Read only. |
| npm and Playwright downloads | Only in `/flawless:setup`, only on your yes: `@playwright/test` 1.64.1 from npm, and its Chromium build. |
| PyPI downloads | Only in `/flawless:setup`, only on your yes: exact versions of pip, pypdf, pdfplumber, pypdfium2, reportlab, Pillow, openpyxl and python-docx, into `~/qa/.runtime/python`. |

## What it installs

- On your yes in `/flawless:setup`: Playwright into `~/qa/.runtime/`, its Chromium build into Playwright's own cache (`~/Library/Caches/ms-playwright` on macOS), and a Python environment with the file tools into `~/qa/.runtime/python`. Nothing into your repo or a system folder.
- Nothing in your settings. When runs apply migrations or write to a shared database, setup prints an Auto mode rule for that database, and you add it yourself.

## What it changes in git

- A run reads git, runs `git fetch`, and changes nothing else, with one exception: a `qa` re-test fast-forwards the checked-out branch to its remote head (`git merge --ff-only`, never forced). Any other git step (a checkout, a stash, a pull, a reset) is handed to you as a command.
- A fix session that a bugfix prompt starts, on your click, edits your code, adds a regression test and runs it, then makes one local commit for its group, with only the files the fix changed. It never pushes, amends, rebases or switches branches, and never skips a hook.

## Your data

What the records in `~/qa/<project>/` hold, what sits outside that folder, and the test records runs make in your app are in [PRIVACY.md](PRIVACY.md), under [Data handling](PRIVACY.md#data-handling) and [How long it stays](PRIVACY.md#how-long-it-stays).
