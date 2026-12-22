---
name: onboarding
description: >-
  Learn one project in depth, so later QA runs know what matters
  there. A long read of the repo, its history, its tracker and your
  earlier QA records, joined with what its product people told you,
  becomes a short what-matters page and one note per part of the app in
  ~/qa/<project>/, as a draft you approve. heavy-test, lite-test and
  test then read them to pick where to go deep, how to rank
  a defect, and whether a behavior is a bug or intended. Optional: a
  project without it runs as before. `interview` saves the question
  list to send to a product manager or an owner; `rewrite` writes the
  page again from the saved papers; `note <words>` adds one ruling of
  yours; `gain` adds up what the page changed. The long read sends 15 to
  20 subagents and takes hours and much of a plan's usage: it says its
  size first and starts only when the user asks for an onboarding in
  their own words. Needs the config /flawless:setup writes. Never opens
  the app, a browser or the database, never edits the repo, never posts.
argument-hint: "[interview | again | rewrite | note <words> | approve | gain] [<answers file>] [free text]"
---

# onboarding: what matters at one project

This skill runs only in Claude Code on the user's machine, inside the project's checkout. Anywhere else, such as claude.ai chat, Cowork, or a folder where `git rev-parse --show-toplevel` fails, say that in one line and stop.

A tester new to a company tests everything the same way. One who knows it tests the invoice total harder than the admin page's layout, files the first as a Blocker, and does not report what the team decided years ago. This skill writes that knowledge down for the QA runs: one short page, `what-matters.md`, and one note per part of the app, in the project's folder under `~/qa/`. `references/what-matters.md` is the contract: what the page and the notes hold, where each line may come from, and how a run uses them. Read it in full before your first command; everything this skill writes follows it.

Every message this skill sends, and every file it writes, uses plain, short sentences and no dashes in prose: no em dash, en dash or double hyphen.

## What this skill never does

Before your first command, read `${CLAUDE_SKILL_DIR}/references/rules.md` and `${CLAUDE_SKILL_DIR}/references/commands.md`: both hold here, for you and for every reader you send. On top of them:

- **It never opens the app, and never runs the project's code.** No browser, no request to the app, no health or sign-in check, no query to its database, no test or script of the repo, and no piece copied out of it. The stack need not be up.
- **It reads the repo at one commit, through git.** Never the working tree, so the user can keep working and switch branches while it reads. Its only git command that is not a read is a fetch through `base-ref.sh`.
- **It writes only under the project home**: the papers in `onboarding/`, and `what-matters.md` and `areas/`, which only the script's `approve` and the `note` mode touch. Never `notes.md`, the config, the ledger, the by-design list, or a ticket folder.
- **Only a person's word can make a run look less.** A line under Go light here, How to rank here or Intended, not a bug, and a `Depth: light`, comes from an interview answer, a ruling of the user, or an accepted by-design entry, never from what a reader worked out (`references/what-matters.md`, section 4).
- **Only a person's word can ground a bug.** A line under Must hold is a rule a product person stated as a rule, with their role and the date. A run can file a bug on it, so it never comes from what a reader worked out, and never from a guess at what the person meant (`references/what-matters.md`, sections 4 and 6.9).
- **It proposes, the user approves.** The read and the rewrite end in a draft. Runs read nothing until the user says yes.
- **No people.** No person's name, contact, or customer's name in anything it writes; a role names who said a thing.
- **It never reads or prints a secret.** Of a file whose name starts with `.env`, key names at most.
- **No model of its own.** No dispatch sets a `model`: every reader runs on the session's model.

## Names used below

- `<skill>`: this skill's folder, `${CLAUDE_SKILL_DIR}`, written out as an absolute path in every dispatch.
- `<cfg>`: `node "<skill>/scripts/qa-config.mjs"`, run from inside the checkout. `<wm>`: `node "<skill>/scripts/what-matters.mjs"`, run from the repo root.
- `<home>`, `<notes>`, `<repo root>`: the `home`, `notes` and `repoRoot` that `<cfg> where` prints. `<papers>`: `<home>/onboarding`.
- `<base ref>` and `<sha>`: the branch the read is of and its commit (step 0 item 3).

## Modes

The first word of the argument picks the mode:

