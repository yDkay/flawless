# Privacy and data handling

Flawless has no server and collects nothing about you: no account, no telemetry, no analytics. I, its author, receive nothing from your runs. What it runs, sends and fetches is listed in [What it runs, sends and fetches](WHAT-IT-RUNS.md). This page adds the detail: who receives what, the personal data the records can hold and how long it stays, and how the fix cards work.

## Who receives what

| Who | What | When |
|---|---|---|
| Anthropic | What the skills read and write in the session: the diff, the ticket, the pull request, your app's pages and screenshots, command output and the results of SQL reads | Every run, as in any Claude Code session, under your own agreement with Anthropic |
| Your code host | Requests through `gh` or `glab` for the pull request, its comments, reviews and CI checks, issues (one, a search, or the recent bug ones) and the signed-in user's name, and `git fetch` to your remote | When a skill reads the pull request, the base branch or your issues |
| Your tracker, and Bitbucket | Read-only requests through the connectors you set up in Claude Code | When a skill reads the ticket or the pull request, looks for a ticket about the same bug, or reads the project's bug tickets |
| The hosts of linked images and files | Downloads of the images the ticket or the pull request links to, without asking only from your code host (and the storage GitHub and Bitbucket Cloud redirect their uploads to) and your tracker's upload host; a video, or a link or a redirect to any other host, only after your yes | When a skill reads the ticket or the pull request |
| npm, PyPI and Playwright's download host | Package and browser downloads | Only in `/flawless:setup`, on your yes |
| Your local app | Every browser and script of a run | Every run. The requests your app makes go where your app sends them |

Nothing else leaves your machine.

## Personal data in the records

The records in `~/qa/<project>/` can hold personal data:

- Your test users' ids, as your config names them, and for a full run their sign-in states. A sign-in state is the browser's cookies and local storage for one test user, so it holds that user's live session on your local app.
- Screenshots, traces and clips of your local app. A trace also holds the requests and responses the browser made, headers and cookies included, so it carries the test user's session too. They show what your dev data holds, so when that data is a copy of real people's, their names and records can appear in them.
- The text of the ticket and the pull request, with the names of the people who wrote it, and the images linked there.
- The results of SQL reads of your local database, when your config has `data.dbRead`.
- What your product people told you, when you give `/flawless:onboarding` their answers: the file is saved as you gave it, with any name it holds. The page and the notes written from it name roles, never people.

## How long it stays

