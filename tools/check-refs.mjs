#!/usr/bin/env node
// Check that each numbered pointer from one instruction file to another lands on a real heading.
//
//   node tools/check-refs.mjs          check; exit 1 on a pointer that does not resolve and is not in
//                                      tools/known-broken-refs.txt, or on a line of that list that matches
//                                      no pointer that fails to resolve
//   node tools/check-refs.mjs --all    also print every pointer found, resolved or not, and the counts
//
// The sources read: shared/references/*.md, every skill's SKILL.md, and each skill's own files under
// references/ (not the copies tools/sync.mjs makes). A paragraph's lines are joined before the search, so a
// pointer broken over two lines is found; text inside a code fence (three or four backticks) and the
// frontmatter is skipped. The pointers checked, with a file name and a number in either order:
//
//   `comment-formats.md` 4.5    comment-formats.md section 8    `what-matters.md` 6.4 to 6.6
//   section 8 of `comment-formats.md`    step 0 of `SKILL.md`    6.6 of `comment-formats.md`
//   phase-4-report.md's section 7    `phase-3-audit.md` step 6
//   (a list or a range of plain numbers after the first: each number is checked)
//
// Left out, and counted by --all: a bare number with no file name ("(6.5)", "section 10"), which often
// means another file; a number in brackets after a file name ("`what-matters.md` (6.2)"), which as often
// means a section of the file it sits in; and an item of a numbered list ("`step-0.md` item 3"), which is
// no heading. Other forms are neither read nor counted (a range written with a hyphen, `x.md: 9`, a section
// sign): none is in the sources today. A pointer that names another skill's file ("heavy-test's `x.md` 8")
// is looked up by the rule below all the same, so it lands only when the reading skill has that file.
//
// A heading is a line outside a code fence that starts with #, then a number, or Step and a number:
// "## 4. The bug comment" is 4, "### 4.5 Why it's a bug" is 4.5, "## Step 3: ..." is 3, "## 5b. ..." is 5b.
// Where the file is looked up: for a pointer in a skill's own file, in that skill's folder. For a pointer in
// a shared source, in every skill the manifest sends that source to; it resolves when at least one of them
// has the file with that heading, and the skills that get the source and lack the file are printed as notes.
// Several file names exist in two versions across skills, so a file is never looked up by its name alone.
//
// tools/known-broken-refs.txt holds the pointers known not to resolve, one per line, tab-separated:
//   <source file>:<line>  <file> <number>  <reason>
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN, readManifest } from './manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KNOWN = 'tools/known-broken-refs.txt';
const all = process.argv.includes('--all');

