#!/usr/bin/env node
// Keep the one verdict table and the files that point to it aligned (comment-formats.md 2.2).
//
//   node tools/verdict-check.mjs           check, print problems, exit 1 on any
//   node tools/verdict-check.mjs --print   also print each scenario and the words it gets
//
// What it checks, on the sources only (the sync check proves the copies equal them):
// 1. shared/references/comment-formats.md 2.2 holds one ordered table of five rows, with these words, in
//    this order, and each row's outcome names its conditions (ROWS below).
// 2. A model of that table gives the expected words for each scenario of SCENARIOS. The model is this file's
//    reading of the table, not the table's text: when a row changes, change ROWS, the model and the
//    scenarios with it, on purpose.
// 3. heavy-test's audit step 7, lite-test's output.md 1 and docs/DESIGN.md point to the table, and the two
//    runs each say what "stated" means for them.
// 4. No other instruction file or doc holds a second verdict table: a table cell that is only a verdict's
//    words. Re-test rounds keep their own lists, as the table says, and they are bullets, not tables.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN, generatedCopies } from './manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TABLE_FILE = 'shared/references/comment-formats.md';
const read = (f) => readFileSync(path.join(root, f), 'utf8');

// The table's rows, first match wins: the words for `review-gate` and `greenlight`, and phrases the row's
// outcome must hold, so a row that changes meaning without a change here fails.
const ROWS = [
  { dev: 'Fix before review', qa: 'Return to author', must: ['Blocker or Serious'] },
  { dev: 'none, nothing could be tested', qa: 'none, nothing could be tested', must: ['Nothing could be tested', 'no item passed', 'no defect', 'not confirmed'] },
  { dev: 'none, most of the change could not be tested', qa: 'none, most of the change could not be tested', must: ['more than half of the stated items', 'more than half of all items'] },
  { dev: 'Ready for review with notes', qa: 'Greenlight with notes', must: ['Only Minors', 'not confirmed', 'at least one item passed and a stated item stayed untested'] },
  { dev: 'Ready for review', qa: 'Greenlight', must: ['No defect', 'at least one item passed', 'every stated item tested'] },
];
const ALL_WORDS = [...new Set(ROWS.flatMap((r) => [r.dev, r.qa]))];

// The model of the table. An item is { stated, result: 'pass' | 'fail' | 'untested' }; defects are labels;
// unconfirmed counts failures seen but not confirmed.
function row({ items, defects = [], unconfirmed = 0 }) {
  const passed = items.filter((i) => i.result === 'pass').length;
  const stated = items.filter((i) => i.stated);
  const untested = (list) => list.filter((i) => i.result === 'untested').length;
  const most = (list) => list.length > 0 && untested(list) > list.length / 2; // exactly half is not more than half
  if (defects.some((d) => d === 'blocker' || d === 'serious')) return 1;
  if (passed === 0 && defects.length === 0 && unconfirmed === 0) return 2;
  if (most(stated) || most(items)) return 3;
  if (defects.length > 0 || unconfirmed > 0 || (passed > 0 && untested(stated) > 0)) return 4;
  return 5;
}

const items = (spec) => spec.split(' ').map((w) => ({ stated: w[0] === 'S', result: { P: 'pass', F: 'fail', U: 'untested' }[w[1]] }));
// S = stated, E = extra (not stated); P pass, F fail, U untested (ends ⬜).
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
  { name: 'nothing passed, one failure not confirmed', run: { items: items('SF SU'), unconfirmed: 1 }, row: 4 },
];

