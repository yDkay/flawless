#!/usr/bin/env node
// Keep the one verdict table and the files that point to it aligned (comment-formats.md 2.2).
//
//   node tools/verdict-check.mjs           check, print problems, exit 1 on any
//   node tools/verdict-check.mjs --print   also print each scenario and the words it gets
//   node tools/verdict-check.mjs --write   store the texts below as they now read (tools/verdict-texts.json)
//
// It reads the sources only (the sync check proves each copy is its source without the marked blocks):
// 1. The texts that decide a verdict (PLACES): comment-formats.md 2.2, heavy-test's audit step 7 up to the
//    rulings, its step 0 paragraph on items left `not re-checked`, its step 3 texts that classify an item
//    (from "Two reproductions from reset" through On return, and the bullets that weigh each ❌, ⬜ and thin
//    ✅, and step 6's text on a disputed ✅), the run brief's `REPEAT ON FAIL` bullet, lite-test's step 5
//    re-run lines, and lite-test's verdict
//    bullet in output.md 1. Each is split into blocks (a bullet, a table row, a paragraph), and every block must match
//    the copy in tools/verdict-texts.json: a changed, added or removed block fails. After a change made on
//    purpose, run --write and read the diff of that file before committing it.
// 2. The table's rows hold the words ROWS gives, and a model of the table (row(), below) gives the expected
//    row for each scenario of SCENARIOS. The model is this file's reading of the rows: change it with them.
//    A model of the classification (classify() for heavy-test's audit, classifyLite() for lite-test's
//    step 5, below) takes an item's raw events (its run's mark, its re-run, the investigation, a second
//    run) to a category of row(), and EVENT_SCENARIOS go from those events to the verdict's row. Over every
//    combination of events: a category counted as passed needs a pass among them, `flaky` needs a fail and
//    a pass, and a run ❌ whose re-check never ran is `unchecked`. The classification texts must name
//    each category the model returns (a `flaky` and a `not re-checked` row in step 3's table, no `flaky`
//    row that admits a re-run that was not tested, a `not re-checked` ❌ under Untested and not as Passed
//    in step 7, lite's "stays ⬜"). Change the model and its scenarios with those texts.
// 3. lite-test's case sources: the Source values its SKILL.md and output.md list are exactly LITE_SOURCES,
//    each marked stated or not, and its Stated term names the ones that are not.
// 4. In heavy-test's step 7, lite-test's output.md 1 and phase-2-run.md, every line that names a verdict is
//    one this file knows (KNOWN_LINES); heavy-test, lite-test and docs/DESIGN.md point to the table.
// 5. No other source file holds a verdict table: a table cell that is only a verdict's words.
// What it cannot catch: a rule restated without verdict words outside the stored texts (DESIGN.md's
// summary, for one), a change of meaning in a file it does not read, and a run that does not follow its
// documents. --write accepts whatever the texts say: the review of that diff is the check.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN, generatedCopies } from './manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TABLE = 'shared/references/comment-formats.md';
const HEAVY = 'shared/references/phase-3-audit.md';
const LITE = `${PLUGIN}/skills/lite-test/references/output.md`;
const LITE_SKILL = `${PLUGIN}/skills/lite-test/SKILL.md`;
const RUN = 'shared/references/phase-2-run.md';
const RUN_BRIEF = 'shared/references/run-brief.md';
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const flat = (s) => s.replace(/\s+/g, ' ').trim();

// The table, row for row: its outcome and its words for `review-gate` and `greenlight`.
const ROWS = [
  { outcome: 'Any Blocker or Serious defect', dev: 'Fix before review', qa: 'Return to author' },
  { outcome: 'Nothing could be tested: no item passed and no defect came from an item, whether or not a failure was seen but not confirmed', dev: 'none, nothing could be tested', qa: 'none, nothing could be tested' },
  { outcome: 'Most of the change not tested: more than half of the stated items untested, or more than half of all items untested', dev: 'none, most of the change could not be tested', qa: 'none, most of the change could not be tested' },
  { outcome: 'Only Minors; or at least one item passed and a failure was seen but not confirmed, a pass was not confirmed, or a stated item stayed untested', dev: 'Ready for review with notes', qa: 'Greenlight with notes' },
  { outcome: 'No defect, at least one item passed, and every stated item tested', dev: 'Ready for review', qa: 'Greenlight' },
];
const ALL_WORDS = [...new Set(ROWS.flatMap((r) => [r.dev, r.qa]))];

// lite-test's Source values, with the parenthesis that follows a value left out.
const LITE_SOURCES = {
  stated: ['ticket plan', 'acceptance criterion', 'PR plan', 'commit plan', 'doc plan', 'your plan', 'written from the ticket', 'written from the PR', 'written from a commit', 'written from a doc'],
  not: ['added: <reason>', 'written from the diff'],
};

