#!/usr/bin/env node
// Keep the one verdict table and the files that point to it aligned (comment-formats.md 2.2).
//
//   node tools/verdict-check.mjs           check, print problems, exit 1 on any
//   node tools/verdict-check.mjs --print   also print each scenario and the words it gets
//
// It reads the sources only (the sync check proves the copies equal them), and holds a copy of every text that
// decides a verdict, so an edit to one of them fails here until this file is changed with it, on purpose:
// 1. comment-formats.md 2.2: the table's five rows, word for word (ROWS), and its shared terms (TERMS).
// 2. A model of the table (row(), below) gives the expected words for each scenario of SCENARIOS. The model is
//    this file's reading of the rows, not a parse of them: change it with ROWS.
// 3. heavy-test's audit step 7 and lite-test's output.md 1 define their terms word for word (TERMS), and
//    point to the table. docs/DESIGN.md points to it too.
// 4. lite-test's case sources: the Source values its SKILL.md and output.md list are exactly LITE_SOURCES,
//    each marked stated or not, and the Stated term names the ones that are not.
// 5. In the guarded places (GUARDED), every line that names a verdict is one this file knows (KNOWN_LINES).
// 6. No other source file holds a verdict table: a table cell that is only a verdict's words.
// What it cannot catch: a rule restated without verdict words ("a blocked case does not count") outside the
// stored terms, a change of meaning in a file it does not guard, and a run that does not follow its documents.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN, generatedCopies } from './manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TABLE = 'shared/references/comment-formats.md';
const HEAVY = 'shared/references/phase-3-audit.md';
const LITE = `${PLUGIN}/skills/lite-test/references/output.md`;
const LITE_SKILL = `${PLUGIN}/skills/lite-test/SKILL.md`;
const RUN = 'shared/references/phase-2-run.md';
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const flat = (s) => s.replace(/\s+/g, ' ').trim();

// The table, row for row: its outcome and its words for `review-gate` and `greenlight`.
const ROWS = [
  { outcome: 'Any Blocker or Serious defect', dev: 'Fix before review', qa: 'Return to author' },
  { outcome: 'Nothing could be tested: no item passed and no defect, whether or not a failure was seen but not confirmed', dev: 'none, nothing could be tested', qa: 'none, nothing could be tested' },
  { outcome: 'Most of the change not tested: more than half of the stated items untested, or more than half of all items untested', dev: 'none, most of the change could not be tested', qa: 'none, most of the change could not be tested' },
  { outcome: 'Only Minors; or at least one item passed and a failure was seen but not confirmed (not re-checked, or failed once and passed on its re-run); or at least one item passed and a stated item stayed untested', dev: 'Ready for review with notes', qa: 'Greenlight with notes' },
  { outcome: 'No defect, at least one item passed, and every stated item tested', dev: 'Ready for review', qa: 'Greenlight' },
];
const ALL_WORDS = [...new Set(ROWS.flatMap((r) => [r.dev, r.qa]))];

