#!/usr/bin/env node
// bug-ticket.mjs: the records behind the bug ticket drafts (references/bug-ticket.md).
//
// A draft is text the user pastes into the tracker. This script gives each draft its reference,
// checks and saves it, compares a pasted ticket with its draft, and keeps the count of tickets
// pasted unchanged in a row. It never reads or writes the tracker: the skill reads the pasted
// ticket and hands its text over as files.
//
//   bug-ticket.mjs new --home <project home>
//       Reserves the next reference of today and makes its folder. Prints `REF: <ref>` and
//       `FOLDER: <home>/bug-tickets/<ref>`.
//   bug-ticket.mjs save --home <project home> --ref <ref> --description <file> [--fields <file>]
//         --seen by-hand|reproduced|run|list [--kind ticket|comment] [--for <ticket id>]
//         [--severity Blocker|Serious|Minor] [--checkout <repo root>] [--proof <file>]
//       Checks the draft and writes it to the reference's folder as ticket.md (a comment:
//       comment.md): the fields block, an empty line, the description. Every draft ends with
//       `QA ref: <ref>`, and with `--seen by-hand` holds the words "seen by hand, not
//       reproduced", which no other draft may hold. A ticket also needs `Title:` in its fields
//       and every heading of the layout in order. No draft may hold a path of this machine.
//       --proof names a file of lines `<screenshot path>: <what it shows>`, kept as proof.md.
//       Prints `SAVED: <file>`, or `REFUSED: <why>` lines (exit 1). Then writes the ticket file
//       again and prints its `TO LOG:` line.
//   bug-ticket.mjs to-log --home <project home>
//       Writes the ticket file, <home>/bug-tickets/tickets-to-log.md, again from the drafts and
//       the records: every draft in one file, the ones still waiting to be logged in full,
//       the logged and dropped ones one line each. save, found, compare and mark write it too.
//       Prints `TO LOG: <file>: <n> waiting to be logged, <m> logged, <k> dropped`.
//   bug-ticket.mjs list --home <project home> [--open]
//       One line per draft: its reference, kind, state, tracker id, date and title. --open
//       keeps the drafts no read-back has judged.
//   bug-ticket.mjs known --home <project home> [--words a,b,c]
//       What the project's own records hold that may be the same bug: earlier drafts, the
//       by-design list, and the defect and pre-existing lines of the run records. With
//       --words, only lines that hold two of the words (one, when one is given).
//   bug-ticket.mjs found --home <project home> --ref <ref> --id <tracker id>
//       Records the tracker id of a pasted draft.
//   bug-ticket.mjs compare --home <project home> --ref <ref> --description <file>
//         [--title <text> | --title-file <file>] [--id <tracker id>] [--again]
//       Compares the pasted text with the draft, markup and spacing aside (inline code, and a `_`
//       or `*` inside a word, are text, not markup), and records
//       `unchanged` or `changed` with what differs. A draft is judged once; --again judges it
//       anew. Prints `UNCHANGED: ...` or `CHANGED: ...`, then the `STREAK:` line, and
//       `BAR MET NOW: ...` when this verdict is the one that reaches the bar.
//   bug-ticket.mjs mark --home <project home> --ref <ref> unchanged|changed|dropped [--note <text>]
//       The user's own word on a draft, which wins over a read-back.
//   bug-ticket.mjs status --home <project home>
//       The counts, the `STREAK:` line, the `BAR:` line, the last changed ticket, and the
//       drafts still waiting to be found.
//   bug-ticket.mjs format [--kind <tracker kind>]
//       The layout a draft takes, as JSON: the config's tracker.bugTicket over the defaults
//       for the tracker kind. Run it from inside the checkout; with no config that loads, the
//       defaults for --kind (default none).
// sync: leave out from here
//   bug-ticket.mjs --self-test
// sync: leave out to here
//
// Writes only under <project home>/bug-tickets. Exit 0 ok, 1 a refused draft or a failed
// case, 2 a usage error. Needs Node 18 or newer.
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOADER = path.join(HERE, 'qa-config.mjs');
const BAR = 20;
const FOLDER = 'bug-tickets';
const RECORDS = 'records.tsv';
const TO_LOG = 'tickets-to-log.md';
const MARKER = 'flawless-ticket';
const HEADER = ['date', 'ref', 'event', 'kind', 'id', 'severity', 'seen', 'text'];
const SEVERITIES = ['Blocker', 'Serious', 'Minor'];
const SEEN = ['by-hand', 'reproduced', 'run', 'list'];
const NOT_REPRODUCED = 'seen by hand, not reproduced';

// The parts of a ticket's description, in order. `developer` is left out when the cause was not proven.
const PARTS = ['what', 'steps', 'expected', 'actual', 'severity', 'why', 'where', 'developer', 'prompt'];
const OPTIONAL_PARTS = ['developer'];
const HEADINGS = {
  what: 'What happens',
  steps: 'Steps to reproduce',
  expected: 'Expected',
  actual: 'Actual',
  severity: 'Severity',
  why: "Why it's a bug",
  where: 'Where it was seen',
  developer: 'For the developer',
  prompt: 'Prompt for an AI coding session',
};
const BY_KIND = {
  jira: { fields: { Type: 'Bug' }, priority: { field: 'Priority', Blocker: 'Highest', Serious: 'High', Minor: 'Low' } },
  linear: { fields: { Labels: 'Bug' }, priority: { field: 'Priority', Blocker: 'Urgent', Serious: 'High', Minor: 'Low' } },
  github: { fields: { Labels: 'bug' }, priority: null },
  gitlab: { fields: { Labels: 'bug' }, priority: null },
  none: { fields: { Type: 'Bug' }, priority: null },
};

class Usage extends Error {}

// ---------- small helpers ----------

function expandHome(p) {
  if (p === '~') return os.homedir();
  return p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p;
}

function today(opts) {
  if (opts.today) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.today)) throw new Usage('--today takes a date, YYYY-MM-DD');
    return opts.today;
  }
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