Until you delete it. A run prunes its traces ([What is pruned](#data-handling)), and a lite run deletes the sign-in states at its end. A full run keeps its sign-in states in its run folder, so the replays its bugfix prompts carry can sign in again: they go when you delete that folder. A run's state sits in the session scratchpad or under `/tmp`, and the clip runner deletes its sign-in states from your temp folder when it ends. Uninstalling Flawless leaves `~/qa/` in place: delete that folder to remove every record.

## Data handling

- **Everything stays on your machine**, in `~/qa/<project>/`: the config and notes (with the Screens map setup's warm-up writes: each main screen's route, the roles that reach it, and the labels two test users see alike, never a record's value or a person's name: a route is mapped when it is the configured ready path or a `--route`, or when it has no id or test data in it and the repo gives it, or two different users' navs link to it and the repo's own source holds its path; the map is never written into the repository under test, nor through a linked `notes.md` whose real file sits in another git work tree that tracks it or does not ignore it), a ledger of filed defects, the by-design list, a log of the migrations runs applied (`migrations.log`), a line per `test` pick (`judge.tsv`), the what-matters page with its area notes and the papers `onboarding` wrote them from (`onboarding/`: its readers' notes, your interview answers and your rulings), the bug ticket drafts with what the tracker returned when one was read back (`bug-tickets/`), the page helpers runs keep between them (`helpers/page/`, one small script each, with no test data or contacts in it, the first ones from the generic starter set the plugin ships, kept by setup's warm-up once each passed its check on your app, and `helpers/page-dropped/` for the ones a run dropped), and one folder per ticket. `~/qa/.runtime/` holds the Playwright and Python installs, and `~/qa/.approved-repo-configs` the repo configs you approved. A ticket folder holds the reports and comments, the bugfix prompts, the replay command and scripts, the clip scripts and clips, and one folder per run with its scripts, the helpers its browser subagents share (`lib/`), the log of its kept helpers' checks (`helpers.log`) and the ones it offered back (`keep/`), its record, screenshots, traces, and, for a full run, the sign-in states of your test users (a lite run deletes them at its end). Traces and clips hold screenshots and network data from your local app.
- **What is pruned.** At the end of a run, traces are deleted except those of the failures, the untestable cases, and the cases a defect came from. A re-test round keeps only the traces of what still fails, was fixed another way, could not be tested, or is new. A new set of bugfix prompts moves the old set into `superseded/`. Nothing else is deleted: remove a ticket folder when you are done with it.
- **Secrets stay out of chat and records.** Setup reads the names in `.env` files, never their values. A seed password, when the sign-in needs one, is best read from the repo's seed file at sign-in time, so the config never holds it. Bugfix prompts name the test user and the config, never a password. The skills never read your own tokens (the code host's or the tracker's sign-in) or put one in a command, a file or a message, and the clip runner logs sign-ins by user id only. Your test users' sessions are the exception: the sign-in states and the traces above hold their session cookies, by design, so a replay can sign in. They sign in only as your seeded test users, through your app's own local sign-in.
- **Treat `~/qa` as sensitive.** It holds your test users' sessions on your local app, and whatever your dev data shows. Never attach a trace zip (`traces/*.zip`) to a ticket or a pull request: no skill does, and a trace is for your own Playwright trace viewer. Look at a clip or a screenshot before you attach it, and delete old ticket folders now and then.
- **Your repo.** A run never edits a file in it and never commits. The fix sessions its bugfix prompts start make one local commit per group, and a `qa` re-test may fast-forward the branch. Runs do create test records in your local app, through its pages, as your test users, and below the UI only when your config allows it (`data.belowUiWrites: 'sandbox'`). No run writes a real person's identity data (below).
- **Your dev database.** With writes allowed and `app.migrate` in the config, a run applies your branch's own new migrations, only the files the branch adds, and never undoes them; `migrations.log` lists each one. When `notes.md` says the dev data holds real people's contacts, the config's sign-in overwrites the phone and email of each test user a run signs in as with made-up ones (a 555-01xx number, an address at `example.test`). The real ones are never put back, printed, or kept in the records, so no later run can reach them. Without database writes there is no swap, and a test that would make the app text or mail someone is left untested. On such data a run also never writes a person's identity fields (a government number, a birth date, a bank or card number, an identity document, or a field your `notes.md` names; a license or certificate held for work is not one unless your `notes.md` names it) in a row it did not create, the row of a test user it signs in as included unless your `notes.md` names it a made-up test person, and never deletes such a person's row, not even to hold a value aside and put it back. A test that would need such a write uses a person whose row already fits, one the run creates, or a made-up test person your `notes.md` names; with none, it is left untested.
- **The project config is code.** `~/qa/<project>/qa.config.mjs` is a JavaScript module the skills import, so its sign-in, health checks, SQL reads and repairs run on your machine. Read it as you would any script. A config committed to a repo at `.claude/qa/` never loads until you approve that exact file, and a change to it needs a new approval. The approval covers that one file only: not the files it imports, not the `notes.md` beside it, and not the scripts its commands call, which can change later without a new approval. Approve a repo config only from a branch you trust, or keep the personal config setup writes, which always wins.

## Cards: fix sessions are suggestions

In `dev` mode, a run that writes bugfix prompts offers the first fix session as a card in the Claude desktop app, and each fix session offers the next one. Nothing starts by itself: a card waits for your click, and the session it starts works in your checkout, where it may make one local commit, never a push. A `dev` run also offers a task card for a Blocker or Serious bug that is not the branch's own, one the base already has, to start in a session of its own. Cards appear only in the desktop app and only in `dev` mode. In a terminal you get the same `claude -n ...` launch line for each group, and a `qa` run shows no cards.

## The card's run

In the desktop app, a run started from the `/flawless:test` card stays under the session that offered it and sends that session one short message when it finishes, stops, or waits on you: the suggested verdict, what waits on you, and the paths of its files. For a finished run, that session reads the run's final message from its file under `~/qa/` and prints it. The message goes from one session to another on your machine, through the app's own tool, and reaches no one else. What you type in that session after the run started goes to the run's session the same way, on your machine, to no one else.

## Under 18

Flawless is a tool for people who build and test software. It is not meant for anyone under 18.

## Contact and changes

Ask about this page on the [issues page](https://github.com/yDkay/flawless/issues), and report a security problem through [SECURITY.md](../SECURITY.md). A change to this page is listed in [CHANGELOG.md](../CHANGELOG.md) under the version that makes it.