| Typed | What it does |
|---|---|
| nothing, or only answers or free text | The long read, when the project has no readers' notes yet. With notes already there, say in two lines when the last read was (its date, its sha, how many commits ago) and what the two ways on cost: `rewrite` (minutes) or `again` (the long read once more). Answers given with the command are saved and folded in by a `rewrite`. |
| `again` | The long read, once more. |
| `interview` | Saves and prints the question list for this project (The interview, below). No reader is sent. |
| `rewrite` | Writes the draft again from the saved papers (Rewrite, below). No reader is sent. |
| `note <words>` | One ruling of the user, onto the page now (Note, below). |
| `approve` | Makes the waiting draft the page (step 5). |
| `gain` | Adds up what the page changed (Gain, below). |

After the word, or with none: a path to a file that exists, or a pasted text of answers, is **interview answers** (step 0 item 6). Any other text is the user's words. A request in it ("read the release branch", "skip the old admin") steers the read and goes to every reader as its `USER:` line. A statement in it of what matters or does not ("exports are the heart of this product") is also a ruling, saved as Note says.

## Step 0: checks

1. **The config.** `<cfg> where && <cfg> check`, from inside the checkout. `where` exits 3: say that this skill needs the config `/flawless:setup` writes, and stop. Exit 1 or 4, or `check` exits 1: print its lines, point at `/flawless:setup`, and stop. Never run `approve` on a repo config yourself. Keep the JSON of `where`.
2. **The contract and the notes.** Read `<skill>/references/what-matters.md` in full, and `<notes>` in full when it exists: its Words, Stakes, Screens and External services are the first things the read knows.
3. **The commit.** `<remote>` is `<cfg> get git.remote` and `<base>` is `<cfg> get git.base`. `sh "<skill>/scripts/base-ref.sh" --fetch <remote>` (skipped when `git remote get-url <remote>` fails), then `sh "<skill>/scripts/base-ref.sh" <remote> <base>` prints `<base ref>`; exit 2 stops with its line, and exit 3 or 4 goes on, its line passed on. When the user's words name another branch to read and `git rev-parse -q --verify '<remote>/<that branch>^{commit}'` finds it, that is `<base ref>`. `<sha>` is `git rev-parse --short '<base ref>'`. The read is of that commit, whatever is checked out.
4. **The tracker.** For `<cfg> get tracker.kind`: `gh auth status` or `glab auth status` for `github` and `gitlab`; for `jira` and `linear`, `ToolSearch` for its read tools as `<skill>/references/reader-brief.md` (Reading the tracker) names them. Connected, not connected, or none.
5. **The papers.** `mkdir -p "<papers>/readers" "<papers>/draft"`. Then look at what is there: an approved page (`<wm> match --home "<home>"` prints its `PAGE:` line), a draft that waits, readers' notes and the last line of `<papers>/runs.tsv`, answers files, `rulings.md`.
6. **Answers that came with the command** are saved as they were given, never edited and never over an earlier file: a file is copied to `<papers>/answers-<YYYY-MM-DD>.md` (with `-2`, `-3` when that name is taken), and pasted text is written there under the first line `Answers pasted on <date>.` A name in them stays in that file and goes no further.

## Step 1: say what it will take, and wait for the yes

Size the repo: `<wm> size --ref <sha>`, saved to `<papers>/size.txt`.

**The readers of round 1**, one lens each (`reader-brief.md` describes them): `map`, `money`, `permissions`, `data`, `history`, `tests`, `tracker`, `records`. Leave out `tracker` when it is not connected, `records` when `<home>/ledger.tsv` has no line under its header and `<home>/tickets/` is empty, and `tests` when the size line counts no test file. Round 2 sends one reader per part of the app: before the map is read, guess their number from the size's folders, as a range.

Then one message:

```markdown
**Onboarding for <project>.** I will read `<base ref>` at `<sha>`: <n> source files, <n> commits in the last year<; you can keep working in the checkout while I read>.

**Round 1:** <n> readers across the project: <the lenses, in a few words each>. <Left out: the tracker (not connected) / your QA records (none yet).>
**Round 2:** one reader per part of the app, about <a> to <b>.
**What it will take:** <from the last line of runs.tsv: "the last read here sent <n> readers and took <m> minutes and <t> tokens" / on a first read: "hours, and a large share of a plan's usage: more than a lite-test run. This project has not been measured, so I send one reader first and tell you the real size before the rest go.">
**What you told me:** <the answers files, with their roles and dates / "No interview answers yet. Without them the page can say where to go deep, but nothing about what does not matter here or what is intended: those need a person's word. `/flawless:onboarding interview` gives you the questions, and a rewrite folds the answers in later.">

Reply **yes** to start.
```