// The places where a verdict rule could be restated, and the lines in them that may name a verdict.
const VERDICT_MENTION = /Ready for review|Greenlight|Fix before review|Return to author|could (?:not )?be tested|with notes|pass word|no verdict/;
const GUARDED = [
  { file: HEAVY, from: '## 7. ' },
  { file: LITE, from: '## 1. ' },
  { file: RUN, from: null },
];
const KNOWN_LINES = {
  [HEAVY]: [
    'least "with notes", it means row 4 of that table or a row above it.',
    'Under `none, most of the change could not be tested`, the bullets are,',
  ],
  [LITE]: [
    '`none, nothing could be tested`, the clause names why ("the stack',
    '`none, most of the change could not be tested`, in place of one entry',
  ],
  [RUN]: [
    "**Verdict:** <one of the verdict option's two run verdicts: review-gate, Ready for review / Fix before review; greenlight, Greenlight / Return to author; or a none line of the rules below>, <one clause of why>.",
    '`**Verdict:** none, nothing could be tested`, with the reason. When',
    'sentence, or more than half of all items, are ⬜, a pass word (Ready',
    'for review, Greenlight) gives way to',
    '`**Verdict:** none, most of the change could not be tested`, and',
    'item it left untested. `Fix before review` and `Return to author`',
  ],
};

// The model. An item is { stated, result }: 'pass', 'fail' (its defect is in defects), 'untested' (⬜),
// 'unchecked' (seen failing, its re-check could not run: untested, and a failure not confirmed), 'flaky'
// (failed once and passed on its re-run: passed, and a failure not confirmed), or 'thin' (seen passing, its
// re-check could not run: passed, tested, and a pass not confirmed). A defect is its label, with '-x' when
// it did not come from an item (an X line, the sweep).
function row({ items, defects = [] }) {
  const is = (...r) => (i) => r.includes(i.result);
  const passed = items.filter(is('pass', 'flaky', 'thin')).length;
  const notConfirmed = items.some(is('unchecked', 'flaky', 'thin'));
  const untested = is('untested', 'unchecked');
  const stated = items.filter((i) => i.stated);
  const most = (list) => list.length > 0 && list.filter(untested).length > list.length / 2; // exactly half is not more
  if (defects.some((d) => /^(blocker|serious)/.test(d))) return 1;
  if (passed === 0 && !defects.some((d) => !d.endsWith('-x'))) return 2;
  if (most(stated) || most(items)) return 3;
  if (defects.length > 0 || (passed > 0 && (notConfirmed || stated.some(untested)))) return 4;
  return 5;
}

// S = stated, E = extra (not stated); then P pass, F fail, U untested, N failed and not re-checked,
// K flaky, T passed and not re-checked.
const RESULT = { P: 'pass', F: 'fail', U: 'untested', N: 'unchecked', K: 'flaky', T: 'thin' };
const items = (spec) => spec.split(' ').map((w) => ({ stated: w[0] === 'S', result: RESULT[w[1]] }));
const SCENARIOS = [
  { name: 'zero coverage: every item blocked', run: { items: items('SU SU SU') }, row: 2 },
  { name: 'exactly half blocked: 1 of 2 stated items', run: { items: items('SP SU') }, row: 4 },
  { name: 'majority blocked: 2 of 3 stated items', run: { items: items('SP SU SU') }, row: 3 },
  { name: 'one blocked stated requirement: 2 of 3 pass, nothing filed', run: { items: items('SP SP SU') }, row: 4 },
  { name: 'a Serious defect with most blocked', run: { items: items('SF SU SU'), defects: ['serious'] }, row: 1 },
  { name: '3 stated with 2 blocked, plus 2 passing extra items', run: { items: items('SP SU SU EP EP') }, row: 3 },
  { name: 'all pass, nothing filed', run: { items: items('SP SP EP') }, row: 5 },
  { name: 'a blocked extra item only', run: { items: items('SP SP EU') }, row: 5 },
  { name: 'Minors and most blocked', run: { items: items('SF SU SU'), defects: ['minor'] }, row: 3 },
  { name: 'every item failed once, the stack went down before the re-checks', run: { items: items('SN SN SN') }, row: 2 },
  { name: 'one pass, one failure not re-checked', run: { items: items('SP SN') }, row: 4 },
  { name: 'one pass, two stated failures not re-checked', run: { items: items('SP SN SN') }, row: 3 },
  { name: 'only a Minor on an item, nothing passed', run: { items: items('SF'), defects: ['minor'] }, row: 4 },
  { name: 'every item flaky, each passed on its re-run', run: { items: items('SK SK SK') }, row: 4 },
  { name: 'one case that failed once on a cold start', run: { items: items('SK') }, row: 4 },
  { name: 'nothing passed, a Minor from an X line', run: { items: items('SU SU'), defects: ['minor-x'] }, row: 2 },
  { name: 'every item flaky, plus a Minor from an X line', run: { items: items('SK SK SK'), defects: ['minor-x'] }, row: 4 },
  { name: 'every pass kept as not re-checked', run: { items: items('ST ST') }, row: 4 },
  { name: 'one pass not re-checked, two failures not re-checked', run: { items: items('ST SN SN') }, row: 3 },
];

