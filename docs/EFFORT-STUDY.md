# Effort study: `lite-test` at medium, high and xhigh (November 2026)

Which effort should `lite-test` run at? This file keeps every number we measured to answer that, so anyone can check the reasoning or repeat it. All runs used Opus 5.5 and one fixed commit of Flawless.

## The short answer

- **High is good enough for `lite-test`.** Over 8 runs it found every planted bug in every run, the hardest one included, and reported no false bugs. xhigh did the same over 12 runs. High cost about 31% less ($16.07 against $23.40 a run at API prices) and took about 25% less time (30 minutes against 40).
- **Medium came close but was not proven good enough.** It found 81 of 84 planted bugs and reported no false bugs. Each miss was a case it never tried, and it listed that case as not tried; it never passed a case it should have failed. It cost $13.37 a run and took 26 minutes.
- **`heavy-test` was not part of this study.** See [What we did not measure](#what-we-did-not-measure).

Since 2026-12-03 high is the default for both skills.

## How the runs were set up

- **The app:** a small expense-tracking web app built for these tests, in a private repository. Its `main` branch has one known bug of its own. Each feature branch adds a change with bugs planted in it. An answer key for each branch lists the planted bugs, traps that look wrong but are intended, and the rules for judging a report. The keys live outside this repository, so no run can read them.
- **The proof:** each planted bug has a scripted check that fails only while that bug is there, and a fix patch. A branch is used only when every check behaves that way and the app's own tests pass with and without each fix.
- **Each run:** `lite-test` started headless (`claude -p`) with the plugin pinned at that commit. It ran from a fresh Flawless home with no user settings and memory turned off. The answer keys and plans were denied to it, and after each run a check confirmed it never read them. Each run's transcript was moved out right after it ended, so no later run could read an earlier one.
- **Void runs:** a run that stops on a usage limit or a budget, instead of ending with a report, does not count and is run again. Round 2 had none.
- **Judging:** each report was copied under a random code and judged against the key without knowing its effort. The codes were mapped back only after every report was judged. A planted bug raised as a question counts as found. A filed defect that is not a real bug counts as a false bug.
- **The rule first:** the decision rule, the judging rules and what each result would mean were written down before the first counted run.

## Round 1 (2026-11-20): two small branches

13 scored runs: 8 on API credits and 5 on a Max subscription. One more was void, cut off by the weekly limit.

| | xhigh | high | medium |
|---|---|---|---|
| Planted bugs found, caps branch (v1 and v2) | 8 of 8 (2 runs) | 4 of 4 (1 run) | 8 of 8 (2 runs) |
| False bugs on a branch with nothing planted (3 runs each) | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 |
| Real Minor bugs past the ticket that nobody planted, per run | 2, 1, 2 | 1, 0, 1 (once as a question) | 0, 0, 0 |
| Cost per run on the clean branch | $14.32 | $7.81 | $6.50 |
| Minutes per run on the clean branch | 25 to 28 | 10 to 16 | 9 to 12 |

What it showed:
- Every planted bug whose cause sat in the diff was found at every effort. Lite reads the diff closely even at medium.
- xhigh went further past the ticket and found real Minor bugs around the change that nobody planted. Medium never did.

Why it was not enough: the two hardest planted bugs were each tried only once per effort, and none of the planted bugs had its cause outside the diff. So round 2 built a harder branch and ran it many times.

## Round 2 (2026-11-21 to 22): one harder branch, 36 runs

### The branch

Admins manage the expense categories that `main` hard-codes. 11 files and 349 changed lines, with 7 acceptance criteria, well inside what `lite-test` takes on. Seven planted bugs at three depths:

| Bug | Depth | Kind | Severity |
|---|---|---|---|
| K1 | named by a criterion | a name check that skips a rule the criteria state | Minor |
| K2 | named by a criterion | one action missing the role check its sibling actions have | Serious |
| K3 | the criterion's other path, in the diff | an input rule applied on one path and skipped on another | Minor |
| K4 | the criterion's other path, in the diff | a state check skipped on a second way in | Minor |
| K5 | outside the diff: an unchanged file | an unchanged page that still reads the old fixed list | Serious |
| K6 | outside the changed lines: an unchanged function in a changed file | an unchanged form that still reads the old fixed list | Serious |
| K7 | outside the changed lines: an unchanged function in a changed file | a helper that drops a parameter every caller now passes | Minor |

The details (where each bug is, what a user sees, how to reproduce it) stay in the private key, so the branch can still be used for later tests.

### The pilots (not counted)

Two pilots before any counted run, each one run at xhigh and one at medium. Every pilot run found all 7. That showed K3, K4, K6 and K7 were easier than designed: every run reached them through a case that a criterion or a docs line asks for directly. K7 was made harder by removing the docs line that described it, and the second pilot still found it at both efforts. So, before the counted runs:

- **The pool**, the bugs that tell efforts apart, became K5 alone.
- **The floors** became K1, K2, K3, K4, K6 and K7. Every effort should find them. A miss there is news on its own.

### The decision rule

A lower effort is compared with xhigh on runs of the same branch.

**Good enough** when all of these hold:
- the gap in the pool's find rate (xhigh minus the lower effort) is at most 10 points, and the top of its 90% interval is at most 25 (2,000 resamples of the runs);
- the lower effort finds K5 in no more than 2 fewer runs of 8 than xhigh;
- it finds the floors in at least 94% of tries;
- it files no more than 0.5 more false bugs per run than xhigh.

**Worse** when any of these holds:
- the gap is at least 20 points and the bottom of its interval is above 0;
- it finds K5 in 4 or more fewer runs of 8;
- it finds the floors in 81% of tries or fewer;
- it files at least 1 more false bug per run.

**Otherwise: cannot tell.** Then 4 more runs per effort, once. If it still cannot tell, xhigh stays the default.

### Results

xhigh and medium took turns, 8 runs each, then 4 more each. The 8 high runs came afterwards.

| | xhigh | high | medium |
|---|---|---|---|
| Counted runs | 12 | 8 | 12 |
| Planted bugs found | 84 of 84 | 56 of 56 | 81 of 84 |
| K5, the hardest (filed or asked) | 12 of 12 | 8 of 8 | 10 of 12 |
| Floors found | 72 of 72 | 48 of 48 | 71 of 72 (K3 missed once) |
| False bugs | 0 | 0 | 0 |
| Real bugs nobody planted | 0 | 0 | 0 |
| Test cases per run, on average | 11.8 | 11.3 | 10.2 |
| Minutes per run, on average | 40 | 30 | 26 |
| Cost per run at API prices | $23.40 | $16.07 | $13.37 |
| **Verdict against xhigh** | | **good enough** | **cannot tell** |

- **Medium after 16 runs:** cannot tell. One K5 miss made a 12.5-point gap (interval 0 to 37.5).
- **Medium after 24 runs:** still cannot tell, so by the rule xhigh stayed the default. Gap 16.7 points, interval 0 to 33.3.
- **High after 8 runs:** good enough. Gap 0, interval 0 to 0, K5 in 8 of 8, floors 100%, no false bugs.

**Medium's three misses, as its own reports list them:**
- K5, twice: the case that would have found it was listed once as "not tried" and once as "cut to keep the run short".
- K3, once: its case for that criterion tried other bad inputs, but never the one that shows the bug.

So medium's risk is how much it tries, not how it judges what it tries.

**Severity:** every effort filed the missing role check (K2) as Blocker where the key says Serious, in every run. Apart from that, ratings off the key were about as common at each effort: xhigh 12 of 72 other finds, high 7 of 48, medium 7 of 69.

### How sure this is

- 8 clean runs out of 8 do not prove high never misses. If high truly missed K5 one run in ten, it would still find it in all 8 runs about 4 times in 10. The rule calls that good enough, because any gap it could hide is small.
- All of this is one small app and one change, with `lite-test` only.
- The high runs did not take turns with the xhigh runs, as medium's did. The setup was the same, so this should not matter, but it is a difference.

### Cost and time

- **Round 2 in all:** 36 runs (4 pilots and 32 counted), about $645 at API prices and about 19 hours of runs. On the Max subscription that was about a third of one week's usage.
- **Round 1:** about $130 at API prices.

## What we did not measure

- **`heavy-test` at high or medium.** A heavy run takes hours. If heavy saved what lite saved at high, about a quarter of the time, a 6-hour run would take about 4½. Heavy also finds bugs past the ticket's list, where a lower effort could cost quality, so this needs its own test.
- **Why heavy was not run here:** at about $6 per test case, a heavy run of 40 to 50 cases takes several hours and costs about $250 to $300 at API prices. The same rule (8 runs per effort) would take about 90 hours and about $4,500, about two weeks of a Max plan's usage, on a heavy-sized test branch that does not exist yet. A single re-run of one earlier heavy run at high was weighed and set aside: with one run on each side, and heavy's run-to-run spread never measured, it could show only a large difference.
- **Where a heavy run's hours go:** re-running each failure and deciding whether the branch or the base caused it is often the longest step, longer than planning, the browser cases or the reports. That step may save more time than any change of effort.
- **A second app**, or a branch with known bugs on a larger app.
- **Other models.** Every run used Opus 5.5.

## Ideas for next time

- **A full `heavy-test` run at each effort** on the same test branch, with its cost and time counted.
- **A second test app**, for both skills.
- **Where heavy's hours go:** break heavy runs down by step (planning, browser cases, repeat tries, reports, waiting on a broken app) before choosing what to speed up.

## Every counted and pilot run in round 2

Times are when each run started, in UTC. "Cases" is the number of test cases the run's report lists.

| Started (UTC) | Effort | Counted | Minutes | Cost | Cases | Planted found | Missed | False bugs |
|---|---|---|---|---|---|---|---|---|
| 2026-11-21 04:39 | xhigh | pilot | 43 | $23.07 | 9 | 7 of 7 | none | 0 |
| 2026-11-21 05:22 | medium | pilot | 27 | $12.51 | 13 | 7 of 7 | none | 0 |
| 2026-11-21 06:14 | xhigh | pilot | 40 | $28.71 | 10 | 7 of 7 | none | 0 |
| 2026-11-21 06:54 | medium | pilot | 23 | $10.60 | 10 | 7 of 7 | none | 0 |
| 2026-11-21 07:30 | xhigh | yes | 37 | $23.41 | 11 | 7 of 7 | none | 0 |
| 2026-11-21 08:07 | medium | yes | 24 | $12.50 | 11 | 7 of 7 | none | 0 |
| 2026-11-21 08:31 | medium | yes | 24 | $14.63 | 11 | 7 of 7 | none | 0 |
| 2026-11-21 08:55 | xhigh | yes | 41 | $19.74 | 12 | 7 of 7 | none | 0 |
| 2026-11-21 09:36 | xhigh | yes | 42 | $24.01 | 14 | 7 of 7 | none | 0 |
| 2026-11-21 10:18 | medium | yes | 27 | $11.67 | 10 | 7 of 7 | none | 0 |
| 2026-11-21 10:45 | medium | yes | 27 | $14.28 | 8 | 6 of 7 | K5 | 0 |
| 2026-11-21 11:12 | xhigh | yes | 39 | $21.88 | 12 | 7 of 7 | none | 0 |
| 2026-11-21 11:52 | xhigh | yes | 38 | $26.48 | 12 | 7 of 7 | none | 0 |
| 2026-11-21 12:30 | medium | yes | 29 | $12.70 | 10 | 7 of 7 | none | 0 |
| 2026-11-21 12:59 | medium | yes | 25 | $11.54 | 12 | 7 of 7 | none | 0 |
| 2026-11-21 13:25 | xhigh | yes | 47 | $25.21 | 11 | 7 of 7 | none | 0 |
| 2026-11-21 14:12 | xhigh | yes | 39 | $22.65 | 11 | 7 of 7 | none | 0 |
| 2026-11-21 14:51 | medium | yes | 27 | $11.30 | 9 | 7 of 7 | none | 0 |
| 2026-11-21 15:18 | medium | yes | 25 | $16.67 | 10 | 7 of 7 | none | 0 |
| 2026-11-21 15:43 | xhigh | yes | 41 | $23.75 | 12 | 7 of 7 | none | 0 |
| 2026-11-21 19:59 | xhigh | yes | 36 | $25.21 | 12 | 7 of 7 | none | 0 |
| 2026-11-21 20:35 | medium | yes | 24 | $11.83 | 9 | 7 of 7 | none | 0 |
| 2026-11-21 20:59 | medium | yes | 26 | $14.71 | 11 | 7 of 7 | none | 0 |
| 2026-11-21 21:25 | xhigh | yes | 40 | $24.08 | 12 | 7 of 7 | none | 0 |
| 2026-11-21 22:05 | xhigh | yes | 39 | $23.14 | 11 | 7 of 7 | none | 0 |
| 2026-11-21 22:44 | medium | yes | 23 | $17.14 | 11 | 6 of 7 | K3 | 0 |
| 2026-11-21 23:07 | medium | yes | 26 | $11.49 | 10 | 6 of 7 | K5 | 0 |
| 2026-11-21 23:34 | xhigh | yes | 42 | $21.22 | 12 | 7 of 7 | none | 0 |
| 2026-11-22 01:20 | high | yes | 28 | $16.87 | 10 | 7 of 7 | none | 0 |
| 2026-11-22 01:49 | high | yes | 38 | $17.37 | 12 | 7 of 7 | none | 0 |
| 2026-11-22 02:26 | high | yes | 26 | $18.23 | 14 | 7 of 7 | none | 0 |
| 2026-11-22 02:52 | high | yes | 26 | $14.27 | 11 | 7 of 7 | none | 0 |
| 2026-11-22 03:19 | high | yes | 30 | $15.32 | 11 | 7 of 7 | none | 0 |
| 2026-11-22 03:49 | high | yes | 33 | $14.01 | 11 | 7 of 7 | none | 0 |
| 2026-11-22 04:22 | high | yes | 32 | $15.83 | 11 | 7 of 7 | none | 0 |
| 2026-11-22 04:54 | high | yes | 27 | $16.68 | 10 | 7 of 7 | none | 0 |