// The rows of the table under the 2.2 heading.
function tableRows(text) {
  const start = text.indexOf('### 2.2 Verdict words');
  if (start < 0) return { error: `${TABLE_FILE} has no "### 2.2 Verdict words" heading` };
  const rest = text.slice(start + 1);
  const end = rest.search(/\n#{2,3} /);
  const section = end < 0 ? rest : rest.slice(0, end);
  const rows = section.split('\n').filter((l) => /^\|\s*\d+\s*\|/.test(l))
    .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  return { section, rows };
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
const text = read(TABLE_FILE);
const { error, section, rows } = tableRows(text);
if (error) problems.push(error);
else {
  if (!/first\s+that\s+matches/.test(section)) problems.push(`${TABLE_FILE} 2.2 no longer says the first row that matches gives the verdict`);
  if (!/Exactly half is not more than half/.test(section)) problems.push(`${TABLE_FILE} 2.2 no longer says exactly half is not more than half`);
  if (rows.length !== ROWS.length) problems.push(`${TABLE_FILE} 2.2 has ${rows.length} numbered rows, expected ${ROWS.length}`);
  ROWS.forEach((want, i) => {
    const got = rows[i];
    if (!got) return;
    const [num, outcome, dev, qa] = got;
    if (num !== String(i + 1)) problems.push(`${TABLE_FILE} 2.2 row ${i + 1} is numbered ${num}`);
    if (dev !== want.dev) problems.push(`${TABLE_FILE} 2.2 row ${i + 1}: review-gate words are "${dev}", expected "${want.dev}"`);
    if (qa !== want.qa) problems.push(`${TABLE_FILE} 2.2 row ${i + 1}: greenlight words are "${qa}", expected "${want.qa}"`);
    for (const m of want.must) if (!outcome.includes(m)) problems.push(`${TABLE_FILE} 2.2 row ${i + 1}: its outcome no longer says "${m}"`);
  });
}

const print = process.argv.includes('--print');
for (const s of SCENARIOS) {
  const got = row(s.run);
  if (got !== s.row) problems.push(`scenario "${s.name}": the model gives row ${got}, expected row ${s.row}`);
  if (print) console.log(`row ${got}  ${ROWS[got - 1].dev} / ${ROWS[got - 1].qa}  <- ${s.name}`);
}

// The files that define a run's terms point to the table and say what "stated" means.
const POINTERS = [
  { file: 'shared/references/phase-3-audit.md', from: '## 7. ', needs: ['`comment-formats.md` 2.2', '**Stated.**'] },
  { file: `${PLUGIN}/skills/lite-test/references/output.md`, from: '## 1. ', needs: ['`comment-formats.md` 2.2', '**Stated**'] },
  { file: 'docs/DESIGN.md', from: null, needs: ['`comment-formats.md` 2.2'] },
];
for (const p of POINTERS) {
  let body = read(p.file);
  if (p.from) {
    const at = body.indexOf(`\n${p.from}`);
    if (at < 0) { problems.push(`${p.file} has no heading starting "${p.from}"`); continue; }
    const rest = body.slice(at + 1);
    const end = rest.slice(1).search(/\n## /);
    body = end < 0 ? rest : rest.slice(0, end + 1);
  }
  for (const n of p.needs) if (!body.includes(n)) problems.push(`${p.file}${p.from ? ` (section "${p.from.trim()}")` : ''} no longer holds ${n}`);
}

// No second verdict table anywhere else in the sources.
const generated = generatedCopies(root);
const sources = [...walk(path.join(root, 'shared')), ...walk(path.join(root, PLUGIN)), ...walk(path.join(root, 'docs'))]
  .map((f) => path.relative(root, f).split(path.sep).join('/'))
  .filter((f) => f.endsWith('.md') && !generated.has(f));
for (const f of [...sources, 'README.md']) {
  read(f).split('\n').forEach((line, i) => {
    if (!line.trimStart().startsWith('|')) return;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim().replace(/^`(.*)`$/, '$1').replace(/^\*\*(.*)\*\*$/, '$1'));
    if (!cells.some((c) => ALL_WORDS.includes(c))) return;
    if (f === TABLE_FILE && section && section.includes(line)) return;
    problems.push(`${f}:${i + 1} holds a verdict table row; the one table is ${TABLE_FILE} 2.2, point to it instead`);
  });
}

if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log(`verdict check passed: ${ROWS.length} rows, ${SCENARIOS.length} scenarios, ${sources.length + 1} files read`);
