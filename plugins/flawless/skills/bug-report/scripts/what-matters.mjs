#!/usr/bin/env node
// Generated from shared/scripts/what-matters.mjs by tools/sync.mjs. Edit the source, not this copy.
// what-matters.mjs: the project's what-matters page and its area notes (references/what-matters.md).
//
//   what-matters.mjs match --home <project home> [--range <A>...<B>]
//       Says whether the project has an approved page, and which area notes a change touches.
//       Run it from the repo root. Prints `PAGE: none` (and nothing else that matters) with no
//       approved page; else `PAGE: <path> (...)`, one `AREA` line per note with the changed files
//       under its folders, `OUTSIDE:` for the changed files no area holds, one `RULE` line per
//       Must hold line (fresh, or due for a confirmation, by the newest date a person said it),
//       `WARN:` lines, and, when diff-size.sh sits beside this script, a `LADDER:` line (up, down
//       or none). `--today <YYYY-MM-DD>` sets the day the rules' age is counted from (for tests).
//   what-matters.mjs lint --home <project home> [--draft] [--ref <sha>]
//       Checks the shape of the page and the notes: each section once, a source on every line, a
//       person's word behind every line that can make a run look less, a day on it that it can
//       have been said on (tomorrow passes: another time zone), the folders. --draft
//       checks <home>/onboarding/draft/ instead. --ref also checks, from the repo root, that
//       each folder exists at that commit. Prints `PROBLEM <file>:<line>: <what>` lines, then
//       `LINT: ok` or `LINT: <n> problems`.
//   what-matters.mjs approve --home <project home> [--ref <sha>]
//       Lints the draft, puts the page and notes it replaces into onboarding/replaced/<stamp>/,
//       and puts the draft in place as one set, with `Approved <today>.` on its status line. An
//       error puts the old set back (`NOT APPROVED: ...`); after a stop, approving again finishes
//       it. A draft file it cannot remove is a `LEFT:` line. The page keeps its mode, and a page
//       that is a link stays one: the file it names is written.
//   what-matters.mjs gain --home <project home>
//       Adds up the `**Page tally:**` lines of the runs that read the page as it was last
//       approved, and counts the defects their re-tests labelled as missed by an earlier pass.
//       A record's `**Page:**` line says which approval its run read (with none, the file's own
//       date decides). Runs that read an earlier page are added up on a line of their own.
//   what-matters.mjs size --ref <sha>
//       Sizes the repo at that commit for the deep read's plan: files by folder, the tests,
//       the documents, and where a year of fix commits piled up. Run it from the repo root.
//
// Reads only, except `approve`, which writes under <project home> alone. Exit 0 ok, 1 a
// problem (lint problems, a draft that does not pass, a failed case), 2 a usage error.
// Needs Node 18 or newer and git.
import { readFileSync, writeFileSync, chmodSync, chownSync, copyFileSync, lstatSync, realpathSync, symlinkSync, existsSync, mkdirSync, readdirSync, statSync, renameSync, rmSync, mkdtempSync, utimesSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE = 'what-matters.md';
const PAGE_SECTIONS = ['The product', 'Go deep here', 'Must hold', 'Go light here', 'How to rank here', 'Intended, not a bug', 'Areas'];
const NOTE_SECTIONS = ['What matters', 'Must hold', 'Intended, not a bug', 'Go light here', 'Where it broke before'];
const PERSON_SECTIONS = new Set(['Go light here', 'How to rank here', 'Intended, not a bug']);
const PERSON_KINDS = new Set(['interview', 'ruling', 'by-design']);
// A rule (a Must hold line) can ground a defect, so a person must have stated it, with a date:
// it is fresh for RULE_MONTHS months after the newest date on it, then due for a confirmation.
const RULE_SECTION = 'Must hold';
const RULE_KINDS = new Set(['interview', 'ruling']);
const RULE_MONTHS = 6;
const READ_KINDS = new Set(['code', 'history', 'tracker', 'tests', 'records', 'docs']);
const DEPTHS = ['deep', 'normal', 'light'];
const DASHES = /[‒–—―]/;
const TEST_PATH = /(^|\/)(tests?|__tests__|__mocks__|e2e|cypress|specs?|fixtures)(\/|$)|\.(test|spec|e2e)\.[a-z]+$/i;
const NONE = '- none yet';

class Usage extends Error {}

function git(args, opts = {}) {
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024, ...opts });
}
function tryGit(args, opts = {}) {
  try { return git(args, opts); } catch { return null; }
}
function slugOf(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// ---------- parsing ----------

// The sources of a line: the last parenthesised group at its end, split on `;`, each `kind: rest`.
function sourcesOf(line) {
  const m = /\(([^()]*)\)\s*$/.exec(line);
  if (!m) return null;
  return m[1].split(';').map((s) => s.trim()).filter(Boolean).map((s) => {
    const k = /^([a-z-]+):\s*(\S.*)$/.exec(s);
    return k ? { kind: k[1], rest: k[2] } : { kind: null, rest: s };
  });
}
// What is wrong with the day a person's word carries, or null. One day ahead is fine: another time zone.
function dayProblem(date, now) {
  const utc = (text, plus = 0) => { const [y, m, d] = text.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + plus)); return Number.isNaN(t.getTime()) ? '' : t.toISOString().slice(0, 10); };
  if (utc(date) !== date) return `${date} is not a day of the calendar`;
  return date > utc(now, 1) ? `${date} is still to come` : null;
}
// The date an interview or a ruling source carries: the first one in it.
function saidOn(s) {
  return RULE_KINDS.has(s.kind) ? (/\d{4}-\d{2}-\d{2}/.exec(s.rest) || [null])[0] : null;
}
function checkSources(line, needPerson, now) {
  const src = sourcesOf(line);
  if (!src || !src.length) return 'no source in parentheses at the end of the line';
  for (const s of src) {
    if (!s.kind) return `"${s.rest}" is not a source: write it as kind: what (interview, ruling, by-design, code, history, tracker, tests, records, docs)`;
    if (!PERSON_KINDS.has(s.kind) && !READ_KINDS.has(s.kind)) return `"${s.kind}" is not a kind of source`;
    const said = saidOn(s);
    const why = said && dayProblem(said, now);
    if (why) return `${why}: write the day it was said first`;
  }
  if (needPerson && !src.some((s) => PERSON_KINDS.has(s.kind))) return 'needs a person\'s word behind it: an interview, a ruling or a by-design source';
  return null;
}
// The newest date a person's word on a rule line carries, or null. A date no person can have said it on does not count.
function ruleDate(line, now) {
  const dates = (sourcesOf(line) || []).map(saidOn).filter((d) => d && !dayProblem(d, now)).sort();
  return dates.length ? dates[dates.length - 1] : null;
}
function checkRule(line) {
  const src = sourcesOf(line) || [];
  const said = src.filter((s) => RULE_KINDS.has(s.kind));
  if (!said.length) return 'a rule needs the person who stated it: an interview or a ruling source';
  if (said.some((s) => !saidOn(s))) return 'a rule\'s interview or ruling source needs its date (YYYY-MM-DD)';
  return null;
}
// The last day a rule said on `date` is fresh.
function freshUntil(date) {
  const [y, m, d] = date.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1 + RULE_MONTHS, d));
  return end.toISOString().slice(0, 10);
}
function backticked(text) {
  const out = [];
  const re = /`([^`]+)`/g;
  let m;
  while ((m = re.exec(text))) out.push(m[1]);
  return out;
}
function normFolder(p) {
  return p.replace(/^\.?\/+/, '').replace(/\/+$/, '');
}

function parseSections(lines, start) {
  // -> [{ name, line (1-based), body: [{ text, line }] }]
  const out = [];
  let cur = null;
  for (let i = start; i < lines.length; i++) {
    const h = /^##\s+(.+?)\s*$/.exec(lines[i]);
    if (h && !lines[i].startsWith('###')) { cur = { name: h[1], line: i + 1, body: [] }; out.push(cur); continue; }
    if (cur && lines[i].trim() !== '') cur.body.push({ text: lines[i], line: i + 1 });
  }
  return out;
}

function parsePage(file) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);
  const page = { file, lines, title: null, status: null, statusLine: 0, approved: null, written: null, sha: null, sections: [], stray: [], areas: [] };
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  const t = /^#\s+What matters here:\s*(\S.*)$/.exec(lines[i] || '');
  if (t) page.title = t[1].trim();
  i++;
  while (i < lines.length && lines[i].trim() === '') i++;
  if (i < lines.length && !lines[i].startsWith('#')) {
    page.status = lines[i];
    page.statusLine = i + 1;
    const a = /Approved (\d{4}-\d{2}-\d{2})\./.exec(lines[i]);
    if (a) page.approved = a[1];
    page.draft = /Draft, not approved\./.test(lines[i]);
    const w = /^Written (\d{4}-\d{2}-\d{2}) at `([0-9a-f]{7,40})`/.exec(lines[i]);
    if (w) { page.written = w[1]; page.sha = w[2]; }
    i++;
  }
  for (let j = i; j < lines.length && !/^##\s/.test(lines[j]); j++) if (lines[j].trim()) page.stray.push(j + 1);
  page.sections = parseSections(lines, i);
  const idx = page.sections.find((s) => s.name === 'Areas');
  if (idx) {
    for (const b of idx.body) {
      if (b.text.trim() === NONE) continue;
      const m = /^- (.+?) \((deep|normal|light)\): `(areas\/[^`]+\.md)`\.?(?:\s+Words:\s*(.*))?$/.exec(b.text);
      page.areas.push(m ? { name: m[1], depth: m[2], rel: m[3], words: (m[4] || '').replace(/\.\s*$/, ''), line: b.line } : { bad: b.text, line: b.line });
    }
  }
  return page;
}

