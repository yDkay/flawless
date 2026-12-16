#!/usr/bin/env node
// Keep the one verdict table and the files that point to it aligned (comment-formats.md 2.2).
//
//   node tools/verdict-check.mjs           check, print problems, exit 1 on any
//   node tools/verdict-check.mjs --print   also print each scenario and the words it gets
//   node tools/verdict-check.mjs --write   store the texts below as they now read (tools/verdict-texts.json)
//
// It reads the sources only (the sync check proves the copies equal them):
// 1. The texts that decide a verdict (PLACES): comment-formats.md 2.2, heavy-test's audit step 7 up to the
//    rulings and its step 0 paragraph on items left `not re-checked`, and lite-test's verdict bullet in
//    output.md 1. Each is split into blocks (a bullet, a table row, a paragraph), and every block must match
//    the copy in tools/verdict-texts.json: a changed, added or removed block fails. After a change made on
//    purpose, run --write and read the diff of that file before committing it.
// 2. The table's rows hold the words ROWS gives, and a model of the table (row(), below) gives the expected
//    row for each scenario of SCENARIOS. The model is this file's reading of the rows: change it with them.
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

// The texts that decide a verdict, each from the text it starts with to the text it ends before.
const PLACES = [
  { name: 'table', file: TABLE, start: '### 2.2 Verdict words', end: '\n## 3. ' },
  { name: 'heavy step 7', file: HEAVY, start: '## 7. The verdict table', end: '\n**The rulings.**' },
  { name: 'heavy step 0, not re-checked', file: HEAVY, start: 'When your dispatch says `STACK: down`', end: '\n\n' },
  { name: 'lite verdict', file: LITE, start: '- **A suggested verdict.**', end: '\n- **One set of bugfix prompts' },
];
const STORE = 'tools/verdict-texts.json';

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
console.log(`verdict check passed: ${ROWS.length} rows, ${PLACES.length} stored texts, ${SCENARIOS.length} scenarios, ${known.length} lite sources, ${sources.length + 1} files read`);