End the turn. Anything but a yes is answered, and nothing starts.

## Step 2: round 1

When `<papers>/readers/` holds files from an earlier read, move the folder to `<papers>/readers-<YYYYMMDD-HHMMSS>/` and make it again: no reader writes a path an earlier one wrote.

**The first reader is measured.** Send `map` alone (Readers, below). When it returns, take its minutes and its tokens from what the Agent tool reports for it (the minutes from the clock when it reports no tokens), and multiply by the readers still to go. On a first read of this project, say so and wait:

```markdown
The first reader took <m> minutes and <t> tokens. With <k> more readers, the whole read should take about <range>, most of them at the same time. Reply **yes** to send the rest.
```

On a later read, when `runs.tsv` already gave the size, go on without asking unless this reader took more than twice what that line implies.

**Then the rest of round 1**, in one message, in the background. End the turn with one line saying how many readers are out; the harness wakes you as each returns. Between this point and the draft message, end a turn only to wait for readers that are out: a round's returns are a step, never the end.

## Readers

- **Dispatch.** The Agent tool, general-purpose type, no worktree, no `model`, in the background, description `onboarding <project> <label>`. The prompt opens "Read `<skill>/references/reader-brief.md` in full first and follow it.", then these lines, and nothing of your own about the project:

  ```text
  LENS: <the lens>                                    (round 1)
  AREA: <Name>; FOLDERS: <its folders>; WORDS: <its words>     (round 2, in place of LENS)
  SKILL: <skill>; COMMANDS: <skill>/references/commands.md; WHAT MATTERS: <skill>/references/what-matters.md
  REPO: <repo root>; SHA: <sha> (<base ref>)
  HOME: <home>; NOTES: <notes, or none>
  TRACKER: <kind>, connected or not connected, or none; TICKET IDS LOOK LIKE: <tracker.ticketPattern>
  SIZE: <papers>/size.txt
  ROUND 1: <the round 1 agents files, by absolute path>           (round 2 only)
  USER: <the user's words that steer the read, word for word, or none>
  AGENTS FILE: <papers>/readers/<label>.md
  ```
- **Labels.** `r-<lens>` in round 1, `a-<the area's file name without .md>` in round 2; a second try adds `-2`.
- **At most 19 out at once.**
- **Reading a return.** A reply that is a `FILE:` line alone is a return on disk: read it with `bash "<skill>/scripts/returns.sh" <agents file> ...`, one call for the returns that came in together, and treat the printed block as the return. Open a reader's evidence above its `RETURN` line only to check a line you are about to write.
- **Retry.** A reply that is empty or only a refusal notice is checked on disk first: a complete block there is the return. With none, an empty or incomplete try goes out once more under the `-2` label; a refused prompt is never sent again in any words. A lens or an area left without a return is named in the draft message as not read, and the read goes on without it.

## Step 3: the parts of the app, and round 2

Settle the areas from the map reader's `AREA PROPOSED` lines, the other readers' `PART:` fields, the answers, the rulings, and `<notes>` (Words, Stakes, Screens). For each: a name a product person would use, its folders, its words.

- An area exists only when a tester would act differently there than in the rest of the app. A part with nothing of its own gets no note, and its files simply sit in no area.
- Check each folder at the commit: `git cat-file -e '<sha>:<path>'`. Folders follow `references/what-matters.md` section 3: plain paths, no test folder, and the longer path wins when one folder sits inside another area's.
- There is no number to reach. A product with four parts has four.

Send one reader per area, all in one message, in the background, and wait as in step 2.

## Step 4: write the draft

Read every return with `returns.sh`, and the papers that are a person's word: every `<papers>/answers-*.md`, `<papers>/rulings.md`, and the entries of `<home>/by-design.md` that do not read `Decided by: not yet accepted`.

