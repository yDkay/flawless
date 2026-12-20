<!-- Generated from shared/references/what-matters.md by tools/sync.mjs. Edit the source, not this copy. -->
# The what-matters page

What a project's people care about, written down once so every run can use it: where a miss costs most, what a small problem is here, which rules the product must always keep, and which behaviors look wrong and are meant. `/flawless:onboarding` writes it from a deep read of the project and from what its product people said. heavy-test, lite-test and test read it when it exists, and bug-report reads its `Must hold` rules alone, for a defect found by hand (6.9). A project without one runs exactly as it does today: no step below applies, and no message mentions a page.

## 1. Where it lives

Under the project home, `~/qa/<project>/` (`references/config.md`, Where it lives):

```
what-matters.md          the page: every run reads it in full
areas/<slug>.md          one note per part of the app: read only when the change touches that part
onboarding/              the papers no run reads
  interview.md           the question list for this project
  answers-<date>.md      interview answers, as they were given
  readers/               each reader's notes from the deep read
  rulings.md             the user's rulings, word for word, dated
  runs.tsv               one line per deep read: its date, readers, minutes and tokens
  draft/                 a page and area notes that wait for the user's yes
  replaced/<stamp>/      the page and notes an approval replaced
  .approving/            only while an approval is under way, or stopped partway
```

A run reads only `what-matters.md` and `areas/`. Nothing in `onboarding/` is a run's to read or write.

## 2. The page

```markdown
# What matters here: <project>

Written 2026-11-12 at `1a2b3c4` (`origin/main`) by /flawless:onboarding. Interview: product manager and owner, 2026-11-10. Approved 2026-11-12.

## The product
- Shops take orders and bill their buyers here; an owner pays per active shop. (interview: owner, 2026-11-10)

## Go deep here
- Invoice totals: a wrong total is sent to a customer and cannot be taken back. (interview: owner, 2026-11-10; code: services/invoice/send.js)

## Must hold
- One shop never sees another shop's orders or invoices. (interview: owner, 2026-11-10)

## Go light here
- Layout flaws on the old report pages, which three staff use. (interview: product manager, 2026-11-10)

## How to rank here
- Blocker here: a wrong amount on anything a customer receives. (interview: owner, 2026-11-10)
- Serious here: a shop cannot publish a product. (interview: product manager, 2026-11-10)
- Minor here: a flaw a shop works around in one step. (interview: product manager, 2026-11-10)

## Intended, not a bug
- Drafts older than 90 days are hidden from the Invoices list. (interview: product manager, 2026-11-10)

## Areas
- Invoices (deep): `areas/invoices.md`. Words: invoice, billing, total, rate.
- Old reports (light): `areas/old-reports.md`. Words: reports, exports.
```

The second line is the status line. A draft reads `Draft, not approved.` where an approved page reads `Approved <date>.`, and only the script's `approve` changes one into the other. Each section is there once, under a heading that starts `## `, and one with nothing to say holds the one line `- none yet`.

## 3. An area note

An area is a part of the product, named the way its product people name it, with the code folders behind it.

```markdown
# Invoices

Folders: `src/billing/`, `services/invoice/`
Depth: deep (interview: owner, 2026-11-10)
Words: invoice, billing, total, rate

## What matters
- Totals match to the cent, on screen and on the PDF. (interview: owner, 2026-11-10)
- The PDF is drawn from the saved invoice, not from what the screen shows. (code: services/invoice/pdf.js)

## Must hold
- An invoice that was sent is never changed. (interview: owner, 2026-11-10)

## Intended, not a bug
- Drafts older than 90 days are hidden from the list. (interview: product manager, 2026-11-10)

## Go light here
- none yet

## Where it broke before
- Rounding on partly refunded orders, three fixes in a year. (history: 3 fix commits under services/invoice/rounding)
```

- **`Folders:`** Paths relative to the repo root, each in backticks and holding a `/`, with no wildcard. A path matches a file when the file's path is the path itself or starts with the path plus `/`. A file under two areas' folders belongs to the one with the longer path. No test folder.
- **`Depth:`** `deep` (a miss here costs most), `normal`, or `light` (the team does not act on small problems here). `light` needs a person's word as its source (section 4).
- **`Words:`** The product's own words for this part, so a run can tell that a ticket talks about it.
- The file's name is the area's name in lower case, with `-` for anything that is not a letter or a digit, and it sits directly in `areas/`: `lint` and `approve` refuse a note in a folder under it.

## 4. Sources

Every line that says something ends with its source in parentheses, and a line with no source is not written. Several sources are separated by `;`.

