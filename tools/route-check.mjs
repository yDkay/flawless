#!/usr/bin/env node
// Keep one route for each run situation that two instruction texts once sent two ways, or to an end the run
// does not have (the recheck of 2026-12-16: R04 and the page 9 note, and the heavy sign-in's ready status;
// the audit of 2026-12-19: A05's ready page and the lead's smoke, A10's edit during a run that started clean;
// audit 4: F13's folder of each run and round, lite and heavy, made by new-folder.sh and never taken over, and F03's
// sign-in lines, which open no page before the sign-in state is loaded).
//
//   node tools/route-check.mjs           check, print problems, exit 1 on any
//
// Each rule names a situation, the text that routes it (a file, and the words its part starts with and the
// words it ends before, read with its spaces collapsed), the words that must be there and the words that
// must not. It reads sources only (the sync check proves each copy is its source without the marked blocks). A rule fails when its text
// is gone, a must is missing or a must-not is back: then read the texts it names, and when the change was
// made on purpose and the situation still has one route, change the rule with it. A must-not may be a
// pattern or a probe: EVERY_REMAINING, below, catches a user's account turned back into a pause or a stack
// return.
// What it cannot catch: the same situation routed again in a text no rule reads, or words that stay while
// their meaning changes.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN } from './manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const flat = (s) => s.replace(/\s+/g, ' ');
const cache = {};
const read = (f) => (cache[f] ??= flat(readFileSync(path.join(root, f), 'utf8')));
const P2 = 'shared/references/phase-2-run.md';
const P3 = 'shared/references/phase-3-audit.md';
const LB = 'shared/references/lead-brief.md';
const ST = 'shared/references/stack.md';
const RB = 'shared/references/run-brief.md';
const HEAVY = `${PLUGIN}/skills/heavy-test/SKILL.md`;
const DISPATCH = `${PLUGIN}/skills/heavy-test/references/lead-dispatch.md`;
const LITE = `${PLUGIN}/skills/lite-test/SKILL.md`;
const LITE_ST = `${PLUGIN}/skills/lite-test/references/stack.md`;
const LITE_RT = `${PLUGIN}/skills/lite-test/references/retest.md`;
const LITE_RB = `${PLUGIN}/skills/lite-test/references/run-brief.md`;
const RUN_FOLDER = `${PLUGIN}/skills/lite-test/scripts/run-folder.mjs`;
const KEPT = 'shared/scripts/kept-helpers.mjs';
const QA = 'shared/references/local-qa.md';
const STEP0 = `${PLUGIN}/skills/heavy-test/references/step-0.md`;
const DIGEST = `${PLUGIN}/skills/heavy-test/references/phase-1-digest.md`;
const RETEST = `${PLUGIN}/skills/heavy-test/references/retest.md`;
const LITE_OUT = `${PLUGIN}/skills/lite-test/references/output.md`;
const CF = 'shared/references/comment-formats.md';
const REPORT = `${PLUGIN}/skills/heavy-test/references/phase-4-report.md`;
const PREMISE = 'shared/references/premise-check.md';
const GATE = `${PLUGIN}/skills/heavy-test/references/question-gate.md`;
// The likeliest way back to a loop: a user's account made a pause or a stack return "when every remaining
// item needs that user". In any sentence that says so (in either word order, or as "most of the step"), a
// pause, a HOLD, Everything else or a stack return not refused by no, not, never or without (within the
// three words before it) fails every rule that carries this probe.
const REMAINING = /every remaining (?:item|case)s?(?: of the (?:step|run))? (?:needs?|waits? on|depends? on|is for) (?:that|this|the|one) user|(?:its|that user's|the user's) (?:items|cases) (?:are|make up) (?:most|all|every one) of the (?:step|run|remaining)/i;
const LOOP_WORD = /`?(?:STATUS: )?stack`?(?! (?:watch|check|is up|itself|works|repair))|Everything else|\bpause\b|\bHOLD\b/g;
function EVERY_REMAINING(part) {
  for (const sentence of part.split(/(?<=\.) (?=[A-Z(`])/)) {
    if (!REMAINING.test(sentence)) continue;
    for (const m of sentence.matchAll(LOOP_WORD)) {
      const before = sentence.slice(0, m.index).trim().split(/\s+/).slice(-3).join(' ');
      if (!/\b(?:no|not|never|without|nor)\b/i.test(before)) return sentence.trim();
    }
  }
  return null;
}

const RULES = [
  // R04: another user's account (a 401 or 403 the ready page rule does not take) blocks only that user's items.
  {
    name: "heavy phase 2: another user's account is ⬜ for that user's items, never `STATUS: stack`",
    file: P2, start: "- `ERROR`, or a ⬜, whose reason is a user's ready page failing", end: '- `ERROR <symptom> (Known failures',
    must: ["is that user's account", 'never a HOLD and never a pause', 're-seed <user> or fix its users.list entry', '`BLOCKED: ready page: <status> for <user>: account:', 'Only when that user is the default user'],
    not: ['A 401 or 403 the bullet does not take: return `STATUS: stack`', EVERY_REMAINING],
  },
  {
    name: 'heavy phase 2: a `: account` entry of `STACK:` sends none of that user\'s items',
    file: P2, start: 'Before step 2, check the ground once.', end: '## 2. Verify the checklist',
    must: ['An entry that ends `: account`'],
  },
  {
    name: "lead brief: `stack` covers the default user's ready page, never another user's account",
    file: LB, start: '## When you stop', end: '- `incomplete`:',
    must: ["the default user's ready page answers a 401 or 403", "Never for another user's account", "keep their marks with `not re-checked` in step 3", 'When your `RESUME` says no pause for a reason, that reason overrides these cases', 'a new reason is still `stack`'],
    not: [EVERY_REMAINING],
  },
  {
    name: "lead brief: the duty table sends another user's account to ⬜ in step 2 and `not re-checked` in step 3",
    file: LB, start: '| Check or repair the stack', end: '| `alerts.log` |',
    must: ['in step 3 they keep their marks with `not re-checked`'],
    not: [EVERY_REMAINING],
  },
  {
    name: "stack.md: another user's account is no HOLD and no question",
    file: ST, start: '- **A ready page that answers an error.**', end: '- **Everything else**',
    must: ["for another user (a lead's `BLOCKED: ready page: <status> for <user>: account` line), no HOLD and no question", 'A seeded user to fix', 'When the bullet takes the status'],
    not: ['otherwise it is Everything else (at step 0, a question naming a re-seed', EVERY_REMAINING],
  },
  {
    name: 'heavy SKILL.md: a `stack` return for the same reason gets a third and last lead that finishes the step',
    file: HEAVY, start: '- `stack`: run the ground check', end: '- `incomplete`, a return',
    must: ['a second time for the same reason', 'is sent a third and last time', 'mark the items still waiting on it ⬜ with that reason', 'That lead writes its output as any lead does', 'Only a `stack` return for that same reason while the ground check is still green, or `incomplete`, from that last lead ends the step', 'A `stack` return for another reason, or one whose ground check now fails, goes as `stack` does'],
    not: ['is not sent a third time', "as `incomplete`'s last try says (flip it DONE", /any (?:other )?return (?:but `done` )?(?:of|from) that (?:last|third) lead (?:also )?ends the step/i],
  },
  {
    name: "heavy phase 2: a Known failures row the RESUME says no pause for is ⬜, not `stack` again",
    file: P2, start: '- `ERROR <symptom> (Known failures', end: '- Any other `ERROR <what>`',
    must: ['When your `RESUME` says no pause for that row, there is no `stack` return and no re-dispatch: those items are ⬜ with the row at once'],
  },
  {
    name: "heavy audit: a Known failures row the RESUME says no pause for keeps the items `not re-checked`",
    file: P3, start: 'An `ERROR <symptom> (Known failures', end: "An `ERROR`, or a ⬜, whose reason is a user's ready page failing",
    must: ['When your `RESUME` says no pause for that row, there is no repair and no re-dispatch: its items keep their marks with `not re-checked: <the row>` at once'],
  },
  {
    name: 'heavy: the `: account` form is carried to every later lead',
    file: DISPATCH, start: 'STACK: up', end: 'ALERTS:',
    must: [': migration <name> not applied | : account]'],
  },
  {
    name: "heavy audit: a user's ready page failing keeps that user's items `not re-checked`, flaky only after a blind re-run that passed",
    file: P3, start: "An `ERROR`, or a ⬜, whose reason is a user's ready page failing", end: 'Any other `ERROR <what>`',
    must: ['`not re-checked: ready page <status> for <user>`', "is `STATUS: stack` with the smoke's line, as there", 'whose blind re-run is the one that could not run', 'An investigation, or a re-run with a missed condition, that meets that page ends in ⬜, below'],
    not: [/never flaky/, EVERY_REMAINING],
  },
  {
    name: "lite: an untaken 401 or 403 is that user's cases ⬜, no pause and no other re-dispatch",
    file: LITE, start: "| `ERROR`, or a ⬜, whose reason is a user's ready page failing", end: '| `ERROR <what>` with no row |',
    must: ["(that user's account), for a user other than the default one: that user's cases are ⬜ at once", 'no pause and no other re-dispatch, even when every remaining case needs that user', 'A seeded user to fix', 'For the default user (`<cfg> get users.default`), whose page every case opens: pause once with that step', 'that user\'s cases are ⬜ with the re-seed step and no re-dispatch', 'the other cases go on as usual, and there is no second pause'],
    not: [EVERY_REMAINING],
  },
  {
    name: 'lite: a `STACK DOWN` whose smoke shows an `answered <status>` line takes the ready page row',
    file: LITE, start: '| `STACK DOWN` |', end: '| `ERROR ... (Known failures',
    must: ["the row of a user's ready page failing"],
  },
  {
    name: "lite stack.md: a user's account is never a pause",
    file: LITE_ST, start: '### A ready page that answers an error', end: '## Served code',
    must: ["is that user's account", 'For another user it is never a pause, even when every remaining case needs that user', 'A seeded user to fix', "4's codes pause once for it"],
    not: ["otherwise it is the user's, with a re-seed", EVERY_REMAINING],
  },
  {
    name: 'lite: a pause re-checks each user the code named',
    file: LITE, start: '**The codes.**', end: 'When every chain and every research agent has returned',
    must: ['health and smoke (and `<cfg> smoke <user>` for each user the code named)'],
    not: ['on "continue", health and smoke, then one re-dispatch'],
  },
  // The page 9 note: lite's two diagnostic paths, one for each smoke line, the same evidence, no mid-run stop.
  {
    name: 'lite stack.md: Does the branch break the app is for step 0 and lines other than `answered <status>`',
    file: LITE_ST, start: '### Does the branch break the app', end: '### A ready page that answers an error',
    must: ['At step 0 only', 'that is not an `answered <status>` line', 'attribute.mjs', '"on this branch" only with `introduced` or `exposed`'],
    not: ['Before a smoke failure (exit 2, 3, or 4) goes to the user', 'stop with "the app does not load on this branch"'],
  },
  {
    name: 'lite stack.md: a ready page that answers an error asks for the same evidence',
    file: LITE_ST, start: '### A ready page that answers an error', end: '## Served code',
    must: ['attribute.mjs', 'mid-run, that user\'s cases are ⬜ and the run goes on'],
  },
  {
    name: 'lite step 0: an `answered <status>` line is read before a changed file that fails',
    file: LITE, start: '- Smoke exit 2 (the app does not answer', end: '- A second failure after a repair',
    order: ['A line that says the ready page `answered <status>`', 'A file the branch changed that fails (not an `answered <status>` line)'],
  },
  // The heavy sign-in reads the ready page's status, as the loader's smoke and lite's ready scripts do.
  {
    name: "heavy sign-in: the ready page's status is read, not only its ready signal",
    file: P2, start: '## The browser: the Playwright CLI', end: '## 1. Locate the checklist',
    must: ["performance.getEntriesByType('navigation')[0]?.responseStatus || 0", '`0` means the browser cannot tell', "except one the user's allowed statuses list", '`ALLOWED STATUSES: <user> <statuses>; ...`', 'never inside the ready path', 'an error status its allowed statuses do not list is a stack problem'],
    not: ['answers 400 or more is a stack problem', /\[0\]\.responseStatus/],
  },
  // The sign-in lines: no page of the app opens before the state is loaded (it would stay the visitor's).
  ...[
    ['heavy phase 2', P2, 'B=qa-<TICKET>-<name> && <loader> login', 'The sign-in line needs no step', `<pw> -s=$B open --browser=chromium && <pw> -s=$B state-load "<state file>" && <pw> -s=$B goto '<baseURL><ready path>'`],
    ['heavy phase 2, a browser opened again', P2, 'Reopen it in this order:', "the item's start line again", "`<pw> -s=<browser> open --browser=chromium`; `state-load \"<state file>\"` (the file its sign-in line saved); `goto '<baseURL><ready path>'`;"],
    ['heavy re-test', RETEST, 'B=qa-<TICKET>-retest-<name> && <loader> login', "The login's exit 0 means", `<pw> -s=$B open --browser=chromium && <pw> -s=$B state-load "<retest folder>/state/retest-<name>.json" && <pw> -s=$B goto '<baseURL><ready path>'`],
    ["lite's signin.sh", RUN_FOLDER, "step env PW_TIMEOUT=60 ./pw", 'chmodSync(', 'open --browser=chromium $h step env PW_TIMEOUT=60 ./pw -s="$B" state-load "$S"'],
    ["the kept helpers' check", KEPT, 'function runChecks(', "'state-load'", "'open', '--browser=chromium'], 60)"],
    ["the warm-up's visits", KEPT, 'function visitAs(', "'state-load'", "'open', '--browser=chromium'], 60)"],
  ].map(([where, file, start, end, line]) => ({ name: `${where}: the browser opens with no address, loads the state, then opens the ready page`, file, start, end, must: [line] })),
  // A ready page whose 404 is allowed (ready.allowStatus) still works: each dispatch carries the list.
  {
    name: 'run brief: the stack check before the first item honours the allowed statuses',
    file: RB, start: 'Before the first item, also confirm the stack:', end: '## Reading code',
    must: ["except one your dispatch's `ALLOWED STATUSES:` line lists for that user"],
    not: ['answers below 400'],
  },
  {
    name: "run brief: the dispatch gives each user's allowed statuses",
    file: RB, start: 'Your dispatch gives:', end: '- the branch, the recorded HEAD sha',
    must: ['`<ready path>`, a bare path', '- `ALLOWED STATUSES:`'],
    not: ['(allow:'],
  },
  {
    name: "heavy phase 2: the run dispatch gives each user's allowed statuses",
    file: P2, start: '## 3. Dispatch the run subagents', end: '## 4. Fight every white box',
    must: ["users' `<ready path>`, each a bare path", '- `ALLOWED STATUSES:` each of those users'],
    not: ['(allow:'],
  },
  {
    name: "heavy audit: the re-run dispatch gives each user's allowed statuses",
    file: P3, start: '- `<baseURL>` and the group', end: '- the branch, `<sha>`',
    must: ['ready paths, each a bare path', '- `ALLOWED STATUSES:`, as phase 2\'s dispatch gives it'],
    not: ['(allow:'],
  },
  // R04 and R03: the final message and the question checks know the new outcomes.
  {
    name: 'the final message has a To do line for a seeded user to fix',
    file: CF, start: '### 10.3 To do', end: '### 10.4',
    must: ['**A seeded user to fix**'],
  },
  {
    name: "heavy's final message writes the seeded-user To do line",
    file: REPORT, start: '- **To do** (10.3), from the report', end: '- **The comments** (10.2)',
    must: ['(item 14)'],
  },
  {
    name: "lite's final message writes the seeded-user To do line",
    file: LITE_OUT, start: '- **To do** (10.3), each kind only when it applies', end: '- **The comments** (10.2)',
    must: ['(item 14)'],
  },
  {
    name: 'premise check: a question dropped for a defect left `not re-checked` is checked again',
    file: PREMISE, start: '- A question dropped as a repeat of a defect', end: 'The check runs alongside',
    must: ['`not re-checked`'],
  },
  {
    name: 'question gate: a question dropped for a defect left `not re-checked` is gated again',
    file: GATE, start: '- A question that failed only as a repeat of a defect', end: 'The gate runs alongside',
    must: ['`not re-checked`'],
  },
  // A05: the default user's ready page answers 500, and who re-checks it.
  {
    name: 'lead brief: the smoke a step file orders is the lead\'s to run (the duty table)',
    file: LB, start: '| Check or repair the stack', end: '| `alerts.log` |',
    must: ['Never, but for the reads your step file orders by name, `<loader> health` and `<loader> smoke <user>`, without `QA_GROUND_LOG`'],
  },
  {
    name: 'lead brief: the smoke a step file orders is the lead\'s to run (When you stop)',
    file: LB, start: '## When you stop', end: '- `incomplete`:',
    must: ['and the `<loader> smoke` your step file orders'],
  },
  {
    name: "heavy audit: the ready page's X line is re-run as two smokes, whoever filed it",
    file: P3, start: 'An entry that names no migration, is not an account', end: 'When your dispatch says `STACK: down`',
    must: ["this one or the run's own `(seen by the ground check)`, is re-run by you, as `<loader> smoke <user>`", 'twice, never in a browser'],
    not: ['That X line is re-run as'],
  },
  // A10: an edit nobody commits is new code on every run, clean start or dirty, and each text that checks the
  // branch and HEAD compares the tree too. Only an edit that can change what the app does stops a run.
  {
    name: 'heavy step 0: every run records the tree',
    file: STEP0, start: '1. **Git and the PR.**', end: '2. **The base sha.**',
    must: ['every run, clean start or dirty, records what its working tree holds', 'Every check of the branch and HEAD also runs `tree-id.mjs compare`'],
    not: ['a dirty run also', 'on a dirty run'],
  },
  {
    name: 'local-qa.md: the served-code check compares the tree on every run',
    file: QA, start: '1. **The git check, always:**', end: '2. **The marker, when there is one:**',
    must: ['On every run, clean start or dirty, also', 'tree-id.mjs" compare <repo root> <identity file>', '`<run folder>/tree-id.txt`'],
    not: [/on a dirty run/i],
  },
  {
    name: 'local-qa.md: an edit that cannot change what the app does is no miss, and the run goes on',
    file: QA, start: '**An edit that is no miss.**', end: 'A miss (another branch or sha',
    must: ['The run stops only for an edit that can change what the app does', 'that a tool or the app wrote', 'or that the app does not serve (docs, tests, CI files), is none', 'in doubt it is a miss', 'Whoever runs the check leaves it out and goes on', 'tree-id.mjs" skip <repo root> <identity file> <path> ...` (or a folder the app alone fills, ending in `/`)'],
    not: [/\bHOLD\b/],
  },
  {
    name: 'local-qa.md: a miss that is gone is no HOLD, and new code gets a new identity file with its sha',
    file: QA, start: 'A miss (another branch or sha', end: '## The sign-in',
    must: ['when it passes now, the rest goes out again with no HOLD', '(they kept their edits: the run is a dirty one from here on', "the session that works the step (a full run's lead, sent again) records the new sha and a new identity file (`tree-id.mjs renew <repo root> <identity file>`), for every later dispatch", 'Once that rule has the files `compare` names'],
    not: [/on a dirty run/i, 'the new sha (or a new identity file'],
  },
  {
    name: 'run brief: what is no miss is local-qa.md\'s to say',
    file: RB, start: '## Served code', end: '## Reading code',
    must: ['On a miss (local-qa.md says what is none), return'],
    not: ['On a miss (another branch or sha, or `served` exit 1)'],
  },
  {
    name: 'the lead dispatch reads clean or dirty off the identity file, never off the tree again',
    file: DISPATCH, start: 'WORKING TREE:', end: 'TICKET:',
    must: ['on the files `<run folder>/tree-id.txt` lists (no `skip` line), never off the tree'],
    not: ['read when you send this lead'],
  },
  {
    name: 'heavy step 1: an edit during the digest is no hold',
    file: DIGEST, start: 'With a dirty tree, a moved HEAD is a hold', end: 'Then the PR.',
    must: ['An edit made while you work is no hold: step 2 checks the checklist against it'],
    not: ['longer matches its identity file'],
  },
  {
    name: 'heavy phase 2: an edit before any item ran is kept with no HOLD',
    file: P2, start: '**Skip this step when the stale guard passes**', end: 'Checklists drift',
    must: ['`tree-id.mjs compare` names no edit', 'before any item ran is kept with no HOLD), `renew` the identity file (after an edit the run is a dirty one from here on)'],
  },
  {
    name: 'heavy phase 2: `BRANCH CHANGED` is looked at before it holds',
    file: P2, start: '- `BRANCH CHANGED` (the served-code check found', end: '- `CLI MISSING`',
    must: ["run local-qa.md's served-code check yourself. It passes: send the rest again. Else `HOLD (branch changed)`"],
  },
  {
    name: 'heavy phase 2: a newer sha gets a new identity file, and kept edits send the items they touch again',
    file: P2, start: 'After an answered `HOLD (branch changed)`', end: '## 4. Fight every white box',
    must: ['or kept their edits, that is new code', 'that sha and the new identity file become the recorded ones', 'The earlier items kept edits touch run again'],
    not: ['that sha, or the new identity file'],
  },
  {
    name: 'heavy audit: commits and edits both make verdicts stale, and both get a new identity file',
    file: P3, start: '## 1. Stale guard', end: '- When only the remote head moved',
    must: ['on every run, clean start or dirty, edits to the working tree', 'After either, once the touched items are known, write a new identity file (`tree-id.mjs renew', 'the run is a dirty one from here on', 'When the local HEAD moved, or the tree was edited'],
    not: [/on a dirty run/i, 'After edits in the tree, once'],
  },
  {
    name: 'heavy report: the last compare runs on every run, and what was left out is printed',
    file: REPORT, start: '**Reading code.**', end: '**The keeper, first.**',
    must: ['`tree-id.mjs compare` once more, on a clean start too', 'left out goes on the Run on line'],
    not: [/once more on a dirty run/i],
  },
  {
    name: 'heavy re-test: the tree is compared with the head, and recorded again after the fast-forward',
    file: RETEST, start: '**The head is still the one checked.**', end: '**What step 0 noted missing.**',
    must: ['`tree-id.mjs compare` must name no edit', "after step 1's fast-forward, when it names only `HEAD moved` and files a HOLD of step 1 had the user move, stash or drop, `renew` the file", 'an edit they kept is the restart too', 'gets the check above. It passes: send it again'],
  },
  // A file left out differs from the sha for the rest of the run: a code read that returned it would go round.
  ...[
    ['run brief', RB, '- **The run started clean:**', '- **The run started dirty:**'],
    ['heavy phase 2, attribution', P2, "- It reads the branch's code by the run brief's code-read rule", 'A return whose `ATTRIBUTION` contradicts'],
    ['heavy re-test', RETEST, 'Its code reads follow `references/run-brief.md`', 'With a dirty start'],
    ['heavy report', REPORT, '**Reading code.**', 'the texts still cite the recorded sha'],
    ['heavy audit', P3, '- **Code is read at the recorded sha.**', '- **No verdict without evidence.**'],
  ].map(([where, file, start, end]) => ({ name: `${where}: a code read takes a left-out file at the sha`, file, start, end, must: [file === RETEST ? 'no `skip` line that covers it' : 'no `skip` line of `<run folder>/tree-id.txt` covers it'] })),
  ...[['run brief', RB], ["lite's run brief", LITE_RB]].map(([where, file]) => ({
    name: `${where}: a browser subagent may write the identity file, through skip`,
    file, start: '- Write only in the run folder', end: '## Served code', must: ['the identity file through `tree-id.mjs skip`'],
  })),
  {
    name: 'heavy audit: `BRANCH CHANGED` goes as phase 2 says, and a miss that was gone runs its items again',
    file: P3, start: 'A `NOT RUN` code is mapped first', end: 'Then weigh each item',
    must: ["`BRANCH CHANGED` as phase 2's codes say", 'or the miss was gone when you looked, every item'],
  },
  {
    name: 'heavy final message: code left out of the check is a To do line',
    file: REPORT, start: '- **To do** (10.3), from the report', end: '- **The comments** (10.2)',
    must: ["`compare` gives as left-out `code:`, but not a schema dump the run's own `migrate` wrote (item 2)"],
  },
  {
    name: 'lite final message: code left out of the check is a To do line',
    file: LITE_OUT, start: '- **To do** (10.3), each kind only when it applies', end: '- **The comments** (10.2)',
    must: ["left-out `code:` included, but not a schema dump the run's own `migrate` wrote"],
  },
  {
    name: "lite re-test: the round's final message names files edited or left out",
    file: LITE_RT, start: '- **To do** (10.3)', end: '- **The comments** (10.2)',
    must: ['files edited or left out, as in a run (`output.md` 9.2, item 2)'],
  },
  {
    name: 'lite step 0: the tree is recorded with the run folder',
    file: LITE, start: '12. **The run folder.**', end: '13. **The what-matters page.**',
    must: ['tree-id.mjs" record <repo root> > <run folder>/tree-id.txt'],
  },
  {
    name: 'lite: the served-code check runs on each browser return',
    file: LITE, start: '## Step 4: while they run', end: '- Every case of its dispatch has a line',
    must: ['the served-code check with `<pw> list`'],
  },
  {
    name: 'lite: a miss is looked at again, and an edit on the same branch and sha goes by stack.md',
    file: LITE, start: '| `BRANCH CHANGED` |', end: '| `CLI MISSING`',
    must: ['The served-code check again. It passes: the fresh dispatch below. Else', 'The same branch and sha with files `tree-id.mjs compare` names: `stack.md`, Edits during the run'],
  },
  {
    name: 'lite stack.md: the served-code check compares the tree, and only an edit to what the app does pauses, once',
    file: LITE_ST, start: '## Served code', end: '## Signing in',
    must: ["node '<skill>/scripts/tree-id.mjs' compare '<repo root>' '<run folder>/tree-id.txt'", 'The run stops only for an edit that can change what the app does', 'does not serve (docs, tests, CI files), is no miss', 'before a case has run: the session takes it in with no pause', 'Later, it pauses, once a run', 'From then on the tree part is out of the command', 'only the session records again, a file that is gone', '`tested before the edits to <files>`'],
    not: [/pauses? again/i],
  },
  {
    name: "lite's browser subagents check the tree too",
    file: LITE_RB, start: '## Served code', end: '## After every case',
    must: ['the branch, the sha and the tree', '`stack.md` says which edits are no miss'],
  },
  {
    name: 'lite re-test: the tree is recorded in the round folder, and again after the merge',
    file: LITE_RT, start: '- **The round folder**, now', end: '## R4. The replays',
    must: ["the tree's `tree-id.txt`", "**After the merge,** `renew` the tree's record when `compare` names only `HEAD moved` and files a pause above had the user move, stash or drop"],
  },
  // A run folder is made in one step by new-folder.sh, and one that is there is never taken over: two sessions on
  // one commit, or a round after one whose session died, must never share a folder.
  {
    name: 'lite step 0: the run folder is this run\'s own',
    file: LITE, start: '12. **The run folder.**', end: '13. **The what-matters page.**',
    must: ['scripts/new-folder.sh" "<ticket dir>/runs/lite-<sha>" -r <start time>'], not: ['is reused', 'mkdir'],
  },
  {
    name: 'lite re-test: the round folder is this round\'s own',
    file: LITE_RT, start: '- **The round folder**, now', end: '## R1.',
    must: ['scripts/new-folder.sh" "<ticket dir>/runs/lite-round-<head sha>" -r <start time>'], not: ['run-record.md', 'mkdir'],
  },
  {
    name: 'heavy: the run folder is made in one step',
    file: 'plugins/flawless/skills/heavy-test/references/lead-dispatch.md', start: 'The run folder: for step 1', end: 'The inputs:',
    must: ['scripts/new-folder.sh" "<ticket folder>/runs/run-<sha>" -'], not: ['mkdir'],
  },
  {
    name: 'heavy re-test: the round folder is made in one step',
    file: 'plugins/flawless/skills/heavy-test/references/retest.md', start: '## 1. Code check and scope judgment', end: '## 2.',
    must: ['scripts/new-folder.sh" "<ticket folder>/runs/retest-<head sha>" -'],
  },
];

const problems = [];
for (const r of RULES) {
  let text;
  try { text = read(r.file); } catch { problems.push(`${r.file}: cannot be read (${r.name})`); continue; }
  const at = text.indexOf(flat(r.start));
  const end = at < 0 ? -1 : text.indexOf(flat(r.end), at + r.start.length);
  if (at < 0 || end < 0) { problems.push(`${r.file}: the text of "${r.name}" is gone (it starts "${r.start}" and ends before "${r.end}")`); continue; }
  const part = text.slice(at, end);
  for (const m of r.must || []) if (!part.includes(flat(m))) problems.push(`${r.file} (${r.name}): no longer says "${m}"`);
  for (const m of r.not || []) {
    const hit = typeof m === 'function' ? m(part) : m instanceof RegExp ? (part.match(m) || [])[0] : part.includes(flat(m)) && m;
    if (hit) problems.push(`${r.file} (${r.name}): says again "${hit}"`);
  }
  if (r.order) {
    const idx = r.order.map((m) => part.indexOf(flat(m)));
    if (idx.some((i) => i < 0)) problems.push(`${r.file} (${r.name}): no longer says ${r.order.filter((_, i) => idx[i] < 0).map((m) => `"${m}"`).join(' and ')}`);
    else if (idx.some((v, i) => i > 0 && v < idx[i - 1])) problems.push(`${r.file} (${r.name}): the order is no longer ${r.order.map((m) => `"${m}"`).join(', then ')}`);
  }
}
if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log(`route check passed: ${RULES.length} rules, ${Object.keys(cache).length} files read`);
