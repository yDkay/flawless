#!/usr/bin/env node
// Keep one route for each run situation that two instruction texts once sent two ways, or to an end the run
// does not have (the recheck of 2026-12-16: R04 and the page 9 note, and the heavy sign-in's ready status).
//
//   node tools/route-check.mjs           check, print problems, exit 1 on any
//
// Each rule names a situation, the text that routes it (a file, and the words its part starts with and the
// words it ends before, read with its spaces collapsed), the words that must be there and the words that
// must not. It reads sources only (the sync check proves the copies equal them). A rule fails when its text
// is gone, a must is missing or a must-not is back: then read the texts it names, and when the change was
// made on purpose and the situation still has one route, change the rule with it.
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

const RULES = [
  // R04: another user's account (a 401 or 403 the ready page rule does not take) blocks only that user's items.
  {
    name: "heavy phase 2: another user's account is ⬜ for that user's items, never `STATUS: stack`",
    file: P2, start: "- `ERROR`, or a ⬜, whose reason is a user's ready page failing", end: '- `ERROR <symptom> (Known failures',
    must: ["is that user's account", 'never a HOLD and never a pause', 're-seed <user> or fix its users.list entry', '`BLOCKED: ready page: <status> for <user>: account:', 'Only when that user is the default user'],
    not: ['A 401 or 403 the bullet does not take: return `STATUS: stack`'],
  },
  {
    name: 'heavy phase 2: a `: account` entry of `STACK:` sends none of that user\'s items',
    file: P2, start: 'Before step 2, check the ground once.', end: '## 2. Verify the checklist',
    must: ['An entry that ends `: account`'],
  },
  {
    name: "lead brief: `stack` covers the default user's ready page, never another user's account",
    file: LB, start: '## When you stop', end: '- `incomplete`:',
    must: ["the default user's ready page answers a 401 or 403", "Never for another user's account"],
  },
  {
    name: "stack.md: another user's account is no HOLD and no question",
    file: ST, start: '- **A ready page that answers an error.**', end: '- **Everything else**',
    must: ["for another user (a lead's `BLOCKED: ready page: <status> for <user>: account` line), no HOLD and no question"],
    not: ['otherwise it is Everything else (at step 0, a question naming a re-seed'],
  },
  {
    name: 'heavy SKILL.md: a `stack` return for the same reason is not sent a third time',
    file: HEAVY, start: '- `stack`: run the ground check', end: '- `incomplete`, a return',
    must: ['a second time for the same reason', 'is not sent a third time'],
  },
  {
    name: 'heavy: the `: account` form is carried to every later lead',
    file: DISPATCH, start: 'STACK: up', end: 'ALERTS:',
    must: [': migration <name> not applied | : account]'],
  },
  {
    name: "heavy audit: a user's ready page failing keeps that user's items `not re-checked`, never flaky",
    file: P3, start: "An `ERROR`, or a ⬜, whose reason is a user's ready page failing", end: 'Any other `ERROR <what>`',
    must: ['`not re-checked: ready page <status> for <user>`', 'never flaky'],
  },
  {
    name: "lite: an untaken 401 or 403 is that user's cases ⬜, no pause and no other re-dispatch",
    file: LITE, start: "| `ERROR`, or a ⬜, whose reason is a user's ready page failing", end: '| `ERROR <what>` with no row |',
    must: ["(that user's account): that user's cases are ⬜ at once", 'no pause and no other re-dispatch'],
  },
  {
    name: "lite stack.md: a user's account is never a pause",
    file: LITE_ST, start: '### A ready page that answers an error', end: '## Served code',
    must: ["is that user's account", 'never a pause'],
    not: ["otherwise it is the user's, with a re-seed"],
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
    must: ["performance.getEntriesByType('navigation')[0].responseStatus", 'answers 400 or more is a stack problem'],
  },
  {
    name: "run brief: the stack check before the first item reads the ready page's status",
    file: RB, start: 'Before the first item, also confirm the stack:', end: '## Reading code',
    must: ['answers below 400'],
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
  for (const m of r.not || []) if (part.includes(flat(m))) problems.push(`${r.file} (${r.name}): says again "${m}"`);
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