// The bullets that define a term, word for word, by the file and the bold words the bullet starts with.
const TERMS = [
  [TABLE, 'Untested', 'is an item that ends ⬜, and an item seen failing whose re-check could not run (each run says how it marks that). Untested is never failed: it alone never gives row 1.'],
  [TABLE, 'A stated item', 'is one whose behavior the ticket, the PR, a commit or doc, or a test plan states. Each run says how its items show that.'],
  [TABLE, 'A pass word needs a pass.', 'Rows 4 and 5 need at least one item that passed, or a confirmed Minor, which shows the behavior working apart from that flaw. Failures seen but not confirmed, with nothing passed, are row 2, and its clause lists them.'],
  [TABLE, 'A defect', "is one the run counts: a full run's confirmed claim sheets, lite-test's filed defects by their suggested labels. A defect two items share counts once."],
  [HEAVY, 'Untested.', 'An item that ends ⬜, and a ❌ that keeps `not re-checked` (still untestable, as step 0 says for a stack that is down). A ✅ that keeps `not re-checked`, and a `flaky` item, count as tested.'],
  [HEAVY, 'Stated.', 'An item whose `Source:` is the ticket, the PR, or a commit or doc, or that carries a plan tag.'],
  [LITE, 'Untested', 'is a case that ends ⬜, a ❌ whose re-run could not run included, as `SKILL.md` step 5 leaves it.'],
  [LITE, 'Stated', "is every case except one whose `Source:` line is `added: <reason>` (a page's added case included) or `written from the diff`: a plan's case, a criterion's, and a case written from what the ticket, the PR, a commit or a doc describes, in plain prose too. A case that is not stated still counts among all cases."],
];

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
    'file makes the verdict at least "with notes", it means row 4 of that',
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
// 'unchecked' (seen failing, its re-check could not run: untested, and a failure not confirmed), or 'flaky'
// (failed once and passed on its re-run: tested, a failure not confirmed, not a pass).
function row({ items, defects = [] }) {
  const passed = items.filter((i) => i.result === 'pass').length;
  const unconfirmed = items.filter((i) => i.result === 'unchecked' || i.result === 'flaky').length;
  const isUntested = (i) => i.result === 'untested' || i.result === 'unchecked';
  const stated = items.filter((i) => i.stated);
  const most = (list) => list.length > 0 && list.filter(isUntested).length > list.length / 2; // exactly half is not more
  if (defects.some((d) => d === 'blocker' || d === 'serious')) return 1;
  if (passed === 0 && defects.length === 0) return 2;
  if (most(stated) || most(items)) return 3;
  if (defects.length > 0 || (passed > 0 && (unconfirmed > 0 || stated.some(isUntested)))) return 4;
  return 5;
}

// S = stated, E = extra (not stated); then P pass, F fail, U untested, N not re-checked, K flaky.
const RESULT = { P: 'pass', F: 'fail', U: 'untested', N: 'unchecked', K: 'flaky' };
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
  { name: 'nothing passed, one flaky failure', run: { items: items('SK SU') }, row: 2 },
  { name: 'one pass, one failure not re-checked', run: { items: items('SP SN') }, row: 4 },
  { name: 'one pass, two stated failures not re-checked', run: { items: items('SP SN SN') }, row: 3 },
  { name: 'only a Minor, nothing passed', run: { items: items('SF'), defects: ['minor'] }, row: 4 },
];

// The text of a section: from a heading that starts with `from` to the next heading of its level.
function section(text, from, level) {
  const at = text.indexOf(`\n${from}`);
  if (at < 0) return null;
  const rest = text.slice(at + 1);
  const end = rest.slice(1).search(new RegExp(`\\n#{2,${level}} `));
  return end < 0 ? rest : rest.slice(0, end + 1);
}

// The text of the bullet that starts with `- **<bold>**`, up to the next bullet or blank line.
function bullet(text, bold) {
  const lines = text.split('\n');
  const i = lines.findIndex((l) => l.trimStart().startsWith(`- **${bold}**`));
  if (i < 0) return null;
  const indent = lines[i].length - lines[i].trimStart().length;
  const out = [lines[i].trimStart().slice(`- **${bold}**`.length)];
  for (const l of lines.slice(i + 1)) {
    const ind = l.length - l.trimStart().length;
    if (!l.trim() || (l.trimStart().startsWith('- ') && ind <= indent)) break;
    out.push(l);
  }
  return flat(out.join(' '));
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
const text = { [TABLE]: read(TABLE), [HEAVY]: read(HEAVY), [LITE]: read(LITE), [LITE_SKILL]: read(LITE_SKILL), [RUN]: read(RUN) };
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

// 3. The terms, word for word, and the pointers.
for (const [f, bold, want] of TERMS) {
  if (!scope[f]) continue;
  const got = bullet(scope[f], bold);
  if (got === null) problems.push(`${f}: no "- **${bold}**" bullet where the verdict terms are`);
  else if (got !== want) problems.push(`${f}: the "${bold}" term changed: "${got}"; this check knows "${want}"`);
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
const stated = scope[LITE] && bullet(scope[LITE], 'Stated');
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
console.log(`verdict check passed: ${ROWS.length} rows, ${TERMS.length} terms, ${SCENARIOS.length} scenarios, ${known.length} lite sources, ${sources.length + 1} files read`);
