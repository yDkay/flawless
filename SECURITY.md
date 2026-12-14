# Security

## Report a problem privately

Report a security problem through GitHub's private vulnerability reporting on this repo: open the [Security tab](https://github.com/yDkay/flawless/security) and choose **Report a vulnerability**. Do not open a public issue for it. There is no email address for reports.

## What is in scope

- **The plugin's scripts**: everything under `shared/scripts/` and `plugins/flawless/skills/*/scripts/`. That covers the config loader, the browser wrapper and its guard against other hosts, the clip and replay runner, the setup survey, and the git helpers.
- **What the skills tell Claude to do**, where it could lead to harm: run a command no step names, send data off your machine, write outside `~/qa/<project>/` and the session scratchpad, change your repo beyond what [docs/WHAT-IT-RUNS.md](docs/WHAT-IT-RUNS.md) lists, push, or read a secret.

Some examples worth a report:

- A run's browser or a script reaches a host that is not this machine.
- A repo config loads without your approval, or after it changed.
- A password, token or other secret lands in a record, a bugfix prompt, a comment or the chat.
- Text in a ticket, a pull request or a page gets a skill to act on it as an instruction.

## What is out of scope

- Your own project config. `qa.config.mjs` is code you write and run, and so are the commands you put in it.
- Your app, its seeded test users, and the calls it makes to outside services.
- Claude Code, Playwright, `gh`, `glab`, and the connectors, which have their own reporting channels.
- A wrong verdict or a missed defect with no security effect. Open a normal issue for that.

## What to include

- The Flawless version (`/plugin` shows it, or give the commit) and your Claude Code version.
- The skill or script, and the smallest steps that show the problem.
- What happened, what you expected, and the harm you see.
- Output or logs, with secrets and private data removed.