function parseNote(file) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  const note = { file, lines, name: null, folders: [], foldersLine: 0, twice: [], stray: [], depth: null, depthLine: 0, depthText: '', words: '', sections: [] };
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  const t = /^#\s+(\S.*)$/.exec(lines[i] || '');
  if (t && !lines[i].startsWith('##')) note.name = t[1].trim();
  let firstSection = lines.length;
  for (let j = i + 1; j < lines.length; j++) {
    if (/^##\s/.test(lines[j])) { firstSection = j; break; }
    const f = /^Folders:\s*(.*)$/.exec(lines[j]);
    if (f) { if (note.foldersLine) note.twice.push({ name: 'Folders:', line: j + 1 }); note.folders.push(...backticked(f[1])); note.foldersLine = j + 1; note.foldersRaw = f[1]; }
    const d = /^Depth:\s*(\S+)\s*(.*)$/.exec(lines[j]);
    if (d) { if (note.depthLine) note.twice.push({ name: 'Depth:', line: j + 1 }); note.depth = d[1]; note.depthLine = j + 1; note.depthText = lines[j]; }
    const w = /^Words:\s*(.*)$/.exec(lines[j]);
    if (w) { if (note.words) note.twice.push({ name: 'Words:', line: j + 1 }); note.words = [note.words, w[1].trim()].filter(Boolean).join(', '); }
    if (!f && !d && !w && lines[j].trim()) note.stray.push(j + 1);
  }
  note.sections = parseSections(lines, firstSection);
  return note;
}