| Source | It is | Kind |
|---|---|---|
| `interview: <role>, <date>` | an answer a product person gave, and the day they gave it | a person's word |
| `ruling: <date>` | what the user ruled, in `onboarding/rulings.md` | a person's word |
| `by-design: <TICKET> defect <n>` | an entry of `by-design.md` that someone with the say accepted | a person's word |
| `code: <path>` | what the code does, at the sha the page names | read |
| `history: <what>` | a pattern in the git history | read |
| `tracker: <what>` | a pattern in the tracker's tickets | read |
| `tests: <path or what>` | what the project's own tests pin | read |
| `records: <what>` | earlier QA records of this project | read |
| `docs: <path>` | a document in the repo | read |

**Only a person's word can make a run look less.** Every line under `Go light here`, `How to rank here` and `Intended, not a bug`, and every `Depth: light`, carries at least one source that is a person's word. What a reader worked out from the code, the history, the tracker, the tests or the records can add depth and can never take any away. The date of an interview or a ruling is the day it was said: `lint` and `approve` refuse a day that does not exist or is still to come (one day ahead passes, for another time zone). A role names the person (`owner`, `product manager`, `support lead`), never a name: the page and the notes hold no person's name, no contact, and no customer's name.

**Only a person's word can ground a bug.** A line under `Must hold` is a rule a product person stated as a rule: the product must always or never do something, a limit, a promise. It carries an `interview` or a `ruling` source with its date, keeps the person's words as far as plain words allow, and is one sentence a tester can check on a screen. A wish, a description of the product, an accepted by-design entry, and anything a reader worked out are not rules. Section 6.9 says when a rule grounds a defect.

## 5. The one rule for a line

A line stays only if a tester would act differently because of it: test something they would have skipped, rank a finding another way, call a behavior intended that they would have filed, or file a break of a stated rule that they would have left as a question. A true fact that changes nothing a tester does is left out. The page is about the product, not about driving a test: how to reset data, find a record or sign in belongs in `notes.md`. There is no size limit; this rule is the limit, and a rewrite applies it to every line again.

## 6. How a run uses it

### 6.1 Find it and read it

From the repo root, once the base sha is known:

```bash
node "<skill>/scripts/what-matters.mjs" match --home "<home>" --range '<base sha>...<head>'
```

Its first line is `PAGE: none` when the project has no approved page. Then nothing in this file applies: the run does everything as it does without one, and says nothing about a page anywhere. Otherwise the first line is `PAGE: <path>`, with the date it was approved and how many commits the base has moved since it was written. Then one `AREA` line per note, with its depth, its path, whether the change touches its folders (and which files: a file the change moves from one area to another touches both, listed as `old => new`), and its words; an `OUTSIDE:` line for the changed files no area holds; one `RULE` line per `Must hold` line, marked `fresh` or `due` (6.9); and `WARN:` lines, which go into the run's record and stop nothing.

The session that picks the cases and judges the findings reads the page in full, and each area note that is `touched` or whose words the ticket, the PR or the test plan uses. No browser subagent reads either. The page and the notes are the user's own, approved by them, and are followed as this file says, like `notes.md`.

### 6.2 Where to go deep

The run first picks its cases exactly as it does without a page. Then, for each `Go deep here` and `Must hold` line of the page and each `What matters`, `Must hold` and `Where it broke before` line of a note it read, it asks one thing: can this change reach that? When the diff touches the code behind the line, or a function the diff changes is used there, the run adds a case for it, unless a case it already has covers it. Each added case names the line as its reason (`page: <the line, shortened>`), so the record can count what the page added. The page never removes a case and never narrows one: a plan case, a case the diff calls for, and a variant are run as they would be without it.

### 6.3 How to rank

The scale is the one in `comment-formats.md` 2.1 and does not change. `How to rank here` says what a core flow, money and a small flaw mean at this company. A label is given by what was seen, read against those lines. When a line decided a label or moved it, the label's reason names the line.

### 6.4 A bug or intended

An `Intended, not a bug` line, on the page or in a note the run read, that describes the same behavior on the same surface is an answer on record that the behavior is meant:

- For a finding with no other grounding (a question), it answers the question as intended, quoted with its source.
- For a finding that the ticket, the PR, a commit or document of the branch, code intent or a standard grounds, the line and the grounding disagree. A Minor follows 6.5. A Blocker or a Serious defect is filed as it would be without a page, and the final message says in one line that the page's line disagrees with it (6.8, reason 1).

### 6.5 A Minor the page covers

A defect is covered when it is Minor on the scale alone, before any line of the page is applied, and it matches a `Go light here` or `Intended, not a bug` line of the page or of a note the run read. What happens to it follows the `pageMinors` option (`references/audience.md`):