// The classification, heavy-test's audit (phase-3-audit.md step 0 and step 3). An item's events:
// run: its mark in the run: 'pass' (a ✅ the audit leaves as it is), 'thin' (a thin ✅, re-run with REPEAT
//   ON FAIL), 'disputed' (a ✅ step 6's code check disputes, re-run the same way), 'fail' (❌), 'blocked' (⬜).
// rerun: the audit's blind re-run: 'reproduced' (❌), 'passed' (✅), 'blocked' (a ⬜ that survives),
//   'not-run' (an error or a code after its retries: it ended ⬜), 'stack-down' (`STACK: down`, CLI missing,
//   a `ready page:` entry: never sent).
// investigation (a run ❌ whose re-run passed): 'condition' (a missed condition), 'other', 'not-run', 'none'.
// cond (the re-run with the missed condition): 'reproduced', 'not-shows', 'not-run', 'none'.
// second (REPEAT ON FAIL's second run, after a re-run ❌ of an item the run did not fail): 'shows',
//   'not-shows', 'not-run', 'none'.
// It returns a category of row(): 'pass', 'fail' (two reproductions: on to step 4), 'flaky', 'unchecked',
// 'thin', 'untested'.
function classify({ run, rerun, investigation = 'none', cond = 'none', second = 'none' }) {
  if (run === 'pass') return 'pass';
  if (run === 'fail') {
    if (rerun === 'reproduced') return 'fail';
    if (rerun !== 'passed') return 'unchecked'; // the table's `not re-checked` row; step 0 for a stack down
    // A missed condition: the re-run that passed lacked what the failure needs, so only the re-run with it says.
    if (investigation === 'condition') return cond === 'reproduced' ? 'fail' : cond === 'not-shows' ? 'flaky' : 'unchecked';
    return 'flaky'; // the re-run ran and passed, and nothing says it lacked a condition
  }
  const ranPass = run === 'thin' || run === 'disputed';
  if (rerun === 'passed') return 'pass';
  if (rerun !== 'reproduced') return ranPass ? 'thin' : 'untested';
  if (second === 'shows') return 'fail';
  if (second === 'not-shows') return 'flaky';
  // A second run that could not run: flaky only for a thin ✅, whose run's pass nothing contradicts; a
  // disputed ✅ has the code check and the audit's run against it, so it is `not re-checked`, as a ⬜.
  return run === 'thin' ? 'flaky' : 'unchecked';
}
// lite-test's step 5: every ❌ gets one re-run. ✅ there: "Failed once, passed on re-run"; ⬜: "stays ⬜",
// which output.md 1 counts as untested and as a failure seen but not confirmed: 'unchecked', as heavy.
function classifyLite({ run, rerun }) {
  if (run === 'pass') return 'pass';
  if (run === 'blocked') return 'untested';
  if (rerun === 'reproduced') return 'fail';
  if (rerun === 'passed') return 'flaky';
  return 'unchecked';
}
const EVENTS = {
  run: ['pass', 'thin', 'disputed', 'fail', 'blocked'],
  rerun: ['reproduced', 'passed', 'blocked', 'not-run', 'stack-down'],
  investigation: ['condition', 'other', 'not-run', 'none'],
  cond: ['reproduced', 'not-shows', 'not-run', 'none'],
  second: ['shows', 'not-shows', 'not-run', 'none'],
};
const PASSED = ['pass', 'flaky', 'thin'];
const passSeen = (e) => ['pass', 'thin', 'disputed'].includes(e.run) || e.rerun === 'passed' || e.second === 'not-shows';
const failSeen = (e) => e.run === 'fail' || e.rerun === 'reproduced';
// From events to words: each item is { stated, ...events }; heavy items go through classify(), lite's
// (lite: true) through classifyLite(). Defects are given as in SCENARIOS (a `fail` item's sheet).
const EVENT_SCENARIOS = [
  { name: 'heavy: one stated ❌, its re-run errored after its retries', items: [{ stated: true, run: 'fail', rerun: 'not-run' }], row: 2 },
  { name: 'heavy: one stated ❌, its re-run passed, the investigation errored', items: [{ stated: true, run: 'fail', rerun: 'passed', investigation: 'not-run' }], row: 4 },
  { name: 'heavy: one stated ❌, its re-run passed, the investigation found no condition', items: [{ stated: true, run: 'fail', rerun: 'passed', investigation: 'other' }], row: 4 },
  { name: 'heavy: one stated ❌, a missed condition, the re-run with it reproduced a Serious', items: [{ stated: true, run: 'fail', rerun: 'passed', investigation: 'condition', cond: 'reproduced' }], defects: ['serious'], row: 1 },
  { name: 'heavy: one stated ❌, a missed condition, its re-run errored', items: [{ stated: true, run: 'fail', rerun: 'passed', investigation: 'condition', cond: 'not-run' }], row: 2 },
  { name: 'heavy: a stated ✅ and two ❌, a missed condition each, the re-runs with it errored', items: [{ stated: true, run: 'pass' }, { stated: true, run: 'fail', rerun: 'passed', investigation: 'condition', cond: 'not-run' }, { stated: true, run: 'fail', rerun: 'passed', investigation: 'condition', cond: 'not-run' }], row: 3 },
  { name: 'heavy: one stated ❌, a missed condition, the re-run with it passed', items: [{ stated: true, run: 'fail', rerun: 'passed', investigation: 'condition', cond: 'not-shows' }], row: 4 },
  { name: 'heavy: one stated ❌, the stack down for the audit', items: [{ stated: true, run: 'fail', rerun: 'stack-down' }], row: 2 },
  { name: 'heavy: one stated ❌, its re-run left ⬜ (a denial)', items: [{ stated: true, run: 'fail', rerun: 'blocked' }], row: 2 },
  { name: 'heavy: a stated ⬜, the audit ❌ once, its second run errored', items: [{ stated: true, run: 'blocked', rerun: 'reproduced', second: 'not-run' }], row: 2 },
  { name: 'heavy: a stated ⬜, the audit ❌ once of two', items: [{ stated: true, run: 'blocked', rerun: 'reproduced', second: 'not-shows' }], row: 4 },
  { name: 'heavy: a stated thin ✅, the audit ❌ once, its second run errored', items: [{ stated: true, run: 'thin', rerun: 'reproduced', second: 'not-run' }], row: 4 },
  { name: 'heavy: a stated thin ✅, its re-run errored', items: [{ stated: true, run: 'thin', rerun: 'not-run' }], row: 4 },
  { name: 'heavy: a stated disputed ✅, the audit ❌ once, its second run errored', items: [{ stated: true, run: 'disputed', rerun: 'reproduced', second: 'not-run' }], row: 2 },
  { name: 'heavy: a stated disputed ✅, its re-run met a refused ready page', items: [{ stated: true, run: 'disputed', rerun: 'stack-down' }], row: 4 },
  { name: 'heavy: two stated ✅ and an added ⬜ the audit failed once, its second run errored', items: [{ stated: true, run: 'pass' }, { stated: true, run: 'pass' }, { stated: false, run: 'blocked', rerun: 'reproduced', second: 'not-run' }], row: 4 },
  { name: 'heavy: two stated ✅ and a stated disputed ✅ the audit failed once, its second run errored', items: [{ stated: true, run: 'pass' }, { stated: true, run: 'pass' }, { stated: true, run: 'disputed', rerun: 'reproduced', second: 'not-run' }], row: 4 },
  { name: 'heavy: three stated, a ✅ and two ❌ whose re-runs errored', items: [{ stated: true, run: 'pass' }, { stated: true, run: 'fail', rerun: 'not-run' }, { stated: true, run: 'fail', rerun: 'not-run' }], row: 3 },
  { name: 'heavy: two stated ✅ and a ❌ whose re-run errored', items: [{ stated: true, run: 'pass' }, { stated: true, run: 'pass' }, { stated: true, run: 'fail', rerun: 'not-run' }], row: 4 },
  { name: 'heavy: two stated ✅, a ❌ confirmed Minor', items: [{ stated: true, run: 'pass' }, { stated: true, run: 'pass' }, { stated: true, run: 'fail', rerun: 'reproduced' }], defects: ['minor'], row: 4 },
  { name: 'lite: one stated ❌, its re-run ⬜', items: [{ lite: true, stated: true, run: 'fail', rerun: 'blocked' }], row: 2 },
  { name: 'lite: one stated ❌, its re-run ✅', items: [{ lite: true, stated: true, run: 'fail', rerun: 'passed' }], row: 4 },
  { name: 'lite: two stated ✅ and an added ❌ whose re-run was ⬜', items: [{ lite: true, stated: true, run: 'pass' }, { lite: true, stated: true, run: 'pass' }, { lite: true, stated: false, run: 'fail', rerun: 'blocked' }], row: 4 },
  { name: 'heavy: two stated ✅ and an added ❌ whose re-run was ⬜', items: [{ stated: true, run: 'pass' }, { stated: true, run: 'pass' }, { stated: false, run: 'fail', rerun: 'blocked' }], row: 4 },
];
// The sub-line each category of classify() takes in step 3's table, by its first word.
const SUBLINE = { flaky: '`flaky', unchecked: '`not re-checked' };