Write `<papers>/draft/what-matters.md` and `<papers>/draft/areas/<file>.md`, in the format of `references/what-matters.md` sections 2 to 4, with `Draft, not approved.` on the page's status line:

- **Every line passes the one rule** (section 5): before you write it, name what a tester would do differently because of it. If you cannot, leave it out. Two lines that would lead to the same act are one line. What an area note says is not said again on the page: the page keeps what holds across the product, and what a run must know before it knows which parts a change touches. A reader's fact about how to drive the app in a test is not a line (section 5): it stays in the reader's notes.
- **Sources.** Each line carries the source its reader gave, or the answer, ruling or by-design entry it comes from, with the role and the date. An answers file's roles come from the file; when it names none, the role is `product person`.
- **The three sections that can make a run look less** take lines only from a person's word. A reader's hint that something is odd on purpose, old, or little used is not a line: it is a question for the interview.
- **Must hold** takes only what a person stated as a rule: the product must always or never do something, a limit, a promise. Each is one sentence a tester can check on a screen, in the person's words as far as plain words allow, with the role and the date of the answer or the ruling. A wish, a description of the product and a reader's fact are not rules, and a reader's hint that the code holds a rule of the business is a question for the interview. When you are unsure whether the person meant a rule, leave the line out and ask.
- **Depth.** `deep` when a person said so, when a miss there means money, lost data, a crossed permission or something sent that cannot be taken back, or when fixes keep piling up there; its source says which. `light` only on a person's word. Otherwise `normal`. Each area's reader saw one part and made the case for it, so weigh their reasons against each other: `deep` is for the parts where a miss costs more than in the rest of this product, and a page whose parts are all deep tells a run nothing. A part left `normal` loses no case: its What matters lines add cases at any depth.
- **Words.** The product's own words, from `<notes>` and the answers. No code word in a line's sentence; paths belong in its source.

Then the question list for this project, `<papers>/interview.md`, as The interview says.

Check the draft, and fix what the checks name, at most three rounds:

```bash
<wm> lint --home "<home>" --draft --ref <sha>
python3 "<skill>/scripts/writing-check.py" "<papers>/draft/what-matters.md"
```

A problem left after three rounds is named in the draft message, and `approve` will refuse the draft until it is fixed.

Append this read's line to `<papers>/runs.tsv` (the header first, when the file is new), tab-separated: `date`, `sha`, `readers` (sent, second tries included), `minutes` (from the yes to now), `tokens` (the sum the Agent tool reported, or `-`), `areas`.

## Step 5: the draft message, and the approval

One message:

```markdown
**Draft for <project>**, from `<base ref>` at `<sha>`: <n> readers, <m> minutes<, <t> tokens>.

<the draft page, in full>

**Parts of the app:** <one line each: the name, its depth, its folders, and its first What matters line>
**Rules a run can file a bug on:** <each Must hold line, then the person's own words it rests on, quoted from the answers file or `rulings.md`; "none yet" with none. Then: "Check each against what was said. A run holds every branch to these for six months, then asks you to confirm them.">
**Not read:** <a lens or an area left without a return, with why; the line left out when there is none>
**Questions for a product person:** <n>, in `<papers>/interview.md`. <The two or three whose answer would change the most.>

Say `show <part>` to read a note here, tell me what to change, or reply **approve** to make this the page your runs read.
```

End the turn.