// Every Markdown file under the notes folder, those in a subfolder too. A note lives directly in areas/ (lint
// says so of one deeper), but one a page lists is still read where it is, so no rule of an approved page is lost.
function listNotes(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name.endsWith('.md')) out.push(f);
    }
  };
  walk(dir);
  return out;
}
// A note's path as the page's Areas section writes it: areas/<file>.md.
function areaRel(areasDir, file) {
  return 'areas/' + path.relative(areasDir, file).split(path.sep).join('/');
}

// ---------- lint ----------

const STRAY = 'a line above the first section, where no run reads it: put it under its "## " heading';
function lintOnce(sections, file, problems) {
  sections.forEach((s, k) => {
    const first = sections.findIndex((x) => x.name === s.name);
    if (first < k) problems.push(`${file}:${s.line}: a second "## ${s.name}": put its lines under the one on line ${sections[first].line}`);
  });
}
// The section a deeper heading (### ...) names, if it names one.
function sectionUnder(text) {
  const name = text.replace(/^#+\s*/, '').replace(/[\s:]+$/, '').toLowerCase();
  return [...PAGE_SECTIONS, ...NOTE_SECTIONS].find((n) => n.toLowerCase() === name);
}
function lintBody(sec, file, problems, personSections, now) {
  for (const b of sec.body) {
    if (b.text.startsWith('###')) {
      if (sectionUnder(b.text)) problems.push(`${file}:${b.line}: "${b.text.trim()}" sits inside "${sec.name}": a section's heading starts with "## "`);
      continue;
    }
    if (!b.text.startsWith('- ')) { problems.push(`${file}:${b.line}: under "${sec.name}", every line is one bullet on one line`); continue; }
    if (b.text.trim() === NONE) continue;
    const why = checkSources(b.text, personSections.has(sec.name), now) || (sec.name === RULE_SECTION ? checkRule(b.text) : null);
    if (why) problems.push(`${file}:${b.line}: ${why}`);
  }
}
// Every rule of every Must hold, also under a heading one level too low: a page could be approved with one before.
function rulesOf(sections) {
  const out = [];
  for (const s of sections) {
    let on = s.name === RULE_SECTION;
    for (const b of s.body) {
      if (b.text.startsWith('###')) on = s.name === RULE_SECTION || sectionUnder(b.text) === RULE_SECTION;
      else if (on && b.text.startsWith('- ') && b.text.trim() !== NONE) out.push(b.text.slice(2).trim());
    }
  }
  return out;
}

function lintSet(pageFile, areasDir, { draft = false, ref = null, now = today() } = {}) {
  const problems = [];
  if (!existsSync(pageFile)) { problems.push(`${pageFile}:1: no page here`); return { problems, page: null, notes: [] }; }
  const page = parsePage(pageFile);
  if (!page.title) problems.push(`${pageFile}:1: the first line is "# What matters here: <project>"`);
  if (!page.status) problems.push(`${pageFile}:3: no status line under the title (Written <date> at \`<sha>\` ... then "Draft, not approved." or "Approved <date>.")`);
  else {
    if (!page.written) problems.push(`${pageFile}:${page.statusLine}: the status line starts "Written <YYYY-MM-DD> at \`<sha>\`"`);
    if (draft && !page.draft) problems.push(`${pageFile}:${page.statusLine}: a draft's status line ends "Draft, not approved."`);
    if (!draft && !page.approved) problems.push(`${pageFile}:${page.statusLine}: not approved: only "approve" turns a draft into the page`);
    if (page.draft && page.approved) problems.push(`${pageFile}:${page.statusLine}: the status line says both draft and approved`);
  }
  const names = page.sections.map((s) => s.name);
  let at = -1;
  for (const want of PAGE_SECTIONS) {
    const k = names.indexOf(want);
    if (k === -1) problems.push(`${pageFile}:1: no "## ${want}" section`);
    else if (k < at) problems.push(`${pageFile}:${page.sections[k].line}: "## ${want}" is out of order (${PAGE_SECTIONS.join(', ')})`);
    else at = k;
  }
  for (const l of page.stray) problems.push(`${pageFile}:${l}: ${STRAY}`);
  lintOnce(page.sections, pageFile, problems);
  for (const s of page.sections) {
    if (!PAGE_SECTIONS.includes(s.name)) { problems.push(`${pageFile}:${s.line}: "## ${s.name}" is not a section of the page`); continue; }
    if (s.name !== 'Areas') lintBody(s, pageFile, problems, PERSON_SECTIONS, now);
  }
  page.lines.forEach((l, k) => { if (DASHES.test(l)) problems.push(`${pageFile}:${k + 1}: a dash character: end the sentence or use a comma`); });
  for (const a of page.areas) if (a.bad) problems.push(`${pageFile}:${a.line}: an Areas line reads "- <Name> (deep|normal|light): \`areas/<file>.md\`. Words: ..."`);

  const all = listNotes(areasDir).map(parseNote);
  const owners = new Map();
  const base = path.dirname(pageFile);
  for (const n of all) {
    const f = n.file;
    const rel = areaRel(areasDir, f);
    const nested = rel.split('/').length > 2;
    const inIndex = page.areas.find((a) => a.rel === rel);
    n.listed = Boolean(inIndex);
    n.nested = nested;
    const slug = `areas/${n.name ? slugOf(n.name) : path.basename(f, '.md')}.md`;
    // One a page does not list may be kept aside (an archive): no run reads it, and it is never brought back unasked.
    if (nested && !inIndex) { problems.push(`${f}:1: a file in a folder under areas/ that the Areas section does not list, so no run reads it: move it out of areas/, or to ${slug} and list it, as the user says`); continue; }
    if (!n.name) problems.push(`${f}:1: the first line is "# <the area's name>"`);
    if (nested) problems.push(`${f}:1: an area note lives directly in areas/, not in a folder under it: move it to ${slug} and list that path`);
    else if (n.name && slugOf(n.name) + '.md' !== path.basename(f)) problems.push(`${f}:1: an area named "${n.name}" lives in ${slugOf(n.name)}.md`);
    if (!n.foldersLine) problems.push(`${f}:3: no "Folders:" line`);
    else if (!n.folders.length) problems.push(`${f}:${n.foldersLine}: "Folders:" names no path in backticks`);
    for (const raw of n.folders) {
      const p = normFolder(raw);
      if (!raw.includes('/')) problems.push(`${f}:${n.foldersLine}: \`${raw}\` needs a "/" (write a top folder as \`${raw}/\`)`);
      else if (/[*?\[\]{}]/.test(raw)) problems.push(`${f}:${n.foldersLine}: \`${raw}\` holds a wildcard: plain paths only`);
      else if (TEST_PATH.test(p + '/')) problems.push(`${f}:${n.foldersLine}: \`${raw}\` is a test folder: tests do not change what the app does`);
      else if (owners.has(p)) problems.push(`${f}:${n.foldersLine}: \`${raw}\` is also a folder of ${path.basename(owners.get(p))}`);
      else {
        owners.set(p, f);
        if (ref && tryGit(['cat-file', '-e', `${ref}:${p}`]) === null) problems.push(`${f}:${n.foldersLine}: \`${raw}\` does not exist at ${ref}`);
      }
    }
    if (!n.depthLine) problems.push(`${f}:4: no "Depth:" line`);
    else if (!DEPTHS.includes(n.depth)) problems.push(`${f}:${n.depthLine}: Depth is deep, normal or light`);
    else {
      const why = checkSources(n.depthText, n.depth === 'light', now);
      if (why && (n.depth !== 'normal' || sourcesOf(n.depthText))) problems.push(`${f}:${n.depthLine}: ${why}`);
    }
    for (const t of n.twice) problems.push(`${f}:${t.line}: a second "${t.name}" line: keep one`);
    for (const l of n.stray) problems.push(`${f}:${l}: ${STRAY}`);
    lintOnce(n.sections, f, problems);
    for (const s of n.sections) {
      if (!NOTE_SECTIONS.includes(s.name)) { problems.push(`${f}:${s.line}: "## ${s.name}" is not a section of an area note (${NOTE_SECTIONS.join(', ')})`); continue; }
      lintBody(s, f, problems, PERSON_SECTIONS, now);
    }
    if (!n.sections.some((s) => s.name === 'What matters')) problems.push(`${f}:1: no "## What matters" section`);
    n.lines.forEach((l, k) => { if (DASHES.test(l)) problems.push(`${f}:${k + 1}: a dash character: end the sentence or use a comma`); });
    if (!inIndex) problems.push(`${pageFile}:1: the Areas section does not list \`${rel}\``);
    else if (n.depth && inIndex.depth !== n.depth) problems.push(`${pageFile}:${inIndex.line}: says ${inIndex.depth}, but ${rel} says Depth: ${n.depth}`);
  }
  for (const a of page.areas) {
    if (a.bad) continue;
    if (!existsSync(path.join(base, a.rel))) problems.push(`${pageFile}:${a.line}: \`${a.rel}\` does not exist`);
  }
  // A run reads every note directly in areas/, and one in a folder under it only when the page lists it.
  const notes = all.filter((n) => !n.nested || n.listed);
  return { problems, page, notes };
}

function cmdLint(o) {
  const home = need(o, 'home');
  const dir = o.draft ? path.join(home, 'onboarding', 'draft') : home;
  const { problems } = lintSet(path.join(dir, PAGE), path.join(dir, 'areas'), { draft: !!o.draft, ref: o.ref || null });
  for (const p of problems) console.log(`PROBLEM ${p}`);
  console.log(problems.length ? `LINT: ${problems.length} problem${problems.length === 1 ? '' : 's'}` : 'LINT: ok');
  return problems.length ? 1 : 0;
}

// ---------- match ----------

function changedFiles(range) {
  // -> [{ path, from, lines }] by new path, with `from` the old path of a rename; a binary file counts 0 lines.
  // Renames are found with -M whatever the user's diff.renames says, and a rename touches the area it leaves too.
  const out = git(['diff', '--numstat', '-z', '-M', range]);
  const parts = out.split('\0');
  const files = [];
  for (let i = 0; i < parts.length; i++) {
    const m = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(parts[i]);
    if (!m) continue;
    let p = m[3];
    let from = null;
    if (p === '') { from = parts[i + 1] || null; p = parts[i + 2] ?? ''; i += 2; } // a rename: old, then new
    const n = (m[1] === '-' ? 0 : Number(m[1])) + (m[2] === '-' ? 0 : Number(m[2]));
    if (p) files.push({ path: p, from, lines: n });
  }
  return files;
}
// How a changed file is listed: a rename as `old => new`, as git writes it.
function shown(f) {
  return f.from ? `${f.from} => ${f.path}` : f.path;
}

function ownerOf(file, areas) {
  let best = null;
  let len = -1;
  for (const a of areas) {
    for (const raw of a.folders) {
      const p = normFolder(raw);
      if (!p) continue;
      if ((file === p || file.startsWith(p + '/')) && p.length > len) { best = a; len = p.length; }
    }
  }
  return best;
}

function countedFiles(range) {
  // The source files diff-size.sh counts, when it sits beside this script; else null.
  const sizer = path.join(HERE, 'diff-size.sh');
  if (!existsSync(sizer)) return null;
  const r = spawnSync('bash', [sizer, '--list', range], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const out = [];
  for (const l of r.stdout.split('\n')) {
    const m = /^ *(\d+)  (.+)$/.exec(l);
    if (m) out.push(m[2]);
  }
  return out;
}

function cmdMatch(o) {
  const home = need(o, 'home');
  const pageFile = path.join(home, PAGE);
  if (!existsSync(pageFile)) { console.log('PAGE: none'); return 0; }
  const now = o.today || today();
  const { problems, page, notes } = lintSet(pageFile, path.join(home, 'areas'), { now });
  if (!page.approved) { console.log('PAGE: none (what-matters.md is not approved: /flawless:onboarding approve makes a draft the page)'); return 0; }
  if (!page.title || page.sections.length === 0) { console.log('PAGE: none (what-matters.md does not read as a page: /flawless:onboarding rewrite writes it again)'); return 0; }

  let base = null;
  let files = null;
  if (o.range) {
    files = changedFiles(o.range);
    base = o.range.split(/\.{2,3}/)[0] || null;
  }
  let age = '';
  if (page.sha) {
    const n = base ? tryGit(['rev-list', '--count', `${page.sha}..${base}`]) : null;
    age = `; written ${page.written} at ${page.sha}` + (n !== null ? `, ${n.trim()} commits before this base` : base ? ', a commit this clone does not have' : '');
  }
  console.log(`PAGE: ${pageFile} (approved ${page.approved}${age})`);

  const areas = notes.filter((n) => n.name).map((n) => ({ name: n.name, depth: DEPTHS.includes(n.depth) ? n.depth : 'normal', file: n.file, folders: n.folders, words: n.words, hit: [] }));
  const outside = [];
  // A rename touches the area it leaves and the one it lands in; it is outside when either end is in no area.
  if (files) for (const f of files) {
    const to = ownerOf(f.path, areas);
    const left = f.from ? ownerOf(f.from, areas) : to;
    if (to) to.hit.push(f);
    if (left && left !== to) left.hit.push(f);
    if (!to || !left) outside.push(f);
  }
  for (const a of areas) {
    const touched = !files ? 'not checked (no --range)' : a.hit.length ? `touched: ${a.hit.length} file${a.hit.length === 1 ? '' : 's'}, ${a.hit.reduce((s, f) => s + f.lines, 0)} lines` : 'not touched';
    console.log(`AREA ${a.name} | ${a.depth} | ${a.file} | ${touched} | words: ${a.words || 'none'}`);
    a.hit.slice(0, 40).forEach((f) => console.log(`  ${String(f.lines).padStart(6)}  ${shown(f)}`));
    if (a.hit.length > 40) console.log(`  ... ${a.hit.length - 40} more`);
  }
  if (files) {
    console.log(`OUTSIDE: ${outside.length} changed file${outside.length === 1 ? '' : 's'} in no area`);
    outside.slice(0, 40).forEach((f) => console.log(`  ${String(f.lines).padStart(6)}  ${shown(f)}`));
    if (outside.length > 40) console.log(`  ... ${outside.length - 40} more`);
  }
  const rule = (where, text) => {
    const said = ruleDate(text, now);
    const state = said && now <= freshUntil(said) ? 'fresh' : 'due';
    console.log(`RULE ${state} | said ${said || 'with no date'} | ${where} | ${text}`);
  };
  for (const t of rulesOf(page.sections)) rule('page', t);
  for (const n of notes) if (n.name) for (const t of rulesOf(n.sections)) rule(n.name, t);
  for (const p of problems) console.log(`WARN: ${p}`);
  if (unfinished(home)) {
    console.log(`WARN: an approval of the draft did not finish (${path.join(home, 'onboarding', APPROVING)} is there), so the page and its notes may not match: /flawless:onboarding approve finishes it`);
  }
  if (base) for (const a of areas) for (const raw of a.folders) {
    const p = normFolder(raw);
    if (p && tryGit(['cat-file', '-e', `${o.range.split(/\.{2,3}/)[1] || 'HEAD'}:${p}`]) === null) console.log(`WARN: ${a.file}: \`${raw}\` does not exist at the head of this change`);
  }

  if (o.range) {
    const counted = countedFiles(o.range);
    if (counted) {
      // diff-size.sh lists a rename by its new path, or as a deletion and an addition when the user's git finds
      // no renames: either way the old path's area counts too, so git's rename setting never moves the ladder.
      const from = new Map(files.filter((f) => f.from).map((f) => [f.path, f.from]));
      const src = counted.flatMap((f) => [f, from.get(f)]).filter((p) => p && !TEST_PATH.test(p));
      const owners = src.map((p) => ownerOf(p, areas));
      const deep = [...new Set(owners.filter((a) => a && a.depth === 'deep').map((a) => a.name))];
      const allLight = src.length > 0 && owners.every((a) => a && a.depth === 'light');
      if (deep.length) console.log(`LADDER: up (${deep.join(', ')})`);
      else if (allLight) console.log(`LADDER: down (${[...new Set(owners.map((a) => a.name))].join(', ')})`);
      else console.log('LADDER: none');
    }
  }
  return 0;
}

// ---------- approve ----------

// Writes the page whole: a new file renamed over the old one, which keeps its mode, its owner where the
// system lets it, and its place when it is a link (the file it names is written).
function rewrite(file, text) {
  if (!existsSync(file)) { writeFileSync(file, text); return; }
  const at = realpathSync(file);
  const old = statSync(at);
  const tmp = `${at}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, text, { mode: 0o600 });
    try { chownSync(tmp, old.uid, old.gid); } catch { /* not ours to give */ }
    chmodSync(tmp, old.mode & 0o777);
    renameSync(tmp, at);
  } catch (e) { rmSync(tmp, { force: true }); throw e; }
}

// A folder of its own for what one approval replaces, also when two fall in one second.
function replacedFolder(home) {
  const base = path.join(home, 'onboarding', 'replaced');
  mkdirSync(base, { recursive: true });
  const at = stamp();
  for (let n = 1; ; n++) {
    const dir = path.join(base, n > 1 ? `${at}-${n}` : at);
    try { mkdirSync(dir); return dir; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}

// A copy of a folder of notes, every folder of it ours to change, whatever the draft's own modes are.
function copyTree(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const e of readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, e.name);
    const to = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(from, to);
    else copyFileSync(from, to);
  }
}

// The approval puts the new page and notes in place as one set. It first copies the draft's notes, then its
// page, into onboarding/.approving: once the page is there, the mark that a swap may have begun. Then the swap:
// the page it replaces is copied and the notes folder moved into replaced/<stamp>/, the staged notes move into
// areas/, and the page is written over. Only then do the mark and the draft go. So a stop at any point leaves
// the draft in place, `match` warns while the draft is still the one the mark was made from, and approving again
// finishes it; an error during the swap puts the old page and notes back.
const APPROVING = '.approving';
// True while an approval of the draft as it is now may have stopped partway.
function unfinished(home) {
  const mark = path.join(home, 'onboarding', APPROVING, PAGE);
  const draft = path.join(home, 'onboarding', 'draft', PAGE);
  try { return readFileSync(mark, 'utf8') === readFileSync(draft, 'utf8'); } catch { return false; }
}

function cmdApprove(o) {
  const home = need(o, 'home');
  const papers = path.join(home, 'onboarding');
  const draftDir = path.join(papers, 'draft');
  const draftPage = path.join(draftDir, PAGE);
  const draftAreas = path.join(draftDir, 'areas');
  const approving = path.join(papers, APPROVING);
  if (!existsSync(draftPage)) {
    // A mark with no draft is left by an approval that had finished its swap.
    try { rmSync(approving, { recursive: true, force: true }); } catch { /* harmless without a draft */ }
    console.log(`NOT APPROVED: no draft at ${draftPage}`);
    return 1;
  }
  const { problems } = lintSet(draftPage, draftAreas, { draft: true, ref: o.ref || null });
  if (problems.length) {
    for (const p of problems) console.log(`PROBLEM ${p}`);
    console.log(`NOT APPROVED: the draft has ${problems.length} problem${problems.length === 1 ? '' : 's'}; nothing was moved`);
    return 1;
  }
  const livePage = path.join(home, PAGE);
  const liveAreas = path.join(home, 'areas');
  const text = readFileSync(draftPage, 'utf8').replace('Draft, not approved.', `Approved ${today()}.`);
  const first = (e) => String((e && e.message) || e).split('\n')[0];

  // 1. Stage. Nothing a run reads changes here.
  try {
    rmSync(approving, { recursive: true, force: true });
    mkdirSync(approving, { recursive: true });
    if (existsSync(draftAreas)) copyTree(draftAreas, path.join(approving, 'areas'));
    copyFileSync(draftPage, path.join(approving, PAGE));
  } catch (e) {
    try { rmSync(approving, { recursive: true, force: true }); } catch { /* reported below */ }
    console.log(`NOT APPROVED: the draft could not be staged in ${papers} (${first(e)}); the page and notes are as they were`);
    return 1;
  }

  // 2. Swap, undone on an error.
  let replaced = null;
  let oldOut = false;
  let newIn = false;
  let firstPage = false; // no page and no link at all: one a failed swap wrote is removed
  try { lstatSync(livePage); } catch { firstPage = true; }
  try {
    if (existsSync(livePage) || existsSync(liveAreas)) {
      replaced = replacedFolder(home);
      if (existsSync(livePage)) copyFileSync(livePage, path.join(replaced, PAGE));
      if (existsSync(liveAreas)) { renameSync(liveAreas, path.join(replaced, 'areas')); oldOut = true; }
    }
    if (existsSync(path.join(approving, 'areas'))) { renameSync(path.join(approving, 'areas'), liveAreas); newIn = true; }
    rewrite(livePage, text);
  } catch (e) {
    try {
      if (newIn) renameSync(liveAreas, path.join(approving, 'areas'));
      if (oldOut) renameSync(path.join(replaced, 'areas'), liveAreas);
      if (firstPage) rmSync(livePage, { force: true });
      rmSync(approving, { recursive: true, force: true });
      if (replaced) rmSync(replaced, { recursive: true, force: true });
    } catch (e2) {
      console.log(`NOT APPROVED: ${first(e)}; putting the page and notes back failed too (${first(e2)}). The page and notes approved before are in ${replaced || 'their place'}, the draft is untouched in ${draftDir}, and approving again finishes the approval once the cause is fixed`);
      return 1;
    }
    console.log(`NOT APPROVED: ${first(e)}; the page and notes are as they were, and the draft is untouched in ${draftDir}`);
    return 1;
  }

  // 3. Done: the mark, then the draft. A stop before the draft page goes leaves a draft that approving again approves.
  const left = [];
  for (const f of [approving, draftPage, draftAreas]) {
    try { rmSync(f, { recursive: true, force: true }); } catch (e) { left.push(`${f} (${first(e)})`); }
  }
  const n = listNotes(liveAreas).length;
  console.log(`APPROVED: ${livePage}; ${n} area note${n === 1 ? '' : 's'}; replaced: ${replaced || 'nothing'}`);
  for (const l of left) console.log(`LEFT: ${l}: the page is approved; remove this by hand`);
  return 0;
}

// ---------- gain ----------

const TALLY = /\*\*Page tally:\*\*\s*cases added (\d+); found by them (\d+) Blocker, (\d+) Serious, (\d+) Minor; ranks using the page (\d+); intended calls (\d+); held back (\d+); marked low (\d+); put back (\d+); proposed (\d+); grounded by a rule (\d+)/;
const READ = /^\*\*Page:\*\*[^\n]*\bapproved (\d{4}-\d{2}-\d{2})/m;
const MISSED = /\((missed in (?:the|my) first pass|missed in an earlier round)\)\s*$/;

function cmdGain(o) {
  const home = need(o, 'home');
  const pageFile = path.join(home, PAGE);
  if (!existsSync(pageFile)) { console.log('GAIN: no page in this project'); return 0; }
  const page = parsePage(pageFile);
  const tickets = path.join(home, 'tickets');
  const rows = [];
  const earlier = [];
  const missed = [];
  const since = page.approved || '0000-00-00';
  if (existsSync(tickets)) for (const t of readdirSync(tickets).sort()) {
    const dir = path.join(tickets, t, 'reports');
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).sort()) {
      if (!/^(report|lite-report|lite-round)-.*\.md$/.test(f)) continue;
      const file = path.join(dir, f);
      const d = statSync(file).mtime;
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const text = readFileSync(file, 'utf8');
      const m = TALLY.exec(text);
      const mine = ((READ.exec(text) || [])[1] || date) >= since;
      if (m) (mine ? rows : earlier).push({ date, ticket: t, record: f, n: m.slice(1).map(Number) });
      if (mine) {
        // A heavy-test round's record names each new defect twice, in its comment and in its appendix: by number, once.
        const k = new Set(text.split(/\r?\n/).filter((l) => /^(#{2,4}\s|\d+\.\s)/.test(l) && MISSED.test(l)).map((l) => (/^[^\p{L}\d]*(\d+)\.\s/u.exec(l) || [l, l])[1])).size;
        if (k) missed.push({ ticket: t, record: f, k });
      }
    }
  }
  const add = (list) => list.reduce((s, r) => s.map((v, i) => v + r.n[i]), new Array(11).fill(0));
  const old = add(earlier);
  const before = earlier.length ? `EARLIER PAGES: ${earlier.length} run${earlier.length === 1 ? '' : 's'} read a page approved before, not in the numbers below: cases added ${old[0]}, found B/S/M ${old[1]}/${old[2]}/${old[3]}, held back ${old[6]}, put back ${old[8]}, by a rule ${old[10]}` : '';
  if (!rows.length) console.log(`GAIN: no run has read the page yet (approved ${page.approved || 'never'})${before ? `\n${before}` : ''}`);
  else {
    rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    console.log(`GAIN: ${rows.length} run${rows.length === 1 ? '' : 's'} read the page (approved ${page.approved || 'never'})${before ? `\n${before}` : ''}`);
    console.log(['date', 'ticket', 'record', 'cases added', 'found B/S/M', 'ranks', 'intended', 'held back', 'marked low', 'put back', 'proposed', 'by a rule'].join('\t'));
    const sum = add(rows);
    for (const r of rows) {
      console.log([r.date, r.ticket, r.record, r.n[0], `${r.n[1]}/${r.n[2]}/${r.n[3]}`, r.n[4], r.n[5], r.n[6], r.n[7], r.n[8], r.n[9], r.n[10]].join('\t'));
    }
    console.log(['TOTAL', '', '', sum[0], `${sum[1]}/${sum[2]}/${sum[3]}`, sum[4], sum[5], sum[6], sum[7], sum[8], sum[9], sum[10]].join('\t'));
  }
  const k = missed.reduce((s, x) => s + x.k, 0);
  console.log(`MISSED: ${k} defect${k === 1 ? '' : 's'} a re-test labelled as missed by an earlier pass since the approval${k ? ' (' + missed.map((x) => `${x.ticket} ${x.record}: ${x.k}`).join('; ') + ')' : ''}`);
  return 0;
}

// ---------- size ----------

const SOURCE_EXT = /\.(js|jsx|mjs|cjs|ts|tsx|vue|svelte|py|rb|go|rs|java|kt|kts|swift|cs|php|ex|exs|erl|scala|clj|dart|sql|graphql|gql|proto|html|erb|haml|liquid|css|scss|sass|less)$/i;
const NOT_SOURCE = /(^|\/)(node_modules|vendor|dist|build|coverage|__generated__|generated|\.next|\.nuxt|\.turbo)\/|\.min\.(js|css)$|\.snap$/;

// A folder key for a file: its first two folders, and one level deeper (to five) for as long as
// the folder holds more than BIG source files, so a large package is shown by its parts.
const BIG = 300;
function folderKeys(files) {
  const count = new Map();
  const dirs = (f) => f.split('/').slice(0, -1);
  for (const f of files) {
    const d = dirs(f);
    for (let n = 1; n <= Math.min(d.length, 5); n++) { const k = d.slice(0, n).join('/'); count.set(k, (count.get(k) || 0) + 1); }
  }
  return (f) => {
    const d = dirs(f);
    if (!d.length) return '(repo root)';
    let n = Math.min(2, d.length);
    while ((count.get(d.slice(0, n).join('/')) || 0) > BIG && n < 5 && d.length > n) n++;
    return d.slice(0, n).join('/');
  };
}

function cmdSize(o) {
  const ref = need(o, 'ref');
  if (tryGit(['rev-parse', '--verify', '-q', `${ref}^{commit}`]) === null) throw new Usage(`unknown commit ${ref}`);
  const all = git(['ls-tree', '-r', '--name-only', ref]).split('\n').filter(Boolean);
  const src = all.filter((f) => SOURCE_EXT.test(f) && !NOT_SOURCE.test(f));
  const tests = src.filter((f) => TEST_PATH.test(f));
  const docs = all.filter((f) => /\.(md|mdx|rst|adoc)$/i.test(f) && !NOT_SOURCE.test(f));
  const code = src.filter((f) => !TEST_PATH.test(f));
  const keyOf = folderKeys(code);
  const by = new Map();
  for (const f of code) by.set(keyOf(f), (by.get(keyOf(f)) || 0) + 1);
  console.log(`SIZE at ${ref}: ${all.length} tracked files; ${src.length - tests.length} source files, ${tests.length} test files, ${docs.length} documents`);
  console.log('FOLDERS (source files, tests aside):');
  [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).forEach(([k, v]) => console.log(`  ${String(v).padStart(6)}  ${k}`));
  const log = git(['log', '--since=12 months ago', '--no-merges', '--format=%x01%s', '--name-only', ref]);
  let commits = 0;
  let fixes = 0;
  const fixBy = new Map();
  for (const block of log.split('\x01').slice(1)) {
    const [subject, ...names] = block.split('\n');
    commits++;
    if (!/\b(fix|fixes|fixed|bug|bugfix|hotfix|revert)\b/i.test(subject)) continue;
    fixes++;
    const seen = new Set();
    for (const f of names) {
      if (!f || !SOURCE_EXT.test(f) || NOT_SOURCE.test(f) || TEST_PATH.test(f)) continue;
      const k = keyOf(f);
      if (seen.has(k)) continue;
      seen.add(k);
      fixBy.set(k, (fixBy.get(k) || 0) + 1);
    }
  }
  console.log(`HISTORY: ${commits} commits in 12 months, ${fixes} whose subject says fix, bug or revert`);
  console.log('FIXES BY FOLDER (commits):');
  [...fixBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).forEach(([k, v]) => console.log(`  ${String(v).padStart(6)}  ${k}`));
  return 0;
}


// ---------- main ----------

function need(o, key) {
  if (!o[key]) throw new Usage(`--${key} is required`);
  return key === 'home' ? path.resolve(o[key].replace(/^~(?=\/|$)/, os.homedir())) : o[key];
}

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--draft') o.draft = true;
    else if (a === '--home' || a === '--range' || a === '--ref' || a === '--today') {
      if (argv[i + 1] === undefined) throw new Usage(`${a} needs a value`);
      o[a.slice(2)] = argv[++i];
    } else if (a.startsWith('--')) throw new Usage(`unknown option ${a}`);
    else o._.push(a);
  }
  return o;
}

function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const o = parseArgs(argv.slice(1));
  if (cmd === 'match') return cmdMatch(o);
  if (cmd === 'lint') return cmdLint(o);
  if (cmd === 'approve') return cmdApprove(o);
  if (cmd === 'gain') return cmdGain(o);
  if (cmd === 'size') return cmdSize(o);
  throw new Usage(cmd ? `unknown command ${cmd}` : 'no command');
}

try {
  process.exitCode = main();
} catch (e) {
  if (e instanceof Usage) {
    console.error(`what-matters: ${e.message}`);
    console.error('usage: what-matters.mjs match|lint|approve|gain --home <project home> [--range <A>...<B>] [--draft] [--ref <sha>] | size --ref <sha>');
    process.exitCode = 2;
  } else {
    console.error(`what-matters: ${e.message.split('\n')[0]}`);
    process.exitCode = 1;
  }
}