// The texts that decide a verdict, each from the text it starts with to the text it ends before.
const PLACES = [
  { name: 'table', file: TABLE, start: '### 2.2 Verdict words', end: '\n## 3. ' },
  { name: 'heavy step 7', file: HEAVY, start: '## 7. The verdict table', end: '\n**The rulings.**' },
  { name: 'heavy step 0, not re-checked', file: HEAVY, start: 'When your dispatch says `STACK: down`', end: '\n\n' },
  { name: 'lite verdict', file: LITE, start: '- **A suggested verdict.**', end: '\n- **One set of bugfix prompts' },
];
const STORE = 'tools/verdict-texts.json';
// The texts that classify an item before step 7 counts it. Stored like PLACES, and read by the checks of 2b.
const CLASSIFY_PLACES = [
  { name: 'heavy step 3, what a failure becomes', file: HEAVY, start: '**Two reproductions from reset.**', end: '\n**Branch changed.**' },
  { name: 'heavy step 3, weighing each item', file: HEAVY, start: '- **Every ❌:**', end: '\n- **Every pre-existing entry**' },
  { name: 'run brief, repeat on fail', file: RUN_BRIEF, start: '- **`REPEAT ON FAIL`.**', end: '\n- **A ⬜:**' },
  { name: 'lite step 5, re-run passed', file: LITE_SKILL, start: '- Re-run ✅:', end: '\n- `pre-existing`:' },
  { name: 'lite step 5, re-run blocked', file: LITE_SKILL, start: '- Re-run ⬜:', end: '\n\n**Notes on the base.**' },
  { name: 'heavy step 6, a disputed pass', file: HEAVY, start: 'A code-only doubt never flips', end: '\n\n**Widen on a wrong pass.**' },
];
PLACES.push(...CLASSIFY_PLACES);