- **A change the user asks for** is made in the draft, checked again, and shown as the changed lines. When the change is a line under Go light here, How to rank here or Intended, not a bug, or a `Depth: light`, it is their ruling: save their words to `rulings.md` as Note says, and give the line the source `ruling: <date>`.
- **On approve**, here or as `/flawless:onboarding approve` in a later session: `<wm> approve --home "<home>" --ref <sha>`. It checks the draft, keeps the page and notes it replaces in `<papers>/replaced/`, and puts the draft in place as one set. On `APPROVED`, say in one line that runs of this project read the page from now on, and where it is, and name each `LEFT:` line (a draft file it could not remove). On `NOT APPROVED` with `PROBLEM` lines, show them and fix the draft first. On `NOT APPROVED` after a file error, the page and notes are as they were and the draft is untouched: show the line; fixing the cause (a folder's permissions) is the user's step, then approve again. A `WARN:` line of `match` saying an approval did not finish means the approval of the draft the user approved stopped: approve it again. A later session finds `<sha>` in the draft's status line.

## The interview

`/flawless:onboarding interview` writes `<papers>/interview.md` and prints it, ready to send or to read from in a talk:

1. The basic list: the user's own, when the folder above `<home>` holds an `interview.md`, else `<skill>/references/interview.md`. Copied as it is.
2. `## About this project`: the readers' `QUESTION` lines of the last read, when there was one. Merge the ones that ask the same thing, drop any that an answers file or a ruling already answers, and put first the ones whose answer would move a part to light, mark a behavior intended, or change a rank. Each is one question a product person can answer in a sentence or two, in the product's words, with no path and no code word. About 15 at most; the rest stay in the readers' notes.

The user holds the talk and brings the answers back, as a file or pasted, with any command of this skill. The skill never sends the list to anyone.

## Rewrite

`/flawless:onboarding rewrite` writes the draft again from scratch, by step 4, from what is saved: the readers' returns in `<papers>/readers/`, every answers file, `rulings.md`, the accepted entries of `by-design.md`, and what the runs since the last approval left in `<home>` (the ledger's outcomes, each record's `## What-matters page` block, the defects a re-test labelled as missed by an earlier pass, and the proposals a user did not paste). It does not start from the current page: a line earns its place again or is gone, which is how the page stays short.

`<sha>` is the one the readers read (the last line of `runs.tsv`). First check the areas against today's code: `<wm> lint --home "<home>" --ref '<base ref>'` names each folder that is gone; fix those `Folders:` lines from `git log --diff-filter=R --name-status` or leave the folder out, and say which.

With no readers' notes, there is nothing to rewrite from: say so, and that `/flawless:onboarding` does the read.

The draft message is step 5's, with one more part in place of the readers' line: **Changed since the current page:** the lines that are gone, the lines that are new, and the parts whose depth moved, each in a few words. Then the approval, as in step 5.

## Note

`/flawless:onboarding note <words>` puts one ruling of the user onto the approved page now. Typing it is the approval.

1. Append to `<papers>/rulings.md` (first line `# Rulings, word for word`, when the file is new): `- <YYYY-MM-DD>: "<the words, exactly as typed>"`.
2. Decide where it goes: the page or one area's note, and which section. A ruling that something is meant goes under Intended, not a bug; that a kind of problem or a part is not acted on, under Go light here (or that area's `Depth: light`); that the product must always or never do something, under Must hold, in the user's words; that a part needs the hardest look, under Go deep here or the area's What matters; what a severity means here, under How to rank here. A ruling that corrects a line replaces that line. A ruling that says a Must hold line still holds adds `ruling: <date>` to that line's source, which makes the rule fresh again. When the words fit two places that would lead a tester to act differently, ask which, once.
3. Copy each file you are about to change to `<papers>/replaced/<YYYYMMDD-HHMMSS>/`, at the same relative path. Write the line as a tester would read it, with the source `(ruling: <date>)`. Keep the Areas line of the page in step with a note's `Depth:`.
4. `<wm> lint --home "<home>"` must print `LINT: ok`; fix what it names.
5. One message: the line as written, the file and the section, and the line it replaced when there was one.

With no approved page, the ruling is saved to `rulings.md` all the same, and the message says the next read or rewrite will use it.

## Gain

`/flawless:onboarding gain` runs `<wm> gain --home "<home>"` and says what it shows, in a few plain lines, all of them about the page as it was last approved: how many runs read it; how many cases the page added and what those found; how many ranks leaned on it; how many Minor defects it held back and how many of those the user put back; how many defects rested on a rule; and, in re-tests since then, how many defects an earlier pass had missed. An `EARLIER PAGES:` line, when there is one, adds up the runs that read a page approved before this one: say it in one sentence of its own, never added to the rest. Then the table as printed. It judges nothing: the numbers are the user's to read. Then run `<wm> match --home "<home>"` and name each `RULE` line marked `due`, with its date: a due rule grounds nothing until the user confirms it with a note or new answers.

## After a compaction

Read this file again from `## Step 2`, then `references/what-matters.md`, then look at `<papers>`: the readers' files and their `.done` markers say which round is out, and `returns.sh` reads what came back.
