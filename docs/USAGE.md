# Using Flawless

The detail behind the [README](../README.md): every skill in full, why to connect your tracker, the measured time and cost of each run, how `lite-test` and `heavy-test` differ, their parameters, when to use `sweep`, how a run, a fix and a re-test fit together, and what changes between `dev` and `qa`.

## Skills

Each command is `/flawless:` plus the skill's name, such as `/flawless:setup`. The first two start only when you type them; the other nine also start when you ask in words.

| Skill | Do you need it? | What it does |
|---|---|---|
| `setup` | ❗ **REQUIRED, ONCE PER PROJECT** | Asks what it cannot read in the repo, writes the config, and proves it by signing in. Then it maps your app's main screens and keeps a first set of checked browser helpers, so runs start from them. `check` re-runs the checks and changes nothing. |
| `test` | Not necessary, but it picks the run for you | Looks at a branch before QA and recommends a run: not yet, a re-test, `lite-test` or `heavy-test`. In the Claude desktop app it offers a card you click to start that run in its own session, under this one: the run reports back to it when it finishes or needs you, and this session then prints the run's results, with the comments to paste. With `stack` (`/flawless:test stack`), it starts your app first when it is down, or, when one piece is down while the rest runs, brings it back with the repair your config lists for that piece (`app.repairs` with `checks`); it never stops anything. |
| `lite-test` | Core skill | The quick run, 20 to 50 minutes: the ticket's test plan plus a few cases from the diff. `retest` checks the fixes. |
| `heavy-test` | Core skill | The full run, 3 to 8 hours. `sweep` also looks for bugs the base already has. `retest` checks the fixes. |
| `bug-report` | Not necessary: the runs write it | The bug comment: each bug in plain words, with what says it is a bug, by severity (Blocker, Serious, Minor). Use it after a hand test, or to write the comment again. |
| `pass-report` | Not necessary: the runs write it | The comment on what passed. Use it after a hand test, or to write the comment again. |
| `bugfix-prompt` | Needed after `heavy-test qa`: the other runs write them | Prompts for fresh Claude sessions that fix the bugs. With `dev`, one per cause, printed to copy; with `qa`, one file to send the developer (`copy` also prints it). |
| `bug-ticket` | Not necessary: a `qa` run writes one for a Blocker or Serious bug it finds on the base | A bug ticket ready to paste into your tracker, for a bug the base branch already has. Use it for one you saw by hand, which it reproduces once on your local app first, or for one a run found. One ticket per cause. It searches the tracker first, and writes a short still-happens comment when the ticket exists. |
| `bug-video` | Not necessary: great for understanding the results! | A video of a bug happening, about 40 seconds, ending on the expected and the actual result. It shows the page's address, who is signed in, the steps in a list beside the page, and a timeline. Add `full` for the page across the whole width, with the current step in a strip above it. |
| `pass-video` | Not necessary: great for understanding the results! | A video of the feature working: the happy path, or the pass bullets, each ticked as its check passes. Same look, and `full` works the same way. |
| `onboarding` | Not necessary: the runs work without it | Learns one project in depth, so later runs know what matters there. It reads the repo, its history, its tracker and your earlier QA records, adds what your product people told you, and writes a short what-matters page and a note per part of the app, as a draft you approve. `heavy-test`, `lite-test` and `test` then use them to pick where to go deep, how to rank a bug, and whether a behavior is a bug or intended. It says its size first and starts on your yes. `interview` gives you the questions to ask a product person. |