const posix = (p) => p.split(path.sep).join('/');
function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().flatMap((e) => {
    const full = path.join(dir, e);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// ---------------------------------------------------------------------------------------------------------
// Reading a file: its lines outside the frontmatter and code fences, its headings, its paragraphs.

// Each line of the file, with null for a line inside the frontmatter or a code fence (the fence lines too).
function proseLines(text) {
  const lines = text.split('\n');
  const out = [];
  let fence = null;
  let front = lines[0] === '---';
  lines.forEach((line, i) => {
    if (front) {
      out.push(null);
      if (i > 0 && line === '---') front = false;
      return;
    }
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null;
      out.push(null);
      return;
    }
    // A backtick fence's opening line holds no other backtick: "```` ```text ````" is inline code.
    if (m && !(m[1][0] === '`' && m[2].includes('`'))) { fence = m[1]; out.push(null); return; }
    out.push(line);
  });
  return out;
}

const HEADING = /^#{1,6}\s+(?:Step\s+)?(\d+(?:\.\d+)*[a-z]?)(?=[.:)\s]|$)/i;
const headingCache = new Map();
function headings(file) {
  if (!headingCache.has(file)) {
    const set = new Set();
    for (const line of proseLines(readFileSync(file, 'utf8'))) {
      const m = line === null ? null : HEADING.exec(line);
      if (m) set.add(m[1].toLowerCase());
    }
    headingCache.set(file, set);
  }
  return headingCache.get(file);
}

// Paragraphs: runs of prose lines joined with a space. A blank line, a heading, a list item, a table row or
// a fence ends one, so a number that starts the next list item is never read as part of a pointer. As in
// Markdown, a numbered line breaks plain text only when its number is 1: inside a paragraph that is not a
// list item, "2) and return" is a wrapped line, and a pointer just before it is still read whole.
function paragraphs(text) {
  const out = [];
  let cur = null;
  const flush = () => { if (cur) out.push(cur); cur = null; };
  proseLines(text).forEach((line, i) => {
    if (line === null || !line.trim()) { flush(); return; }
    const numbered = /^\s*(\d+)[.)]\s/.exec(line);
    const starts = /^\s*(#{1,6}\s|[-*+]\s|\|)/.test(line) || (numbered && (!cur || cur.list || numbered[1] === '1'));
    if (starts) flush();
    if (!cur) cur = { text: '', starts: [], list: /^\s*([-*+]|\d+[.)])\s/.test(line) };
    if (cur.text) cur.text += ' ';
    cur.starts.push({ at: cur.text.length, line: i + 1 });
    cur.text += line.trim();
    if (/^\s*#{1,6}\s/.test(line)) flush();
  });
  flush();
  return out;
}
const lineAt = (para, index) => {
  let line = para.starts[0].line;
  for (const s of para.starts) if (s.at <= index) line = s.line;
  return line;
};

// ---------------------------------------------------------------------------------------------------------
// Finding pointers in a paragraph.

const NAME = String.raw`\`?(?:[\w.<>-]+\/)*([\w.-]+\.md)\`?`;
const NUM = String.raw`\d+(?:\.\d+)*[a-z]?`;
const END = String.raw`(?![\w>%\/-]|\.\d)`;
// A list or a range after the first number: plain numbers only, since "`x.md` 5, step 7" is step 7 inside 5.
const MORE = String.raw`(?:\s*(?:,\s*(?:and\s+|or\s+)?|\s+and\s+|\s+or\s+|\s+to\s+)${NUM}${END})*`;
const FORMS = [
  // `x.md` 4.5 | x.md section 8 | `x.md`, section 3 | `x.md` step 6, and a list or range after it
  { form: 'file then number', re: new RegExp(String.raw`${NAME},?\s+(?:sections?\s+|steps?\s+)?(${NUM}${END}${MORE})`, 'gi') },
  // section 8 of `x.md` | step 0 of `SKILL.md` | sections 2 and 3 of x.md
  { form: 'number then file', re: new RegExp(String.raw`\b(?:sections?|steps?)\s+(${NUM}${END}${MORE})\s+(?:of|in)\s+(?:the\s+)?${NAME}`, 'gi'), numFirst: true },
  // x.md's section 7 | x.md's step 3 | x.md's 4.5
  { form: "file's number", re: new RegExp(String.raw`${NAME}'s\s+(?:sections?\s+|steps?\s+)?(${NUM}${END}${MORE})`, 'gi') },
  // 6.6 of `x.md` (a dotted number, so "2 of the files" is not read as one)
  { form: 'number then file', re: new RegExp(String.raw`\b(\d+\.\d+[a-z]?${END}${MORE})\s+of\s+(?:the\s+)?${NAME}`, 'gi'), numFirst: true },
];
const LEFT_OUT = [
  { form: 'number in brackets after a file', re: new RegExp(String.raw`${NAME}\s*\((?:section\s+)?${NUM}\)`, 'gi') },
  { form: 'item of a numbered list', re: new RegExp(String.raw`${NAME}'?s?,?\s+items?\s+\d+`, 'gi') },
  { form: 'bare number in brackets', re: /\((\d+\.\d+[a-z]?)\)/g },
  { form: 'bare section number', re: /\bsection\s+\d+(?:\.\d+)*[a-z]?\b(?!\s+of\s)/gi },
];
const numbersIn = (s) => (s.match(new RegExp(NUM, 'gi')) || []).map((n) => n.toLowerCase());

// ---------------------------------------------------------------------------------------------------------

const manifest = readManifest(root);
const skills = readdirSync(path.join(root, PLUGIN, 'skills')).filter((s) => statSync(path.join(root, PLUGIN, 'skills', s)).isDirectory()).sort();
const generated = new Set();
for (const [rel, list] of Object.entries(manifest)) for (const s of list) generated.add(`${PLUGIN}/skills/${s}/${rel}`);

// Every file of a skill by its name: plugins/flawless/skills/<skill>/ and below.
const filesOf = new Map();
for (const s of skills) {
  const byName = new Map();
  for (const f of walk(path.join(root, PLUGIN, 'skills', s))) {
    const name = path.basename(f);
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(f);
  }
  filesOf.set(s, byName);
}

const sources = [];
for (const f of walk(path.join(root, 'shared', 'references'))) if (f.endsWith('.md')) sources.push(posix(path.relative(root, f)));
for (const s of skills) {
  const skillFile = `${PLUGIN}/skills/${s}/SKILL.md`;
  if (existsSync(path.join(root, skillFile))) sources.push(skillFile);
  for (const f of walk(path.join(root, PLUGIN, 'skills', s, 'references'))) {
    const rel = posix(path.relative(root, f));
    if (rel.endsWith('.md') && !generated.has(rel)) sources.push(rel);
  }
}

// The skills a source's pointers are looked up in.
function lookupSkills(source) {
  if (source.startsWith('shared/')) return manifest[source.slice('shared/'.length)] || [];
  return [source.slice(PLUGIN.length + 1).split('/')[1]];
}

const found = [];
const leftOut = {};
const notes = new Map();
for (const source of sources) {
  const where = lookupSkills(source);
  for (const para of paragraphs(readFileSync(path.join(root, source), 'utf8'))) {
    const taken = [];
    for (const { form, re, numFirst } of FORMS) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(para.text))) {
        const [start, end] = [m.index, m.index + m[0].length];
        if (taken.some(([a, b]) => start < b && end > a)) continue;
        taken.push([start, end]);
        const name = numFirst ? m[2] : m[1];
        const nums = numbersIn(numFirst ? m[1] : m[2]);
        for (const num of nums) found.push({ source, line: lineAt(para, start), name, num, form, text: m[0], where });
      }
    }
    for (const { form, re } of LEFT_OUT) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(para.text))) {
        if (taken.some(([a, b]) => m.index < b && m.index + m[0].length > a)) continue;
        leftOut[form] = (leftOut[form] || 0) + 1;
      }
    }
  }
}

