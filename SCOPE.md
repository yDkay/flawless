# Scope

What this repo is, what it covers, and what it does not try to do.

## What it is

Flawless is a Claude Code plugin I built for my own work as a QA engineer and use every day.

## What it covers

- **Web apps you run on your own machine.** The app answers on `localhost` (or `127.0.0.1`, `[::1]`, a `.localhost` name), and the skills drive it in headless Chromium through Playwright.
- **Claude Code.** The long runs depend on its subagents and background tasks, and have only ever run there. In claude.ai chat or Cowork every skill says it needs Claude Code and stops.
- **macOS.** Linux is untested.
- **GitHub pull requests**, read through `gh`, and **Bitbucket pull requests**, read through a connector set up in Claude Code. GitLab, through `glab`, is written but untested.
- **Tickets** from Linear or Jira, when a connector is set up in Claude Code, or from GitHub issues. With no tracker, the skills work from the branch and the pull request.
- **One config per person and project**, in `~/qa/<project>/`, written by `/flawless:setup`.

## What it does not do

- **Test a deployed environment.** The config loader refuses a base URL that is not on this machine, and no option lifts that.
- **Test native mobile or desktop apps.** A phone-sized browser window is fine.
- **Run unattended.** Runs in CI or through `claude -p` are untested, and a run stops to ask you when the stack needs a hand.
- **Start or stop your app on its own.** You start it. A run starts it only if you said yes to `app.restart` in setup (or approved a repo config that sets it), and only when its health checks fail; the process keeps running, and the final message gives the command that stops it. `/flawless:test stack` starts it once, when you type that word. A run may also run a repair your config lists in `app.repairs`, exactly as written, when its symptom shows or only the pieces it brings back are down: again each time that comes back, as long as it helped, and at most three repairs a run. A repo config's repairs run only after your yes. When you ask it to, a skill starts one piece that is down for two minutes at most to read its error, then stops it. Apart from that diagnosis, Flawless never stops a process itself; a repair does only what its command says.
- **Write to your repo during a run.** A run never fixes what it finds. Two exceptions: a `qa` re-test fast-forwards the checked-out branch to its remote head, and the fix sessions its bugfix prompts start, each on your click, make one local commit per group and never push. [docs/WHAT-IT-RUNS.md](docs/WHAT-IT-RUNS.md) lists everything a run starts, runs and changes.
- **Post anything.** Comments, ticket drafts, bugfix prompts and clips are files and paste blocks; you send them.
- **Decide for you.** Verdicts and severities are suggestions, and the record says what each one rests on.
- **Team configs.** A config committed to a repo at `.claude/qa/` loads only for someone with no personal config for that checkout, and only after they approve that exact file, since a config is code that runs when it loads. A change to the file needs a new approval. Keep configs personal.

## Your data

- Everything the skills write stays on your machine, under `~/qa/<project>/`: the config, records, scripts, traces, sign-in states for your test users, and clips. Traces and clips hold screenshots and network data from your local app.
- The skills read your repo, your local app, and, through your own connectors and `gh`, your tickets and pull requests. What they read goes to the model as part of your Claude Code session, like anything else in a session.
- They sign in only as the seeded test users your config names, through your app's own local sign-in. They never ask for a real password.

## Cost

A full `/flawless:heavy-test` run takes hours and a large share of a plan's usage. [docs/USAGE.md](docs/USAGE.md#time-and-cost) has the time and cost of every kind of run. Start with `/flawless:lite-test`.

## Changes and support

I look at issues once a week and answer as time allows. Bugs that stop a run get priority. [docs/DESIGN.md](docs/DESIGN.md) holds the rules the QA engine must keep, and [docs/MAINTAINING.md](docs/MAINTAINING.md) says how to change the repo.
