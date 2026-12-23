<!-- Generated from README.md by tools/sync.mjs, with each link to a file of the repo made a GitHub link. Edit the README at the repo root, not this copy. -->
# Flawless

**End-to-end QA for the branch you have checked out, run against the app on your own machine.**

Flawless is a [Claude Code](https://code.claude.com) plugin for testers and developers. It reads the ticket, the pull request and the diff, then tests your branch in headless browsers, signed in as your seeded test users. Every failure runs a second time, and Flawless tells you whether your branch caused it or the base already had it. You get the bug and pass comments, bugfix prompts and, when you ask, short screen recordings of your app. It never points a browser at a deployed environment, never posts to your tracker, and never edits or commits to your repo during a run.

See a full run, from the ticket to the fix, in 85 seconds:



https://github.com/user-attachments/assets/a999b331-6518-4631-9c3d-17f6a63311f6



**`bug-video`**

![A Flawless bug video on the demo app, with the steps listed beside the page: the admin saves a limit of 250, the Team page and the user's own page both show $2.50, and the video ends on a red verdict with the expected and the actual result, and a box around the wrong amount](https://github.com/yDkay/flawless/raw/main/assets/demo-bug.gif)

**`pass-video`**

![A Flawless pass video on the demo app, with the checks listed beside the page: five bad limits are refused, a member cannot open the Team page, each check gets a green tick as it passes, and the video ends on a green verdict](https://github.com/yDkay/flawless/raw/main/assets/demo-pass.gif)

*Two videos Flawless recorded on the [demo app](https://github.com/yDkay/flawless/blob/main/docs/EXAMPLES.md#try-it-on-the-demo-app), sped up here. In full, the bug video runs 38 seconds and the pass video 76.*

## Quick setup

Check the [requirements](#requirements) first.

1. **Install the plugin.** Once per machine.

   ```
   /plugin install flawless --marketplace yDkay/flawless
   ```

   > ❕ **Turn on auto-update:** Claude Code doesn't update Flawless on its own. See [Updates](#updates).

2. **Start your app** the way you always do, with its seeded test users, and leave it running.

3. **Go to the project you want to test.** Open Claude Code in its folder:

   ```bash
   cd path/to/your-project
   claude
   ```

   In the desktop app, pick that folder for the session instead.

4. **Run the setup.** The setup is **PER PROJECT, NOT MACHINE WIDE**: run it once in each project you want to test.

   ```
   /flawless:setup
   ```

   It reads the repo, asks only what it cannot see (how you start the app, how a test user signs in locally, which seeded users exist), writes the config to `~/qa/<project>/`, outside the repo, and proves it by signing in. It also asks whether you are mostly a developer (`dev`) or a tester (`qa`) on this project, and every skill there uses that answer unless you type the other word. To skip the question, type `/flawless:setup dev` or `/flawless:setup qa`.

   Connecting your tracker (Linear or Jira) is recommended: see [docs/USAGE.md](https://github.com/yDkay/flawless/blob/main/docs/USAGE.md#connect-your-tracker).

5. **Check out the branch you want to test.**

   ```bash
   git checkout your-branch
   ```

6. **Ask which skill fits.**

   ```
   /flawless:test
   ```

   It recommends the best skill for that ticket. In the Claude desktop app it also offers a card: click it to start that run in its own session, under this one. When the run reports back, this session prints its results, with the comments to paste. You don't have to take it: you can pick any command you want.

7. **Or open a new session** in the same project and start the skill it recommends, or the one you think fits best. For a first run on a small change, that is:

   ```
   /flawless:lite-test
   ```

   It ends with a suggested verdict, the comments to paste and the bugfix prompts. To check the fixes later, run `/flawless:lite-test retest`.

## Skills

Each command is `/flawless:` plus the skill's name. [docs/USAGE.md](https://github.com/yDkay/flawless/blob/main/docs/USAGE.md) has each skill in full and the parameters of the two runs.

| Skill | What it is for |
|---|---|
| `setup` | **Required, once per project.** Writes the config and proves it. |
| `test` | Recommends a run for the branch, and in the desktop app offers a card that starts it. |
| `lite-test` | The quick run, 20 to 50 minutes. |
| `heavy-test` | The full run, 3 to 8 hours, for a large or risky change. |
| `bug-report`, `pass-report` | The bug or pass comment, after a hand test. |
| `bugfix-prompt` | Prompts for fresh Claude sessions that fix the bugs. |
| `bug-ticket` | A tracker ticket for a bug the base branch already has. |
| `bug-video`, `pass-video` | A video of a bug, or of the feature working. |
| `onboarding` | Learns one project in depth, for later runs. |

## Time and cost

- **`lite-test`:** about 20 minutes, plus about 2 per test case; about $14, plus about $1.30 per test case.
- **`heavy-test`:** about 3 hours, plus about 3 minutes per test case. About $6 per test case, and on a Claude plan a large share of your usage.
- **Comments and bugfix prompts:** a few minutes, $1 to $5.

Costs are at API prices, measured on Opus 5.5 at xhigh effort; on a Claude plan they come out of your usage. Runs now go at high effort, where `lite-test` cost about 31% less and took about 25% less time in a study, and `heavy-test` is not measured yet: [docs/USAGE.md](https://github.com/yDkay/flawless/blob/main/docs/USAGE.md#time-and-cost) has the full table.

## Requirements

| You need | Notes |
|---|---|
| **macOS** | The only system Flawless is tested on. |
| **Claude Code 2.1.275 or newer** | For the one-line install. On an older one, add the marketplace first with `/plugin marketplace add yDkay/flawless`, then run `/plugin install flawless@flawless`. |
| **Auto mode in Claude Code** | For the long runs, since a run makes hundreds of tool calls ([if it blocks a call](https://github.com/yDkay/flawless/blob/main/docs/TROUBLESHOOTING.md#auto-mode-blocks-a-call)). |
| **Node.js 20 or newer** | On the PATH Claude Code's shell sees. |
| **Playwright 1.63 or newer**, with its Chromium build | Your repo's own, or one `/flawless:setup` installs into `~/qa/.runtime`. |
| **python3 and perl** | On macOS they come with the Xcode command line tools. |
| **ffmpeg with libx264** | For the videos it records and the ticket videos it reads: `brew install ffmpeg`. |
| **`gh`, signed in** | To read GitHub pull requests. For Bitbucket, connect it to Claude Code instead. |
| **Your app, running locally** | With seeded test users. You start it, or a run does if you allowed that in setup. |

**Untested:** Linux, and GitLab (through `glab`).

## Safety

- **What it runs:** its own `node`, `sh` and `python3` scripts, the Playwright scripts and shell commands Claude writes during a run, tools such as `git`, `gh` and `ffmpeg`, and what your config holds: its sign-in and checks and, when you set them, SQL reads and the commands that start, repair or migrate your app.
- **How it runs:** Flawless has no MCP server and no hooks. All of this runs on your machine through Claude Code's own tools, which check each call in your permission mode.
- **What it fetches:** the branch and its base from your git remote, the pull request and issues from your code host, the ticket through the connector you set up, and the images linked there, a private one with your code host's own command-line sign-in. A video, or a link to any other host, is downloaded only on your yes, and so are the Playwright, Chromium and Python packages `/flawless:setup` installs.
- **What it sends:** the requests for the things above, which only read. Browsers drive only your local app. A page that heads to another host, directly or through a redirect, is stopped before its request is sent; the page's own requests (a font, a prefetch, your app's calls to outside services) go out as when you click through it. What the skills read goes to the model, as in any Claude Code session; no telemetry.
- **What it changes:** your local app's data, through its pages as your test users: test records, and settings and roles it puts back. Your branch's own new migrations run when your config has `app.migrate`. A `qa` re-test may fast-forward your branch, and a fix session you start makes one local commit.
- **What it keeps:** its records, under `~/qa/` on your machine until you delete them: notes on your project that later runs read, reports, screenshots, traces, the ticket's text with the names in it, and your test users' sign-in sessions. Treat that folder as sensitive.
- **What it never does:** touch production, write to your tracker, or text or email a real person. Nothing is posted or pushed.

The full text is in [docs/WHAT-IT-RUNS.md](https://github.com/yDkay/flawless/blob/main/docs/WHAT-IT-RUNS.md), and the privacy policy in [docs/PRIVACY.md](https://github.com/yDkay/flawless/blob/main/docs/PRIVACY.md).

## Updates

- **Turn on auto-update:** run `/plugin`, open the **Marketplaces** tab, pick **flawless** and choose **Enable auto-update**. A few minutes into a session, Claude Code then downloads the new version and shows `Plugin updated: flawless · Run /reload-plugins to apply`. Run it, or start a new session.
- **By hand:** run `/plugin`, open **Installed**, pick **flawless** and choose **Update now**. Or run `claude plugin update flawless@flawless` in a terminal, then restart Claude Code.

## Troubleshooting

### The app does not answer

`health` prints `FAIL` (for the demo, "nothing answers /health on localhost:3100"), or a run pauses on the stack. Start the app with your own command, wait until it serves, and tell the session. With `app.restart` on, a run starts it by itself when its health checks fail; when only some pieces are down, the restart is yours, since the pieces still up hold their ports (`app.restart.starts` in the config names the pieces your command starts, for a database that stays up in a container). `/flawless:test stack` starts it for you before it looks at the branch, and when only some pieces are down, it brings them back with a repair your config lists for exactly those pieces (`app.repairs` with `checks`, for example a command that restarts only your API); it never stops anything. `/flawless:setup check` runs the checks again.

### Sign-in fails in smoke

The setup's smoke check signs in once as a test user. Exit 2 means the app did not answer, the sign-in failed or did not hold (the ready page showed the sign-in page), or the ready page answered 401, 403 or 5xx: compare `login` in your config with your repo's own sign-in helper, and let `/flawless:setup` fix it. Exit 3 means the page never got ready (the `ready` selector or its timeout, or a ready path that answers 404), and exit 4 that the probe failed.

[docs/TROUBLESHOOTING.md](https://github.com/yDkay/flawless/blob/main/docs/TROUBLESHOOTING.md) has the rest, Playwright and ffmpeg missing among them.

## Support

Report a problem on the [issues page](https://github.com/yDkay/flawless/issues). I look at issues once a week and answer as time allows. Bugs that stop a run get priority. [SCOPE.md](https://github.com/yDkay/flawless/blob/main/SCOPE.md) says what Flawless covers and what it does not. [docs/TROUBLESHOOTING.md](https://github.com/yDkay/flawless/blob/main/docs/TROUBLESHOOTING.md#reporting-a-problem) says what to put in an issue.

A security problem goes through [SECURITY.md](https://github.com/yDkay/flawless/blob/main/SECURITY.md), never a public issue.

## License

[MIT](https://github.com/yDkay/flawless/blob/main/LICENSE)