// A text split into blocks: each bullet, table row, heading and paragraph, its spaces collapsed.
function blocks(textOf) {
  const out = [];
  let cur = null;
  for (const line of textOf.split('\n')) {
    const t = line.trim();
    if (!t) { cur = null; continue; }
    if (cur === null || /^(- |\| |#)/.test(t)) { cur = []; out.push(cur); }
    cur.push(t);
  }
  return out.map((b) => flat(b.join(' ')));
}

function place(p, src) {
  const at = src.indexOf(p.start);
  if (at < 0) return null;
  const rest = src.slice(at);
  const end = rest.indexOf(p.end);
  return end < 0 ? null : rest.slice(0, end);
}

// The text of a section: from a heading that starts with `from` to the next heading of its level.
function section(text, from, level) {
  const at = text.indexOf(`\n${from}`);
  if (at < 0) return null;
  const rest = text.slice(at + 1);
  const end = rest.slice(1).search(new RegExp(`\\n#{2,${level}} `));
  return end < 0 ? rest : rest.slice(0, end + 1);
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const problems = [];
const text = { [TABLE]: read(TABLE), [HEAVY]: read(HEAVY), [LITE]: read(LITE), [LITE_SKILL]: read(LITE_SKILL), [RUN]: read(RUN), [RUN_BRIEF]: read(RUN_BRIEF) };
const scope = {
  [TABLE]: section(text[TABLE], '### 2.2 Verdict words', 3),
  [HEAVY]: section(text[HEAVY], '## 7. ', 2),
  [LITE]: section(text[LITE], '## 1. ', 2),
  [RUN]: text[RUN],
};
for (const [f, s] of Object.entries(scope)) if (s === null) problems.push(`${f}: the section this check reads is gone`);

// 1. The table.
if (scope[TABLE]) {
  const rows = scope[TABLE].split('\n').filter((l) => /^\|\s*\d+\s*\|/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  if (rows.length !== ROWS.length) problems.push(`${TABLE} 2.2 has ${rows.length} numbered rows, this check knows ${ROWS.length}`);
  ROWS.forEach((want, i) => {
    const got = rows[i];
    if (!got) return;
    const [num, outcome, dev, qa] = got;
    if (num !== String(i + 1)) problems.push(`${TABLE} 2.2 row ${i + 1} is numbered ${num}`);
    if (outcome !== want.outcome) problems.push(`${TABLE} 2.2 row ${i + 1}'s outcome changed: "${outcome}"; this check knows "${want.outcome}"`);
    if (dev !== want.dev) problems.push(`${TABLE} 2.2 row ${i + 1}: review-gate words are "${dev}", this check knows "${want.dev}"`);
    if (qa !== want.qa) problems.push(`${TABLE} 2.2 row ${i + 1}: greenlight words are "${qa}", this check knows "${want.qa}"`);
  });
  for (const must of ['the first that matches gives the verdict', 'Exactly half is not more than half.']) {
    if (!flat(scope[TABLE]).includes(must)) problems.push(`${TABLE} 2.2 no longer says "${must}"`);
  }
}

// 2. The model on the scenarios.
const print = process.argv.includes('--print');
for (const s of SCENARIOS) {
  const got = row(s.run);
  if (got !== s.row) problems.push(`scenario "${s.name}": the model gives row ${got}, expected row ${s.row}`);
  if (print) console.log(`row ${got}  ${ROWS[got - 1].dev} / ${ROWS[got - 1].qa}  <- ${s.name}`);
}

// 2b. The classification: the invariants over every combination of events, the event scenarios, and the
// texts that must name what the model returns.
const combos = [{}];
for (const [k, vals] of Object.entries(EVENTS)) combos.splice(0, combos.length, ...combos.flatMap((c) => vals.map((v) => ({ ...c, [k]: v }))));
const returned = new Set();
for (const e of combos) {
  const c = classify(e);
  returned.add(c);
  const say = JSON.stringify(e);
  if (PASSED.includes(c) && !passSeen(e)) problems.push(`classify(${say}) gives '${c}', counted as passed, with no pass among its events`);
  if (c === 'flaky' && !(passSeen(e) && failSeen(e))) problems.push(`classify(${say}) gives 'flaky' without a fail and a pass, both seen`);
  if (e.run === 'fail' && e.rerun === 'passed' && e.investigation === 'condition' && ['not-run', 'none'].includes(e.cond) && c !== 'unchecked') problems.push(`classify(${say}) gives '${c}': the only pass was seen without the condition the failure needs, so it is 'unchecked'`);
  if (e.run === 'fail' && ['not-run', 'stack-down', 'blocked'].includes(e.rerun) && c !== 'unchecked') problems.push(`classify(${say}) gives '${c}': a run ❌ whose re-check never ran is 'unchecked'`);
}
for (const e of combos.filter((x) => x.investigation === 'none' && x.cond === 'none' && x.second === 'none')) {
  const c = classifyLite(e);
  if (PASSED.includes(c) && !passSeen(e)) problems.push(`classifyLite(${JSON.stringify(e)}) gives '${c}', counted as passed, with no pass among its events`);
  // A lite ❌ and a heavy run ❌ with the same re-run are the same category (lite has no investigation).
  if (e.run === 'fail' && e.rerun !== 'passed' && c !== classify(e)) problems.push(`classifyLite(${JSON.stringify(e)}) gives '${c}', heavy's classify() '${classify(e)}', for the same events`);
}
for (const s of EVENT_SCENARIOS) {
  const its = s.items.map((i) => ({ stated: i.stated, result: i.lite ? classifyLite(i) : classify(i) }));
  const got = row({ items: its, defects: s.defects });
  if (got !== s.row) problems.push(`event scenario "${s.name}": ${its.map((i) => i.result).join(', ')} gives row ${got}, expected row ${s.row}`);
  if (print) console.log(`row ${got}  ${ROWS[got - 1].dev} / ${ROWS[got - 1].qa}  <- ${s.name} (${its.map((i) => i.result).join(', ')})`);
}
{
  const becomes = place(CLASSIFY_PLACES[0], text[HEAVY]);
  const rows = (becomes || '').split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*(Kind|---)/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  if (becomes && !rows.length) problems.push(`${HEAVY} step 3: the table of what a failure becomes is gone`);
  for (const [cat, word] of Object.entries(SUBLINE)) {
    if (!returned.has(cat)) continue;
    if (!rows.some((r) => (r[1] || '').startsWith(word))) problems.push(`${HEAVY} step 3: classify() returns '${cat}' and the table of what a failure becomes has no ${word}\` row`);
  }
  for (const r of rows) {
    const [kind = '', sub = '', verdict = ''] = r;
    if (sub.startsWith('`flaky') && /not tested|never ran|not re-run/.test(sub)) problems.push(`${HEAVY} step 3: a \`flaky\` row admits a re-run that was not tested: "${kind}"`);
    if (sub.startsWith('`flaky') && /never ran|could not run/.test(kind) && (!/✅/.test(kind) || /disputed|⬜/.test(kind))) problems.push(`${HEAVY} step 3: a \`flaky\` row for a failure whose re-check never ran, with no run whose pass nothing contradicts: "${kind}"`);
    if (sub.startsWith('`not re-checked') && !/untested|pass not confirmed/.test(verdict)) problems.push(`${HEAVY} step 3: a \`not re-checked\` row is not counted untested: "${kind}"`);
  }
  // The clauses that say what a re-check that never ran becomes, read by meaning: each must say
  // `not re-checked`, and none may make it flaky ("never flaky" aside), wherever it is worded.
  const clauses = (t) => flat(t || '').split(/(?<=\.) (?=[A-Z])|; /);
  // "flaky" said as a refusal ("never flaky", "not flaky", "rather than flaky", "instead of flaky") is not
  // the item made flaky. A trigger clause is read with the clause or sentence after it, so a rule split in
  // two ("... was never re-checked. It keeps its ❌ as `not re-checked`") reads as one.
  const flakyWord = (c) => /\bflaky\b/.test(c.replace(/`flaky[^`]*`/g, '').replace(/\b(?:never|not|rather than|instead of|nor)\s+(?:(?:be|been|is|counted|treated|marked|read|labelled|called|made|as|a)\s+){0,3}flaky\b/g, ''));
  const mustSay = (where, t, trigger, what) => {
    const cs = clauses(t);
    const at = cs.map((c, i) => (trigger.test(c) ? i : -1)).filter((i) => i >= 0);
    if (t && !at.length) problems.push(`${where}: no longer says what ${what} becomes`);
    for (const i of at) {
      const c = cs[i];
      const read = /`not re-checked/.test(c) ? [c] : [c, cs[i + 1] || ''];
      if (!read.some((x) => /`not re-checked/.test(x)) || read.some(flakyWord)) problems.push(`${where}: ${what} is not \`not re-checked\` (or is flaky): "${read.join(' ').trim()}"`);
    }
  };
  const onReturn = becomes && becomes.slice(becomes.indexOf('**On return**'));
  mustSay(`${HEAVY} step 3, On return`, onReturn, /for the blind re-run of a run ❌/, 'a run ❌ whose blind re-run ended in ⬜');
  mustSay(`${HEAVY} step 3, On return`, onReturn, /⬜ for the re-run with a missed condition/, 'a run ❌ whose re-run with a missed condition never ran');
  if (!rows.some((r) => (r[1] || '').startsWith('`not re-checked') && /missed condition/.test(r[0] || ''))) problems.push(`${HEAVY} step 3: no \`not re-checked\` row for a missed condition whose re-run never ran`);
  if (!rows.some((r) => (r[1] || '').startsWith('`flaky') && /unless the missed-condition row below fits/.test(r[0] || ''))) problems.push(`${HEAVY} step 3: the first \`flaky\` row fits a missed condition whose re-run never ran`);
  if (becomes && /instead flaky/.test(flat(becomes))) problems.push(`${HEAVY} step 3: On return makes a re-check that never ran flaky`);
  const weigh = place(CLASSIFY_PLACES[1], text[HEAVY]) || '';
  const bulletOf = (start) => { const at = weigh.indexOf(start); if (at < 0) return null; const rest = weigh.slice(at + 2); const end = rest.search(/\n- \*\*/); return end < 0 ? weigh.slice(at) : weigh.slice(at, at + 2 + end); };
  const everyFail = bulletOf('- **Every ❌:**');
  const everyBlocked = bulletOf('- **Every ⬜:**');
  const everyThin = bulletOf('- **Every thin ✅:**');
  for (const [n, b] of [['Every ❌', everyFail], ['Every ⬜', everyBlocked], ['Every thin ✅', everyThin]]) if (b === null) problems.push(`${HEAVY} step 3: the ${n} bullet is gone`);
  mustSay(`${HEAVY} step 3, Every ❌`, everyFail, /re-run never ran|re-check never ran|re-run could not run/, 'a run ❌ whose re-run never ran');
  mustSay(`${HEAVY} step 3, Every ❌`, everyFail, /re-run with the condition that never ran/, 'a run ❌ whose re-run with a missed condition never ran');
  mustSay(`${HEAVY} step 3, Every ⬜`, everyBlocked, /second run that could not run|second run could not run/, 'a ⬜ the audit failed once with a second run that could not run');
  mustSay(`${HEAVY} step 3, Every thin ✅`, everyThin, /re-run never ran|re-run could not run/, 'a thin ✅ whose re-run never ran');
  // A disputed ✅ or a ⬜ that the audit failed once, with a second run that could not run, takes the audit's
  // ❌ with `not re-checked`: step 7 counts it by that mark, so the mark must be the ❌, never a ✅ left as run.
  const dispute = place(CLASSIFY_PLACES[5], text[HEAVY]);
  if (!dispute) problems.push(`${HEAVY} step 6: the text on a disputed ✅ is gone`);
  mustSay(`${HEAVY} step 6, a disputed ✅`, dispute, /second run (?:that )?could not run/, 'a disputed ✅ the audit failed once with a second run that could not run');
  for (const c of clauses(dispute)) if (/second run (?:that )?could not run/.test(c) && !/the audit's ❌/.test(c)) problems.push(`${HEAVY} step 6: a disputed ✅ whose second run could not run does not take the audit's ❌, so step 7 would count it as passed: "${c}"`);
  if (becomes && !/for an item the run did not fail, takes the audit's ❌ as its mark/.test(flat(becomes))) problems.push(`${HEAVY} step 3: the table no longer gives an item the run did not fail the audit's ❌ as its mark`);
  if (!rows.some((r) => (r[1] || '').startsWith('`not re-checked') && /disputed ✅/.test(r[0] || ''))) problems.push(`${HEAVY} step 3: no \`not re-checked\` row names a disputed ✅ whose second run could not run`);
  for (const [where, t] of [[`${HEAVY} step 3, Two reproductions`, becomes], [`${RUN_BRIEF} REPEAT ON FAIL`, place(CLASSIFY_PLACES[2], text[RUN_BRIEF])]]) {
    if (t && !/`- Second run: not run \(<the error>\)`/.test(flat(t))) problems.push(`${where}: no longer gives \`- Second run: not run (<the error>)\` for a second run that could not run`);
    if (t && !/\(once, second run not run\)/.test(flat(t))) problems.push(`${where}: no longer gives the \`(once, second run not run)\` clause`);
  }
  const step7 = flat(scope[HEAVY] || '');
  const bullet = (term) => (step7.match(new RegExp(`- \\*\\*${term}\\.\\*\\*(.*?)(?= - \\*\\*|$)`)) || [])[1] || '';
  const untestedB = bullet('Untested');
  const passedB = bullet('Passed');
  if (!/disputed ✅ that the audit failed once/.test(untestedB)) problems.push(`${HEAVY} step 7: Untested no longer names the disputed ✅ that took the audit's ❌`);
  if (!/❌ that keeps `not re-checked` \(step 0[^)]*step 3/.test(untestedB)) problems.push(`${HEAVY} step 7: Untested no longer names a ❌ that keeps \`not re-checked\` by step 0 and step 3`);
  if (!/`flaky`/.test(passedB)) problems.push(`${HEAVY} step 7: Passed no longer names a \`flaky\` item`);
  for (const sentence of passedB.split(/(?<=\.) /)) if (/❌[^.]*not re-checked|disputed ✅|audit's ❌/.test(sentence) && !/\bnever\b|\bnot counted\b/.test(sentence)) problems.push(`${HEAVY} step 7: Passed counts a ❌ that keeps \`not re-checked\`, or the disputed ✅ that took the audit's ❌: "${sentence}"`);
  const liteBlocked = place(CLASSIFY_PLACES[4], text[LITE_SKILL]);
  if (liteBlocked && !/the case stays ⬜/.test(liteBlocked)) problems.push(`${LITE_SKILL} step 5: a re-run ⬜ no longer leaves the case ⬜ (classifyLite() says untested)`);
  const litePassed = place(CLASSIFY_PLACES[3], text[LITE_SKILL]);
  // A case that failed once and passed on its re-run can be the only reason the verdict is not the plain pass
  // word, and the clause is the only part of lite's final message that can say so.
  const liteClause = (flat(text[LITE]).match(/The clause after the words counts, in this order:(.*?)When the reader changes a label/) || [])[1] || '';
  if (!/each case that failed once and passed on its re-run, with what the first run saw/.test(liteClause)) problems.push(`${LITE} 1: the verdict's clause no longer names a case that failed once and passed on its re-run, with what the first run saw`);
  if (!/\*\*Verdict \(suggested\):\*\* <[^\n]*each failure seen once/.test(text[LITE])) problems.push(`${LITE} 9.1: the Verdict line no longer lists each failure seen once`);
  if (litePassed && !/Failed once, passed on re-run/.test(litePassed)) problems.push(`${LITE_SKILL} step 5: a re-run ✅ no longer goes under "Failed once, passed on re-run" (classifyLite() says flaky)`);
}

// 3. The stored texts, block for block, and the pointers.
const current = {};
for (const p of PLACES) {
  const got = place(p, text[p.file]);
  if (got === null) { problems.push(`${p.file}: the ${p.name} text is gone (it starts "${p.start}")`); continue; }
  current[p.name] = blocks(got);
}
if (process.argv.includes('--write')) {
  writeFileSync(path.join(root, STORE), `${JSON.stringify(current, null, 2)}\n`);
  console.log(`wrote ${STORE}: read its diff before you commit it`);
}
const stored = existsSync(path.join(root, STORE)) ? JSON.parse(readFileSync(path.join(root, STORE), 'utf8')) : {};
for (const p of PLACES) {
  const now = current[p.name];
  const then = stored[p.name];
  if (!now) continue;
  if (!then) { problems.push(`${STORE} holds no copy of the ${p.name} text: run --write and read the diff`); continue; }
  const left = [...then];
  for (const b of now) {
    const i = left.indexOf(b);
    if (i >= 0) left.splice(i, 1);
    else problems.push(`${p.file} (${p.name}): a block not in ${STORE}, added or changed: "${b}"`);
  }
  for (const b of left) problems.push(`${p.file} (${p.name}): a block of ${STORE} is gone or changed: "${b}"`);
}
for (const [f, s] of [[HEAVY, scope[HEAVY]], [LITE, scope[LITE]], ['docs/DESIGN.md', read('docs/DESIGN.md')]]) {
  if (s && !flat(s).includes('`comment-formats.md` 2.2')) problems.push(`${f} no longer points to \`comment-formats.md\` 2.2`);
}

// 4. lite-test's Source values.
const known = [...LITE_SOURCES.stated, ...LITE_SOURCES.not];
const values = (line) => line.split(' / ').map((v) => v.replace(/\s*\(<[^>]*>\)$/, '').replace(/^acceptance criterion <group>$/, 'acceptance criterion').replace(/^added: reason$/, 'added: <reason>').trim());
const lists = [
  [LITE_SKILL, /^- Source: (.*)$/m],
  [LITE, /Source: <(ticket plan .*?written from the diff)>/],
];
for (const [f, re] of lists) {
  const m = re.exec(text[f]);
  if (!m) { problems.push(`${f}: its list of Source values is gone`); continue; }
  const got = values(m[1]);
  for (const v of got) if (!known.includes(v)) problems.push(`${f}: Source value "${v}" is not in this check: mark it stated or not in LITE_SOURCES`);
  for (const v of known) if (!got.includes(v)) problems.push(`${f}: Source value "${v}" is gone from its list`);
}
const stated = (current['lite verdict'] || []).find((b) => b.startsWith('- **Stated**'));
if (stated) for (const v of LITE_SOURCES.not) if (!stated.includes(`\`${v}\``)) problems.push(`${LITE}: the Stated term no longer names \`${v}\` as not stated`);

// 5. Verdict lines in the guarded places.
for (const g of GUARDED) {
  const s = g.from ? scope[g.file] : text[g.file];
  if (!s) continue;
  const allowed = KNOWN_LINES[g.file] || [];
  for (const line of s.split('\n')) {
    if (!VERDICT_MENTION.test(line) || allowed.includes(line.trim())) continue;
    problems.push(`${g.file}${g.from ? ` (section "${g.from.trim()}")` : ''}: a line names a verdict that this check does not know, so it may restate a rule of the table: "${line.trim()}". Point to comment-formats.md 2.2 instead, or add the line to KNOWN_LINES on purpose`);
  }
}

// 6. No second verdict table.
const generated = generatedCopies(root);
const sources = [...walk(path.join(root, 'shared')), ...walk(path.join(root, PLUGIN)), ...walk(path.join(root, 'docs'))]
  .map((f) => path.relative(root, f).split(path.sep).join('/'))
  .filter((f) => f.endsWith('.md') && !generated.has(f));
for (const f of [...sources, 'README.md']) {
  read(f).split('\n').forEach((line, i) => {
    if (!line.trimStart().startsWith('|')) return;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim().replace(/^`(.*)`$/, '$1').replace(/^\*\*(.*)\*\*$/, '$1'));
    if (!cells.some((c) => ALL_WORDS.includes(c))) return;
    if (f === TABLE && scope[TABLE] && scope[TABLE].includes(line)) return;
    problems.push(`${f}:${i + 1} holds a verdict table row; the one table is ${TABLE} 2.2, point to it instead`);
  });
}

if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log(`verdict check passed: ${ROWS.length} rows, ${PLACES.length} stored texts, ${SCENARIOS.length} scenarios, ${EVENT_SCENARIOS.length} event scenarios over ${combos.length} event combinations, ${known.length} lite sources, ${sources.length + 1} files read`);
