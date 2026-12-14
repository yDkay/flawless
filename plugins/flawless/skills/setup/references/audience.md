<!-- Generated from shared/references/audience.md by tools/sync.mjs. Edit the source, not this copy. -->
# Who the output is for: `dev` or `qa`

The same run can serve two readers. Every reader-facing skill (heavy-test, lite-test, pass-report, bug-report, bugfix-prompt, test) takes one word for it:

- **`dev`**: the developer who wrote the change, testing their own branch before code review. The output is files they read and act on.
- **`qa`**: a QA engineer testing someone else's branch. The output is paste-ready comments to send to the developer and the product owner, in the tracker's format.

Which one applies, first match wins:

1. The word `dev` or `qa` in the command (`/flawless:heavy-test qa`, `/flawless:bug-report dev`).
2. The config's `audience`.
3. `dev`.

The choice sets the defaults below. The config's `options` can override any single one for the project (`options: { passLayout: 'criteria-groups' }`). The command word only picks the preset; an option the config sets explicitly stays (one exception, `fixChain` with `qa`, is below).

| Option | `dev` | `qa` |
|---|---|---|
| `voice` | `author`: speaks to "you", the author | `tester`: speaks as the tester, about "the change" |
| `verdict` | `review-gate`: Ready for review / Ready for review with notes / Fix before review. On a merged PR the `greenlight` words | `greenlight`: Greenlight / Greenlight with notes / Return to author |
| `delivery` | `files`: the report and the bugfix prompt are written to the ticket folder and handed over as files (heavy-test and lite-test; pass-report and bug-report print a block unless the command says `file`; bugfix-prompt always writes files) | `paste-blocks`: the pass and bug comments are printed as paste-ready blocks; the record is still saved |
| `bugBody` | `symptom-only`: what happens, in one or two sentences, and why it is a bug; steps, cause and fix go to the bugfix prompt | `symptom-cause`: why it is a bug and a one-line plain-words cause under each defect; the fix goes to the bugfix prompt (`symptom-cause-fix`, its old name, is read as `symptom-cause`) |
| `bugfixPrompt` | `per-run`: AI-facing bugfix prompts for every run, one per cause group, and a replay per defect | `on-request`: written when asked (`/flawless:bugfix-prompt`) |
| `fixChain` | `local`: the developer fixes in this checkout; one bugfix prompt per cause group, each a file and printed in the chat, naming its paths and the replay command, and the run and each group bugfix prompt offer the next fix session as a card in the desktop app | `handed-over`: one bugfix prompt file, every group in it, for a developer on another machine, with the written steps only: no replay command, no path on this machine, and no card from the run; the replays stay in the ticket folder for the re-test |
| `passLayout` | `verified-that`: a "Verified that:" list, grouped by product area when long | `criteria-groups`: one section per acceptance-criteria group of the ticket, a ✅ at the end of each heading that passed |
| `questions` | `premise`: questions pass the premise check and are listed for the author under "For you to confirm" | `gate`: questions pass the question gate; essential ones go where `questionRoute` says (drafts for the user to send by default); never sent by the skill |
| `questionRoute` | `drafts` (not used: `premise` questions go under "For you to confirm") | `drafts`: each essential `gate` question is a chat draft. `comment-tail`, a project's choice: it rides at the end of the bug comment, or of the pass comment when nothing is filed, or of a re-test's round comment, under **Questions:** |
| `preexisting` | `note`: a bug that is already on the base branch gets one line under "Pre-existing, not this branch", as the run saw it | `rerun`: a full run re-runs it and attributes it again before it gets that line |
| `baseBugs` | `task`: a Blocker or Serious bug on the base that a `heavy-test` or `lite-test` run saw ends as a task suggestion: a title, one or two plain sentences, and a prompt to copy into a new session, also offered as a task card when the session can show one | `ticket`: it ends as a ticket draft to paste into a new ticket: what happens, the steps, why it is a bug, enough for anyone to open the ticket, and a bugfix prompt for whoever picks it up |
| `retestRecord` | `local-report`: a re-test reads the last report in the ticket folder | `tracker-thread`: a re-test reads the QA comments posted on the ticket (by `tracker.qaUser`), with the local record as a locator |
| `retestNotes` | `chat-commits`: chat and commit messages | `tracker-thread`: the tracker thread, PR comments, commit messages, and what the user relays |
| `retestHead` | `local-head`: tests the checkout as it is | `remote-fast-forward`: fast-forwards the checkout to the branch's remote head first (the one git write a re-test may make, and only a fast-forward) |
| `pageMinors` | `hold`: with a what-matters page (`references/what-matters.md`, in the skills that read one), a Minor defect that a go-light or intended line of the page covers stays out of the bug comment and is kept in the record, where the user can put it back. `mark`, a project's choice: it is filed like any other and named as low priority in the final message. Without a page the option does nothing | `hold`, the same |
| `clipLayout` | `side`: a clip from bug-video or pass-video shows the steps in a list beside the page, the timeline under it, and the verdict beside the page (`references/clip-runner.md`, What the viewer sees, in those two skills). `full`, a project's choice: the page takes the clip's whole width, with the current step in a strip above it. The word `full` in the command, or the runner's `--layout`, picks the layout for one clip whatever this says | `side`, the same |

`retestNotes` takes one of those two values, or the sources a project names in those words.

`preexisting` only says whether a full run re-runs a bug it found on the base. `baseBugs` says what a Blocker or Serious one becomes at the end of a `heavy-test` or `lite-test` run, with either value of `preexisting` (`references/bug-ticket.md` 10, in those skills): a developer can fix it in a session of its own, so `task` hands over the task; a tester opens a ticket for it, so `ticket` hands over the ticket's text. bug-report, which runs nothing, names the command that writes a ticket for one, `/flawless:bug-ticket`, which any user can ask for, whatever `baseBugs` says.

Of the two runs, heavy-test follows `bugfixPrompt` (its `phase-4-report.md` 3), and lite-test writes its bugfix prompts on every run that files a defect, whatever this option says (`output.md` 1, in lite-test).

`fixChain: 'local'` goes with `dev` only. The loader's `check` fails on a config with `audience: 'qa'` that sets it, and a run offers a fix session card only for `dev` with `fixChain=local` (`comment-formats.md` 6.6, in the skills that write bugfix prompts), so a `qa` word in the command brings no card either. With the `qa` audience from any source, the command word included, `fixChain` is `handed-over` whatever the config's `options` say.

`data.belowUiWrites` is not part of the preset: whether checks may write to the local database is a fact about the project's stack, set in the config.

## Words for each audience

Both audiences get plain, short sentences a non-native reader follows in one pass, no em dashes, no code words in anything a person reads (file paths and code belong only in the bugfix prompt), and, in the skills that write a comment or a bugfix prompt, the check in `scripts/writing-check.py` before anything is handed over.