> **Note:** every skill except `onboarding`, `bug-ticket` and the two video skills takes `dev` or `qa` ([what they change](#for-developers-and-for-testers)). Add `file` to `bug-report` or `pass-report` to get a file instead of a paste block.

> **Videos in the other layout:** a video keeps its clean recording beside it, so asking for the full-width version of one you already have (or the one with the steps at the side) takes about as long as the video runs, with no app running. To make full width your project's default, set `options: { clipLayout: 'full' }` in its config.

## Connect your tracker

> ❕ **Not required, but recommended:** connect your tracker to Claude Code through MCP (Linear and Jira today). The skills then read the whole ticket, with its comments and images, and `heavy-test` watches its videos once you say yes. More context gives better test cases and better results.

## Time and cost

| Run | Time | Subagents | Test cases | API-equivalent cost |
|---|---|---|---|---|
| `lite-test` | about 20 min, plus about 2 min per test case | a few | it aims at about 10 | about $14, plus about $1.30 per test case |
| `heavy-test` | about 3 hours, plus about 3 min per test case | dozens, more for a large change | as many as the ticket, the PR and the diff call for | about $6 per test case |
| `heavy-test retest` | about 1 hour, plus about 7 min per defect it checks | a few to a dozen | each defect it checks, plus the passed cases and other code the new commits touch | about $20, plus about $5 per defect it checks |
| `bug-video`, `pass-video` | about 5 min, plus about 4 min per video | none | none | about $2, plus about $1 per video |
| `bug-report`, `pass-report`, `bugfix-prompt`, `test` | a few minutes | none | none | $1 to $5 |

These figures are averages over past runs, measured on Opus 5.5 at xhigh effort, where every subagent runs on the session's model. Runs now go at high effort. In the [effort study](EFFORT-STUDY.md), `lite-test` at high cost about 31% less and took about 25% less time than at xhigh. `heavy-test` at high has no measured end-to-end cost yet. On a Claude plan the cost comes out of your usage instead. Times leave out the time a run waits on you, and they vary more than costs.

A `heavy-test` run can go on overnight with no one at the Mac, as long as the Mac stays awake: see [A run stops while you are away](TROUBLESHOOTING.md#a-run-stops-while-you-are-away).

## `lite-test` and `heavy-test` compared

| | `lite-test` | `heavy-test` |
|---|---|---|
| **What it tests** | The ticket's test plan or acceptance criteria, plus a few cases where the diff reaches further | Every case of the ticket's test plan, sharpened, or its acceptance criteria, plus a test plan built from the whole diff and the pull request |
| **Plan checked before it runs** | No | Yes, every item against the code |
| **Each failure** | Run again once, from scratch | Run again from a reset, against an expectation written without seeing the first result |
| **Second look at each bug** | None | One reviewer per Serious or Blocker bug |
| **Passes double-checked** | None | Five, against the code |
| **Bugs the base already has** | Noted when a case runs into one | Also looked for on purpose with `sweep` |
| **A big change** | Stops and suggests `heavy-test` | Built for it |
| **Bugfix prompts** | Always | With `dev`. With `qa`, when you ask |

### Parameters

None of these are required. Running `/flawless:lite-test` or `/flawless:heavy-test` alone tests the branch you have checked out, for the audience in your config. The PR number and ticket id are for projects where branches, PRs and tickets are not clearly linked.

| Parameter | What it does | `lite-test` | `heavy-test` |
|---|---|---|---|
| `dev` | You wrote the branch. The default when your config sets no `audience` | ✅ | ✅ |
| `qa` | Someone else wrote the branch | ✅ | ✅ |
| `<PR number>` | Tests that PR, which must be checked out | ✅ | ✅ |
| `<ticket id>` | Sets the ticket, otherwise found from the PR, branch or commits | ✅ | ✅ |
| `base <branch>` | Measures your change from that branch, for a branch cut from another one than the PR's base or the config's `git.base`. `/flawless:test` takes it too | ✅ | ✅ |
| `sweep` | Also looks for bugs the base already has ([when to use it](#when-to-use-sweep)) | ❌ | ✅ |
| `retest` | Checks the fixes | ✅ | ✅ |
| `retest <sha>` | Checks the fixes, reading the commits after that one | ✅ | ✅ |
| Free text | Notes for the run, such as a focus or a hint | ✅ | ✅ |

For example: `/flawless:heavy-test qa 1234 sweep`

## When to use `sweep`

`sweep` looks for bugs your base branch already has, on the flows this change puts most at risk. It adds up to 20% more test cases, at least 5. These bugs stay out of the bug comment and never count against the branch, so it suits someone else's PR too. With `qa`, a Blocker or Serious one comes back as a ticket draft to paste; with `dev`, as a task to start in a session of its own.

| Use it when | Skip it when |
|---|---|
| The flow is high stakes, such as money or sign-in | The ticket is routine or urgent |
| The area keeps producing bugs | The area is about to be rewritten |
| More work is about to land on it | Nobody will pick up the tickets it finds |

`/flawless:test` suggests it when a change runs through a high-stakes flow.

## How it works

1. **Test.** In a new session, run `lite-test` or `heavy-test`: the one `/flawless:test` recommends (in the desktop app, click the card it offers), or the one you pick. It ends with a suggested verdict, the comments and, except for `heavy-test qa`, the bugfix prompts.
2. **Fix, one group at a time.** Bugs that share a cause form a group, and each group gets a bugfix prompt written for a fresh Claude session. That session replays the bug, fixes the cause, replays it again to prove the fix, adds a regression test, and makes one local commit. Then it offers the next group.
3. **Re-test.** Add `retest` to the run you used: `/flawless:lite-test retest` or `/flawless:heavy-test retest`. It replays every bug, checks each fix in the code and in the app, and says per bug whether it is fixed. In the desktop app, you can also type `/flawless:test` again in the session where you clicked the first card: it offers the re-test as a card.

> **Note:** in the Claude Code desktop app, Flawless suggests the next step as a chip you click, such as the fix session for each group of bugs (with `dev`). In a terminal, it prints a command to paste instead.

### A run started from the card

In the desktop app, the session where you type `/flawless:test` is the ticket's home. The run its card starts is listed under it and works in its own session, where it asks you anything it needs. The run sends the home session one short message when it finishes, stops, or waits on you. For a finished run, the home session prints the run's final message under a link to the run: the suggested verdict, the comments to paste, and the record's path. For a stop or a wait, it prints one line. A plain message you type in the home session once the run started, such as a request for the bugfix prompt or a video, goes to the run word for word: the run does it, since it holds the ticket's context, and the home session prints the files it sends back. The bugfix prompt file for the developer and each video also come to the home session as file cards, each with a one-line command you can run (macOS) to put the file on your clipboard and paste it into a ticket. A typed command (`/flawless:test` for the next round, `/flawless:bug-video 2`) runs where you type it, and so does a message with an image or a file. Answer the run's own questions in the run's session. The app also wakes the home session at some of the run's pauses, and it has nothing to say then.

### For developers and for testers

Flawless writes for one of two readers. Setup saves one as the project's default, and adding the other to a command (`/flawless:lite-test qa`) overrides it.

| | `dev`: your own branch | `qa`: someone else's branch |
|---|---|---|
| **Bug comment** | What happens, and why it counts as a bug, in plain words | Adds a one-line plain-words cause to each bug |
| **Pass comment** | A "Verified that:" list | One section per acceptance-criteria group, each ticked |
| **Bugfix prompts** | One per group, printed to copy, each run on your machine with a replay that proves the fix | One file with every group, written steps only, for you to hand to the developer (`heavy-test` writes it when you ask) |
| **Fix sessions** | Offered one group at a time: a card in the Claude desktop app, a launch line in a terminal | None: the developer runs the file, and their session takes one group at a time |
| **Re-test** | Reads what the fix sessions claimed, then checks it | Fast-forwards to the branch's pushed head and writes a round comment |

In `qa` mode, a question passes a check before you see it, and the few that matter come as chat drafts for you to send. Flawless never posts anything itself.