// Resolve each pointer, in file and line order.
found.sort((a, b) => (a.source < b.source ? -1 : a.source > b.source ? 1 : a.line - b.line));
for (const ref of found) {
  const have = [];
  const lack = [];
  for (const s of ref.where) {
    const files = filesOf.get(s)?.get(ref.name) || [];
    if (!files.length) { lack.push(s); continue; }
    if (files.some((f) => headings(f).has(ref.num))) have.push(s);
  }
  ref.ok = have.length > 0;
  ref.without = ref.where.filter((s) => !lack.includes(s) && !have.includes(s));
  if (!ref.where.length) ref.why = 'the manifest sends this source to no skill';
  else if (!ref.ok) {
    const withFile = ref.where.filter((s) => !lack.includes(s));
    ref.why = withFile.length ? `no heading ${ref.num} in ${ref.name} (${withFile.join(', ')})` : `no ${ref.name} in ${ref.where.join(', ')}`;
  }
  if (ref.source.startsWith('shared/') && lack.length && lack.length < ref.where.length) {
    const key = `${ref.source}: ${ref.name} is not in`;
    if (!notes.has(key)) notes.set(key, new Set());
    for (const s of lack) notes.get(key).add(s);
  }
  // A skill with its own version of the file, which lacks this heading (retest.md, run-brief.md, ...).
  if (ref.ok && ref.without.length) {
    const key = `${ref.source}:${ref.line}: ${ref.name} ${ref.num} resolves, but the ${ref.name} of`;
    if (!notes.has(key)) notes.set(key, new Set());
    for (const s of ref.without) notes.get(key).add(s);
  }
}

// The known list.
const known = [];
const knownFile = path.join(root, KNOWN);
const problems = [];
if (existsSync(knownFile)) {
  readFileSync(knownFile, 'utf8').split('\n').forEach((raw, i) => {
    if (!raw.trim() || raw.startsWith('#')) return;
    const [loc, target, reason] = raw.split('\t');
    const lm = /^(.+):(\d+)$/.exec(loc || '');
    const tm = /^(\S+\.md) (\S+)$/.exec(target || '');
    if (!lm || !tm || !reason || !reason.trim()) {
      problems.push(`${KNOWN}:${i + 1}: not "<source file>:<line><TAB><file> <number><TAB><reason>"`);
      return;
    }
    known.push({ listLine: i + 1, source: lm[1], line: Number(lm[2]), name: tm[1], num: tm[2].toLowerCase(), used: false });
  });
}

const broken = found.filter((r) => !r.ok);
for (const ref of broken) {
  const k = known.find((x) => !x.used && x.source === ref.source && x.line === ref.line && x.name === ref.name && x.num === ref.num);
  if (k) { k.used = true; ref.known = true; continue; }
  problems.push(`${ref.source}:${ref.line}: "${ref.text}" points at ${ref.name} ${ref.num}: ${ref.why}`);
}
for (const k of known) {
  if (!k.used) problems.push(`${KNOWN}:${k.listLine}: ${k.source}:${k.line} ${k.name} ${k.num} is no longer a pointer that fails to resolve there: remove the line, or fix its line number`);
}

if (all) {
  for (const r of found) console.log(`${r.ok ? 'ok    ' : r.known ? 'known ' : 'BROKEN'} ${r.source}:${r.line}  ${r.name} ${r.num}  [${r.form}]${r.ok ? '' : `  ${r.why}`}`);
  const byForm = {};
  for (const r of found) byForm[r.form] = (byForm[r.form] || 0) + 1;
  console.log(`\npointers checked: ${found.length} (${Object.entries(byForm).map(([f, n]) => `${n} ${f}`).join(', ')}); ${found.length - broken.length} resolve, ${broken.length} do not (${broken.filter((r) => r.known).length} listed in ${KNOWN})`);
  console.log(`left out: ${Object.entries(leftOut).map(([f, n]) => `${n} ${f}`).join(', ') || 'none'}`);
  console.log(`sources read: ${sources.length}`);
}
for (const [key, list] of notes) {
  console.log(key.endsWith(' is not in')
    ? `note: ${key} ${[...list].sort().join(', ')}, which get this source`
    : `note: ${key} ${[...list].sort().join(', ')} has no such heading`);
}
if (problems.length) {
  console.error(`reference check failed (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`reference check: ${found.length} pointers, ${found.length - broken.length} resolve, ${broken.length} listed as known broken`);