- **`hold`** (the default): it stays out of the bug comment and out of the verdict's count. The record keeps it in full under `Held back by the page`, written as its bug comment entry would be, with the line that held it. The final message says how many were held back and that `put back <n>` files one. Its ledger line has the outcome `held back`.
- **`mark`**: it is filed like any other, and the final message names it under `Low priority here, by the page`.

On `put back <n>`, the session writes the bug comment again with that entry in it, under the next free number, runs the comment's checks again, hands it over, adds `Put back: <n>` under the record's page block, and appends the defect's `filed` line to the ledger. A verdict that only Minors would change is written again too.

### 6.6 What the page never does

- It never changes what makes a defect a defect: the reproductions and the blame are the skill's own, and no page line is a record that grounds one, except a rule that stands (6.9).
- It never holds back or lowers a Blocker or a Serious defect, and a defect whose label a page line lowered to Minor is never held back.
- It never removes a case, skips a step, or stops a run.
- It never stands in for the ticket: where the ticket or the PR says how this change must behave, they win, and the run says the page disagrees (6.8).

### 6.7 What the record says

A run that read a page writes this block into its record, after the sections it has today, and nothing of it into a comment or a bugfix prompt:

```markdown
## What-matters page
**Page:** `<path>`, approved <date>; notes read: <the areas' names, or none>.
**Page tally:** cases added <n>; found by them <b> Blocker, <s> Serious, <m> Minor; ranks using the page <n>; intended calls <n>; held back <n>; marked low <n>; put back <n>; proposed <n>; grounded by a rule <n>
**Cases the page added:** <one line each: the case, the page line, and its result; or none>
**Ranks that used the page:** <one line each: the defect, the label, the line; or none>
**Intended by the page:** <one line each: the finding, the line; or none>
**Rules:** <one line for each rule the change can reach: the rule, then `stands`, `set aside` with the record's words, `due` with its date, or `broken on the base` with how; or none>

### Held back by the page
<each held-back Minor in full, as its bug comment entry would read, then `Line: "<the page line>" (<its source>)`; or none>
```

The `**Page:**` and `**Page tally:**` lines keep exactly that wording, since `/flawless:onboarding gain` reads them: the date on the first says which page the run read. The script's `WARN:` lines go under the block.

### 6.8 Proposing a line

A run says nothing about changing the page unless one of three reasons holds:

1. **The page is wrong or out of date.** What the run saw disagrees with a line: the ticket changes a behavior the page calls intended, an area's folder is gone, a line names a rule the code no longer has, the ticket sets a `Must hold` rule aside, the base does not keep one, or one this change reached is due.
2. **A Blocker or a Serious defect sat where the page says nothing or says go light.** Its files are in no area, in a `light` area, or the page has no line for that flow.
3. **The user ruled in this session.** After the final message they said a behavior is intended, changed a label, or put a defect back or took one out.

Then the final message ends with at most three proposals under `For the what-matters page (paste one to add it):`, each a ready command in a code block, `/flawless:onboarding note <the line in plain words, and what it rests on>`. For reason 3, the answer to the ruling carries the one command. A run never writes the page itself, and nothing reaches the page unless the user pastes the command.

### 6.9 A rule that must hold

A `Must hold` line is a record that can ground a defect, like the ticket or a published standard: a person who decides for the product said the product must do this. In the order of what grounds a defect it sits after code intent and before a standard, and the ledger's word for it is `rule`. It grounds a defect only while all three of these hold, each checked at a set moment:

1. **It is fresh.** `match` marks each rule `fresh` or `due`: a rule is fresh for six months after the newest date a person said it, and one with no date a person can have said it on is due. A due rule grounds nothing until someone says it again: `/flawless:onboarding note` with the rule confirmed, or new interview answers.
2. **This change does not say otherwise.** At the start, once the ticket, the PR and the test plan are read and before any case is picked, the run reads each fresh rule the change can reach against them, and against the commit messages and the documents of the branch. This is the rules check. A rule that one of them speaks against is **set aside** for this run, with the record's words quoted: the change is tested by what its own records say, and the page is out of date (6.8). Every other fresh rule **stands**.
3. **The product kept it before this change.** Before a finding is filed on a rule alone, the session that settles the blame reads the base for the rule: the nearest way the base already offers to do the same thing, such as the same action on a screen the base has. When the base lets the rule be broken there too, the rule does not describe the product as it is, and it grounds nothing for this finding: either the rule is out of date or the product has an old problem, and which one is the user's to rule on (6.8). With no such way on the base, the rule stands on the first two.