function oneLine(s) {
  return String(s ?? '').replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseArgs(argv) {
  const opts = { _: [] };
  const flags = new Set(['open', 'again']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { opts._.push(a); continue; }
    const eq = a.indexOf('=');
    const name = (eq > 0 ? a.slice(2, eq) : a.slice(2)).replace(/-([a-z])/g, (m, c) => c.toUpperCase());
    if (flags.has(name)) { opts[name] = true; continue; }
    const value = eq > 0 ? a.slice(eq + 1) : argv[++i];
    if (value === undefined) throw new Usage(`${a} needs a value`);
    opts[name] = value;
  }
  return opts;
}

function homeOf(opts) {
  if (!opts.home) throw new Usage('--home <project home> is required (the home that qa-config.mjs where prints)');
  return path.resolve(expandHome(opts.home));
}

function refOf(opts) {
  if (!opts.ref || !/^\d{4}-\d{2}-\d{2}-\d+$/.test(opts.ref)) throw new Usage('--ref takes a reference such as 2026-11-12-3');
  return opts.ref;
}

function readText(file, what) {
  const p = path.resolve(expandHome(file));
  if (!existsSync(p)) throw new Usage(`no such ${what} file: ${p}`);
  return readFileSync(p, 'utf8');
}

// A save never overwrites the text that stands: it is copied beside itself under the time it was written,
// with -2, -3 ... when that name is taken. (Two saves of one reference at the same moment can still lose one.)
function keepEarlier(file) {
  if (!existsSync(file)) return;
  const d = new Date(statSync(file).mtimeMs);
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  for (let n = 1; ; n++) {
    const to = file.replace(/\.md$/, `.${stamp}${n > 1 ? `-${n}` : ''}.md`);
    try { writeFileSync(to, readFileSync(file), { flag: 'wx' }); return; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}

// ---------- the records: one event per line, never rewritten ----------

function recordsFile(home) {
  return path.join(home, FOLDER, RECORDS);
}

function readEvents(home) {
  const file = recordsFile(home);
  if (!existsSync(file)) return [];
  const out = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('date\t')) continue;
    const f = line.split('\t');
    out.push({ date: f[0] || '', ref: f[1] || '', event: f[2] || '', kind: f[3] || '', id: f[4] || '', severity: f[5] || '', seen: f[6] || '', text: f[7] || '' });
  }
  return out;
}

function appendEvent(home, e) {
  const file = recordsFile(home);
  mkdirSync(path.dirname(file), { recursive: true });
  if (!existsSync(file)) writeFileSync(file, `${HEADER.join('\t')}\n`);
  appendFileSync(file, `${[e.date, e.ref, e.event, e.kind || '', e.id || '', e.severity || '', e.seen || '', oneLine(e.text)].join('\t')}\n`);
}

// Every draft with its state: the last verdict wins, and a ticket keeps the place of its first verdict.
function fold(events) {
  const drafts = new Map();
  let order = 0;
  for (const e of events) {
    let d = drafts.get(e.ref);
    if (!d) {
      d = { ref: e.ref, kind: e.kind || 'ticket', id: '', severity: '', seen: '', title: '', drafted: '', state: 'drafted', verdictAt: null, verdictDate: '', note: '', byUser: false };
      drafts.set(e.ref, d);
    }
    if (e.kind) d.kind = e.kind;
    if (e.id) d.id = e.id;
    if (e.severity) d.severity = e.severity;
    if (e.seen) d.seen = e.seen;
    if (e.event === 'drafted') { d.drafted = e.date; d.title = e.text; }
    if (e.event === 'unchanged' || e.event === 'changed') {
      d.state = e.event;
      d.note = e.text;
      d.verdictDate = e.date;
      d.byUser = /^by the user\b/.test(e.text);
      if (d.verdictAt === null) d.verdictAt = order++;
    }
    if (e.event === 'dropped') { d.state = 'dropped'; d.note = e.text; d.verdictDate = e.date; }
  }
  return [...drafts.values()].filter((d) => d.drafted);
}

function streakOf(drafts) {
  const judged = drafts.filter((d) => d.kind === 'ticket' && (d.state === 'unchanged' || d.state === 'changed') && d.verdictAt !== null).sort((a, b) => a.verdictAt - b.verdictAt);
  let n = 0;
  let resetBy = null;
  let metOn = null;
  for (const d of judged) {
    if (d.state === 'unchanged') {
      n += 1;
      if (n === BAR) metOn = d.verdictDate;
    } else { n = 0; resetBy = d; metOn = null; }
  }
  return { n, resetBy, metOn, judged };
}

function streakLine(s) {
  const reset = s.n === 0 && s.resetBy ? ` (reset by ${s.resetBy.ref}${s.resetBy.id ? `, ${s.resetBy.id}` : ''})` : '';
  return `STREAK: ${s.n} of ${BAR} tickets pasted unchanged in a row${reset}`;
}

// ---------- the format ----------

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function resolveFormat(kind, saved) {
  const base = BY_KIND[kind] || BY_KIND.none;
  const s = isPlainObject(saved) ? saved : null;
  return {
    source: s ? 'config' : 'default',
    learned: s && typeof s.learned === 'string' ? s.learned : null,
    kind,
    fields: s && isPlainObject(s.fields) ? s.fields : base.fields,
    priority: s && isPlainObject(s.priority) ? { field: 'Priority', ...s.priority } : base.priority,
    title: s && typeof s.title === 'string' ? s.title : '{title}',
    headings: { ...HEADINGS, ...(s && isPlainObject(s.headings) ? s.headings : {}) },
    parts: PARTS,
  };
}

// The tracker section of this checkout's config, through the loader beside this script; null with none.
function configTracker() {
  if (!existsSync(LOADER)) return null;
  const r = spawnSync(process.execPath, [LOADER, 'get', 'tracker'], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

function currentFormat(kindArg) {
  const tracker = configTracker();
  if (tracker && typeof tracker.kind === 'string') return resolveFormat(tracker.kind, tracker.bugTicket);
  return resolveFormat(kindArg && BY_KIND[kindArg] ? kindArg : 'none', null);
}

// ---------- checks on a draft ----------

function parseFields(text) {
  const fields = [];
  const problems = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd();
    if (!line.trim()) return;
    const m = /^([A-Za-z][^:]{0,40}):\s*(.*)$/.exec(line);
    if (!m) { problems.push(`fields line ${i + 1} is not "Name: value": ${line.slice(0, 80)}`); return; }
    fields.push([m[1].trim(), m[2].trim()]);
  });
  return { fields, problems };
}

function localPathProblems(text, roots) {
  const literal = roots.filter(Boolean).map((r) => r.replace(/\/+$/, '')).filter((r) => r.length > 1);
  const patterns = [/(^|[\s`'"(])~\//, /\/Users\/[^\s/`'")]+/, /(^|[\s`'"(])\/(private\/)?tmp\//, /\/var\/folders\//, /file:\/\//i, /[A-Za-z]:\\+Users\\/];
  const out = [];
  text.split('\n').forEach((line, i) => {
    if (literal.some((r) => line.includes(r)) || patterns.some((p) => p.test(line))) out.push(`a path of this machine on line ${i + 1}: ${line.trim().slice(0, 100)}`);
  });
  return out;
}

function headingLines(description) {
  const out = [];
  description.split('\n').forEach((line, i) => {
    const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) out.push({ text: m[1].trim().toLowerCase(), line: i + 1 });
  });
  return out;
}

function layoutProblems(description, format) {
  const problems = [];
  const found = headingLines(description);
  let last = -1;
  for (const part of PARTS) {
    const name = format.headings[part];
    const at = found.findIndex((h) => h.text === String(name).toLowerCase());
    if (at < 0) {
      if (!OPTIONAL_PARTS.includes(part)) problems.push(`the description has no "${name}" heading`);
      continue;
    }
    if (at < last) problems.push(`the "${name}" heading is out of order`);
    last = Math.max(last, at);
  }
  return problems;
}

function refLineProblems(text, ref) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const want = `QA ref: ${ref}`;
  const problems = [];
  if (lines[lines.length - 1] !== want) problems.push(`the last line must be exactly "${want}"`);
  const count = lines.filter((l) => /^QA ref:/i.test(l)).length;
  if (count > 1) problems.push(`"QA ref:" is on ${count} lines; it goes on the last one only`);
  return problems;
}

function gitRoot() {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

// ---------- comparing a pasted text with its draft ----------

// Markup, spacing, pictures and attachments aside: what a tracker changes when it stores and returns a text.
// What is inside inline code is text as it stands, and so is a `_` or `*` inside a word (order_id): a tracker
// keeps those, so a difference there is an edit.
const CODE = /(?<![\\`])(`+)(?!`)(.+?)(?<!`)\1(?!`)|\\?\{\{(.+?)\}\}(?!\})/g;
const oneSpace = (s) => s.replace(/\s+/g, ' ').trim();

function plainLine(raw) {
  const codes = [];
  const keep = (m, ticks, code, wiki) => `\uE000${codes.push(oneSpace(code ?? wiki)) - 1}\uE001`;
  if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(raw.replace(/\\/g, ''))) return ''; // a ruled line, whichever mark draws it
  const line = raw.replace(CODE, keep)
    .replace(/\\\s*$/, '') // a hard line break
    .replace(/\\([!-/:-@[-`{-~])/g, '$1') // an escape; then the code a tracker escaped whole
    .replace(CODE, keep)
    .replace(/&(?:#x20|nbsp);/g, ' ')
    .replace(/^\s*(?:#{1,6}\s+|h[1-6]\.\s+)/, '')
    .replace(/^\s*>+\s?/, '')
    .replace(/^\s*(?:[-*+#]+|\d+[.)])\s+/, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/![^|\s!]+\.(?:png|jpe?g|gif|webp|mp4|mov|webm)(?:\|[^!]*)?!/gi, ' ')
    .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, '$1')
    .replace(/<(https?:\/\/[^>\s]+|[^<>\s@]+@[^<>\s@]+)>/g, '\uE002$1\uE002') // \uE002: a mark stood here, so a word ends here
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...')
    .replace(/(^|\s):[a-z0-9_+-]+:(?=\s|$)/g, '$1')
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/\*{2,}|~{2,}|`+|\{\{|\}\}/g, '\uE002')
    .replace(/(?<![\p{L}\p{N}*_])[*_]+(?=[^\s*_])|(?<=[^\s*_])[*_]+(?![\p{L}\p{N}*_])|\uE002/gu, '');
  return oneSpace(line.replace(/\uE000(\d+)\uE001/g, (m, i) => codes[i]));
}

function normalLines(text) {
  // Not NFKC: it would make 10\u00b2 and 102 one text. Characters nobody sees go.
  const t = String(text).normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u00AD\u200B-\u200D\u2060\uFE0E\uFE0F\uFEFF\uE000-\uE002]/g, '');
  return t.split('\n').map(plainLine).filter(Boolean);
}

function compareTexts(draft, pasted) {
  const a = normalLines(draft);
  // Old Jira marks code with {{ }} and may escape the marks and what is inside: the text is read as it stands, and
  // with those escapes undone. A text that came back with no code marks at all is also read against the draft without its own.
  const braces = (t) => t.replace(/\\/g, '').split('{{').length;
  const jira = braces(pasted) > braces(draft);
  const back = jira ? pasted.replace(/\\([{}])/g, '$1') : pasted;
  const b = normalLines(back);
  const wiki = normalLines(back.replace(/\{\{(.+?)\}\}(?!\})/g, (m) => m.replace(/\\([\\[\]*_+^~?|!-])/g, '$1')));
  const bare = jira || pasted.includes('`') ? a : normalLines(draft.replace(/`/g, ''));
  const one = (l) => l.join(' ');
  if ([b, wiki, normalLines(pasted)].some((l) => one(a) === one(l)) || one(bare) === one(b)) return { same: true, draftOnly: [], pastedOnly: [] };
  const setA = new Set(a);
  const setB = new Set(b);
  const draftOnly = a.filter((l) => !setB.has(l));
  const pastedOnly = b.filter((l) => !setA.has(l));
  return { same: false, draftOnly, pastedOnly };
}

function readDraft(home, ref) {
  const folder = path.join(home, FOLDER, ref);
  for (const [name, kind] of [['ticket.md', 'ticket'], ['comment.md', 'comment']]) {
    const file = path.join(folder, name);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8');
    const cut = text.indexOf('\n\n');
    const head = cut < 0 ? text : text.slice(0, cut);
    const body = cut < 0 ? '' : text.slice(cut + 2);
    const { fields } = parseFields(head);
    return { file, kind, fields, title: (fields.find(([k]) => k.toLowerCase() === 'title') || [])[1] || '', description: body };
  }
  return null;
}

// ---------- the ticket file: every draft in one file, written again from the drafts ----------

// A fence longer than any run of backticks in the text, so a fenced block never ends early.
function fenceFor(text) {
  const runs = String(text).match(/`+/g) || [];
  return '`'.repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
}

// Where a draft stands for the one who logs it: waiting, logged, or dropped.
function logState(d) {
  if (d.state === 'dropped') return 'dropped';
  if (d.state === 'unchanged' || d.state === 'changed') return 'logged';
  // A ticket's id comes from `found`; a comment's id is the ticket it is for, from the start.
  if (d.kind === 'ticket' && d.id) return 'logged';
  return 'waiting';
}

function writeToLog(home) {
  const drafts = fold(readEvents(home));
  const file = path.join(home, FOLDER, TO_LOG);
  const groups = { waiting: [], logged: [], dropped: [] };
  for (const d of drafts) groups[logState(d)].push(d);
  const out = [
    '# Bug tickets to log',
    '',
    'Every bug ticket Flawless drafted for this project, oldest first: the bugs a test run saw that were already on the base branch, and the tickets /flawless:bug-ticket wrote.',
    '',
    'Flawless writes this file again from the drafts in this folder each time one is saved, found in the tracker, or dropped, so an edit made here is lost. To drop a draft, tell /flawless:bug-ticket "I will not file <QA ref>".',
    '',
    'Flawless never files a ticket itself. Until it can, with your leave, log each one under "Waiting to be logged" by hand: set its fields on a new ticket, paste its description whole, keep its last line, and tell /flawless:bug-ticket "ref <QA ref> is <ticket id>". A comment goes on the ticket it names.',
    '',
    `Waiting to be logged: ${groups.waiting.length}. Logged: ${groups.logged.length}. Dropped: ${groups.dropped.length}.`,
    '',
    '## Waiting to be logged',
    '',
  ];
  if (!groups.waiting.length) out.push('None.', '');
  for (const d of groups.waiting) {
    const draft = readDraft(home, d.ref);
    const what = d.kind === 'comment' ? `A comment on ${d.id || 'an existing ticket'}` : 'A new ticket';
    out.push(`### ${d.ref}: ${draft && draft.kind === 'ticket' && draft.title ? draft.title : d.title}`, '');
    out.push(`<!-- ${MARKER} ref=${d.ref} kind=${d.kind}${d.kind === 'comment' && d.id ? ` for=${d.id}` : ''}${d.severity ? ` severity=${d.severity}` : ''} -->`, '');
    out.push(`- ${what}${d.severity ? `, ${d.severity}` : ''}, drafted ${d.drafted}. Draft file: \`${d.ref}/${d.kind === 'comment' ? 'comment.md' : 'ticket.md'}\`.`);
    const proof = path.join(home, FOLDER, d.ref, 'proof.md');
    if (existsSync(proof)) {
      const lines = readFileSync(proof, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length) {
        out.push('- Proof to attach. Look at each one first: dev data can hold real people\'s records.');
        for (const l of lines) out.push(`  - ${l}`);
      }
    }
    out.push('');
    if (!draft) { out.push('The draft file is missing from its folder.', ''); continue; }
    const head = draft.fields.map(([k, v]) => `${k}: ${v}`).join('\n');
    if (head) {
      const f = fenceFor(head);
      out.push('Fields:', '', `${f}text`, head, f, '');
    }
    const body = draft.description.replace(/\s+$/, '');
    const f = fenceFor(body);
    out.push(d.kind === 'comment' ? 'Comment:' : 'Description:', '', `${f}markdown`, body, f, '');
  }
  if (groups.logged.length) {
    out.push('## Logged', '');
    for (const d of groups.logged) {
      const how = d.state === 'unchanged' ? ', pasted with no change' : d.state === 'changed' ? ', pasted with changes' : '';
      const as = d.kind === 'comment' ? `posted on ${d.id || 'its ticket'}` : `logged as ${d.id || 'a ticket whose id is not on record'}`;
      out.push(`- ${d.ref}: ${d.title}. ${as[0].toUpperCase()}${as.slice(1)}${how}.`);
    }
    out.push('');
  }
  if (groups.dropped.length) {
    out.push('## Dropped', '');
    for (const d of groups.dropped) out.push(`- ${d.ref}: ${d.title}. Dropped ${d.verdictDate}${d.note ? `, ${d.note}` : ''}.`);
    out.push('');
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${out.join('\n').replace(/\n+$/, '')}\n`);
  return { file, waiting: groups.waiting.length, logged: groups.logged.length, dropped: groups.dropped.length };
}

function toLogLine(home) {
  const t = writeToLog(home);
  return `TO LOG: ${t.file}: ${t.waiting} waiting to be logged, ${t.logged} logged, ${t.dropped} dropped`;
}

// ---------- commands ----------

function cmdNew(opts) {
  const home = homeOf(opts);
  const day = today(opts);
  const base = path.join(home, FOLDER);
  mkdirSync(base, { recursive: true });
  const taken = new Set(readEvents(home).map((e) => e.ref));
  for (let n = 1; n < 10000; n++) {
    const ref = `${day}-${n}`;
    if (taken.has(ref)) continue;
    const folder = path.join(base, ref);
    try { mkdirSync(folder); } catch (e) { if (e.code === 'EEXIST') continue; throw e; }
    console.log(`REF: ${ref}`);
    console.log(`FOLDER: ${folder}`);
    return 0;
  }
  throw new Error('no free reference for today');
}

function cmdSave(opts) {
  const home = homeOf(opts);
  const ref = refOf(opts);
  const kind = opts.kind || 'ticket';
  if (!['ticket', 'comment'].includes(kind)) throw new Usage('--kind is ticket or comment');
  if (!opts.description) throw new Usage('--description <file> is required');
  if (opts.severity && !SEVERITIES.includes(opts.severity)) throw new Usage(`--severity is one of ${SEVERITIES.join(', ')}`);
  if (!opts.seen || !SEEN.includes(opts.seen)) throw new Usage(`--seen is required, one of ${SEEN.join(', ')}: how the bug was seen this time`);
  const folder = path.join(home, FOLDER, ref);
  if (!existsSync(folder)) throw new Usage(`no folder for ${ref}: reserve it first with "new"`);
  if (kind === 'ticket') {
    // A draft the user pasted into the tracker (a ticket id on record, or a read-back) is never rewritten.
    const before = fold(readEvents(home)).find((d) => d.ref === ref && d.kind === 'ticket');
    if (before && (before.id || before.state === 'unchanged' || before.state === 'changed')) {
      console.log(`REFUSED: ${ref} is already in the tracker${before.id ? ` as ${before.id}` : ''}: a pasted draft is never rewritten; write a still-happens comment for that ticket instead (bug-ticket.md 5)`);
      return 1;
    }
  }
  const description = readText(opts.description, 'description').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  const fieldsText = opts.fields ? readText(opts.fields, 'fields').replace(/\r\n?/g, '\n') : '';
  const proofLines = opts.proof ? readText(opts.proof, 'proof').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim().replace(/^[-*]\s+/, '')).filter(Boolean) : [];
  const proofText = proofLines.length ? `${proofLines.join('\n')}\n` : '';
  const { fields, problems } = parseFields(fieldsText);

  if (/^\s*(```|~~~)/.test(description)) problems.push('the description file holds the outer fence: save the raw text, without it');
  problems.push(...refLineProblems(description, ref));
  const roots = [os.homedir(), home, path.dirname(home), opts.checkout ? path.resolve(expandHome(opts.checkout)) : gitRoot()];
  problems.push(...localPathProblems(description, roots));
  let title = '';
  if (kind === 'ticket') {
    title = (fields.find(([k]) => k.toLowerCase() === 'title') || [])[1] || '';
    if (!title) problems.push('the fields need a "Title:" line');
    problems.push(...localPathProblems(fieldsText, roots).map((p) => `fields: ${p}`));
    problems.push(...layoutProblems(description, currentFormat(opts.trackerKind)));
  } else {
    if (!opts.for) throw new Usage('--for <ticket id> is required for a comment');
    title = `still happens, for ${opts.for}`;
  }
  // How the bug was seen this time, on a ticket and a comment alike: never more than was done.
  const where = kind === 'ticket' ? 'under where it was seen' : 'on its first line';
  if (opts.seen === 'by-hand' && !description.toLowerCase().includes(NOT_REPRODUCED)) problems.push(`a bug nobody reproduced says "${NOT_REPRODUCED}" ${where}`);
  if (opts.seen !== 'by-hand' && description.toLowerCase().includes(NOT_REPRODUCED)) problems.push(`"${NOT_REPRODUCED}" is only for a bug that was not reproduced (--seen by-hand)`);
  if (problems.length) {
    for (const p of problems) console.log(`REFUSED: ${p}`);
    return 1;
  }

  const name = kind === 'ticket' ? 'ticket.md' : 'comment.md';
  const file = path.join(folder, name);
  keepEarlier(file);
  const head = kind === 'ticket' ? fields.map(([k, v]) => `${k}: ${v}`) : [`For: ${opts.for}`, ...fields.map(([k, v]) => `${k}: ${v}`)];
  writeFileSync(file, `${head.join('\n')}\n\n${description}\n`);
  // The proof stays on this machine, beside the draft, never inside it: the ticket file lists it.
  if (proofText) { keepEarlier(path.join(folder, 'proof.md')); writeFileSync(path.join(folder, 'proof.md'), proofText); }
  appendEvent(home, { date: today(opts), ref, event: 'drafted', kind, id: kind === 'comment' ? opts.for : '', severity: opts.severity, seen: opts.seen, text: title });
  console.log(`SAVED: ${file}`);
  console.log(toLogLine(home));
  return 0;
}

function cmdList(opts) {
  const home = homeOf(opts);
  let drafts = fold(readEvents(home));
  if (opts.open) drafts = drafts.filter((d) => d.state === 'drafted');
  if (!drafts.length) { console.log(opts.open ? 'none waiting' : 'no drafts yet'); return 0; }
  for (const d of drafts) console.log(`${d.ref} | ${d.kind} | ${d.state} | ${d.id || 'no id yet'} | drafted ${d.drafted} | ${d.title}`);
  return 0;
}

function walkReports(home) {
  const out = [];
  const tickets = path.join(home, 'tickets');
  if (!existsSync(tickets)) return out;
  for (const t of readdirSync(tickets)) {
    const reports = path.join(tickets, t, 'reports');
    if (!existsSync(reports) || !statSync(reports).isDirectory()) continue;
    for (const f of readdirSync(reports)) if (f.endsWith('.md')) out.push({ ticket: t, file: path.join(reports, f) });
  }
  return out;
}

function cmdKnown(opts) {
  const home = homeOf(opts);
  const words = (opts.words || '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
  const need = Math.min(2, words.length);
  const hit = (line) => {
    if (!words.length) return true;
    const low = line.toLowerCase();
    return words.filter((w) => low.includes(w)).length >= need;
  };
  let n = 0;
  for (const d of fold(readEvents(home))) {
    if (!hit(d.title)) continue;
    console.log(`DRAFT ${d.ref} | ${d.kind} | ${d.state} | ${d.id || 'no id yet'} | ${d.title}`);
    n++;
  }
  const byDesign = path.join(home, 'by-design.md');
  if (existsSync(byDesign)) {
    for (const line of readFileSync(byDesign, 'utf8').split('\n')) {
      if (!line.startsWith('- ') || !hit(line)) continue;
      console.log(`BY-DESIGN ${line.slice(2).trim()}`);
      n++;
    }
  }
  // Only with words: the defect headings and the bullets of every run record would be a long list.
  if (words.length) {
    let shown = 0;
    for (const { ticket, file } of walkReports(home)) {
      const lines = readFileSync(file, 'utf8').split('\n');
      for (let i = 0; i < lines.length && shown < 40; i++) {
        const line = lines[i];
        if (!/^\s*(#{2,4}\s|[-*]\s)/.test(line) || !hit(line)) continue;
        console.log(`RECORD ${ticket} ${path.basename(file)}:${i + 1}: ${oneLine(line).slice(0, 220)}`);
        shown++;
        n++;
      }
    }
  }
  if (!n) console.log('none');
  return 0;
}

function cmdFound(opts) {
  const home = homeOf(opts);
  const ref = refOf(opts);
  if (!opts.id) throw new Usage('--id <tracker id> is required');
  const d = fold(readEvents(home)).find((x) => x.ref === ref);
  if (!d) { console.log(`REFUSED: no draft ${ref} in ${recordsFile(home)}`); return 1; }
  appendEvent(home, { date: today(opts), ref, event: 'found', kind: d.kind, id: oneLine(opts.id) });
  console.log(`FOUND: ${ref} is ${oneLine(opts.id)}`);
  console.log(toLogLine(home));
  return 0;
}

function verdictLines(home, d, state, note, before) {
  const after = streakOf(fold(readEvents(home)));
  const lines = [];
  if (d.kind === 'ticket') {
    lines.push(streakLine(after));
    if (state === 'unchanged' && before.n < BAR && after.n >= BAR) lines.push(`BAR MET NOW: the last ${BAR} tickets pasted in this project were unchanged`);
    if (state === 'changed' && before.n >= BAR) lines.push(`BAR LOST: ${d.ref} was changed after the bar was met; the count starts again`);
  } else {
    lines.push('A comment does not count toward the bar.');
  }
  return lines;
}

function cmdCompare(opts) {
  const home = homeOf(opts);
  const ref = refOf(opts);
  if (!opts.description) throw new Usage('--description <file> is required: the text as the tracker returned it');
  const drafts = fold(readEvents(home));
  const d = drafts.find((x) => x.ref === ref);
  const draft = readDraft(home, ref);
  if (!d || !draft) { console.log(`REFUSED: no saved draft for ${ref}`); return 1; }
  if ((d.state === 'unchanged' || d.state === 'changed') && !opts.again) {
    console.log(`ALREADY: ${ref} was judged ${d.state} on ${d.verdictDate}${d.byUser ? ', by the user' : ''}; a draft is judged once (--again judges it anew)`);
    return 0;
  }
  const pasted = readText(opts.description, 'description');
  const title = opts.titleFile ? readText(opts.titleFile, 'title') : opts.title;
  const what = [];
  const detail = [];
  if (draft.kind === 'ticket' && title !== undefined && normalLines(title).join(' ') !== normalLines(draft.title).join(' ')) {
    what.push('the title');
    detail.push(`  DRAFT TITLE: ${oneLine(draft.title)}`, `  TICKET TITLE: ${oneLine(title)}`);
  }
  const cmp = compareTexts(draft.description, pasted);
  if (!cmp.same) {
    what.push(`the description (draft lines not in the ticket: ${cmp.draftOnly.length}; ticket lines not in the draft: ${cmp.pastedOnly.length})`);
    for (const l of cmp.draftOnly.slice(0, 8)) detail.push(`  DRAFT ONLY: ${l.slice(0, 200)}`);
    for (const l of cmp.pastedOnly.slice(0, 8)) detail.push(`  TICKET ONLY: ${l.slice(0, 200)}`);
    if (!cmp.draftOnly.length && !cmp.pastedOnly.length) detail.push('  The same lines, in another order.');
  }
  const before = streakOf(drafts);
  const id = opts.id ? oneLine(opts.id) : d.id;
  const state = what.length ? 'changed' : 'unchanged';
  const folder = path.join(home, FOLDER, ref);
  keepEarlier(path.join(folder, 'read-back.md'));
  writeFileSync(path.join(folder, 'read-back.md'), `${title !== undefined ? `Title: ${oneLine(title)}\n` : ''}Read back: ${today(opts)}${id ? `, ${id}` : ''}\n\n${pasted.replace(/\s+$/, '')}\n`);
  appendEvent(home, { date: today(opts), ref, event: state, kind: d.kind, id, text: what.join('; ') });
  const name = `${ref}${id ? ` (${id})` : ''}`;
  if (state === 'unchanged') console.log(`UNCHANGED: ${name}`);
  else {
    console.log(`CHANGED: ${name}: ${what.join('; ')}`);
    for (const l of detail) console.log(l);
  }
  for (const l of verdictLines(home, d, state, what.join('; '), before)) console.log(l);
  console.log(toLogLine(home));
  return 0;
}

function cmdMark(opts) {
  const home = homeOf(opts);
  const ref = refOf(opts);
  const state = opts._[1];
  if (!['unchanged', 'changed', 'dropped'].includes(state)) throw new Usage('mark takes unchanged, changed or dropped');
  const drafts = fold(readEvents(home));
  const d = drafts.find((x) => x.ref === ref);
  if (!d) { console.log(`REFUSED: no draft ${ref} in ${recordsFile(home)}`); return 1; }
  const before = streakOf(drafts);
  const note = `by the user${opts.note ? `: ${oneLine(opts.note)}` : ''}`;
  appendEvent(home, { date: today(opts), ref, event: state, kind: d.kind, id: d.id, text: note });
  console.log(`MARKED: ${ref} ${state}, by the user`);
  if (state !== 'dropped') for (const l of verdictLines(home, d, state, note, before)) console.log(l);
  console.log(toLogLine(home));
  return 0;
}

function cmdToLog(opts) {
  console.log(toLogLine(homeOf(opts)));
  return 0;
}

function cmdStatus(opts) {
  const home = homeOf(opts);
  const drafts = fold(readEvents(home));
  const tickets = drafts.filter((d) => d.kind === 'ticket');
  const count = (state) => tickets.filter((d) => d.state === state).length;
  const comments = drafts.filter((d) => d.kind === 'comment').length;
  console.log(`DRAFTS: tickets written ${tickets.length}; pasted unchanged ${count('unchanged')}; pasted changed ${count('changed')}; waiting to be found ${count('drafted')}; dropped ${count('dropped')}${comments ? `; comments ${comments}` : ''}`);
  const s = streakOf(drafts);
  console.log(streakLine(s));
  console.log(s.n >= BAR ? `BAR: met on ${s.metOn || 'an earlier day'} (${s.n} in a row)` : `BAR: not met (${BAR - s.n} to go)`);
  const changed = s.judged.filter((d) => d.state === 'changed');
  if (changed.length) {
    const last = changed[changed.length - 1];
    console.log(`LAST CHANGED: ${last.ref}${last.id ? ` (${last.id})` : ''} on ${last.verdictDate}: ${last.note || 'no note'}`);
  }
  // A dropped draft never moves the count, so the user is told how many the count leaves out.
  const dropped = tickets.filter((d) => d.state === 'dropped' && (!s.resetBy || d.verdictDate >= s.resetBy.verdictDate)).length;
  if (dropped) console.log(`DROPPED SINCE THE COUNT BEGAN: ${dropped}`);
  for (const d of drafts.filter((x) => x.state === 'drafted')) console.log(`WAITING: ${d.ref} | ${d.kind} | ${d.id || 'no id yet'} | drafted ${d.drafted} | ${d.title}`);
  return 0;
}

function cmdFormat(opts) {
  console.log(JSON.stringify(currentFormat(opts.kind), null, 2));
  return 0;
}

// sync: leave out from here
// ---------- self-test ----------

function selfTest() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'bug-ticket-selftest-'));
  const home = path.join(tmp, 'qa', 'demo');
  const self = fileURLToPath(import.meta.url);
  let good = true;
  const run = (args) => {
    const r = spawnSync(process.execPath, [self, ...args], { cwd: tmp, encoding: 'utf8', env: { ...process.env, QA_HOME: path.join(tmp, 'qa') } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const check = (name, cond, out = '') => {
    if (cond) { console.log(`ok ${name}`); return; }
    good = false;
    console.log(`FAIL ${name}${out ? `\n${out.trim().split('\n').map((l) => `    ${l}`).join('\n')}` : ''}`);
  };
  const put = (name, text) => { const f = path.join(tmp, name); writeFileSync(f, text); return f; };
  const description = (ref, extra = '') => [
    '## What happens', '', 'On the Tuesday schedule, **the 10:00 class is listed above the 9:00 class**.', '',
    '## Steps to reproduce', '', '1. Sign in as `member-1@example.com`.', '2. Open the Tuesday schedule.', '',
    '## Expected', '', 'Classes are listed earliest first.', '',
    '## Actual', '', 'Pilates at 10:00 is above Spin at 9:00.', '',
    '## Severity', '', '\u{1F7E0} **Serious**: members read the wrong order of their day.', '',
    "## Why it's a bug", '', 'The app is built to list classes earliest first.', '',
    '## Where it was seen', '', `Branch \`main\` at \`1a2b3c4\`, on a local copy of the app, 2026-11-12. ${extra}`.trim(), '',
    '## For the developer', '', '**Cause:** the start times are compared as text at `src/classes/list.js:9`.', '**Suggested fix:** one route is to sort by the stored start time.', '',
    '## Prompt for an AI coding session', '', 'You are working in the classbook repo. Reproduce first, then fix.', '',
    `QA ref: ${ref}`, '',
  ].join('\n');
  const fields = put('fields.txt', 'Title: The Tuesday schedule lists the 10:00 class above the 9:00 class\nType: Bug\n');
  const day = '2026-11-12';

  // new
  let r = run(['new', '--home', home, '--today', day]);
  check('new gives the first reference of the day', r.code === 0 && r.out.includes(`REF: ${day}-1`) && existsSync(path.join(home, FOLDER, `${day}-1`)), r.out);
  r = run(['new', '--home', home, '--today', day]);
  check('new counts on', r.out.includes(`REF: ${day}-2`), r.out);

  // save: refusals
  const bad = (name, text, want, extra = []) => {
    const f = put('bad.md', text);
    const x = run(['save', '--home', home, '--ref', `${day}-1`, '--fields', fields, '--description', f, '--today', day, '--seen', 'reproduced', ...extra]);
    check(name, x.code === 1 && x.out.includes('REFUSED:') && x.out.includes(want), x.out);
  };
  bad('save refuses a draft with no reference line', description(`${day}-1`).replace(`QA ref: ${day}-1`, ''), 'the last line must be exactly');
  bad('save refuses another draft\'s reference', description(`${day}-2`), 'the last line must be exactly');
  bad('save refuses a path of this machine', description(`${day}-1`).replace('Reproduce first', `Run ${os.homedir()}/qa/demo/replay first`), 'a path of this machine');
  bad('save refuses a home-relative path', description(`${day}-1`).replace('Reproduce first', 'Open ~/qa/demo/tickets first'), 'a path of this machine');
  bad('save refuses a missing part', description(`${day}-1`).replace('## Expected\n\nClasses are listed earliest first.\n\n', ''), 'no "Expected" heading');
  bad('save refuses parts out of order', description(`${day}-1`).replace("## Why it's a bug\n\nThe app is built to list classes earliest first.\n\n", '').replace('## What happens', "## Why it's a bug\n\nThe app is built to list classes earliest first.\n\n## What happens"), 'out of order');
  bad('save wants the not-reproduced words for a bug seen by hand', description(`${day}-1`), NOT_REPRODUCED, ['--seen', 'by-hand']);
  bad('save refuses the not-reproduced words on a reproduced bug', description(`${day}-1`, 'Seen by hand, not reproduced.'), 'only for a bug that was not reproduced', ['--seen', 'reproduced']);
  const noTitle = put('no-title.txt', 'Type: Bug\n');
  r = run(['save', '--home', home, '--ref', `${day}-1`, '--fields', noTitle, '--description', put('d.md', description(`${day}-1`)), '--seen', 'reproduced', '--today', day]);
  check('save refuses fields with no title', r.code === 1 && r.out.includes('"Title:"'), r.out);
  r = run(['save', '--home', home, '--ref', `${day}-1`, '--fields', fields, '--description', put('d.md', description(`${day}-1`)), '--today', day]);
  check('save wants to know how the bug was seen', r.code === 2 && r.out.includes('--seen is required'), r.out);

  // save: a good ticket, with the developer part left out in the second
  r = run(['save', '--home', home, '--ref', `${day}-1`, '--fields', fields, '--description', put('d1.md', description(`${day}-1`, 'Reproduced once in a headless browser.')), '--severity', 'Serious', '--seen', 'reproduced', '--today', day]);
  const saved = path.join(home, FOLDER, `${day}-1`, 'ticket.md');
  check('save writes the ticket', r.code === 0 && r.out.includes(`SAVED: ${saved}`) && readFileSync(saved, 'utf8').startsWith('Title: The Tuesday schedule'), r.out);
  const noDev = description(`${day}-2`, 'Seen by hand, not reproduced.').replace(/## For the developer[\s\S]*?(?=## Prompt)/, '');
  r = run(['save', '--home', home, '--ref', `${day}-2`, '--fields', fields, '--description', put('d2.md', noDev), '--seen', 'by-hand', '--today', day]);
  check('save takes a ticket with no developer part', r.code === 0, r.out);
  r = run(['save', '--home', home, '--ref', `${day}-1`, '--fields', fields, '--description', put('d1b.md', description(`${day}-1`, 'Reproduced once in a headless browser.')), '--seen', 'reproduced', '--today', day]);
  check('save keeps the earlier text beside a new one', r.code === 0 && readdirSync(path.join(home, FOLDER, `${day}-1`)).filter((f) => /^ticket\.\d{8}-\d{6}\.md$/.test(f)).length === 1, r.out);

  // the ticket file: every draft once, in full while it waits, with its proof
  const toLog = path.join(home, FOLDER, TO_LOG);
  const proof = put('proof.txt', `- ${tmp}/run/item-3.png: the 10:00 class above the 9:00 class\n\n`);
  const fenced = description(`${day}-2`, 'Seen by hand, not reproduced.').replace(/## For the developer[\s\S]*?(?=## Prompt)/, '').replace('Reproduce first, then fix.', 'Reproduce first, then fix.\n\n```js\nsortClasses(list)\n```');
  r = run(['save', '--home', home, '--ref', `${day}-2`, '--fields', fields, '--description', put('d2b.md', fenced), '--seen', 'by-hand', '--today', day, '--proof', proof]);
  let page = existsSync(toLog) ? readFileSync(toLog, 'utf8') : '';
  check('save writes the ticket file and says how many wait', r.code === 0 && r.out.includes(`TO LOG: ${toLog}: 2 waiting to be logged, 0 logged, 0 dropped`), r.out);
  check('the ticket file holds each draft once, in full, with its marker',
    page.split(`<!-- ${MARKER} ref=${day}-1 kind=ticket severity=Serious -->`).length === 2 && page.split(`<!-- ${MARKER} ref=${day}-2 kind=ticket -->`).length === 2
    && page.includes(`### ${day}-1: The Tuesday schedule lists the 10:00 class above the 9:00 class`) && page.includes('Title: The Tuesday schedule lists') && page.includes(`QA ref: ${day}-2`), page);
  check('the ticket file fences a description that holds a fence', page.includes('````markdown') && page.includes('```js\nsortClasses(list)\n```'), page);
  check('the ticket file lists the proof, kept beside the draft', page.includes(`  - ${tmp}/run/item-3.png: the 10:00 class above the 9:00 class`) && existsSync(path.join(home, FOLDER, `${day}-2`, 'proof.md')), page);

  // list, known
  r = run(['list', '--home', home, '--open']);
  check('list --open shows both drafts', r.out.includes(`${day}-1 | ticket | drafted`) && r.out.includes(`${day}-2 | ticket | drafted`), r.out);
  mkdirSync(path.join(home, 'tickets', 'GYM-1', 'reports'), { recursive: true });
  writeFileSync(path.join(home, 'by-design.md'), '# Behaviors the product owner ruled by design\n- GYM-9 defect 2 (2026-10-01): The schedule hides cancelled classes. Reason: "meant".\n');
  writeFileSync(path.join(home, 'tickets', 'GYM-1', 'reports', 'report-abc1234.md'), '**Pre-existing, not this branch:**\n\n- (Serious) The Tuesday schedule lists 10:00 above 9:00.\n');
  r = run(['known', '--home', home, '--words', 'schedule,tuesday,cancelled']);
  check('known finds a draft, a by-design entry and a record line', /DRAFT 2026-11-12-1/.test(r.out) && r.out.includes('BY-DESIGN GYM-9') && r.out.includes('RECORD GYM-1 report-abc1234.md:3'), r.out);
  r = run(['known', '--home', home, '--words', 'invoice,total']);
  check('known says none', r.out.trim() === 'none', r.out);

  // compare: a tracker's own changes are not a change
  const noisy = description(`${day}-1`, 'Reproduced once in a headless browser.')
    .replace(/^## /gm, '### ').replace(/^1\. /m, '1) ').replace('**Cause:**', '*Cause:*').replace(/\n\n/g, '\n\n\n')
    .replace('## Expected', '## Expected').replace('`member-1@example.com`', 'member-1@example.com')
    .replace('\n### Expected', '\n![shot](https://tracker.example/files/1.png)\n\n### Expected');
  r = run(['compare', '--home', home, '--ref', `${day}-1`, '--id', 'GYM-300', '--title', 'The Tuesday schedule lists the 10:00 class above the 9:00 class', '--description', put('rb1.md', noisy), '--today', day]);
  check('compare reads markup, spacing and a picture as unchanged', r.code === 0 && r.out.includes(`UNCHANGED: ${day}-1 (GYM-300)`) && r.out.includes('STREAK: 1 of 20'), r.out);
  r = run(['compare', '--home', home, '--ref', `${day}-1`, '--description', put('rb1.md', noisy), '--today', day]);
  check('compare judges a draft once', r.out.includes('ALREADY:'), r.out);
  r = run(['compare', '--home', home, '--ref', `${day}-2`, '--id', 'GYM-301', '--title', 'Schedule order is wrong', '--description', put('rb2.md', noDev.replace('Classes are listed earliest first.', 'Classes are listed by start time.')), '--today', day]);
  check('compare names what changed, and the count starts again', r.out.includes('CHANGED:') && r.out.includes('the title') && r.out.includes('DRAFT ONLY: Classes are listed earliest first.') && r.out.includes('TICKET ONLY: Classes are listed by start time.') && r.out.includes(`STREAK: 0 of 20 tickets pasted unchanged in a row (reset by ${day}-2, GYM-301)`), r.out);
  check('compare keeps what it read', existsSync(path.join(home, FOLDER, `${day}-2`, 'read-back.md')));
  r = run(['save', '--home', home, '--ref', `${day}-1`, '--fields', fields, '--description', put('d1c.md', description(`${day}-1`, 'Reproduced once in a headless browser.')), '--seen', 'reproduced', '--today', day]);
  check('save never rewrites a draft that was pasted into the tracker', r.code === 1 && r.out.includes(`REFUSED: ${day}-1 is already in the tracker as GYM-300`)
    && readdirSync(path.join(home, FOLDER, `${day}-1`)).filter((f) => /^ticket\.\d{8}-\d{6}\.md$/.test(f)).length === 1, r.out);

  // compare: what a tracker does to a text, and what only a person does
  const literal = '**Cause:** `A_B` is read as `a*b`, so order_id 10\u00b2 and <b> stay.\n**Suggested fix:** match `^\\d+\\.$` in `{{ user_name }}`.\n\n---\n\n- one';
  const same = (name, text) => check(`compare: ${name} is unchanged`, compareTexts(literal, text).same, JSON.stringify(compareTexts(literal, text)));
  const differs = (name, from, to) => check(`compare: ${name} is an edit`, literal.includes(from) && !compareTexts(literal, literal.replace(from, () => to)).same);
  same('a line break kept as a backslash', literal.replace('stay.\n', 'stay.\\\n'));
  same('an escape', literal.replace('order_id', 'order\\_id').replace('<b>', '\\<b\\>'));
  same('another mark for bold, for a list and for code', literal.replace('**Cause:**', '_Cause:_').replace('- one', '* one').replace('`A_B`', '{{A_B}}'));
  same('a character nobody sees', literal.replace('`A_B`', '\u200b`A_B`\u200b'));
  same('a paste as plain text, escaped whole', literal.replace(/[\\*`{}-]/g, '\\$&'));
  same('a ruled line drawn with another mark', literal.replace('---', '* * *'));
  same('a text whose code marks are all gone', literal.replace(/`/g, ''));
  const jira = literal.replace(/`([^`]+)`/g, '{{$1}}');
  same('old Jira code', jira);
  same('old Jira code with its marks escaped', jira.replace(/\{\{(?=A_B|a\*b)/g, '\\{{'));
  same('old Jira code with a name escaped in it', jira.replace('A_B', 'A\\_B').replace('a*b', 'a\\*b'));
  for (const [code, to] of [['__typename', 'typename'], ['*.ts', '.ts'], ['^\\d+\\.$', '^\\d+.$']]) {
    check(`compare: old Jira code ${code} cut to ${to} is an edit`, compareTexts(`Read \`${code}\`.`, `Read {{${code}}}.`).same && !compareTexts(`Read \`${code}\`.`, `Read {{${to}}}.`).same);
  }
  check('compare: old Jira code that holds a literal \\{ is unchanged', compareTexts('Match `^\\{\\d+\\}$`.', 'Match {{^\\{\\d+\\}$}}.').same);
  check('compare: a template in a sentence, escaped by the tracker, is unchanged', compareTexts('Shows {{x_y}} as it is.', 'Shows {{x\\_y}} as it is.').same);
  same('bold written the other way against a name', literal.replace('**Cause:** `A_B`', '*Cause:* `A_B`'));
  check('compare: italics beside an address are markup', compareTexts('_for_<a@one.test>', '*for*<a@one.test>').same);
  check('compare: a space written as a code is unchanged', compareTexts('   - one step', '&#x20;  \\- one step').same);
  differs('an underscore of a name', 'order_id', 'orderid');
  differs('an underscore of inline code', '`A_B`', '`AB`');
  differs('a star of inline code', '`a*b`', '`ab`');
  differs('a backslash of inline code', '\\.$', '.$');
  differs('the braces of inline code', '`{{ user_name }}`', '`user_name`');
  differs('a small two', '10\u00b2', '102');

  // a text that stands is never overwritten, also when two fall in one second
  const kref = /REF: (\S+)/.exec(run(['new', '--home', home, '--today', day]).out)[1];
  const kept = path.join(home, FOLDER, kref);
  const sameTime = new Date(2026, 10, 12, 9, 0, 0);
  for (let n = 1; n <= 4; n++) {
    run(['save', '--home', home, '--ref', kref, '--fields', fields, '--description', put('k.md', description(kref, `Revision ${n}.`)), '--seen', 'reproduced', '--today', day, '--proof', put('kp.txt', `/shots/${n}.png: revision ${n}\n`)]);
    for (const f of ['ticket.md', 'proof.md']) utimesSync(path.join(kept, f), sameTime, sameTime);
  }
  const texts = (name) => readdirSync(kept).filter((f) => f.startsWith(name)).map((f) => readFileSync(path.join(kept, f), 'utf8')).join('\n');
  check('four saves in one second keep four texts and four proof lists', [1, 2, 3, 4].every((n) => texts('ticket').includes(`Revision ${n}.`) && texts('proof').includes(`revision ${n}`)), readdirSync(kept).join(' '));
  for (const n of [1, 2]) run(['compare', '--home', home, '--ref', kref, '--description', put('kb.md', `Returned ${n}.`), '--again', '--today', day]);
  check('a second read-back keeps the first', [1, 2].every((n) => texts('read-back').includes(`Returned ${n}.`)), readdirSync(kept).join(' '));
  run(['mark', '--home', home, '--ref', kref, 'dropped', '--today', day]);

  // mark: the user's word wins
  r = run(['mark', '--home', home, '--ref', `${day}-2`, 'unchanged', '--note', 'a developer edited it later', '--today', day]);
  check('mark lets the user overrule a read-back', r.out.includes('MARKED:') && r.out.includes('STREAK: 2 of 20'), r.out);

  // a comment is recorded and does not count
  r = run(['new', '--home', home, '--today', day]);
  const cref = /REF: (\S+)/.exec(r.out)[1];
  const comment = `Still happens on \`main\` at \`1a2b3c4\` (a local copy of the app, 2026-11-12). Reproduced once in a headless browser as \`member-1@example.com\`.\n\nThe 10:00 class is still listed above the 9:00 class.\n\nQA ref: ${cref}\n`;
  r = run(['save', '--home', home, '--ref', cref, '--kind', 'comment', '--for', 'GYM-88', '--description', put('c.md', comment), '--seen', 'by-hand', '--today', day]);
  check('save refuses a comment that claims more than was seen', r.code === 1 && r.out.includes(`"${NOT_REPRODUCED}" on its first line`), r.out);
  const handComment = `Seen by hand, not reproduced, on \`main\` at \`1a2b3c4\` (a local copy of the app, 2026-11-12). The app was not running.\n\nThe 10:00 class is listed above the 9:00 class.\n\nQA ref: ${cref}\n`;
  r = run(['save', '--home', home, '--ref', cref, '--kind', 'comment', '--for', 'GYM-88', '--description', put('c-hand.md', handComment), '--seen', 'reproduced', '--today', day]);
  check('save refuses the not-reproduced words on a reproduced comment', r.code === 1 && r.out.includes('only for a bug that was not reproduced'), r.out);
  r = run(['save', '--home', home, '--ref', cref, '--kind', 'comment', '--for', 'GYM-88', '--description', put('c.md', comment), '--seen', 'reproduced', '--today', day]);
  check('save writes a comment', r.code === 0 && r.out.includes('comment.md'), r.out);
  r = run(['compare', '--home', home, '--ref', cref, '--description', put('c-rb.md', comment), '--today', day]);
  check('a comment does not move the count', r.out.includes('UNCHANGED:') && r.out.includes('does not count') && !r.out.includes('STREAK:'), r.out);

  // the bar
  let last = '';
  for (let i = 0; i < 18; i++) {
    const n = /REF: (\S+)/.exec(run(['new', '--home', home, '--today', day]).out)[1];
    run(['save', '--home', home, '--ref', n, '--fields', fields, '--description', put('dn.md', description(n, 'Reproduced once in a headless browser.')), '--seen', 'reproduced', '--today', day]);
    last = run(['compare', '--home', home, '--ref', n, '--description', put('dn-rb.md', description(n, 'Reproduced once in a headless browser.')), '--today', day]).out;
  }
  check('the twentieth unchanged ticket meets the bar', last.includes('STREAK: 20 of 20') && last.includes('BAR MET NOW'), last);
  r = run(['status', '--home', home]);
  check('status says the bar is met', r.out.includes(`BAR: met on ${day} (20 in a row)`) && r.out.includes('DRAFTS: tickets written 21; pasted unchanged 20;'), r.out);
  const n21 = /REF: (\S+)/.exec(run(['new', '--home', home, '--today', day]).out)[1];
  run(['save', '--home', home, '--ref', n21, '--fields', fields, '--description', put('d21.md', description(n21, 'Reproduced once in a headless browser.')), '--seen', 'reproduced', '--today', day]);
  r = run(['status', '--home', home]);
  check('status lists a draft still waiting', r.out.includes(`WAITING: ${n21}`), r.out);
  r = run(['compare', '--home', home, '--ref', n21, '--description', put('d21-rb.md', description(n21, 'Reproduced twice.')), '--today', day]);
  check('a changed ticket after the bar loses it', r.out.includes('BAR LOST') && r.out.includes('STREAK: 0 of 20'), r.out);
  r = run(['mark', '--home', home, '--ref', n21, 'dropped', '--today', day]);
  check('mark dropped is recorded', r.out.includes('MARKED:'), r.out);

  // found, format, usage
  const n22 = /REF: (\S+)/.exec(run(['new', '--home', home, '--today', day]).out)[1];
  run(['save', '--home', home, '--ref', n22, '--fields', fields, '--description', put('d22.md', description(n22, 'Reproduced once in a headless browser.')), '--seen', 'reproduced', '--today', day]);
  r = run(['found', '--home', home, '--ref', n22, '--id', 'GYM-400', '--today', day]);
  const listed = run(['list', '--home', home, '--open']).out;
  check('found records the tracker id', r.out.includes(`FOUND: ${n22} is GYM-400`) && listed.includes(`${n22} | ticket | drafted | GYM-400`), `${r.out}${listed}`);
  r = run(['to-log', '--home', home]);
  page = readFileSync(toLog, 'utf8');
  const waitingPart = page.split('## Logged')[0];
  check('to-log moves a logged ticket and a dropped one out of the waiting list',
    r.out.includes(`TO LOG: ${toLog}: 0 waiting to be logged, 22 logged, 2 dropped`)
    && page.includes(`- ${day}-1: The Tuesday schedule lists the 10:00 class above the 9:00 class. Logged as GYM-300, pasted with no change.`)
    && page.includes(`- ${n22}: `) && page.includes('Logged as GYM-400.') && page.includes(`- ${cref}: still happens, for GYM-88. Posted on GYM-88, pasted with no change.`)
    && page.includes(`\n- ${n21}: `) && page.indexOf(`- ${n21}: `) > page.indexOf('## Dropped') && !waitingPart.includes(`ref=${day}-1 `) && waitingPart.includes('None.'), `${r.out}\n${page}`);
  r = run(['format', '--kind', 'jira']);
  let f = null;
  try { f = JSON.parse(r.out); } catch { f = null; }
  check('format gives the defaults for a tracker kind', f && f.source === 'default' && f.priority.Blocker === 'Highest' && f.headings.why === "Why it's a bug" && f.fields.Type === 'Bug', r.out);
  const custom = resolveFormat('linear', { learned: '2026-11-12', fields: { Labels: 'Bug, QA' }, priority: { Blocker: 'P0', Serious: 'P1', Minor: 'P3' }, headings: { steps: 'How to reproduce' } });
  check('a saved format wins over the defaults', custom.source === 'config' && custom.fields.Labels === 'Bug, QA' && custom.priority.Serious === 'P1' && custom.priority.field === 'Priority' && custom.headings.steps === 'How to reproduce' && custom.headings.what === 'What happens');
  r = run(['save', '--home', home]);
  check('a wrong command line exits 2', r.code === 2, r.out);

  if (good) rmSync(tmp, { recursive: true, force: true });
  console.log(good ? 'SELFTEST: ok' : `SELFTEST: FAILED (kept ${tmp})`);
  return good ? 0 : 1;
}
// sync: leave out to here

// ---------- main ----------

function main(argv) {
  // sync: leave out from here
  if (argv[0] === '--self-test' || argv[0] === '--selftest') return selfTest();
  // sync: leave out to here
  const opts = parseArgs(argv);
  const cmd = opts._[0];
  if (cmd === 'new') return cmdNew(opts);
  if (cmd === 'save') return cmdSave(opts);
  if (cmd === 'list') return cmdList(opts);
  if (cmd === 'known') return cmdKnown(opts);
  if (cmd === 'found') return cmdFound(opts);
  if (cmd === 'compare') return cmdCompare(opts);
  if (cmd === 'mark') return cmdMark(opts);
  if (cmd === 'status') return cmdStatus(opts);
  if (cmd === 'format') return cmdFormat(opts);
  if (cmd === 'to-log') return cmdToLog(opts);
  throw new Usage('usage: bug-ticket.mjs new | save | list | known | found | compare | mark | status | format | to-log (see the header of this file)');
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  if (e instanceof Usage) { console.error(e.message); process.exitCode = 2; } else throw e;
}

export { normalLines, compareTexts, resolveFormat, fold, streakOf, HEADINGS, PARTS, BAR };