A finding that a standing rule grounds is a defect like any other: reproduced, blamed on the branch and ranked as always, with the rule as its basis. Its Why line says who stated the rule and when, in the rule's words (`comment-formats.md` 4.5). The final message lists it under `Resting on a product rule alone`, so the user can look twice before posting it. A finding whose only basis is a rule that is due, set aside or broken on the base is a question, as it would be without a page, and its line names the rule and which of the three it failed.

The ticket wins over a rule for the change it describes: a rule never turns what the ticket asked for into a defect. And a rule adds grounds only. It never lowers a label, never holds a finding back, and never answers a question as intended.

### 6.10 In a re-test

A re-test checks the fixes for the defects an earlier run filed, and what it tests is the commits since that run. It finds the page as 6.1 says, with the whole branch at the head under re-test as the range, and uses it for the five things below and nothing else. It adds no case for a `Go deep here` line and moves no run size (section 7): the cases the page added in the first run are among its passed cases, and a fix that touches one gets it run again.

1. **A Minor the page held back is not re-tested.** It was never filed, so the developer never saw it. It is part of a round only once the user put it back, which files it under a number.
2. **A filed defect that rests on a rule is read against the rule as it stands now.** Such a defect has the rung `rule` on its ledger line, and its Why line names who stated the rule. The round finds that rule among the `RULE` lines `match` prints now. Still there and `fresh`: it stands, and the defect gets its verdict as always. `due`, or no longer on the page (taken off, or said again in words that no longer cover the behavior): it grounds nothing now. A defect that still happens then gets no verdict in this round, by the mark the skill gives a defect it could not judge, with the rule and what became of it as the reason. It stays open, it never moves the round's verdict, it is no question for the developer, and the final message names it under `A rule did not hold up` with the two ways to settle it: say the rule again (`/flawless:onboarding note`), or drop the defect. A defect that no longer happens is judged as always, since a fixed defect needs no grounds. This one check also runs when `match` now prints `PAGE: none`: the page that held the rule is gone, and the rule with it. The base is not read again for a filed defect.
3. **A reason for declining is read against the rule.** When a note declines a defect that rests on a rule, the re-check of that reason reads it against the rule as it would against the ticket, and says whether the reason holds or contradicts it, the rule quoted with who stated it and when. The ruling stays the user's, as for any declined defect.
4. **A new finding follows 6.3, 6.4, 6.6 and 6.9, as in a first run.** A new defect's label is read against `How to rank here`. A finding with no other grounding that an `Intended, not a bug` line covers is answered as intended. A rule that stands can ground a new defect, by the three checks of 6.9: `fresh` in what `match` prints now; not spoken against by the ticket, the PR, the plan, a commit message, a document of the branch, or a note the round read; and kept on the base, which is read before a finding is filed on the rule alone. So that a fix which breaks a rule is seen, the reader that lists what the commits change beyond the fixes gets the rules that stand, and a rule can be the source of what one of its checks expects.
5. **A round holds nothing back.** A new Minor that a `Go light here` or `Intended, not a bug` line covers is filed like any other and named under `Low priority here, by the page`, whatever `pageMinors` says: a round keeps no held-back list.

A round that read a page writes the block of 6.7 into its record with its own counts; `cases added`, `found by them`, `held back` and `put back` are 0 in a round. Its final message carries the lines `Low priority here, by the page`, `Page disagrees`, `Resting on a product rule alone` and `A rule did not hold up`, each only when it has something to say. And 6.8 holds for a round as for a first run.

## 7. The ladder

The first-pass runs form a ladder, smallest first. the `test` skill's own list (its section The paths) is the one place the ladder is written, so a run added between two others changes that list and nothing here. The page never names a run: it only marks areas `deep`, `normal` or `light`.

`match` ends with a `LADDER:` line when the script that sizes a change sits beside it. Only `test` and `lite-test` use it: a heavy run and a re-test ignore it.

A file the change moves counts in the area it leaves and in the one it lands in, whatever git's rename setting is.

- `LADDER: up (<areas>)`: the change touches a `deep` area. It moves the pick to the top of the ladder only when an area is **hit**: a hunk under its folders changes what runs, by the same test as a Stakes folder, in a file that can cause what the note's `What matters` lines guard.
- `LADDER: down (<areas>)`: every counted source file of the change, test files aside, sits in a `light` area. It moves the pick one step down only when the pick was above the bottom for its size alone: no Stakes folder is hit, and no changed function is widely used.
- `LADDER: none`: the page moves nothing.

Whoever applies the ladder says so where the user reads the pick: which way the page moved it, the area, and its `Depth:` line with its source. The pick without the page is always shown as the other choice.
