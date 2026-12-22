#!/usr/bin/env node
// The Flawless plugin's project config loader. It finds this checkout's qa.config.mjs, applies the
// defaults, checks it, and runs its health checks, smoke check and sign-in. No dependencies;
// Node 20 for smoke and login (Playwright 1.63 needs it); 18 for the other commands. Run it from
// inside the checkout under test. references/config.md is the contract.
//
//   node qa-config.mjs where                         the paths it uses, as JSON
//   node qa-config.mjs get [key.path]                the resolved config, or one key, as JSON
//   node qa-config.mjs check                         validate the config
//   node qa-config.mjs browsers [--json]             the browser cap for this machine
//   node qa-config.mjs health                        run every health check
//   node qa-config.mjs smoke [user]                  sign in headless, wait for the ready signal, run the probe
//   node qa-config.mjs login [user] --state <file>   sign in and save the browser storage state
//   node qa-config.mjs served <file> <text>          does the app serve the text the branch added to that file
//   node qa-config.mjs migrate <base sha> [--head <sha>] [--dry-run] [--settle <name>]...
//                                                    apply the branch's own pending migrations (app.migrate); --head is the
//                                                    commit the run recorded: with another one checked out, nothing is applied;
//                                                    --settle records a migration's file as the text the database holds
//   node qa-config.mjs start --log <file> [--asked]  with app.restart, or --asked (the user asked for this start), start the app when its health checks fail,
//                                                    or, when it is partly up, apply the home config's app.repairs entry whose checks are the failing ones
//   node qa-config.mjs approve                       approve this checkout's repo config (.claude/qa/, or QA_CONFIG's), as it is now
//   node qa-config.mjs tidy [<ticket folder>...]     move what an older version left at a ticket folder's top
// sync: leave out from here
//   node qa-config.mjs --selftest                    the approval, QA_CONFIG, QA_HOME, start, repair, ticket format, old bugBody name and migrate cases, in a throwaway checkout
// sync: leave out to here
//
// A repo config is code that runs when it loads, so the loader never imports one the user has not
// approved: it reads as no config (exit 3) until `approve` records that exact file's sha256 in
// ~/qa/.approved-repo-configs. Any change to the file needs a new approval.
//
// Environment: QA_CONFIG=<file> uses that config file; QA_HOME=<folder> replaces ~/qa. A QA_CONFIG file
// inside the checkout, in its superproject, or in another worktree of its repository, is a repo config,
// since a committed .claude/settings.json env block or an .envrc can set QA_CONFIG. A QA_HOME set there is
// refused (homeStop): its configs and approvals would be the repo's own files.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { accessSync, appendFileSync, chmodSync, closeSync, constants, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// The browser-wide stop that keeps a page on this machine, shared with the Playwright CLI's run browsers.
import localGuard from './local-guard.cjs';

const QA_HOME = path.resolve(expandHome(process.env.QA_HOME || '~/qa'));
const USAGE = 'usage: qa-config.mjs where | get [key.path] | check | browsers [--json] | health | smoke [user] | login [user] --state <file> | served <file> <text> | migrate <base sha> [--head <sha>] [--dry-run] [--settle <name>]... | start --log <file> [--asked] | approve | tidy [<ticket folder>...] [--dry-run]';
const APPROVED = path.join(QA_HOME, '.approved-repo-configs');
const PW_NAMES = ['@playwright/test', 'playwright', 'playwright-core'];
const PW_CLI_MIN = '1.63.0';
// Chromium's sandbox for every browser a script launches (this loader, clip-runner.mjs, heavy-test's
// browser.mjs): Playwright leaves it off unless asked. Off on Linux only, as the Playwright CLI leaves
// it there for its own Chromium builds, so the scripts' browsers and the CLI's run browsers match.
const SANDBOX = { chromiumSandbox: process.platform !== 'linux' };

const DEFAULTS = {
  match: null,
  audience: 'dev',
  options: {},
  app: {
    healthChecks: [],
    ready: { path: '/', waitFor: null, goneText: null, timeoutMs: 120000, allowStatus: [] },
    probe: null,
    servesWorkingTree: true,
    servedMarker: null,
    repairs: [],
    migrate: null,
    restart: false,
  },
  users: { default: null, list: [] },
  browser: { playwright: null, cli: null, memoryPerBrowserGB: 2, reservedGB: 8, min: 2, max: 6, helpers: [], contextOptions: {}, saveIndexedDB: false },
  git: { remote: 'origin', base: 'main' },
  tracker: { kind: 'none', ticketPattern: null, parentChild: false, qaUser: null, bugTicket: null },
  codeHost: { kind: null },
  data: { belowUiWrites: 'read-only', dbRead: null, sharedDatabase: false },
};

const KNOWN = {
  '': ['project', 'match', 'audience', 'options', 'app', 'users', 'login', 'browser', 'git', 'tracker', 'codeHost', 'models', 'data'], // models only to name it as removed (validate)
  match: ['remote', 'path'],
  app: ['baseURL', 'start', 'healthChecks', 'ready', 'probe', 'servesWorkingTree', 'servedMarker', 'repairs', 'migrate', 'restart'],
  'app.ready': ['path', 'waitFor', 'goneText', 'timeoutMs', 'allowStatus'],
  'app.migrate': ['pending', 'apply', 'timeoutMs'],
  'app.restart': ['command', 'timeoutMs', 'starts', 'needs'],
  users: ['default', 'list'],
  browser: ['playwright', 'cli', 'memoryPerBrowserGB', 'reservedGB', 'min', 'max', 'helpers', 'contextOptions', 'saveIndexedDB'],
  git: ['remote', 'base'],
  tracker: ['kind', 'ticketPattern', 'parentChild', 'qaUser', 'bugTicket'],
  'tracker.bugTicket': ['learned', 'fields', 'priority', 'title', 'headings'],
  'tracker.bugTicket.priority': ['field', 'Blocker', 'Serious', 'Minor'],
  'tracker.bugTicket.headings': ['what', 'steps', 'expected', 'actual', 'severity', 'why', 'where', 'developer', 'prompt'],
  codeHost: ['kind'],
  data: ['belowUiWrites', 'dbRead', 'sharedDatabase'],
};

const OPTION_VALUES = {
  voice: ['author', 'tester'],
  verdict: ['review-gate', 'greenlight'],
  delivery: ['files', 'paste-blocks'],
  bugBody: ['symptom-only', 'symptom-cause'],
  bugfixPrompt: ['per-run', 'on-request'],
  fixChain: ['local', 'handed-over'],
  passLayout: ['verified-that', 'criteria-groups'],
  questions: ['premise', 'gate'],
  questionRoute: ['drafts', 'comment-tail'],
  preexisting: ['note', 'rerun'],
  baseBugs: ['task', 'ticket'],
  retestRecord: ['local-report', 'tracker-thread'],
  retestNotes: null,
  retestHead: ['local-head', 'remote-fast-forward'],
  pageMinors: ['hold', 'mark'],
  clipLayout: ['side', 'full'],
};

const TRACKERS = ['github', 'gitlab', 'jira', 'linear', 'none'];
const CODE_HOSTS = ['github', 'gitlab', 'bitbucket', 'none'];

// ---------- small helpers ----------

function expandHome(p) {
  if (typeof p !== 'string') return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return p;
}

function real(p) {
  try { return realpathSync(p); } catch { return path.resolve(p); }
}

function firstLine(e) {
  return String(e && e.message ? e.message : e).split('\n')[0];
}

function oneLine(s, max = 300) {
  const t = String(s || '').trim().split('\n').filter(Boolean).slice(-3).join(' | ').replace(/\s+/g, ' ');
  return t.length > max ? t.slice(0, max) + '...' : t;
}

function sh(s) {
  return /^[\w@%+=:,./-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`;
}

function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function merge(base, over) {
  if (!isPlainObject(base) || !isPlainObject(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = k in base ? merge(base[k], v) : v;
  return out;
}

function isLocalHost(host) {
  const h = String(host || '').toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost');
}

function isLocalURL(u) {
  return ['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol) ? isLocalHost(u.hostname) : true;
}

// Every http(s) URL whose host is not this machine.
const NON_LOCAL = /^(?:https?|wss?):\/\/(?![^/?#]*@)(?!(?:localhost|127\.0\.0\.1|\[::1\]|[^/?#:]*\.localhost)(?::\d+)?(?:[/?#]|$))|^(?:https?|wss?):\/\/[^/?#]*@/i;

function versionAtLeast(v, min) {
  const a = String(v || '0').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const b = min.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i];
  return true;
}

function json(v) {
  return JSON.stringify(v, (k, x) => (typeof x === 'function' ? '[function]' : x === undefined ? null : x), 2);
}

class Stop extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

function withTimeout(promise, ms, what) {
  let t;
  return Promise.race([
    promise.finally(() => clearTimeout(t)),
    new Promise((_, reject) => { t = setTimeout(() => reject(new Error(`${what} took longer than ${Math.round(ms / 1000)} s`)), ms); }),
  ]);
}

// ---------- finding the config ----------

function gitRoot() {
  return git(['rev-parse', '--show-toplevel'], process.cwd());
}

function normalizeRemote(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/^[^@/]+@/, '')
    .replace(/^([^/:]+):(?!\d+\/)/, '$1/')
    .replace(/\/+$/, '')
    .replace(/\.git$/, '');
}

function remoteURL(root, name) {
  return root ? git(['remote', 'get-url', name || 'origin'], root) : null;
}

function matchesCheckout(cfg, root) {
  const m = cfg && cfg.match;
  if (!isPlainObject(m)) return false;
  const here = real(root || process.cwd());
  if (typeof m.path === 'string' && m.path) {
    const want = real(path.resolve(expandHome(m.path)));
    if (here === want || here.startsWith(want + path.sep)) return true;
  }
  if (typeof m.remote === 'string' && m.remote) {
    const url = remoteURL(root, cfg.git && cfg.git.remote);
    if (url && remoteMatches(url, m.remote)) return true;
  }
  return false;
}

// match.remote names the remote by whole path parts from its end ('acme/shop' or
// 'github.com/acme/shop'), so 'acme/api' never matches a checkout of acme/api-admin.
function remoteMatches(url, want) {
  const u = normalizeRemote(url);
  const w = normalizeRemote(want);
  return w !== '' && (u === w || u.endsWith(`/${w}`));
}

function repoConfigFile(root) {
  return root ? path.join(root, '.claude', 'qa', 'qa.config.mjs') : null;
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

// One line per approval: the file's sha256, a tab, its real path.
function isApproved(file) {
  let lines;
  try { lines = readFileSync(APPROVED, 'utf8').split('\n'); } catch { return false; }
  const want = `${sha256(file)}\t${real(file)}`;
  return lines.some((l) => l.trim() === want);
}

async function importConfig(file) {
  const mod = await import(pathToFileURL(file).href);
  return mod.default;
}

function homeDirs() {
  if (!existsSync(QA_HOME)) return [];
  return readdirSync(QA_HOME)
    .filter((d) => !d.startsWith('.') && !d.startsWith('_'))
    .map((d) => path.join(QA_HOME, d))
    .filter((d) => { try { return statSync(d).isDirectory(); } catch { return false; } });
}

function isFile(p) {
  try { return statSync(p).isFile(); } catch { return false; }
}

// The file QA_CONFIG names, or null when it is not set. inRepo: the file is the repository's own code,
// which a committed .claude/settings.json env block or an .envrc can name, so it needs a repo config's
// approval: its real path is inside this checkout, inside the superproject when this checkout is a
// submodule, or in another worktree of the same repository (a worktree nested in the main checkout
// reaches the main checkout's files with ../).
function envConfig() {
  if (!process.env.QA_CONFIG) return null;
  const file = path.resolve(expandHome(process.env.QA_CONFIG));
  return { file, inRepo: isFile(file) && inRepository(file) };
}

// git for the check above, without the GIT_* variables, which the same env block could set to hide
// the repository (GIT_DIR=/nowhere).
function gitPlain(args, cwd) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  try {
    return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

// The real path as the disk spells it, so another letter case on a case-insensitive disk compares equal.
function diskPath(p) {
  try { return realpathSync.native(p); } catch { return path.resolve(p); }
}

function commonDir(dir) {
  const d = gitPlain(['rev-parse', '--git-common-dir'], dir);
  return d ? diskPath(path.resolve(dir, d)) : null;
}

// This checkout's root and every superproject above it, and its git common dir, asked once.
let repoCache;
function repoContext() {
  if (repoCache !== undefined) return repoCache;
  const root = gitPlain(['rev-parse', '--show-toplevel'], process.cwd());
  if (!root) return (repoCache = null);
  const tops = [];
  for (let t = root; t && tops.length < 20; t = gitPlain(['rev-parse', '--show-superproject-working-tree'], t)) tops.push(diskPath(t));
  return (repoCache = { tops, common: commonDir(root) });
}

// A file or folder (which may not exist yet) is in this checkout's repository: the checkout, a
// superproject above it, or another worktree of the same repository (the folder git is asked from is the
// nearest one that exists).
function inRepository(p) {
  const repo = repoContext();
  if (!repo) return false;
  const f = diskPath(p);
  if (repo.tops.some((t) => f === t || f.startsWith(t + path.sep))) return true;
  let dir = f;
  while (!(existsSync(dir) && statSync(dir).isDirectory()) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return repo.common !== null && commonDir(dir) === repo.common;
}

// A QA_HOME set inside the repository would make the repo's own files read as personal configs and as
// approvals (a committed .approved-repo-configs approves anything), and put records in the repo, so the
// loader reads nothing there. The default ~/qa is never refused: the repo cannot set it.
function homeInRepository() {
  return Boolean(process.env.QA_HOME) && inRepository(QA_HOME);
}

function homeStop() {
  if (!homeInRepository()) return null;
  return new Stop('broken', `QA_HOME is ${QA_HOME}, inside this checkout's repository: the configs and approvals there would be the repo's own files, so the loader reads none of them. Unset QA_HOME or point it outside the repository (a shell, an .envrc or a .claude/settings.json env block may set it).`);
}

// Returns { file, source, root, raw } or throws Stop('none' | 'many' | 'broken').
async function locate() {
  const refused = homeStop();
  if (refused) throw refused;
  const root = gitRoot();
  const env = envConfig();
  if (env) {
    if (!isFile(env.file)) throw new Stop('broken', `QA_CONFIG points at ${env.file}, which ${existsSync(env.file) ? 'is not a file' : 'does not exist'}`);
    if (!env.inRepo) return { file: env.file, source: 'env', root, raw: await load(env.file) };
    if (isApproved(env.file)) return { file: env.file, source: 'repo', root, raw: await load(env.file) };
    throw new Stop('none', `unapproved repo config: ${env.file}\nQA_CONFIG names this file, which is in this checkout's repository, so it is the repo's code that runs when it loads, and it is not loaded until you approve it. No personal config is read while QA_CONFIG is set. Read it first; to load it as it is now, run this script with approve. Or unset QA_CONFIG (a shell, an .envrc or a .claude/settings.json env block may set it).`);
  }
  // A personal config wins: the repo's is read only when no home config matches this checkout.
  const found = [];
  const skipped = [];
  for (const dir of homeDirs()) {
    const file = path.join(dir, 'qa.config.mjs');
    if (!existsSync(file)) continue;
    // A set QA_HOME that holds the checkout (QA_HOME=..) would read the repo's own root config as a personal one.
    if (process.env.QA_HOME && inRepository(dir)) { console.error(`skipped a home folder inside this checkout's repository: ${dir}`); continue; }
    let raw;
    try { raw = await importConfig(file); } catch (e) { skipped.push(`${file}: ${firstLine(e)}`); continue; }
    if (matchesCheckout(raw, root)) found.push({ file, source: 'home', root, raw });
  }
  for (const s of skipped) console.error(`skipped a home config that does not load: ${s}`);
  if (found.length > 1) {
    throw new Stop('many', `more than one home config matches this checkout:\n${found.map((f) => `  ${f.file}`).join('\n')}\nMake their match settings tell the checkouts apart.`);
  }
  if (found.length) return found[0];
  const repoFile = repoConfigFile(root);
  if (repoFile && existsSync(repoFile)) {
    if (isApproved(repoFile)) return { file: repoFile, source: 'repo', root, raw: await load(repoFile) };
    throw new Stop('none', `unapproved repo config: ${repoFile}\nThis checkout has no personal config, and the repo's config is code that runs when it loads, so it is not loaded until you approve it. Read it first; to load it as it is now, run this script with approve. Or run /flawless:setup to write your own.`);
  }
  const where = root ? `a ${QA_HOME}/<project>/qa.config.mjs whose match fits ${root}, or ${path.join(root, '.claude', 'qa', 'qa.config.mjs')}` : `a ${QA_HOME}/<project>/qa.config.mjs whose match fits ${process.cwd()} (this folder is not a git checkout)`;
  throw new Stop('none', `no qa config for this checkout: looked for ${where}. Run /flawless:setup from inside the checkout.`);
}

async function load(file) {
  try {
    return await importConfig(file);
  } catch (e) {
    throw new Stop('broken', `the config at ${file} does not load: ${firstLine(e)}`);
  }
}

// ---------- resolving and checking ----------

function codeHostFromRemote(url) {
  const u = normalizeRemote(url);
  if (/^github\./.test(u) || u.includes('github.com/')) return 'github';
  if (/^gitlab\./.test(u) || u.includes('gitlab.')) return 'gitlab';
  if (/^bitbucket\./.test(u) || u.includes('bitbucket.org/')) return 'bitbucket';
  return 'none';
}

function defaultTicketPattern(kind) {
  return kind === 'github' || kind === 'gitlab' ? '#?\\d+' : '[A-Z][A-Z0-9]+-\\d+';
}

// The sections a config holds, each with what check says of one that is no object. resolve gives such a section its
// defaults, so every command gets as far as check's message: a null is a mistake to name, never a crash.
const SECTIONS = {
  options: 'must be an object',
  app: 'required, an object with at least baseURL and start',
  users: 'must be an object { default, list }',
  browser: 'must be an object',
  git: 'must be an object { remote, base }',
  tracker: 'must be an object { kind, ticketPattern, parentChild, qaUser, bugTicket }',
  codeHost: 'must be an object { kind }',
  data: 'must be an object { belowUiWrites, dbRead, sharedDatabase }',
};

function resolve(loc) {
  const raw = isPlainObject(loc.raw) ? { ...loc.raw } : {};
  for (const k of Object.keys(SECTIONS)) if (!isPlainObject(raw[k])) delete raw[k];
  // A copy of the defaults: merge() keeps the default object of a section the config leaves out, and
  // the lines below write into the resolved sections.
  const merged = merge(structuredClone(DEFAULTS), raw);
  const app = merged.app;
  const cfg = { project: raw.project, ...merged, app: { baseURL: app.baseURL, start: app.start, ...app }, login: 'login' in raw ? raw.login : undefined };
  const dir = path.dirname(loc.file);
  if (typeof cfg.app.baseURL === 'string') cfg.app.baseURL = cfg.app.baseURL.replace(/\/+$/, '');
  // options.fixBrief is the old name of options.bugfixPrompt: a config written before the rename keeps its value.
  if (isPlainObject(cfg.options) && 'fixBrief' in cfg.options) {
    if (!('bugfixPrompt' in cfg.options)) cfg.options.bugfixPrompt = cfg.options.fixBrief;
    delete cfg.options.fixBrief;
  }
  // symptom-cause-fix is the old name of bugBody symptom-cause, from before the qa comment dropped its Fix line.
  if (isPlainObject(cfg.options) && cfg.options.bugBody === 'symptom-cause-fix') cfg.options.bugBody = 'symptom-cause';
  if (!cfg.tracker.ticketPattern) cfg.tracker.ticketPattern = defaultTicketPattern(cfg.tracker.kind);
  if (!cfg.codeHost.kind) cfg.codeHost.kind = codeHostFromRemote(remoteURL(loc.root, cfg.git.remote));
  if (Array.isArray(cfg.browser.helpers)) {
    cfg.browser.helpers = cfg.browser.helpers.map((h) => (typeof h === 'string' ? path.resolve(dir, expandHome(h)) : h));
  }
  if (typeof cfg.browser.playwright === 'string') cfg.browser.playwright = path.resolve(dir, expandHome(cfg.browser.playwright));
  return cfg;
}

function validate(loc, cfg) {
  const raw = loc.raw;
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);
  const str = (v) => typeof v === 'string' && v.length > 0;
  const fnOrNull = (v) => v === null || v === undefined || typeof v === 'function';

  if (!isPlainObject(raw)) {
    err('the module must export a plain object as its default export (export default { ... })');
    return { errors, warnings };
  }
  for (const [scope, keys] of Object.entries(KNOWN)) {
    const obj = scope ? scope.split('.').reduce((o, k) => (o && isPlainObject(o) ? o[k] : undefined), raw) : raw;
    if (!isPlainObject(obj)) continue;
    for (const k of Object.keys(obj)) if (!keys.includes(k)) warn(`unknown key ${scope ? scope + '.' : ''}${k} (ignored)`);
  }

  for (const [k, what] of Object.entries(SECTIONS)) if (!isPlainObject(raw[k]) && (raw[k] !== undefined || k === 'app')) err(`${k}: ${what}${raw[k] === null && k !== 'app' ? ' (leave the key out for the defaults)' : ''}`);
  if (!str(raw.project) || !/^[a-z0-9][a-z0-9_-]*$/.test(raw.project)) err('project: required, a lowercase slug (letters, digits, - and _), the folder under ~/qa/');
  if (loc.source === 'home') {
    const folder = path.basename(path.dirname(loc.file));
    if (str(raw.project) && folder !== raw.project) err(`project: "${raw.project}" but the config sits in ${QA_HOME}/${folder}/; a home config lives in ~/qa/<project>/`);
    const m = raw.match;
    if (!isPlainObject(m) || (!str(m.remote) && !str(m.path))) err('match: a home-folder config needs match.remote or match.path to say which checkout it belongs to');
  }
  if (raw.match !== undefined && raw.match !== null && !isPlainObject(raw.match)) err('match: must be an object { remote, path }');
  if (!['dev', 'qa'].includes(cfg.audience)) err(`audience: "${cfg.audience}" must be "dev" or "qa"`);
  {
    if (isPlainObject(raw.options) && 'fixBrief' in raw.options) warn('options.fixBrief: renamed to options.bugfixPrompt; read as bugfixPrompt, rename it in the config');
    if (isPlainObject(raw.options) && raw.options.bugBody === 'symptom-cause-fix') warn('options.bugBody: "symptom-cause-fix" is renamed to "symptom-cause" (the qa bug comment has no Fix line now); read as symptom-cause, rename it in the config');
    for (const [k, v] of Object.entries(cfg.options)) {
      if (!(k in OPTION_VALUES)) warn(`options.${k}: not an option of references/audience.md (ignored)`);
      else if (OPTION_VALUES[k] && !OPTION_VALUES[k].includes(v)) warn(`options.${k}: "${v}" is not one of ${OPTION_VALUES[k].join(', ')}`);
    }
    // A qa run shows no fix session cards and writes no path of this machine into its bugfix prompts.
    if (cfg.audience === 'qa' && cfg.options.fixChain === 'local') err('options.fixChain: "local" does not go with audience "qa". A QA run hands its bugfix prompts over, with no card and no path of this machine. Delete options.fixChain, or set audience to "dev"');
  }

  // app
  const app = cfg.app;
  if (!str(app.baseURL)) err('app.baseURL: required, a local URL such as http://localhost:3000');
  else {
    let u = null;
    try { u = new URL(app.baseURL); } catch { err(`app.baseURL: "${app.baseURL}" is not a URL`); }
    if (u) {
      if (!['http:', 'https:'].includes(u.protocol)) err(`app.baseURL: must be http or https, not ${u.protocol}`);
      if (!isLocalHost(u.hostname)) err(`app.baseURL: ${u.hostname} is not this machine. The localhost rule allows only localhost, 127.0.0.1, [::1] or a name ending in .localhost, and no option lifts it`);
      if (u.username || u.password) err('app.baseURL: must not carry a user name or password');
    }
  }
  if (!str(app.start)) err('app.start: required, the command the user runs to start the stack (runs use it only with app.restart)');
  if (!Array.isArray(app.healthChecks)) err('app.healthChecks: must be a list of { name, command }');
  else {
    const names = new Set();
    app.healthChecks.forEach((c, i) => {
      if (!isPlainObject(c) || !str(c.name) || !str(c.command)) return err(`app.healthChecks[${i}]: needs a name and a shell command`);
      if (names.has(c.name)) err(`app.healthChecks: the name "${c.name}" is used twice`);
      names.add(c.name);
      if (c.timeoutMs !== undefined && !(Number.isFinite(c.timeoutMs) && c.timeoutMs > 0)) err(`app.healthChecks[${i}].timeoutMs: must be a positive number`);
    });
  }
  checkReady(app.ready, 'app.ready', err);
  if (!fnOrNull(app.probe)) err('app.probe: must be a function or null');
  if (typeof app.servesWorkingTree !== 'boolean') err('app.servesWorkingTree: must be true or false');
  if (!fnOrNull(app.servedMarker)) err('app.servedMarker: must be a function or null');
  const healthNames = Array.isArray(app.healthChecks) ? app.healthChecks.filter(isPlainObject).map((c) => c.name) : [];
  if (!Array.isArray(app.repairs)) err('app.repairs: must be a list');
  else app.repairs.forEach((r, i) => {
    if (!isPlainObject(r) || !str(r.symptom)) return err(`app.repairs[${i}]: needs a symptom`);
    if (!str(r.command)) err(`app.repairs[${i}].command: a shell command ('true' for a repair that is only a wait)`);
    if (!str(r.waitFor)) err(`app.repairs[${i}].waitFor: a shell command that exits 0 once the repair took`);
    if (!(Number.isFinite(r.boundSeconds) && r.boundSeconds > 0)) err(`app.repairs[${i}].boundSeconds: a positive number of seconds`);
    if (r.checks !== undefined) {
      if (!Array.isArray(r.checks) || !r.checks.length || !r.checks.every(str)) err(`app.repairs[${i}].checks: a list of app.healthChecks names, the failing checks this repair brings back`);
      else for (const n of r.checks) if (!healthNames.includes(n)) err(`app.repairs[${i}].checks: "${n}" is not the name of an app.healthChecks entry`);
    }
  });
  const rs = app.restart;
  if (!(rs === true || rs === false || isPlainObject(rs))) err('app.restart: true, false, or { command, timeoutMs, starts, needs }');
  else if (isPlainObject(rs)) {
    if (rs.command !== undefined && !str(rs.command)) err('app.restart.command: a shell command that starts the app with no terminal window (default: app.start)');
    if (rs.timeoutMs !== undefined && !(Number.isFinite(rs.timeoutMs) && rs.timeoutMs > 0 && rs.timeoutMs <= 540000)) err('app.restart.timeoutMs: a positive number up to 540000');
    if (rs.starts !== undefined) {
      if (!Array.isArray(rs.starts) || !rs.starts.length || !rs.starts.every(str)) err('app.restart.starts: a list of app.healthChecks names, the pieces the restart command starts');
      else for (const n of rs.starts) if (!healthNames.includes(n)) err(`app.restart.starts: "${n}" is not the name of an app.healthChecks entry`);
    }
    if (rs.needs !== undefined) {
      if (!Array.isArray(rs.needs) || !rs.needs.every(str)) err('app.restart.needs: a list of app.healthChecks names, the pieces the restart command needs up and does not start');
      else if (!Array.isArray(rs.starts)) err('app.restart.needs: only with app.restart.starts');
      else for (const n of rs.needs) {
        if (!healthNames.includes(n)) err(`app.restart.needs: "${n}" is not the name of an app.healthChecks entry`);
        else if (rs.starts.includes(n)) err(`app.restart.needs: "${n}" is in app.restart.starts too`);
      }
    }
  }
  if (app.migrate !== null && app.migrate !== undefined) {
    const m = app.migrate;
    if (!isPlainObject(m)) err('app.migrate: an object { pending, apply }, or null');
    else {
      if (!str(m.pending)) err('app.migrate.pending: a shell command that prints, one per line, the migrations the branch adds that the database has not recorded');
      if (!str(m.apply)) err('app.migrate.apply: a shell command that applies the migrations named as its arguments, printing APPLIED <name> or FAILED <name>: <why>');
      if (m.timeoutMs !== undefined && !(Number.isFinite(m.timeoutMs) && m.timeoutMs > 0)) err('app.migrate.timeoutMs: must be a positive number');
      if (cfg.data.belowUiWrites !== 'sandbox') warn('app.migrate: set, but data.belowUiWrites is "read-only", so runs never apply a migration');
      // An earlier setup's recipe: committed migrations only, so a run skipped the ones it serves uncommitted.
      if (str(m.pending) && committedOnly(m.pending)) warn('app.migrate.pending: it compares "$QA_BASE" with HEAD or the index, so it lists committed or staged migrations only; the migrations a branch adds are the working tree\'s, committed or not; references/config.md (app.migrate) has the commands that list them');
    }
  }

  // users and login
  if (!('login' in raw)) err('login: required, a function that signs in as a seeded test user, or null when the app has no sign-in');
  else if (!(raw.login === null || typeof raw.login === 'function')) err('login: must be a function or null');
  const users = cfg.users;
  {
    if (!(users.default === null || str(users.default))) err('users.default: a user id string, or null');
    if (!Array.isArray(users.list)) err('users.list: must be a list of { id, role, note }');
    else {
      const ids = new Set();
      users.list.forEach((u, i) => {
        if (!isPlainObject(u) || !str(u.id)) return err(`users.list[${i}]: needs an id string`);
        if (ids.has(u.id)) err(`users.list: the id "${u.id}" is listed twice`);
        ids.add(u.id);
        if (u.id.startsWith('-')) warn(`users.list[${i}]: the id "${u.id}" starts with -, which a command line can read as an option; name it after -- (smoke -- <id>)`);
        if (u.ready !== undefined) checkReady(merge(app.ready, u.ready), `users.list[${i}].ready`, err);
      });
      if (str(users.default) && users.list.length && !ids.has(users.default)) warn(`users.default "${users.default}" is not in users.list`);
    }
    if (typeof raw.login === 'function' && !str(users.default)) warn('users.default: not set, so smoke and login sign in with no user unless one is named');
  }

  // browser
  const b = cfg.browser;
  {
    if (!(b.playwright === null || str(b.playwright))) err('browser.playwright: a path to a Playwright package, or null');
    else if (b.playwright && !playwrightAt(b.playwright)) err(`browser.playwright: no Playwright package at ${b.playwright}`);
    if (!(b.cli === null || str(b.cli))) err('browser.cli: a command, or null');
    for (const k of ['memoryPerBrowserGB', 'reservedGB']) if (!(Number.isFinite(b[k]) && b[k] >= 0)) err(`browser.${k}: must be a number`);
    if (!(b.memoryPerBrowserGB > 0)) err('browser.memoryPerBrowserGB: must be above 0');
    if (!Number.isInteger(b.min) || b.min < 1) err('browser.min: a whole number, 1 or more');
    if (!Number.isInteger(b.max) || b.max < b.min) err('browser.max: a whole number, at least browser.min');
    if (!Array.isArray(b.helpers)) err('browser.helpers: must be a list of script paths');
    else b.helpers.forEach((h) => { if (!str(h) || !existsSync(h)) err(`browser.helpers: ${h} does not exist (paths are relative to the config file)`); });
    if (!isPlainObject(b.contextOptions)) err('browser.contextOptions: must be an object of Playwright context options');
    else if (hasFunction(b.contextOptions)) err('browser.contextOptions: JSON values only (it is also written into the Playwright CLI config)');
    if (typeof b.saveIndexedDB !== 'boolean') err('browser.saveIndexedDB: true or false');
  }

  // git, tracker, code host
  if (!str(cfg.git.remote)) err('git.remote: a remote name such as origin');
  if (!str(cfg.git.base)) err('git.base: the branch to compare against, such as main');
  else if (loc.root && !git(['rev-parse', '--verify', '--quiet', `${cfg.git.remote}/${cfg.git.base}`], loc.root) && !git(['rev-parse', '--verify', '--quiet', cfg.git.base], loc.root)) {
    warn(`git.base: neither ${cfg.git.remote}/${cfg.git.base} nor ${cfg.git.base} exists in this checkout`);
  }
  if (!TRACKERS.includes(cfg.tracker.kind)) err(`tracker.kind: "${cfg.tracker.kind}" must be one of ${TRACKERS.join(', ')}`);
  try { new RegExp(cfg.tracker.ticketPattern); } catch { err(`tracker.ticketPattern: "${cfg.tracker.ticketPattern}" is not a valid regular expression`); }
  if (typeof cfg.tracker.parentChild !== 'boolean') err('tracker.parentChild: must be true or false');
  if (!(cfg.tracker.qaUser === null || str(cfg.tracker.qaUser))) err('tracker.qaUser: a name or account id, or null');
  if (cfg.audience === 'qa' && !cfg.tracker.qaUser && cfg.tracker.kind !== 'none') warn('tracker.qaUser: not set; a qa-audience re-test reads the QA comments by this name');
  // How the team writes a bug ticket, which /flawless:bug-ticket proposes from the team's own tickets and
  // writes here on the user's yes (references/bug-ticket.md, in the skills that write ticket drafts).
  const bt = cfg.tracker.bugTicket;
  if (bt !== null && bt !== undefined) {
    const line = (v) => str(v) && !/[\r\n]/.test(v);
    if (!isPlainObject(bt)) err('tracker.bugTicket: an object { learned, fields, priority, title, headings }, or null');
    else {
      if (bt.learned !== undefined && !(typeof bt.learned === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(bt.learned))) err('tracker.bugTicket.learned: the day the format was read from the tracker, as YYYY-MM-DD');
      if (bt.fields !== undefined) {
        if (!isPlainObject(bt.fields)) err('tracker.bugTicket.fields: an object of tracker field names and the value every bug ticket gets, such as { Type: "Bug" }');
        else for (const [k, v] of Object.entries(bt.fields)) if (!line(k) || !line(v)) err(`tracker.bugTicket.fields.${k}: a one-line text`);
      }
      if (bt.priority !== undefined && bt.priority !== null) {
        if (!isPlainObject(bt.priority)) err('tracker.bugTicket.priority: an object { field, Blocker, Serious, Minor }, or null when the team sets no priority');
        else {
          for (const k of ['Blocker', 'Serious', 'Minor']) if (!line(bt.priority[k])) err(`tracker.bugTicket.priority.${k}: the tracker's word for a ${k} bug`);
          if (bt.priority.field !== undefined && !line(bt.priority.field)) err('tracker.bugTicket.priority.field: the name of the tracker field, such as Priority');
        }
      }
      if (bt.title !== undefined && !(line(bt.title) && bt.title.includes('{title}'))) err('tracker.bugTicket.title: how a title is written, with {title} where the sentence goes, such as "[Bug] {title}"');
      if (bt.headings !== undefined) {
        if (!isPlainObject(bt.headings)) err('tracker.bugTicket.headings: an object that renames parts of the description, such as { steps: "How to reproduce" }');
        else {
          const seen = new Set();
          for (const [k, v] of Object.entries(bt.headings)) {
            if (!line(v)) { err(`tracker.bugTicket.headings.${k}: a one-line heading`); continue; }
            if (seen.has(v.toLowerCase())) err(`tracker.bugTicket.headings: the heading "${v}" is used twice`);
            seen.add(v.toLowerCase());
          }
        }
      }
    }
  }
  if (!CODE_HOSTS.includes(cfg.codeHost.kind)) err(`codeHost.kind: "${cfg.codeHost.kind}" must be one of ${CODE_HOSTS.join(', ')}`);

  // models and data. Every subagent runs on the session's model, so the models key is gone; a config
  // that still has it fails until the key is deleted, so no run silently ignores a routing the user set.
  if ('models' in raw) err('models: removed (every subagent now runs on the session\'s model). Delete this key, or run /flawless:setup again for a personal config');
  if (!['read-only', 'sandbox'].includes(cfg.data.belowUiWrites)) err('data.belowUiWrites: "read-only" or "sandbox"');
  if (!(cfg.data.dbRead === null || str(cfg.data.dbRead))) err('data.dbRead: a shell command prefix, or null');
  if (typeof cfg.data.sharedDatabase !== 'boolean') err('data.sharedDatabase: true or false');

  // the browser install (a warning: the config itself is fine without it)
  const pw = findPlaywright(cfg, loc.root);
  if (!pw) warn(`no Playwright found (the config's browser.playwright, the repo's node_modules, ${QA_HOME}/.runtime): smoke and login cannot start a browser; /flawless:setup can install one into ${QA_HOME}/.runtime`);
  else if (!versionAtLeast(pw.version, PW_CLI_MIN)) warn(`Playwright ${pw.version} at ${pw.dir} has no "playwright cli"; skills that drive the CLI need ${PW_CLI_MIN} or newer`);
  return { errors, warnings };
}

function checkReady(r, where, err) {
  if (!isPlainObject(r)) return err(`${where}: must be an object { path, waitFor, goneText, timeoutMs }`);
  if (typeof r.path !== 'string' || !r.path.startsWith('/')) err(`${where}.path: a path starting with /`);
  if (!(r.waitFor === null || (typeof r.waitFor === 'string' && r.waitFor))) err(`${where}.waitFor: a selector, or null`);
  if (!(r.goneText === null || (typeof r.goneText === 'string' && r.goneText))) err(`${where}.goneText: a text, or null`);
  if (!(Number.isFinite(r.timeoutMs) && r.timeoutMs > 0)) err(`${where}.timeoutMs: a positive number of milliseconds`);
  if (!(Array.isArray(r.allowStatus) && r.allowStatus.every((n) => Number.isInteger(n) && n >= 400 && n <= 499 && n !== 401 && n !== 403))) err(`${where}.allowStatus: a list of the 4xx statuses other than 401 and 403 that the working ready page answers (a 404 fallback), or []; a clip whose claim is an error page lists that status in the allowStatus of its clip script`);
}

function hasFunction(v) {
  if (typeof v === 'function') return true;
  if (Array.isArray(v)) return v.some(hasFunction);
  if (v && typeof v === 'object') return Object.values(v).some(hasFunction);
  return false;
}

// ---------- Playwright ----------

function playwrightAt(dir) {
  const pj = path.join(dir, 'package.json');
  if (existsSync(pj)) {
    try {
      const j = JSON.parse(readFileSync(pj, 'utf8'));
      if (PW_NAMES.includes(j.name)) return { dir, name: j.name, version: j.version };
    } catch { /* not a package */ }
  }
  for (const n of PW_NAMES) {
    const p = path.join(dir, 'node_modules', n, 'package.json');
    if (existsSync(p)) return playwrightAt(path.dirname(p));
  }
  return null;
}

function inNodeModules(dir) {
  for (const n of PW_NAMES.slice(0, 2)) {
    const p = path.join(dir, 'node_modules', n);
    if (existsSync(path.join(p, 'package.json'))) return playwrightAt(p);
  }
  return null;
}

// The repo's own install: its root node_modules, else the newest one in a workspace folder (two levels down).
function repoPlaywright(root) {
  if (!root) return null;
  const top = inNodeModules(root);
  if (top) return top;
  const skip = (d) => d === 'node_modules' || d.startsWith('.');
  const hits = [];
  const dirs = (p) => { try { return readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory() && !skip(e.name)).map((e) => path.join(p, e.name)); } catch { return []; } };
  for (const a of dirs(root)) {
    const ha = inNodeModules(a);
    if (ha) hits.push(ha);
    for (const b of dirs(a)) { const hb = inNodeModules(b); if (hb) hits.push(hb); }
  }
  hits.sort((x, y) => (versionAtLeast(x.version, y.version) ? -1 : 1));
  return hits[0] || null;
}

function findPlaywright(cfg, root) {
  let pw = null;
  let source = null;
  if (cfg && cfg.browser && typeof cfg.browser.playwright === 'string') { pw = playwrightAt(cfg.browser.playwright); source = 'config'; }
  if (!pw) { pw = repoPlaywright(root); source = 'repo'; }
  // Never the .runtime of a QA_HOME in the repository (setup's explore.mjs calls this without locate).
  if (!pw && !homeInRepository()) { pw = inNodeModules(path.join(QA_HOME, '.runtime')); source = 'runtime'; }
  if (!pw) return null;
  const cli = cfg && typeof cfg.browser.cli === 'string' && cfg.browser.cli ? cfg.browser.cli : cliFor(pw);
  return { ...pw, source, cli };
}

function cliFor(pw) {
  const nm = pw.name.startsWith('@') ? path.dirname(path.dirname(pw.dir)) : path.dirname(pw.dir);
  const bin = path.join(nm, '.bin', 'playwright');
  if (existsSync(bin)) return `${sh(bin)} cli`;
  const js = path.join(pw.dir, 'cli.js');
  return existsSync(js) ? `node ${sh(js)} cli` : null;
}

// Installs this Playwright's Chromium build through its own CLI, never a package launcher.
function installFor(pw) {
  return `node ${sh(path.join(pw.dir, 'cli.js'))} install chromium`;
}

async function importPlaywright(pw) {
  const entry = ['index.mjs', 'index.js'].map((f) => path.join(pw.dir, f)).find(existsSync);
  if (!entry) throw new Error(`no entry file in ${pw.dir}`);
  const mod = await import(pathToFileURL(entry).href);
  const chromium = mod.chromium || (mod.default && mod.default.chromium);
  if (!chromium) throw new Error(`${pw.dir} exports no chromium`);
  return chromium;
}

function browserCap(b) {
  const machineGB = Math.floor(os.totalmem() / 2 ** 30);
  const raw = Math.floor((machineGB - b.reservedGB) / b.memoryPerBrowserGB);
  const cap = Math.min(b.max, Math.max(b.min, raw));
  return { cap, machineGB, memoryPerBrowserGB: b.memoryPerBrowserGB, reservedGB: b.reservedGB, min: b.min, max: b.max };
}

// ---------- running things ----------

// out and stdout keep the last 20,000 characters, for messages; stdoutCut says stdout lost its start.
// onLine: called with each whole trimmed line of both streams, never capped, so a result line (migrate's
// APPLIED, FAILED) cannot scroll out of the tail.
// onChild: called with the child process, whose own process group a caller may need to stop.
// The time limit kills the command's process group. A process that left the group can still hold the output: 3 s
// later the call ends without it (open: true), so the limit holds whatever the command started.
function runShell(command, { cwd, timeoutMs, env, onLine = null, onChild = null }) {
  return new Promise((done) => {
    let out = '';
    let stdout = '';
    let stdoutCut = false;
    let timedOut = false;
    const partial = { stdout: '', stderr: '' };
    const scan = (which, d) => {
      if (!onLine) return;
      const parts = (partial[which] + d).split('\n');
      partial[which] = parts.pop().slice(0, 4096);
      for (const l of parts) onLine(l.trim());
    };
    const child = spawn('sh', ['-c', command], { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    if (onChild) onChild(child);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    const add = (d) => { out += d; if (out.length > 20000) out = out.slice(-20000); };
    child.stdout.on('data', (d) => { add(d); scan('stdout', d); stdout += d; if (stdout.length > 20000) { stdout = stdout.slice(-20000); stdoutCut = true; } });
    child.stderr.on('data', (d) => { add(d); scan('stderr', d); });
    let settled = false;
    let grace = null;
    const finish = (code, open = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(grace);
      if (onLine) for (const l of Object.values(partial)) onLine(l.trim());
      done({ code: timedOut ? 124 : code, out, stdout, stdoutCut, timedOut, open });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      if (stillRuns(child)) try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ }
      grace = setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); child.unref(); finish(124, true); }, 3000);
    }, timeoutMs);
    child.on('error', (e) => { out = firstLine(e); stdout = ''; finish(127); });
    child.on('close', (code) => finish(code));
  });
}

async function httpAnswer(url, ms) {
  try {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(ms) });
    return { status: r.status };
  } catch (e) {
    const cause = e && e.cause ? e.cause.code || firstLine(e.cause) : null;
    return { error: e && e.name === 'TimeoutError' ? `no answer in ${Math.round(ms / 1000)} s` : cause || firstLine(e) };
  }
}

function shellEnv(cfg, root) {
  return { QA_BASE_URL: cfg.app.baseURL, QA_REPO_ROOT: root || '' };
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const dropHeaders = (headers, names) => Object.fromEntries(Object.entries(headers || {}).filter(([k]) => !names.includes(k.toLowerCase())));

// A request context that refuses any URL off this machine, the first one and every redirect's. Without
// resolve, a string URL is checked as resolved against baseURL and handed to Playwright as given; with
// resolve (the clip runner joins a path to the app's URL as written), the URL resolve returns is the one
// checked and sent. Playwright would follow a redirect without asking, so each call goes out with
// maxRedirects 0 and the guard follows the redirects itself, checking each Location before the next hop
// is sent, the way Playwright does: at most the call's maxRedirects (20 when not given; 0 returns the
// redirect itself), the cookie header dropped (the context's cookies go on each hop), a POST after a
// 301 or 302, and anything but GET or HEAD after a 303, sent on as a GET with no body and no content
// headers, and the authorization header dropped when the origin changes. A redirect off this machine
// is refused before anything is sent to it, and noted as the violation.
function guardRequest(req, baseURL, state, resolve = null) {
  const methods = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'fetch']);
  const refuse = (host, what) => {
    state.violation = state.violation || host;
    if (state.signal) state.signal();
    return new Error(`the localhost rule refuses ${what} to ${host}`);
  };
  return new Proxy(req, {
    get(t, p) {
      const v = Reflect.get(t, p, t);
      if (typeof v !== 'function') return v;
      if (!methods.has(p)) return v.bind(t);
      return async (url, options = {}) => {
        let target;
        try {
          target = typeof url === 'string' ? new URL(resolve ? resolve(url) : url, baseURL + '/') : new URL(url.url());
        } catch {
          throw new Error(`the localhost rule refuses a request it cannot read as a URL: ${url}`);
        }
        if (!isLocalURL(target)) throw refuse(target.host, 'a request');
        const opts = options && typeof options === 'object' ? options : {};
        const limit = opts.maxRedirects === undefined ? 20 : opts.maxRedirects;
        let res = await v.call(t, typeof url === 'string' && resolve ? target.href : url, { ...opts, maxRedirects: 0 });
        if (limit === 0) return res;
        // What the next hop sends: the call's method, headers and body, as Playwright would carry them.
        const fromRequest = typeof url === 'object' && url && typeof url.method === 'function';
        let method = String(p === 'fetch' ? opts.method || (fromRequest ? url.method() : 'GET') : p).toUpperCase();
        let headers = { ...(fromRequest ? url.headers() : {}), ...(opts.headers || {}) };
        let body = {};
        for (const k of ['data', 'form', 'multipart']) if (opts[k] !== undefined) body[k] = opts[k];
        if (fromRequest && !Object.keys(body).length && url.postDataBuffer()) body = { data: url.postDataBuffer() };
        let from = target;
        for (let hops = 0; REDIRECTS.has(res.status()); hops++) {
          const location = res.headers().location;
          if (!location) break;
          let next;
          try { next = new URL(location, from); } catch { throw new Error(`the redirect from ${from.href} names a URL that cannot be read: ${location}`); }
          if (!isLocalURL(next)) throw refuse(next.host, 'a redirect');
          if (hops >= limit) throw new Error('Max redirect count exceeded');
          const status = res.status();
          await res.dispose().catch(() => {});
          headers = dropHeaders(headers, ['cookie', 'host']);
          if (((status === 301 || status === 302) && method === 'POST') || (status === 303 && !['GET', 'HEAD'].includes(method))) {
            method = 'GET';
            body = {};
            headers = dropHeaders(headers, ['content-encoding', 'content-language', 'content-length', 'content-location', 'content-type']);
          }
          if (next.origin !== from.origin) headers = dropHeaders(headers, ['authorization']);
          const { params, data, form, multipart, method: _m, headers: _h, ...rest } = opts;
          res = await t.fetch(next.href, { ...rest, ...body, method, headers, maxRedirects: 0 });
          from = next;
        }
        return res;
      };
    },
  });
}

function guardPage(page, ctxProxy, baseURL, state) {
  const request = guardRequest(page.request, baseURL, state);
  return new Proxy(page, {
    get(t, p) {
      if (p === 'request') return request;
      if (p === 'context') return () => ctxProxy;
      const v = Reflect.get(t, p, t);
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
}

function guardContext(context, baseURL, state) {
  const request = guardRequest(context.request, baseURL, state);
  const proxy = new Proxy(context, {
    get(t, p) {
      if (p === 'request') return request;
      if (p === 'newPage') return async (...a) => guardPage(await t.newPage(...a), proxy, baseURL, state);
      const v = Reflect.get(t, p, t);
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  return proxy;
}

// Keeps a browser context on this machine. A page's main-frame document headed off it is stopped before
// its request is sent, each redirect hop included, by local-guard.cjs's browser-wide stop (a browser that
// cannot take it is refused: this throws); the context's route aborts such a navigation too, as a
// backstop, and every one is noted. A request helper call to another host is refused. Returns the
// guarded context and the state that holds the first host refused (state.violation) and a promise that
// settles when one is (state.away).
async function keepLocal(context, baseURL) {
  await localGuard.guardDocuments(context.browser());
  const state = { violation: null };
  state.away = new Promise((done) => { state.signal = done; });
  const offMachine = (req) => {
    let u;
    try { u = new URL(req.url()); } catch { return false; }
    if (!req.isNavigationRequest() || isLocalURL(u)) return false;
    // A popup's first navigation comes before its frame exists, and frame() throws: that is a main
    // frame too.
    let sub = false;
    try { sub = !!req.frame().parentFrame(); } catch { sub = false; }
    if (sub) return false;
    state.violation = state.violation || u.host;
    state.signal();
    return true;
  };
  context.on('request', offMachine);
  await context.route(NON_LOCAL, (route) => (offMachine(route.request()) ? route.abort('blockedbyclient') : route.continue()));
  return { ctx: guardContext(context, baseURL, state), state };
}

// The path of a page URL under the app's base URL, query and hash dropped and no trailing slash
// ('/' for the base itself), or the whole URL when the page is not under the base. Both are parsed,
// so the browser's own spelling (a lowercase host, no default port) matches the config's.
function pathUnder(url, baseURL) {
  let u;
  let b;
  try { u = new URL(url); b = new URL(baseURL); } catch { return url; }
  const bp = b.pathname.replace(/\/+$/, '');
  if (u.origin !== b.origin || (bp && u.pathname !== bp && !u.pathname.startsWith(`${bp}/`))) return url;
  return u.pathname.slice(bp.length).replace(/\/+$/, '') || '/';
}

// What the ready page's own answer means for smoke: null when the check goes on, else { code, line }.
// status is the main document's final answer, after redirects, or null when goto gave none (a
// same-document navigation); asked is the ready path and landed the path it ended on. A 304 never
// gets here: the browser reports the cached page's 200. 401, 403 and 5xx give 2 (the sign-in did not
// hold, or the app failed), any other 4xx gives 3 (the ready path is wrong). Only the main document
// counts: the page's other requests stay what a not-ready message lists. allow is ready.allowStatus,
// the error statuses an app's working ready page answers (a 404 fallback that serves the app).
function readyStatus(status, asked, landed, allow = []) {
  if (status === null || status === undefined || status < 400 || allow.includes(status)) return null;
  const at = `${asked} answered ${status}${landed && landed !== asked ? ` (after a redirect to ${landed})` : ''}`;
  if (status === 401 || status === 403) return { code: 2, line: `${at}: the sign-in did not hold, or this user may not open the ready page` };
  if (status >= 500) return { code: 2, line: `${at}: the app failed on the ready page (read its server log; a failure the branch causes is the app's, not the stack's)` };
  return { code: 3, line: `${at}: the app has no page there that this user may open; check ready.path` };
}

// Why a user may not sign in, or null: a list that names users names every test user (with users.default), so an id it no
// longer holds (dropped since a script was saved, or a typo) is refused before any sign-in. An empty list refuses none.
// Exported (not in the list at the end) for the clip runner.
export function offRoster(users, user) {
  const ids = (Array.isArray(users?.list) ? users.list : []).map((u) => u?.id).filter((id) => typeof id === 'string');
  if (!ids.length || typeof user !== 'string' || ids.includes(user) || user === users.default) return null;
  return `${user} is not a test user of this project's config (users.list: ${ids.join(', ')})`;
}

function readyFor(cfg, user) {
  const entry = (cfg.users.list || []).find((u) => u && u.id === user);
  return merge(cfg.app.ready, entry && isPlainObject(entry.ready) ? entry.ready : {});
}

// Opens a headless browser and signs in. Throws Stop('browser' | 'signin', message).
async function signIn(cfg, root, user) {
  const pw = findPlaywright(cfg, root);
  if (!pw) throw new Stop('browser', `no Playwright found (the config's browser.playwright, the repo's node_modules, ${QA_HOME}/.runtime). /flawless:setup can install one into ${QA_HOME}/.runtime.`);
  let chromium;
  try { chromium = await importPlaywright(pw); } catch (e) { throw new Stop('browser', `Playwright at ${pw.dir} does not load: ${firstLine(e)}`); }

  const answer = await httpAnswer(cfg.app.baseURL, 30000);
  if (answer.error) throw new Stop('signin', `the app is not answering at ${cfg.app.baseURL} (${answer.error}). Start it with: ${cfg.app.start}`);

  let browser;
  try {
    browser = await chromium.launch({ ...SANDBOX, headless: true });
  } catch (e) {
    const missing = /Executable doesn't exist|browserType\.launch: .*install/i.test(String(e.message));
    throw new Stop('browser', missing
      ? `Playwright ${pw.version} has no Chromium build on this machine: ${installFor(pw)}`
      : `Chromium did not start: ${firstLine(e)}`);
  }
  try {
    const context = await browser.newContext({ ...cfg.browser.contextOptions, baseURL: cfg.app.baseURL });
    for (const h of cfg.browser.helpers) await context.addInitScript({ path: h });
    const { ctx, state } = await keepLocal(context, cfg.app.baseURL);
    const raw = await context.newPage();
    const page = guardPage(raw, ctx, cfg.app.baseURL, state);
    let who = 'no sign-in';
    if (typeof cfg.login === 'function') {
      try {
        const r = await withTimeout(Promise.resolve(cfg.login({ context: ctx, page, user, baseURL: cfg.app.baseURL, repoRoot: root })), 90000, 'the sign-in');
        who = typeof r === 'string' && r ? r : String(user);
      } catch (e) {
        if (state.violation) throw new Stop('signin', `the sign-in tried to leave this machine (${state.violation}); the localhost rule refuses it`);
        throw new Stop('signin', `the sign-in failed${user ? ` for ${user}` : ''}: ${firstLine(e)}`);
      }
      if (state.violation) throw new Stop('signin', `the sign-in tried to leave this machine (${state.violation}); the localhost rule refuses it`);
    }
    return { browser, context, rawPage: raw, page, ctx, who, state };
  } catch (e) {
    await browser.close().catch(() => {});
    throw e;
  }
}

// ---------- a sign-in that did not hold ----------
// A lost session answers like any page: a 200, often with the ready selector on it. Nor is a move off the ready
// path proof: an app may send a signed-in user on (/ to /dashboard). What proves it lost is that the user gets the
// very sign-in page a signed-out visitor gets: the ready path gives the user a page that asks for a sign-in (it
// moved to an address that reads so, or shows a password field), and a visitor with no session, in a browser
// context of its own, ends at the same address with the same fields, buttons and links (the same text, on a page
// with none). smoke asks it of the ready page it has open, and the clip runner of a fresh sign-in.
const SIGN_IN = /(^|[/_#!-])(log[-_]?(in|on)|sign[-_]?(in|on)|auth|sso|session)([/_?#.-]|$)/i;
const PASSWORD_FIELD = 'input[type="password"]:visible';
// Where a page is: the origin, the path, and in a hash router the route after #/ or #!/ ('' when the address names none: no
// hash, #/ alone, or a plain anchor, #part). No query and no trailing slash.
// These three functions take addresses as the browser spells them (hrefOf), and use no URL and nothing else of this module:
// lite-test's ready script, which runs where URL does not exist, carries their text and SIGN_IN's (READY_RULE).
function routeOf(href) {
  const [, origin, path, hash = ''] = /^([a-z][a-z0-9+.-]*:(?:\/\/[^/?#]*)?)([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/i.exec(href) || ['', '', String(href)];
  const trim = (p) => p.replace(/\/+$/, '');
  return { origin, path: trim(path) || '/', route: /^!?\//.test(hash) ? trim(hash.replace(/^!/, '').split('?')[0]) : '' };
}
// The address as a message shows it: the path under the app's base URL and the route (/#/login), else the whole address.
function shownAt(href, base) {
  const a = routeOf(href);
  const b = routeOf(base);
  const bp = b.path === '/' ? '' : b.path;
  if (a.origin !== b.origin || (bp && a.path !== bp && !a.path.startsWith(`${bp}/`))) return href;
  return `${a.path.slice(bp.length) || '/'}${a.route && `#${a.route}`}`;
}
// Where a page that was sent to asked (the ready path) is: 'on' it, at a sign-in address ('signin'), or 'away'. A ready path
// that names no route leaves the start screen to the app's router (/ to /#/home), so every route of that page is 'on' it but
// a sign-in one. A project that does not sign in (signsIn false) has no sign-in address.
function landing(href, asked, base, signsIn) {
  const a = routeOf(href);
  const b = routeOf(asked);
  const here = a.origin === b.origin && a.path === b.path;
  if (here && a.route === b.route) return 'on';
  if (signsIn && SIGN_IN.test(shownAt(href, base))) return 'signin';
  return here && !b.route ? 'on' : 'away';
}
const READY_RULE = `const SIGN_IN = ${SIGN_IN};\n${[routeOf, shownAt, landing].join('\n')}`;
const hrefOf = (u) => { try { return new URL(u).href; } catch { return String(u); } };
const landedOn = (u, asked, baseURL, signsIn = true) => landing(hrefOf(u), hrefOf(asked), hrefOf(baseURL), signsIn);
const signInAddress = (u, baseURL) => SIGN_IN.test(shownAt(hrefOf(u), hrefOf(baseURL)));
const sameRoute = (a, b) => { const x = routeOf(hrefOf(a)); const y = routeOf(hrefOf(b)); return x.origin === y.origin && x.path === y.path && x.route === y.route; };
async function asksToSignIn(page, baseURL, asked) {
  // An app that checks the session in the browser moves on a moment after it loads.
  await page.waitForLoadState('networkidle', { timeout: 1500 }).catch(() => {});
  if (landedOn(page.url(), asked, baseURL) === 'signin') return true;
  return (await page.locator(PASSWORD_FIELD).count()) > 0;
}
const CONTROLS = ['input', 'select', 'textarea', 'button', 'a[href]', '[role="button"]', '[role="link"]'].map((c) => `${c}:visible`).join(', ');
// What a person can fill, click or follow on a page; with nothing of the kind, its text.
const controlsOf = async (page) => {
  const list = await page.locator(CONTROLS).evaluateAll((all) => all.map((e) => {
    const field = /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && !/^(submit|button|image|reset)$/.test(e.type);
    return [e.tagName, e.type || '', e.getAttribute('name') || '', field ? '' : (e.getAttribute('aria-label') || e.value || e.textContent || '').replace(/\s+/g, ' ').trim()].join(' ');
  }));
  const text = list.length ? '' : (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
  return text ? [`text ${text}`] : list;
};
// The visitor's controls and the user's. Where both show a password field, either may have a few more (a cookie banner, a
// "session expired" notice), but a link only the user has is a signed-in page's. With no password field, a page that
// differs at all may be the signed-in one.
const sameControls = (visitor, user) => {
  const [few, many] = visitor.length <= user.length ? [visitor, user] : [user, visitor];
  if (!few.length || !few.every((c) => many.includes(c))) return false;
  return few.length === many.length || (few.some((c) => c.startsWith('INPUT password ')) && !user.some((c) => c.startsWith('A ') && !visitor.includes(c)));
};
// What the ready path gives a user (open() returns the page) beside what it gives a visitor, both opened at once:
// 'lost' (the same sign-in page), 'same' (the same page, which asks nobody to sign in: it says nothing of the session)
// or 'holds' (another page). Throws when it cannot look. app: { baseURL, ready, contextOptions, helpers }.
async function besideVisitor(browser, open, { baseURL, ready, contextOptions, helpers }) {
  const asked = baseURL + ready.path;
  const context = await browser.newContext({ ...contextOptions, baseURL, storageState: undefined });
  const visit = async () => {
    for (const h of helpers) await context.addInitScript({ path: h });
    await keepLocal(context, baseURL);
    const p = await context.newPage();
    await p.goto(asked, { waitUntil: 'domcontentloaded', timeout: Math.min(ready.timeoutMs, 20000) });
    await asksToSignIn(p, baseURL, asked);
    return p;
  };
  try {
    const [page, visitor] = await Promise.all([open(), visit()]);
    const asks = await asksToSignIn(page, baseURL, asked);
    const signal = async (p) => !ready.waitFor || (await p.locator(ready.waitFor).count()) > 0;
    const matches = async () => (await asksToSignIn(visitor, baseURL, asked)) === asks && sameRoute(visitor.url(), page.url()) && (await signal(visitor)) === (await signal(page))
      && sameControls(await controlsOf(visitor), await controlsOf(page)) && !(ready.goneText && (await page.locator('body').innerText()).includes(ready.goneText));
    if (!asks) return (await matches()) ? 'same' : 'holds';
    // Either page may still be drawing itself: they must match within 3 s, and still match a second later. A visitor
    // whose page went quiet at another address has its answer. A loading text that is still there says nothing.
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const t0 = Date.now(); !(await matches()); await wait(250)) {
      const quiet = await visitor.waitForLoadState('networkidle', { timeout: 100 }).then(() => true, () => false);
      if (Date.now() - t0 > 3000 || (quiet && !sameRoute(visitor.url(), page.url()))) return 'holds';
    }
    await wait(1000);
    return (await matches()) ? 'lost' : 'holds';
  } finally { await context.close().catch(() => {}); }
}
// smoke's question, asked only of a page that asks for a sign-in: null, or what to print. A look that breaks or takes
// too long (a page whose script never yields) says nothing.
async function lostSession(browser, page, cfg, ready) {
  if (typeof cfg.login !== 'function') return null;
  const app = { baseURL: cfg.app.baseURL, ready, contextOptions: cfg.browser.contextOptions, helpers: cfg.browser.helpers };
  const within = (look, ms) => withTimeout(look, ms, 'the look at the ready page').catch(() => null);
  if (!(await within(asksToSignIn(page, app.baseURL, app.baseURL + ready.path), 5000))) return null;
  if ((await within(besideVisitor(browser, async () => page, app), 40000)) !== 'lost') return null;
  return `the sign-in did not hold: ${ready.path} gives this user the same sign-in page as a signed-out visitor (${shownAt(page.url(), hrefOf(app.baseURL))}). If the user is signed in there, set ready.path to a page only a signed-in user gets, or ready.waitFor to something only a signed-in user sees`;
}

// ---------- commands ----------

async function cmdWhere(loc, cfg) {
  const pw = findPlaywright(cfg, loc.root);
  const notes = path.join(path.dirname(loc.file), 'notes.md');
  console.log(json({
    config: loc.file,
    notes: existsSync(notes) ? notes : null,
    home: typeof cfg.project === 'string' ? path.join(QA_HOME, cfg.project) : null,
    project: cfg.project ?? null,
    pageHelpers: typeof cfg.project === 'string' ? path.join(QA_HOME, cfg.project, 'helpers', 'page') : null,
    repoRoot: loc.root,
    playwright: pw ? pw.dir : null,
    cli: pw ? pw.cli : null,
    source: loc.source,
    playwrightVersion: pw ? pw.version : null,
    helpers: cfg.browser.helpers,
  }));
  return 0;
}

function cmdGet(cfg, keyPath) {
  if (!keyPath) { console.log(json(cfg)); return 0; }
  let v = cfg;
  for (const part of keyPath.split('.')) {
    if (v !== null && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, part)) v = v[part];
    else { console.error(`no key ${keyPath} in the resolved config`); return 1; }
  }
  console.log(json(v === undefined ? null : v));
  return 0;
}

// One result per health check: { name, ok, why }.
async function healthResults(cfg, root) {
  const checks = cfg.app.healthChecks.length ? cfg.app.healthChecks : null;
  if (!checks) {
    const a = await httpAnswer(cfg.app.baseURL, 10000);
    const ok = !a.error && a.status >= 200 && a.status < 400;
    return [{ name: 'app', ok, why: ok ? '' : a.error ? `nothing answers at ${cfg.app.baseURL} (${a.error})` : `${cfg.app.baseURL} answered ${a.status}` }];
  }
  const results = await Promise.all(checks.map((c) => runShell(c.command, { cwd: root || process.cwd(), timeoutMs: c.timeoutMs || 20000, env: shellEnv(cfg, root) })));
  return checks.map((c, i) => {
    const r = results[i];
    if (r.code === 0) return { name: c.name, ok: true, why: '' };
    return { name: c.name, ok: false, why: r.timedOut ? `timed out after ${Math.round((c.timeoutMs || 20000) / 1000)} s` : oneLine(r.out) || `exit ${r.code}` };
  });
}

async function cmdHealth(cfg, root) {
  const results = await healthResults(cfg, root);
  for (const r of results) console.log(r.ok ? `ok ${r.name}` : `FAIL ${r.name}: ${r.why}`);
  return results.every((r) => r.ok) ? 0 : 2;
}

// Starts the app, only with app.restart (the user's standing yes) or --asked (the user asked for this one
// start, as /flawless:test's stack word does), and only when its health checks fail: a piece still up
// holds its port, so a partly up stack stays the user's. With app.restart.starts, "it" is the checks that
// list names, the pieces the command starts; every other check (a database in a container, say) must
// already pass, since the command would not bring it up. app.restart.needs narrows "every other check"
// to the ones it names: a check in neither list (files the command builds, fresh or stale while the app
// is down) decides nothing, and only has to pass at the end. The command gets its own process group and
// outlives this call; the caller names it, and how to stop it, in its report. A start command that exits 0
// (one that starts the pieces in the background) is waited on like any other. A process that leaves the
// command's group (a container, a daemon, setsid) is out of sight: once nothing of the group runs, the UP line
// says that no stop command is known, and a start that ran out of time records nothing.
//
// A partly up app is still never started over, and nothing is stopped. But when the first entry of
// app.repairs whose checks (as a set) are exactly the failing checks exists, start applies that one repair
// in place: its command from the repo root, then its waitFor until boundSeconds is up, then the health
// checks again; REPAIRED (exit 0) when every check passes, else the PARTLY UP line with the reason (exit 4).
// Never a second repair in one call. Only a home or env config's repair: a repo config's runs only on the
// user's yes (references/stack.md, Who repairs), so start names it and runs nothing. A repair without
// checks is the runs' to match by its symptom, never start's.
//
// One start at a time per project: a start that finds another start's lock (the project lock helper,
// <home>/.start.lock) starts nothing and runs nothing; it waits for that start, checking health every 5 s
// for the same app.restart.timeoutMs a start of its own would have. The holder releases the lock once it has
// printed its result, never later: the app it started keeps running without it. Before it prints STARTED,
// the holder writes the command's process group into the lock's owner file, with a deadline (timeoutMs and a
// minute): a start stopped by a signal leaves its lock held for as long as that group runs, up to the
// deadline, so the next start waits for the app it launched instead of launching a second copy. That waiter
// names the app's stop command whenever it ends while the app runs: once on its UP line (the first waiter
// that sees it up), and on a NOT STARTED line (exit 4) when its wait or the deadline ends with the app still
// down, or the start it waited for ended and left a part of its app running. A repair holds the lock the same way, through its command and its wait (repairPartly).
//
// A launched app is also recorded in <home>/.start.left (its group, the leader's start time, when, the deadline and
// the command) for as long as its group runs, up or not: a start that saw it up, one that ran out of time, one stopped
// by a signal and one whose command exited non-zero with a part of the app still in its group (EXITED) all leave it.
// The next start that holds the lock reads it first: while that group still runs (recordedGroup) it never launches a
// second copy beside a server that lives. Every check down: NOT STARTED with that group's stop command (exit 4), after a
// minute's wait for one that was up before. Every check up: UP already, with that stop command when no line has given it
// yet (named). The one launch beside a group that runs: something listened at app.baseURL when the app was up (listens),
// nothing does at any look of that minute, and every process still in the group was there when the app was up and sits
// above one that has ended since (onlyWaits: a watcher above its crashed server, and the shell or npm above it). The app
// is launched again, with a note that gives the old group's stop command; the new group's record replaces the old.
// Anything else there (a worker or a second service beside them, a process with nothing ended below it, one newer than
// the record) gets NOT STARTED with its stop command. Left open: which process listened is not known, so a server whose
// port closed while it runs reads as a watcher once a process it had started (a helper) has ended. A piece the command
// needs that is down as the minute ends has everything read again, so nothing is launched while it is down.
async function cmdStart(cfg, root, logFile, asked, source) {
  const rs = cfg.app.restart;
  if (!rs && !asked) { console.log('app.restart is off: the user starts the app'); return 3; }
  const home = path.join(QA_HOME, typeof cfg.project === 'string' ? cfg.project : 'unknown');
  mkdirSync(home, { recursive: true });
  const lock = path.join(home, '.start.lock');
  const owner = { pid: process.pid, host: os.hostname(), started: new Date().toISOString(), token: randomBytes(8).toString('hex'), child: null };
  let held;
  try { held = await takeLock(lock, owner, 0); } catch (e) { console.log(`NOT UP: cannot take the lock ${lock}: ${firstLine(e)}; nothing started`); return 2; }
  if (!held) {
    const w = await awaitOtherStart(cfg, root, lock, owner);
    if (!w.held) return w.code;
  }
  try {
    return await startHeld(cfg, root, logFile, source, { lock, owner, home });
  } finally {
    dropLock(lock, owner.token);
  }
}

// Another start holds the lock: watch the health checks until they pass, the other start ends (its lock is
// gone or stale) with the app still down, or the budget is up. Resolves { code } once it has printed its
// line, or { held: true } when it took the lock itself. A start counts as ended only once its lock was seen
// held: a lock found stale or gone first (the lock was being broken when this start tried it) is tried
// again, for up to 5 s a pass, in place of the wait.
// After a start that saw the app up, an app that is down gets the minute startHeld gives it, before its stop command.
async function awaitOtherStart(cfg, root, lock, owner) {
  const rs = cfg.app.restart;
  const timeoutMs = (isPlainObject(rs) && rs.timeoutMs) || 300000;
  const down = (list) => list.filter((r) => !r.ok).map((r) => r.name).join(', ');
  const since = Date.now();
  const home = path.dirname(lock);
  let seenHeld = false;
  let endedAt = null;
  // A start stopped by a signal (its owner gone, its app's group recorded): that app, as last seen in the lock.
  let orphan = null;
  // A start stopped during its repair: the lock holds to the repair's deadline, and no run is starting anything.
  let repairing = null;
  for (let first = true; ; first = false) {
    // Judged before the checks, so a start that ends up between the two reads as up, never as failed.
    const state = lockState(lock);
    if (state === 'held') seenHeld = true;
    const ended = seenHeld && state !== 'held';
    endedAt = ended ? endedAt ?? Date.now() : null;
    const o = lockOwner(lock);
    if (o && o.what === 'start' && o.host === os.hostname() && !pidAlive(o.pid)) orphan = { pgid: o.child, lstart: o.lstart, at: o.at, until: o.until, command: o.command };
    // Each pass as the lock reads now: another owner (a live start that took the lock) ends it; a lock gone or
    // stale keeps the last one seen, for the line that says how it ended.
    if (o) repairing = o.what === 'repair' && o.host === os.hostname() && !pidAlive(o.pid) ? o : null;
    const now = await healthResults(cfg, root);
    const secs = Math.round((Date.now() - since) / 1000);
    const runs = orphan && recordedGroup(orphan) ? orphan : null;
    if (now.every((r) => r.ok)) {
      // No run has printed that app's stop command since it came up: the first waiter that claims its record
      // does, and owns it; later ones say nothing of it.
      const note = runs && claimLeft(home, runs, await seenListening(cfg)) ? `; the start that launched ${launched(runs)} was stopped before it saw it up, so stop it with: kill -TERM -${runs.pgid}` : '';
      console.log(first ? `UP already: nothing started${note}` : `UP after ${secs} s: started by another run; nothing started${note}`);
      return { code: 0 };
    }
    // The wait ends with that app still running and down: its stop command, never a second copy.
    if (runs && (ended || Date.now() - since >= timeoutMs)) { console.log(`NOT STARTED: the start that launched ${launched(runs)} was stopped, and that app still runs without passing its health checks (${down(now)} down after ${secs} s); stop it with: kill -TERM -${runs.pgid}; nothing started`); return { code: 4 }; }
    if (ended && repairing) { console.log(`NOT UP: the repair a stopped start ran ended without bringing it back (${down(now)} still down after ${secs} s); nothing started`); return { code: 2 }; }
    const left = ended ? readLeft(home, true) : null;
    const comesBack = left && left.named && Date.now() - endedAt < Math.min(timeoutMs, 60000) && Date.now() - since < START_MS;
    if (left && !comesBack) { console.log(`NOT STARTED: the other run's start ended and left ${launched(left)}, which still runs without passing its health checks (${down(now)} down after ${secs} s); stop it with: kill -TERM -${left.pgid}; nothing started`); return { code: 4 }; }
    if (ended && !left) { console.log(`NOT UP: the other run's start ended without bringing it up (${down(now)} still down after ${secs} s); nothing started`); return { code: 2 }; }
    if (Date.now() - since >= timeoutMs && repairing) { console.log(`NOT UP after ${secs} s (${down(now)} still down): the repair a stopped start ran holds the lock (${lock}) until ${localTime(repairing.until)}; nothing started`); return { code: 2 }; }
    if (Date.now() - since >= timeoutMs && !ended) { console.log(`NOT UP after ${secs} s (${down(now)} still down): another run is starting it (${lock}); nothing started`); return { code: 2 }; }
    if (!seenHeld && state !== 'held') {
      try { if (await takeLock(lock, owner, 5000)) return { held: true }; continue; } catch { /* wait as for a held lock */ }
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}

// What one call may take beside its health checks, so it fits one 600 s Bash call: app.restart.timeoutMs's own limit.
const START_MS = 540000;

// host:port of app.baseURL, and whether something accepts a connection there: 'open', 'closed' (refused, at both
// loopback addresses for a localhost name), or 'unknown', when something may live there: a connection that times out (a server too busy to answer), or any other
// error, such as no local port left at 127.0.0.1 (EADDRNOTAVAIL), which at ::1 means a machine without IPv6.
function appAddress(cfg) {
  const u = new URL(cfg.app.baseURL);
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return { host, port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80), name: `${u.hostname}:${u.port || (u.protocol === 'https:' ? 443 : 80)}` };
}
async function listening(cfg) {
  const { host, port } = appAddress(cfg);
  const one = (h) => new Promise((done) => {
    const s = net.connect({ host: h, port });
    const end = (v) => { s.destroy(); done(v); };
    s.setTimeout(2000, () => end('unknown'));
    s.once('connect', () => end('open'));
    s.on('error', (e) => end(e.code === 'ECONNREFUSED' || (h === '::1' && ['EADDRNOTAVAIL', 'EAFNOSUPPORT', 'ENETUNREACH'].includes(e.code)) ? 'closed' : 'unknown'));
  });
  const all = await Promise.all((/(?:^|\.)localhost$/.test(host) ? ['127.0.0.1', '::1'] : [host]).map(one));
  return all.includes('open') ? 'open' : all.every((x) => x === 'closed') ? 'closed' : 'unknown';
}
// For the record of an app that is up: the address something listened at, or null.
const seenListening = async (cfg) => ((await listening(cfg)) === 'open' ? appAddress(cfg).name : null);

// held: { lock, owner, home } of the start lock (cmdStart), and, of the app this call gave time to come back: waited, the
// ms, and lived, whether something may have listened at its address at any look.
async function startHeld(cfg, root, logFile, source, held) {
  const rs = cfg.app.restart;
  const left = readLeft(held.home);
  const before = await healthResults(cfg, root);
  const down = (list) => list.filter((r) => !r.ok).map((r) => r.name).join(', ');
  if (before.every((r) => r.ok)) {
    // Something answers: maybe that app, maybe a server the user started. Its stop command, once.
    const note = left && !left.named && claimLeft(held.home, left, await seenListening(cfg)) ? `; a start that ended before it saw the app up launched ${launched(left)}, which still runs; stop it with: kill -TERM -${left.pgid}` : '';
    console.log(`UP already: nothing started${note}`);
    return 0;
  }
  const starts = isPlainObject(rs) && Array.isArray(rs.starts) ? rs.starts : null;
  const mine = starts ? before.filter((r) => starts.includes(r.name)) : before;
  const needs = starts && Array.isArray(rs.needs) ? rs.needs : null;
  const others = !starts ? [] : before.filter((r) => (needs ? needs.includes(r.name) : !starts.includes(r.name)));
  if (mine.some((r) => r.ok)) {
    const code = await repairPartly(cfg, root, before, source, held);
    if (code !== 0 && left) console.log(`note: a start launched ${launched(left)}, which still runs; stop it with: kill -TERM -${left.pgid}`);
    return code;
  }
  if (others.some((r) => !r.ok)) { console.log(`NOT STARTED: ${down(others)} down, which the restart command needs and does not start (app.restart.${needs ? 'needs' : 'starts'}); nothing started`); return 4; }
  const command = (isPlainObject(rs) && rs.command) || cfg.app.start;
  const timeoutMs = (isPlainObject(rs) && rs.timeoutMs) || 300000;
  if (left) {
    // One that was up before may only be reloading, or on a machine under load: it gets a minute to come back.
    let now = before;
    let runs = true;
    const t0 = Date.now() - (held.waited || 0);
    const look = async () => { if (left.named && !held.lived) held.lived = await listening(cfg) !== 'closed'; };
    await look();
    while (left.named && runs && Date.now() - t0 < Math.min(timeoutMs, 60000)) {
      await new Promise((r) => setTimeout(r, 5000));
      now = await healthResults(cfg, root);
      if (now.every((r) => r.ok)) { console.log(`UP already: nothing started (it came back after ${Math.round((Date.now() - t0) / 1000)} s)`); return 0; }
      runs = recordedGroup(left);
      await look();
    }
    held.waited = Date.now() - t0;
    // It ended meanwhile, a part of it is back, or a piece the command needs went down during the minute: everything is
    // read again, with no second minute.
    const back = now.some((r) => r.ok && (!starts || starts.includes(r.name)));
    const needed = now.some((r) => !r.ok && others.some((o) => o.name === r.name));
    if (!runs || back || needed) return startHeld(cfg, root, logFile, source, held);
    const { name } = appAddress(cfg);
    // null: its server may still live; false: it is gone, but what still runs may be more than a watcher.
    const waits = left.named && left.listens === name && !held.lived ? onlyWaits(left) : null;
    if (!waits) {
      const beside = waits === false ? `; nothing listens at ${name}, but what still runs of its group may be more than a watcher (a worker, a second service), and a second copy would run that twice` : '';
      console.log(`NOT STARTED: a start launched ${launched(left)}, which still runs without passing its health checks (${down(now)} down)${beside}; stop it with: kill -TERM -${left.pgid} (-KILL when it does not end); nothing started`);
      return 4;
    }
    console.log(`note: a start launched ${launched(left)}; its server is gone (nothing listens at ${name} any more), so the app is launched again; what still runs of the old one: stop it with: kill -TERM -${left.pgid} (-KILL when it does not end)`);
  }
  const older = left;
  const limitMs = Math.min(timeoutMs, START_MS - (held.waited || 0));
  const log = path.resolve(logFile);
  mkdirSync(path.dirname(log), { recursive: true });
  const fd = openSync(log, 'a');
  const child = spawn('sh', ['-c', command], { cwd: root || process.cwd(), env: { ...process.env, ...shellEnv(cfg, root) }, detached: true, stdio: ['ignore', fd, fd] });
  closeSync(fd);
  // Its own process group (detached), recorded before STARTED: a signal from here on leaves a lock that still
  // holds while the group runs (lockState), and a record the next start reads (readLeft).
  let record = null;
  if (child.pid) {
    const at = new Date().toISOString();
    const until = Date.now() + limitMs + 60000;
    Object.assign(held.owner, { what: 'start', child: child.pid, until, at, command, lstart: null });
    writeLockOwner(held.lock, held.owner);
    record = { pgid: child.pid, host: os.hostname(), lstart: null, at, until, command };
    writeLeft(held.home, record);
    // ps takes a moment: both stand without the leader's start time (so only up to the deadline) until it is
    // known.
    const g = psGroup(child.pid);
    if (g && g.leader !== null) {
      held.owner.lstart = record.lstart = g.leader;
      writeLockOwner(held.lock, held.owner);
      writeLeft(held.home, record);
    }
  }
  let exited = null;
  child.on('exit', (code, signal) => { exited = signal || code; });
  child.on('error', (e) => { exited = firstLine(e); });
  child.unref();
  console.log(`STARTED pid ${child.pid}: ${command} (log ${log})`);
  const lastLine = () => { try { return oneLine(readFileSync(log, 'utf8').trim().split('\n').pop()) || '(empty log)'; } catch { return '(no log)'; } };
  // The command's own end is not its app's: what it left in its group is still the app this start launched. Its
  // first process gone, the record names those processes, so a later start knows them past the deadline too.
  const leftRunning = () => {
    if (!stillRuns(child)) return false;
    if (exited !== null && record) writeLeft(held.home, { ...record, members: (psGroup(child.pid) || {}).members || [] });
    return true;
  };
  const stopLine = () => (leftRunning() ? `stop it with: kill -TERM -${child.pid}` : 'no stop command is known: what the command started left its process group (a container, a daemon)');
  const since = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 5000));
    const secs = Math.round((Date.now() - since) / 1000);
    const failed = exited !== null && exited !== 0;
    const left = exited === null || leftRunning();
    // The old group it was launched beside, if any, is on record again: its watcher may bring its server back.
    if (failed && !left) { if (older) writeLeft(held.home, older); else dropLeft(held.home, child.pid); console.log(`EXITED ${exited} after ${secs} s: ${lastLine()}`); return 2; }
    const now = await healthResults(cfg, root);
    if (now.every((r) => r.ok)) {
      // The record stays while the group runs, so no later start launches a second copy beside an app that was up and
      // fails its checks now. named: its stop command is on the line below, so no other line gives it again.
      const stop = stopLine();
      if (left && record) writeLeft(held.home, { ...record, named: true, listens: await seenListening(cfg), members: (psGroup(child.pid) || {}).members || [] });
      else dropLeft(held.home, child.pid);
      console.log(`UP after ${secs} s; ${stop}`);
      return 0;
    }
    if (failed) { console.log(`EXITED ${exited} after ${secs} s: ${lastLine()}; what it started still runs in process group ${child.pid} without passing its health checks (${down(now)} down); stop it with: kill -TERM -${child.pid}`); return 2; }
    if (Date.now() - since >= limitMs) { console.log(`NOT UP after ${secs} s (${down(now)} still down)${left ? ', left running' : ''}; ${stopLine()}`); return 2; }
  }
}

// The repair half of start, for an app that is partly up (cmdStart, above). The command gets 60 s and the
// wait at most 480 s, so the whole call fits one 600 s Bash call with the health checks around them. The
// command's process group goes into the lock's owner file as the app's does (startHeld), with hold and a
// deadline of its 60 s, its wait and a minute: a start stopped during the command or the wait leaves the lock
// held to that deadline, even once the command's group is gone, so the next start never runs the repair again
// while the first one's effect is still coming up. Only after a command that passed: the command runs
// inside a wrapper that writes its exit into the lock folder (repair-exit-<the owner's token>, so a command
// left running from an earlier lock never speaks for a later one), and a lock whose stopped owner's
// repair failed, or was killed before it could say, is free at once (lockState).
async function repairPartly(cfg, root, before, source, held) {
  const down = (list) => list.filter((r) => !r.ok).map((r) => r.name).join(', ');
  const failing = new Set(before.filter((r) => !r.ok).map((r) => r.name));
  const partly = `PARTLY UP: ${down(before)} down while the rest runs`;
  const i = cfg.app.repairs.findIndex((r) => Array.isArray(r.checks) && new Set(r.checks).size === failing.size && r.checks.every((n) => failing.has(n)));
  if (i < 0) { console.log(`${partly}; nothing started`); return 4; }
  const repair = cfg.app.repairs[i];
  const name = `app.repairs[${i}]`;
  const command = oneLine(repair.command);
  if (source === 'repo') { console.log(`${partly}; ${name} (${command}) would bring it back, but a repo config's repair runs only on the user's yes; nothing started or run`); return 4; }
  const cwd = root || process.cwd();
  const env = shellEnv(cfg, root);
  const since = Date.now();
  const secs = () => Math.round((Date.now() - since) / 1000);
  const bound = Math.min(repair.boundSeconds * 1000, 480000 - (held.waited || 0));
  const onChild = (c) => {
    if (!c.pid) return;
    Object.assign(held.owner, { what: 'repair', child: c.pid, hold: true, until: Date.now() + 60000 + bound + 60000 });
    writeLockOwner(held.lock, held.owner);
  };
  const exitFile = path.join(held.lock, `repair-exit-${held.owner.token}`);
  const ran = await runShell(`(\n${repair.command}\n); s=$?; printf '%s' "$s" > ${sh(exitFile)} 2>/dev/null; exit $s`, { cwd, timeoutMs: 60000, env, onChild });
  if (ran.code !== 0) { console.log(`${partly}; ${name} (${command}) ${ran.timedOut ? 'timed out after 60 s' : `exited ${ran.code}: ${oneLine(ran.out) || '(no output)'}`}; nothing started or stopped`); return 4; }
  const waitStart = Date.now();
  let took = false;
  for (;;) {
    const left = bound - (Date.now() - waitStart);
    if (left <= 0) break;
    const w = await runShell(repair.waitFor, { cwd, timeoutMs: Math.max(1000, left), env });
    if (w.code === 0) { took = true; break; }
    if (bound - (Date.now() - waitStart) <= 2000) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (!took) { console.log(`${partly}; ${name} (${command}) ran, but its waitFor did not pass in ${Math.round(bound / 1000)} s; nothing started or stopped`); return 4; }
  const after = await healthResults(cfg, root);
  if (after.every((r) => r.ok)) { console.log(`REPAIRED after ${secs()} s: ${[...failing].join(', ')} back with ${name}: ${command}; nothing started or stopped`); return 0; }
  console.log(`PARTLY UP: ${down(after)} down while the rest runs; ${name} (${command}) ran and its waitFor passed, but ${down(after)} still fails; nothing started or stopped`);
  return 4;
}

async function cmdSmoke(cfg, root, userArg) {
  const user = userArg || cfg.users.default || null;
  const off = offRoster(cfg.users, user);
  if (off) { console.error(`smoke failed: ${off}; nothing was signed in`); return 2; }
  const ready = readyFor(cfg, user);
  const hard = setTimeout(() => { console.error('smoke failed: the whole check ran past its own time limit'); process.exit(3); }, ready.timeoutMs + 240000);
  hard.unref();
  let s;
  try {
    s = await signIn(cfg, root, user);
  } catch (e) {
    console.error(`smoke failed: ${firstLine(e)}`);
    return e instanceof Stop && e.kind === 'browser' ? 1 : 2;
  }
  const { browser, rawPage, page, ctx, who, state } = s;
  try {
    const failedRequests = [];
    rawPage.on('response', (r) => { if (r.status() >= 400 && failedRequests.length < 3) failedRequests.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    // The last answer of a main-frame navigation, so a page that moves on by itself (location.replace)
    // to an error page is read too.
    let lastNav = null;
    rawPage.on('response', (r) => { try { if (r.request().isNavigationRequest() && r.frame() === rawPage.mainFrame()) lastNav = r; } catch { /* a frame that is gone */ } });
    const asked = pathUnder(cfg.app.baseURL + ready.path, cfg.app.baseURL);
    const statusFailed = (r) => {
      const bad = state.violation || !r ? null : readyStatus(r.status(), asked, pathUnder(r.url(), cfg.app.baseURL), ready.allowStatus);
      if (bad) console.error(`smoke failed: ${who}: ${bad.line}`);
      return bad ? bad.code : 0;
    };
    const t0 = Date.now();
    const url = cfg.app.baseURL + ready.path;
    let response = null;
    try {
      // The sign-in may have left this page on the app: a goto to another route of a hash router then loads nothing, and a
      // session kept only in the page's memory would look held.
      if (ready.path.includes('#')) await rawPage.goto('about:blank');
      response = await rawPage.goto(url, { waitUntil: ready.waitFor || ready.goneText ? 'commit' : 'domcontentloaded', timeout: ready.timeoutMs });
    } catch (e) {
      const msg = firstLine(e);
      if (/Timeout/i.test(msg)) { console.error(`smoke failed: ${who}: ${url} did not load in ${Math.round(ready.timeoutMs / 1000)} s`); return 3; }
      console.error(`smoke failed: ${who}: ${url} did not open: ${msg}`);
      return 2;
    }
    // An error page can carry the ready selector, so the main document's own answer is read first.
    const early = statusFailed(response);
    if (early) return early;
    const left = () => Math.max(1000, ready.timeoutMs - (Date.now() - t0));
    const orAway = (p) => Promise.race([p, state.away.then(() => { throw new Error('left this machine'); })]);
    let notReady = null;
    if (ready.waitFor && !state.violation) {
      await orAway(rawPage.locator(ready.waitFor).first().waitFor({ state: 'attached', timeout: left() })).catch(() => { notReady = `"${ready.waitFor}" never appeared`; });
    }
    if (!notReady && ready.goneText && !state.violation) {
      await orAway(rawPage.waitForFunction((t) => document.readyState !== 'loading' && !!document.body && !document.body.innerText.includes(t), ready.goneText, { timeout: left() }))
        .catch(() => { notReady = `"${ready.goneText}" was still on the page`; });
    }
    if (state.violation) { console.error(`smoke failed: ${who}: the page tried to leave this machine for ${state.violation} (blocked); the sign-in did not hold or the app sent it away`); return 2; }
    // The page may have moved on by itself since: the answer of the page it is on now counts too.
    const late = statusFailed(lastNav);
    if (late) return late;
    if (notReady) {
      // A lost session's sign-in page never shows a signed-in signal: it is named as a sign-in, not as a page never ready.
      const why = failedRequests.length ? `; first failed requests: ${failedRequests.join(', ')}` : '';
      const signedOut = await lostSession(browser, rawPage, cfg, ready);
      if (signedOut) { console.error(`smoke failed: ${who}: ${signedOut}; after ${Math.round(ready.timeoutMs / 1000)} s: ${notReady}${why}`); return 2; }
      console.error(`smoke failed: ${who}: the page at ${rawPage.url()} was not ready after ${Math.round(ready.timeoutMs / 1000)} s: ${notReady}${why}`);
      return 3;
    }
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    const lost = await lostSession(browser, rawPage, cfg, ready);
    if (lost) { console.error(`smoke failed: ${who}: ${lost}`); return 2; }
    // The look above takes a moment, and the page may have moved on to an error page in it. Read before the probe, which
    // may leave the page anywhere.
    const after = statusFailed(lastNav);
    if (after) return after;
    // lite-test's sign-in takes only the ready path itself as the login evidence, so a page the app
    // sent on to another path, or to another route of a hash router, is named here, where setup sees it, not first in a run.
    const [landed, wanted] = [rawPage.url(), url].map((u) => shownAt(hrefOf(u), hrefOf(cfg.app.baseURL)));
    const moved = landedOn(rawPage.url(), url, cfg.app.baseURL, typeof cfg.login === 'function') === 'on' ? '' : `; note: the page ended on ${landed}, not ${wanted}, and lite-test's sign-in needs the ready path itself (set ready.path to the signed-in page)`;
    let probe = 'no probe';
    if (typeof cfg.app.probe === 'function') {
      let r;
      try {
        r = await withTimeout(Promise.resolve(cfg.app.probe({ request: page.request, page, context: ctx, baseURL: cfg.app.baseURL, user, repoRoot: root })), 60000, 'the probe');
      } catch (e) {
        r = firstLine(e);
      }
      if (typeof r === 'string' || !r) {
        console.error(`smoke failed: ${who}: ${ready.path} ready in ${secs} s, but the probe failed${typeof r === 'string' && r ? `: ${r}` : ''}`);
        return 4;
      }
      probe = 'probe ok';
    }
    console.log(`ok: ${who}: ${ready.path} ready in ${secs} s; ${probe}${moved}`);
    return 0;
  } finally {
    await browser.close().catch(() => {});
  }
}

async function cmdLogin(cfg, root, userArg, file) {
  const user = userArg || cfg.users.default || null;
  const off = offRoster(cfg.users, user);
  if (off) { console.error(`login failed: ${off}; nothing was signed in`); return 2; }
  let s;
  try {
    s = await signIn(cfg, root, user);
  } catch (e) {
    console.error(`login failed: ${firstLine(e)}`);
    return e instanceof Stop && e.kind === 'browser' ? 1 : 2;
  }
  try {
    const out = path.resolve(expandHome(file));
    mkdirSync(path.dirname(out), { recursive: true });
    // The state holds a live session: written owner-only from the first byte. An older file is
    // tightened before it is overwritten, since a write keeps the mode an existing file has.
    // IndexedDB only when the config asks (browser.saveIndexedDB): some sign-ins keep their session
    // there (Firebase Auth by default), but Playwright saves a value that is not plain data (a
    // CryptoKey) as an empty object, which would replace the app's own key in every restored browser.
    const storage = await s.context.storageState(cfg.browser.saveIndexedDB ? { indexedDB: true } : {});
    if (existsSync(out)) chmodSync(out, 0o600);
    writeFileSync(out, `${JSON.stringify(storage, null, 2)}\n`, { mode: 0o600 });
    chmodSync(out, 0o600);
    console.log(`Signed in: ${s.who}`);
    console.log(`Storage state saved: ${out}${cfg.browser.saveIndexedDB ? ' (with IndexedDB)' : ''}`);
    return 0;
  } catch (e) {
    console.error(`login failed: the storage state was not saved: ${firstLine(e)}`);
    return 2;
  } finally {
    await s.browser.close().catch(() => {});
  }
}

// The file locate reads as the repo config: the one QA_CONFIG names when it is in the repository, else
// .claude/qa/qa.config.mjs.
function cmdApprove() {
  const refused = homeStop();
  if (refused) { console.error(refused.message); return 1; }
  const root = gitRoot();
  const env = envConfig();
  if (env && !env.inRepo) {
    const why = !existsSync(env.file) ? 'which does not exist' : !isFile(env.file) ? 'which is not a file' : "which is outside this checkout's repository and loads without an approval";
    console.error(`no repo config to approve: QA_CONFIG names ${env.file}, ${why}`);
    return 3;
  }
  const file = env ? env.file : repoConfigFile(root);
  if (!file || !existsSync(file)) { console.error(`no repo config to approve: looked for ${file || '.claude/qa/qa.config.mjs in a git checkout'}`); return 3; }
  const hash = sha256(file);
  if (!isApproved(file)) {
    mkdirSync(QA_HOME, { recursive: true });
    appendFileSync(APPROVED, `${hash}\t${real(file)}\n`, { mode: 0o600 });
  }
  console.log(`approved: ${file} (sha256 ${hash.slice(0, 12)}); a change to the file needs a new approval`);
  return 0;
}

async function cmdServed(cfg, root, file, text) {
  if (typeof cfg.app.servedMarker !== 'function') { console.log('no served marker: the config has no app.servedMarker'); return 2; }
  let command;
  try { command = await cfg.app.servedMarker({ file, text, baseURL: cfg.app.baseURL, repoRoot: root }); } catch (e) { console.error(`served: app.servedMarker threw: ${firstLine(e)}`); return 2; }
  if (!command) { console.log(`no served marker for ${file}`); return 2; }
  const r = await runShell(command, { cwd: root || process.cwd(), timeoutMs: 30000, env: shellEnv(cfg, root) });
  if (r.code === 0) { console.log(`served: yes (${file})`); return 0; }
  console.log(`served: no (${file})${r.timedOut ? ', the check timed out' : ''}`);
  return 1;
}

// ---------- the project lock ----------

// One writer at a time per project: a lock folder in the project home with an owner file (the pid, the
// host, the pid of the command it runs, a token, and for start a deadline, until). The lock is stale when it
// is over 30 minutes old, or when its owner ran on this machine and no longer runs, and either that
// command's process group runs no more (a migrate killed with SIGKILL; never for an owner with hold, a
// repair, or a migrate whose apply no kill reached, which hold to their deadline) or the owner's deadline has passed (a start stopped while the app it
// launched still comes up, or never does). A waiter breaks a stale lock
// only while holding a second, short-lived folder (<lock>.break), and judges the lock again under it, so two
// waiters never both break it and none removes a lock another one has just taken. The owner removes only a lock that still holds its own token.
const LOCK_STALE_MS = 30 * 60000;

function pidAlive(pid, group = false) {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try { process.kill(group ? -pid : pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

// Whether a command this process started, its first process or any it left in its process group, still runs. A
// group of zombies does not (an init that reaps none keeps them). Once the first process has ended its id names
// no group leader while the group lives, so a group with a leader then is a stranger's that took the id: never
// signalled. probe gives the readings (the self-test passes its own).
function stillRuns(child, probe = {}) {
  const { group = psGroup, alive = (pg) => pidAlive(pg, true) } = probe;
  if (!child.pid || !alive(child.pid)) return false;
  const g = group(child.pid);
  if (!g) return true;
  return g.alive && !((child.exitCode !== null || child.signalCode !== null) && g.leader !== null);
}

function lockOwner(lock) {
  try { return JSON.parse(readFileSync(path.join(lock, 'owner'), 'utf8')); } catch { return null; }
}

function lockState(lock) {
  let st;
  try { st = statSync(lock); } catch { return 'gone'; }
  if (Date.now() - st.mtimeMs > LOCK_STALE_MS) return 'stale';
  const o = lockOwner(lock);
  if (o && o.host === os.hostname() && !pidAlive(o.pid)) {
    const past = Number.isFinite(o.until) && Date.now() > o.until;
    if (past) return 'stale';
    if (!pidAlive(o.child, true)) {
      // hold: a repair whose command passed holds to its deadline, through its wait; one that failed, or was
      // killed before it wrote its exit, holds nothing. A migrate's apply that outlived every kill (what: apply)
      // holds to its deadline too: nothing here can see it end.
      let passed = o.hold === true && o.what === 'apply';
      if (o.hold === true && !passed) { try { passed = readFileSync(path.join(lock, `repair-exit-${o.token}`), 'utf8').trim() === '0'; } catch { /* none */ } }
      if (!passed) return 'stale';
    }
  }
  return 'held';
}

// The process group that keeps a lock whose owner is gone, or null. Its leader, when there is one, must have
// started as the owner file was written (the owner writes it as it starts the command): another one is a stranger.
function lockGroup(lock) {
  const o = lockOwner(lock);
  if (!o || o.host !== os.hostname() || pidAlive(o.pid) || !pidAlive(o.child, true)) return null;
  const g = psGroup(o.child);
  if (!g) return o.child;
  let wrote;
  try { wrote = statSync(path.join(lock, 'owner')).mtimeMs; } catch { return null; }
  return g.alive && (g.leader === null || Math.abs(g.leader - wrote) <= 3000) ? o.child : null;
}

// Resolves true once this process holds the lock, false when waitMs ran out; throws on any other error.
async function takeLock(lock, owner, waitMs) {
  const deadline = Date.now() + waitMs;
  const brk = `${lock}.break`;
  for (;;) {
    let made = false;
    try { mkdirSync(lock); made = true; writeFileSync(path.join(lock, 'owner'), JSON.stringify(owner)); return true; } catch (e) {
      if (made) { rmSync(lock, { recursive: true, force: true }); throw e; }
      if (!e || e.code !== 'EEXIST') throw e;
    }
    if (lockState(lock) === 'stale') {
      let breaking = false;
      try { mkdirSync(brk); breaking = true; } catch (e) {
        if (!e || e.code !== 'EEXIST') throw e;
        // a waiter that died while breaking: breaking takes milliseconds
        try { if (Date.now() - statSync(brk).mtimeMs > 60000) rmdirSync(brk); } catch { /* gone */ }
      }
      if (breaking) {
        try { if (lockState(lock) === 'stale') rmSync(lock, { recursive: true, force: true }); } finally { try { rmdirSync(brk); } catch { /* gone */ } }
        continue;
      }
    }
    if (Date.now() > deadline) return false;
    await new Promise((r) => setTimeout(r, 500));
  }
}

function writeLockOwner(lock, owner) {
  try { writeFileSync(path.join(lock, 'owner'), JSON.stringify(owner)); } catch { /* the lock still stands on its age */ }
}

function dropLock(lock, token) {
  const o = lockOwner(lock);
  if (o && o.token === token) rmSync(lock, { recursive: true, force: true });
}

// A process group as ps sees it, in one call, in the C locale and UTC so the leader's start time reads the same
// in every session (another LANG or TZ must never read as another process). null when ps cannot run, or
// prints nothing parsePs can read (then with one note on stderr): the caller falls back on kill and the
// deadline.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
let psNoted = false;
function psGroup(pgid) {
  const r = spawnSync('ps', ['-A', '-o', 'pgid=,pid=,ppid=,stat=,lstart='], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C', LANG: 'C', TZ: 'UTC' } });
  if (r.error || r.status !== 0) return null;
  const g = parsePs(r.stdout, pgid);
  if (!g && !psNoted) { psNoted = true; console.error('note: ps printed no line this loader can read (pgid, pid, parent pid, stat, start time); process groups are judged by kill and their deadline'); }
  return g;
}

// ps -A -o pgid=,pid=,ppid=,stat=,lstart= output, for one group: alive when one of its processes is not a zombie
// (stat Z), leader, its leader's start time in ms (null when the leader is gone), and members, the pid, parent pid
// and start time of each process that is no zombie. null when no line of the output parses at all.
function parsePs(out, pgid) {
  let parsed = false;
  let alive = false;
  let leader = null;
  const members = [];
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})\s+(\d{4})\s*$/.exec(line);
    if (!m || !MONTHS.includes(m[5])) continue;
    parsed = true;
    if (Number(m[1]) !== pgid) continue;
    const start = Date.UTC(Number(m[10]), MONTHS.indexOf(m[5]), Number(m[6]), Number(m[7]), Number(m[8]), Number(m[9]));
    if (!m[4].startsWith('Z')) { alive = true; members.push({ pid: Number(m[2]), ppid: Number(m[3]), start }); }
    if (Number(m[2]) === pgid) leader = start;
  }
  return parsed ? { alive, leader, members } : null;
}

// Whether the process group a record or a lock owner names still runs and is the one recorded: { pgid,
// lstart, at, until }. With the leader's start time recorded and the leader there, they must agree (within
// 2 s: Linux derives it from the boot time). With the leader gone, one process the record names as left in the
// group (members) that still runs there says the same, since a group's id is not given out again while it has a
// process. With nothing to compare, the group id alone is trusted only to the deadline. Never one from before this boot. probe gives
// the readings (the self-test passes its own).
function recordedGroup(rec, probe = {}) {
  const { group = psGroup, alive = (pg) => pidAlive(pg, true), uptime = os.uptime, now = Date.now } = probe;
  if (!rec || !Number.isInteger(rec.pgid) || rec.pgid <= 1) return false;
  const at = Date.parse(rec.at);
  if (!Number.isFinite(at) || at < now() - uptime() * 1000) return false;
  const g = group(rec.pgid);
  if (!(g ? g.alive : alive(rec.pgid))) return false;
  if (g && g.leader !== null && Number.isFinite(rec.lstart)) return Math.abs(g.leader - rec.lstart) <= 2000;
  if (g && Array.isArray(rec.members) && (g.members || []).some((x) => rec.members.some((m) => m.pid === x.pid && Math.abs(m.start - x.start) <= 2000))) return true;
  return Number.isFinite(rec.until) && now() <= rec.until;
}

// Whether what still runs of a recorded group (startHeld: one whose server is gone) only waits: a process the record
// names (members, as the group was when its app was seen up) has ended, and each process that runs in the group now is
// one the record names and one above an ended one (its parent, that parent's parent, ...: a watcher, the shell or npm
// that started it). A process beside the ended one (a worker, a second service), one with nothing ended below it (the
// server's own process with its port closed), or one the record does not name (a server a watcher started again,
// anything newer) may do work, and so may a group this cannot read (no ps reading, a record without parent pids, from
// an older loader): false. Which process listened is not known: a server above a helper that ended reads as a
// watcher. probe gives the reading (the self-test passes its own).
function onlyWaits(rec, probe = {}) {
  const { group = psGroup } = probe;
  const was = Array.isArray(rec && rec.members) ? rec.members : [];
  if (!was.length || !was.every((m) => Number.isInteger(m.pid) && Number.isInteger(m.ppid) && Number.isFinite(m.start))) return false;
  const g = group(rec.pgid);
  if (!g) return false;
  const same = (a, b) => a.pid === b.pid && Math.abs(a.start - b.start) <= 2000;
  const now = g.members || [];
  if (!now.every((x) => was.some((m) => same(m, x)))) return false;
  const ended = was.filter((m) => !now.some((x) => same(m, x)));
  const parent = new Map(was.map((m) => [m.pid, m.ppid]));
  const above = new Set();
  for (const m of ended) for (let p = m.ppid; parent.has(p) && !above.has(p); p = parent.get(p)) above.add(p);
  return ended.length > 0 && now.every((x) => above.has(x.pid));
}

function localTime(when) {
  const d = new Date(when);
  const p = (n) => String(n).padStart(2, '0');
  return Number.isFinite(d.getTime()) ? `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` : 'an unknown time';
}

// The app a record names, for a line a person reads: its command, when (local time) and its process group, so
// they can check it before they stop it.
function launched(rec) {
  return `${rec.command ? `\`${oneLine(rec.command, 120)}\`` : 'the app'} at ${localTime(rec.at)} in process group ${rec.pgid}`;
}

// <home>/.start.left: the app a start launched whose group still runs (cmdStart). Read by the holder of
// the start lock; a record whose group no longer runs, or is not the one recorded (recordedGroup), is
// removed (only looked at with keep, by a start that does not hold the lock). A record from another machine is
// left as it is and never blocks a start.
function readLeft(home, keep = false) {
  const f = path.join(home, '.start.left');
  let r;
  try { r = JSON.parse(readFileSync(f, 'utf8')); } catch { return null; }
  if (!r || r.host !== os.hostname()) return null;
  if (!recordedGroup(r)) { if (!keep) rmSync(f, { force: true }); return null; }
  return r;
}

function writeLeft(home, record) {
  const f = path.join(home, '.start.left');
  try { writeFileSync(`${f}.${process.pid}`, JSON.stringify(record)); renameSync(`${f}.${process.pid}`, f); } catch { /* the lock still bounds the next start */ }
}

function dropLeft(home, pgid) {
  const f = path.join(home, '.start.left');
  try { if (JSON.parse(readFileSync(f, 'utf8')).pgid === pgid) rmSync(f, { force: true }); } catch { /* none */ }
}

// Marks the record of pgid as named, true for one caller only (a rename), so its stop command is printed once. listens:
// seenListening, since every check passes now.
function claimLeft(home, { pgid }, listens) {
  const f = path.join(home, '.start.left');
  const mine = `${f}.claimed.${process.pid}`;
  const read = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
  const now = read(f);
  if (!now || now.pgid !== pgid || now.named) return false;
  try { renameSync(f, mine); } catch { return false; }
  const r = read(mine);
  const got = !!r && r.pgid === pgid && !r.named;
  // Back in its place, unless another start wrote a record of its own meanwhile.
  if (got) try { writeFileSync(mine, JSON.stringify({ ...r, named: true, listens, members: (psGroup(pgid) || r).members || [] })); } catch { /* as it was */ }
  if (r && !existsSync(f)) try { renameSync(mine, f); } catch { /* none left: the next start judges by the checks alone */ }
  rmSync(mine, { force: true });
  return got;
}

// An app.migrate.pending that reads only part of what a run serves: a git command (never merge-base, which only
// finds a commit) that compares $QA_BASE with HEAD ("$QA_BASE" HEAD, "HEAD", @, $QA_BASE..HEAD, ...HEAD), or a
// git diff of the index (--cached, --staged). A command that only counts (rev-list --count, a guard) lists
// nothing. A pending kept in a script file is not read.
function committedOnly(pending) {
  return pending.split(/;|&&|\|\||\||\n|\$\(|`/).some((part) => {
    if (!/\bgit\b/.test(part) || /\bmerge-base\b/.test(part) || !/\$\{?QA_BASE\b/.test(part)) return false;
    if (/\brev-list\b/.test(part) && /\s--count\b/.test(part)) return false;
    if (/\$\{?QA_BASE\}?["']?(?:\s+|\.\.\.?)["']?(?:HEAD|@)(?![\w{-])/.test(part)) return true;
    return /\bdiff\b/.test(part) && /\s--(?:cached|staged)\b/.test(part);
  });
}

// Of the names pending printed, the ones the base already holds and the branch does not add: a base migration the
// index lost (git rm --cached) or the branch put back untracked, or a pending that lists all the database lacks. A
// name is a path, or a path's last part or one of its folders. The branch adds what the working tree holds,
// committed or not, and the base lacks. A name neither holds is left alone, and so is every name when git cannot
// list the two. A name without an extension (a version, a class name, a file's stem) can also be the name of some
// unrelated folder of the base, so an added path that holds it as a word makes it the branch's. Not so for a file
// name: an editor's 001_a.sql.bak does not make 001_a.sql the branch's.
const gitList = (root, ...args) => execFileSync('git', [...args, '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(Boolean);
const inPath = (f, n) => `/${f}/`.includes(`/${n}/`);
const lastPart = (f) => f.split('/').pop();
// The files a migration's name stands for: the file, what its folder holds, or the file of a stem, a version or a class
// name. Never a file named by a part of the name only: a marker per version, which a structure dump writes again.
const filesNamed = (files, n) => { const own = files.filter((f) => inPath(f, n)); return own.length ? own : migrationsNamed(files.filter((f) => lastPart(f).length >= lastPart(n).length), n); };
const branchAdds = (base, root) => [...gitList(root, 'diff', '--no-renames', '--name-only', '--diff-filter=A', base), ...gitList(root, 'ls-files', '--others', '--exclude-standard')];
function baseHolds(names, base, root) {
  if (!names.length) return [];
  const holds = (files, n) => files.some((f) => inPath(f, n));
  const stem = (files, n) => !/\.[a-z]\w*$/i.test(n) && files.some((f) => wordAt(f, n, /[a-z0-9]/i) >= 0);
  try {
    const held = gitList(root, 'ls-tree', '-r', '--name-only', '--full-tree', base);
    const old = names.filter((n) => holds(held, n));
    if (!old.length) return [];
    const onBase = new Set(held);
    const added = branchAdds(base, root).filter((f) => !onBase.has(f));
    return old.filter((n) => !holds(added, n) && !stem(added, n));
  } catch { return []; }
}

// Whether a migration's files were written while apply ran: the inode, modification time and size of each file the
// branch adds under its name, now against just before apply. git writes a new file for each one a switch, a stash or a
// restore changes and leaves the others alone, so a switch there and back shows too, and a commit or the schema dump
// apply writes does not. Not the change time: a chmod or an attribute a desktop app sets moves that. Out of sight: a
// name no file fits, a file the migration itself loads, and, where a disk keeps times to the second, a rewrite in the
// same second as the last write, of the same size and inode. A tool that rewrites a migration as it applies it
// always shows: nothing here can tell its write from another's.
// Also the text of each name's files just before apply (textOf), read after the stamps, so a write in between shows
// as a rewrite: a name whose files were not written by the time apply first spoke of it was applied from that text.
// A file added to a migration's folder later is not in it: the log names the files it was read from.
function migrationWatch(names, base, root) {
  let added;
  try { added = [...new Set(branchAdds(base, root))]; } catch { added = []; }
  const stamp = (f) => { try { const s = statSync(path.join(root, f), { bigint: true }); return `${s.ino} ${s.mtimeNs} ${s.size}`; } catch { return 'gone'; } };
  const files = new Map(names.map((n) => [n, filesNamed(added, n)]));
  const read = (n) => files.get(n).map(stamp).join();
  const before = new Map(names.map((n) => [n, read(n)]));
  const text = new Map(names.map((n) => [n, textOf(root, files.get(n))]));
  return { rewritten: (n) => read(n) !== before.get(n), files: (n) => files.get(n), text: (n) => text.get(n) };
}

// One digest of a migration's files, each by its path and text; null for no file, or one that cannot be read. Line
// endings, blanks at the end of a line and a byte order mark do not count: an editor that saves them otherwise
// changes no migration.
function textOf(root, files) {
  if (!files || !files.length) return null;
  const h = createHash('sha256');
  for (const f of [...files].sort()) {
    let b;
    try { b = readFileSync(path.join(root, f), 'utf8'); } catch { return null; }
    h.update(f).update('\0').update(b.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/(?<![ \t])[ \t]+$/gm, '').replace(/(?<!\n)\n+$/, '')).update('\0');
  }
  return h.digest('hex');
}

// Where text holds word with no character of inWord on either side, or -1.
function wordAt(text, word, inWord) {
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) if (!inWord.test(text[i - 1] || ' ') && !inWord.test(text[i + word.length] || ' ')) return i;
  return -1;
}

// Which of the given migrations a result line of apply is about: its text after the word, up to the reason (the
// first colon before a space). The contract is the name as given; a real failure is never lost for its wording, so
// any given name that stands there as a whole word counts, whatever is around it (the first one, then the longest).
// With none, the first word that is another name of one: its path's last part, its version or name without the rest,
// a file of a given version, or its class name (AddUsers for 20260101_add_users.rb). That is every given migration it
// fits, since two files that share a version fail together. A count (1 of 2) names none. Empty: something else.
function migrationsNamed(names, text) {
  const subject = text.split(/:(?:\s|$)/)[0];
  const at = names.map((n) => ({ n, i: wordAt(subject, n, /\w/) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i || b.n.length - a.n.length);
  if (at.length) return [at[0].n];
  if (/^\d+ (?:of|out of|migrations?|files?)\b/i.test(subject)) return [];
  const goesOn = (long, short) => long.startsWith(short) && /^[._-]/.test(long.slice(short.length));
  const plain = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const words = subject.match(/[\w./-]+/g) || [];
  for (const [k, word] of words.entries()) {
    // A bare number in a sentence (2 jobs, exit code 1) is no version, but for "apply 7" and the like.
    if (/^\d+$/.test(word) && words.length > 1 && !/^(?:apply|migration|version)$/i.test(words[k - 1] || '')) continue;
    const its = word.split('/').pop();
    const like = names.filter((n) => {
      const last = n.split('/').pop();
      return n.endsWith(`/${word}`) || (/\d/.test(word) && (goesOn(last, word) || goesOn(last.replace(/^v(?=\d)/i, ''), word) || goesOn(its, last))) || (/[a-z][A-Z]/.test(word) && plain(word) === plain(last.replace(/\..*$/, '').replace(/^v?\d[\d._-]*/i, '')));
    });
    if (like.length) return like;
  }
  return [];
}

// Applies the migrations this branch adds that the database has not recorded, with the config's own two
// commands (app.migrate), so a run never pauses to ask for them. Only when data.belowUiWrites allows
// writes; a repo config reaches here only once approved (locate). One apply at a time per project (the
// project lock above; pending is read once without it, to return at once when nothing is pending (but beside an
// apply that runs), and again
// under it, so a list read while another run applied is never used), and every outcome lands in
// <project home>/migrations.log. --dry-run and a read-only config only read the list, without the lock.
//
// The list, the apply and the log are all about the commit checked out when migrate starts, which must be the one
// the run recorded (runHead, --head). Another one at any point until apply starts is another branch's code, or the
// base merged in: nothing is applied, and "none pending" is never said of it. One that came in during apply makes
// what apply said of any name it did not apply prove nothing.
//
// A command has ended when its output closed and its process group is gone, not when its first process exits: a
// launcher can leave the worker that applies behind. A migrate stopped by SIGINT, SIGTERM or SIGHUP stops that
// group and logs the names it was applying as interrupted; one stopped before apply runs never starts it. The lock is
// released once the apply ended, or applied all it was given. What else an apply leaves running, after a FAILED
// too, may be its worker (a launcher can give up on one that still applies) or only a helper (a tunnel, a proxy), and
// nothing here can tell. So it is left alone, since a kill could cut a migration in half, and the lock stays, while
// the group runs (lockState) and 30 minutes at most, or to a deadline when what still runs left the group. This
// call says so at once, and so does a migrate that waits for it, each with the group's stop command.
// A migration whose file was written again while apply ran (migrationWatch) is never a plain APPLIED, nor is its FAILED
// the branch's: the text apply read may be another branch's, or half of an edit. The database has an applied one
// recorded, so migrations.log keeps the doubt (DOUBT), and so it does for a name migrate was stopped on, or apply
// ended without a word about, whose file was written by then (interrupted or not applied, its file changed). Every
// other name apply may have applied keeps the text it was applied from (sha256: and files: at the end of its line),
// and one whose files hold another text by the end of apply (written after its APPLIED line) is the same doubt. Every
// later migrate that finds the checkout holding such a file, whatever the base is by then, says so in a note, and no
// failure beside it is the branch's, until the file holds the recorded text again, the name is applied again, or a
// person who compared the two settles it (--settle: the log then records the text its file holds now, still watched).
// Nothing is undone. With none pending while another migrate of this project applies, migrate waits for that one to
// end, up to 60 s and without the lock, so it reads what that one logged.
// Exit 0: none pending, every one applied, or every name given to --settle recorded. 1: a migration failed (its
// FAILED line). 2: the commands could
// not tell or did not finish, pending printed a list the loader cannot read (a line that is not one name,
// a name twice, or more than it keeps), the checkout is not, or did not stay, the run's, or the database may hold
// another text of a migration than its file: never the branch's; a name --settle finds no line or no file of.
// 3: no app.migrate. 4: some are pending but data.belowUiWrites is read-only. 5: the config is unusable.
// 128 + the signal: stopped.
const CHANGED = ', its file changed';
const DOUBT = `applied${CHANGED}`;
// A field a log line may end with (sha256:, files:), or null; a line written before they were has none.
const logField = (rest, key) => { const f = rest.find((x) => x.startsWith(key)); if (!f) return null; try { return key === 'files:' ? JSON.parse(f.slice(key.length)) : f.slice(key.length); } catch { return null; } };
async function cmdMigrate(cfg, loc, base, dryRun, runHead, settles = []) {
  const m = cfg.app.migrate;
  if (!m) { console.log('no app.migrate in the config: this project\'s migrations are not a run\'s to apply'); return 3; }
  const root = loc.root || process.cwd();
  // No colours: an escape code around a name would make it another name.
  const env = { ...shellEnv(cfg, loc.root), QA_BASE: base, NO_COLOR: '1', FORCE_COLOR: '0' };
  // Bounded so the whole command fits one 600 s Bash call: 90 s for a first pending, 60 s for the lock, 90 s
  // for pending again under it, 300 s to apply (540 s).
  // The list comes from stdout only, so a warning on stderr never reads as a migration. A list that may be
  // cut, or a line that is not one name (a status table, a header, a separator, a colour code), is UNKNOWN,
  // never a guess: a name holds no whitespace or control character, starts with no -, ends with no :, and
  // comes once. A name the base holds is left out (baseHolds), with one note.
  let noted = false;
  const readPending = async (onChild) => {
    const p = await runShell(m.pending, { cwd: root, timeoutMs: 90000, env, onChild });
    if (p.code !== 0) return { code: 2, line: `UNKNOWN the pending command ${p.timedOut ? 'timed out' : `exited ${p.code}`}: ${oneLine(p.out)}` };
    if (p.stdoutCut) return { code: 2, line: 'UNKNOWN the pending command printed more than 20000 characters, so its list may be cut; nothing applied' };
    const lines = p.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
    const odd = lines.find((s) => /[\s\p{Cc}]|^-|:$/u.test(s));
    if (odd) return { code: 2, line: `UNKNOWN the pending command printed a line that is not one migration name: ${JSON.stringify(oneLine(odd, 120))}; it must print only the names, one per line; nothing applied` };
    // A name printed twice would reach apply twice: a pending that joins two lists, never a guess at which. A
    // pending that prints bare versions would hide two files that share one here, so it prints names.
    const twice = lines.find((s, i) => lines.indexOf(s) !== i);
    if (twice) return { code: 2, line: `UNKNOWN the pending command printed ${JSON.stringify(oneLine(twice, 120))} more than once; it must print each name once, a file or folder name, never a bare version (two files that share a version are the branch's to fix, at apply); nothing applied` };
    const old = baseHolds(lines, base, root);
    if (old.length && !noted) {
      noted = true;
      console.error(`note: left out ${old.slice(0, 5).join(', ')}${old.length > 5 ? `, and ${old.length - 5} more` : ''}: the base holds ${old.length > 1 ? 'them' : 'it'} and the branch adds no such file, so not the branch's to apply; app.migrate.pending should not list ${old.length > 1 ? 'them' : 'it'} (references/config.md)`);
    }
    return { names: lines.filter((n) => !old.includes(n)) };
  };
  const commit = () => git(['rev-parse', 'HEAD'], root);
  const place = (sha) => `${git(['symbolic-ref', '-q', '--short', 'HEAD'], root) || 'no branch'} at ${sha ? sha.slice(0, 9) : 'no commit'}`;
  const from = commit();
  const fromPlace = place(from);
  const back = 'check out the branch the run tests again (a newer commit of it: pass that one as --head), then run migrate again';
  // null while the commit migrate started on is still the one checked out. The commit, not the branch's name: two
  // names of one commit are the same code.
  const moved = () => { const now = commit(); return now === from ? null : `UNKNOWN the checkout moved while migrate ran: it was ${fromPlace}, now it is ${place(now)}`; };
  if (runHead && !(from && from.startsWith(runHead))) { console.log(`UNKNOWN the checkout is not the one the run tests: the run recorded ${runHead.slice(0, 9)}, now it is ${fromPlace}; nothing applied; ${back}`); return 2; }
  const logFile = path.join(QA_HOME, typeof cfg.project === 'string' ? cfg.project : 'unknown', 'migrations.log');
  const at = (from && git(['rev-parse', '--short', from], root)) || 'unknown';
  // --settle: a person compared these migrations in the database with their files and found them the same, so the
  // log records the text the files hold now (settled): the doubt ends, and a later edit is a doubt again.
  if (settles.length) {
    let lines = [];
    try { lines = readFileSync(logFile, 'utf8').split('\n'); } catch { /* no log yet */ }
    let tree = null;
    const out = [];
    for (const n of settles) {
      const last = lines.filter((l) => l.split('\t')[3] === n).pop();
      if (!last) { console.log(`UNKNOWN ${logFile} has no line for ${n}, so there is nothing to settle; nothing recorded`); return 2; }
      let files = logField(last.split('\t').slice(4), 'files:');
      if (!Array.isArray(files)) { if (!tree) try { tree = gitList(root, 'ls-files', '--cached', '--others', '--exclude-standard'); } catch { tree = []; } files = filesNamed(tree, n); }
      files = files.filter((g) => existsSync(path.join(root, g)));
      const text = textOf(root, files);
      if (!text) { console.log(`UNKNOWN no file of ${n} can be read in the checkout, so there is no text to record; nothing recorded; once the database holds the branch's text, delete its lines from ${logFile}`); return 2; }
      out.push(`${new Date().toISOString()}\t${at}\tsettled\t${n}\tsha256:${text}\tfiles:${JSON.stringify(files)}`);
    }
    try { appendFileSync(logFile, out.join('\n') + '\n'); } catch (e) { console.log(`UNKNOWN ${logFile} could not be written: ${firstLine(e)}; nothing recorded`); return 2; }
    for (const n of settles) console.log(`SETTLED ${n}: ${logFile} now records the text its file holds as the one the database holds`);
    return 0;
  }
  // Judged before the list is: another branch's empty list is not this one's "none pending".
  const readSteady = async (onChild) => {
    const p = await readPending(onChild);
    const gone = moved();
    return gone ? { code: 2, line: `${gone}; nothing applied; ${back}` } : p;
  };
  if (dryRun || cfg.data.belowUiWrites !== 'sandbox') {
    const p = await readSteady();
    if (!p.names) { console.log(p.line); return p.code; }
    if (!p.names.length) { console.log('none pending'); return 0; }
    if (dryRun) { for (const n of p.names) console.log(`PENDING ${n}`); return 0; }
    for (const n of p.names) console.log(`NOT APPLIED ${n} (data.belowUiWrites is read-only)`);
    return 4;
  }

  const home = path.join(QA_HOME, typeof cfg.project === 'string' ? cfg.project : 'unknown');
  mkdirSync(home, { recursive: true });
  const lock = path.join(home, '.migrate.lock');
  const owner = { pid: process.pid, host: os.hostname(), started: new Date().toISOString(), token: randomBytes(8).toString('hex'), child: null };
  let held = false;
  let child = null; // the last pending or apply command
  let open = false; // whether its output is still open
  let names = null; // the names given to apply, once it runs
  let keepLock = false; // an apply that did not end keeps the lock past this call
  // What apply said, as it came, colour codes dropped. A name is applied or failed when only that was said of it: with both, or neither,
  // only the database knows. A line about no name it was given decides nothing (stray); extra: the migrations it
  // says it applied without being asked.
  // shaken: the names whose file had been written again when apply first spoke of them. A later write does not change
  // what apply read, only what the file holds: drifted judges that by the text.
  const said = { applied: new Set(), failed: new Map(), stray: new Set(), extra: new Set(), shaken: new Set() };
  let watch = null;
  const hear = (raw) => {
    const line = raw.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').trim();
    const word = ['APPLIED', 'FAILED'].find((w) => line.startsWith(`${w} `));
    if (!word) return;
    const rest = line.slice(word.length).trim();
    const about = word === 'APPLIED' && names.includes(rest) ? [rest] : migrationsNamed(names, rest);
    for (const n of about) if (!said.applied.has(n) && !said.failed.has(n) && watch.rewritten(n)) said.shaken.add(n);
    if (word === 'APPLIED' && names.includes(rest)) { said.applied.add(rest); return; }
    if (word === 'FAILED' && about.length) { for (const n of about) said.failed.set(n, [...(said.failed.get(n) || []), line]); return; }
    if (word === 'APPLIED' && !about.length && !/\s/.test(rest)) said.extra.add(rest);
    else said.stray.add(line);
  };
  const both = (n) => said.applied.has(n) && said.failed.has(n);
  const outcome = (n) => (both(n) ? 'unknown' : said.applied.has(n) ? (said.shaken.has(n) ? DOUBT : 'applied') : said.failed.has(n) ? 'failed' : null);
  // As the log has it: one applied from a changed file stays in doubt even when apply said FAILED of it too.
  const logged = (n) => (said.applied.has(n) && said.shaken.has(n) ? DOUBT : outcome(n));
  // A name apply never spoke of whose files were written by now: the database may hold it, from either text.
  const silent = (n, st) => (!outcome(n) && watch && watch.rewritten(n) ? `${st}${CHANGED}` : st);
  // What a log line keeps after its state: for a doubt, the files; for a name apply may have applied (all but a
  // FAILED alone), the text it was applied from and its files.
  const kept = (n, st) => {
    const files = watch ? watch.files(n) : [];
    if (!files.length) return '';
    if (st.endsWith(CHANGED)) return `\tfiles:${JSON.stringify(files)}`;
    const t = (said.applied.has(n) || !said.failed.has(n)) && watch.text(n);
    return t ? `\tsha256:${t}\tfiles:${JSON.stringify(files)}` : '';
  };
  // A name apply applied from a text its files no longer hold (written after its APPLIED line).
  const drifted = (n) => outcome(n) === 'applied' && !!watch.text(n) && textOf(root, watch.files(n)) !== watch.text(n);
  // What ends a doubt, per name: compare what the database holds of it with its file; when they agree, its own --settle
  // command; else undo it by hand and let migrate apply it again, or, for one the base holds (migrate never applies
  // those), put its file's text in the database by hand and then settle it.
  const settleCmd = (n) => `node ${sh(fileURLToPath(import.meta.url))} migrate ${base} --head ${at} --settle ${sh(n)}`;
  const settleStep = (ns, onBase = false) => (ns.length > 1
    ? `for each of them, compare what the database holds of it with its file, and only when they agree run its own command (${ns.map((n) => `for ${n}: ${settleCmd(n)}`).join('; ')}); else undo it by hand and run migrate again`
    : `compare what the database holds of it with its file, and when they agree run: ${settleCmd(ns[0])}; else ${onBase ? 'put its file\'s text in the database by hand (migrate never applies a migration the base holds), then run that command' : 'undo it by hand and run migrate again'}`);
  const track = (c) => {
    child = c;
    open = true;
    c.once('close', () => { if (child === c) open = false; });
    owner.child = c.pid;
    if (held) writeLockOwner(lock, owner);
  };
  const running = () => !!child && (open || stillRuns(child));
  // Keeps the lock for a process of the apply that no kill reaches, for the apply's own time limit.
  const applyMs = Math.min(m.timeoutMs || 300000, 300000);
  const holdLock = () => { keepLock = true; Object.assign(owner, { what: 'apply', hold: true, until: Date.now() + applyMs }); writeLockOwner(lock, owner); };
  // For what only a person can tell, a worker or a helper: never stopped by a migrate that was not stopped itself.
  const waitOrStop = (group) => `wait until it ends, or, when it is only a helper (a tunnel, a proxy) and applies nothing, stop it with: kill -TERM -${group}`;
  let stopped = null;
  const SIGNALS = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 };
  const onStop = async (sig) => {
    if (stopped) return;
    stopped = sig;
    for (const [kill, ms] of [['SIGTERM', 3000], ['SIGKILL', 2000]]) {
      if (!running()) break;
      if (stillRuns(child)) try { process.kill(-child.pid, kill); } catch { /* gone */ }
      for (const end = Date.now() + ms; running() && Date.now() < end;) {
        await new Promise((r) => setTimeout(r, 100));
        // A process outside the group that holds the output is seen once the group is gone: the lock is held for it
        // at once, so a kill of migrate itself meanwhile does not free it.
        if (held && names && !keepLock && open && !stillRuns(child)) holdLock();
      }
    }
    const over = !names || !running();
    if (held && names) {
      const when = new Date().toISOString();
      const why = `\tmigrate was stopped by ${sig} while apply ran; ${over ? 'apply was stopped, so the database may hold it' : 'a process it started still runs and may apply it yet'}`;
      try { appendFileSync(logFile, names.map((n) => { const st = logged(n) || silent(n, 'interrupted'); return `${when}\t${at}\t${st}\t${n}${outcome(n) ? '' : why}${kept(n, st)}`; }).join('\n') + '\n'); } catch { /* the line below still says it */ }
    }
    if (held && over) dropLock(lock, owner.token);
    else if (held) holdLock();
    console.log(`UNKNOWN migrate was stopped by ${sig}${names ? ` while applying ${names.join(', ')}; ${over ? 'the apply command was stopped' : 'a process it started outside its process group still runs and may still apply them'}` : ''}${!held ? '' : over ? '; the lock is released' : `; the lock stays until ${localTime(owner.until)}`}`);
    process.exit(128 + SIGNALS[sig]);
  };
  for (const s of Object.keys(SIGNALS)) process.on(s, onStop);
  // A stop in flight owns the ending: the flow waits for its exit. A signal that came in during a git call is only
  // heard once the event loop turns, so it turns first: nothing starts after a stop.
  const settle = async () => {
    for (let i = 0; i < 2; i++) await new Promise((r) => setImmediate(r));
    if (stopped) await new Promise(() => {});
  };
  // The migrations the database recorded (none of except, the ones pending now) whose text there may not be the one
  // their files hold, each said in a note: one an earlier migrate left in doubt, and one applied from a text its files
  // no longer hold. By the last line of each name, while the checkout holds a file it names, whatever the base is now
  // (a base that took the migration in leaves the database as it was). A doubt logged before lines named their files
  // (only by unreleased code) is said wherever migrate runs, until it is settled.
  const oldDoubts = (except = []) => {
    const last = new Map();
    try { for (const l of readFileSync(logFile, 'utf8').split('\n')) { const [when, , st, n, ...rest] = l.split('\t'); if (n) last.set(n, { when, st, rest }); } } catch { /* no log yet */ }
    const old = [];
    let held = null;
    const onBase = (n, files) => { try { held ??= new Set(gitList(root, 'ls-tree', '-r', '--name-only', '--full-tree', base)); } catch { held = new Set(); } return Array.isArray(files) ? files.every((g) => held.has(g)) : filesNamed([...held], n).length > 0; };
    for (const [n, x] of last) {
      const files = logField(x.rest, 'files:');
      const text = logField(x.rest, 'sha256:');
      const doubt = x.st.endsWith(CHANGED);
      if (except.includes(n) || (!doubt && !text)) continue;
      if (Array.isArray(files) && !files.some((f) => existsSync(path.join(root, f)))) continue;
      if (doubt) old.push([n, `${x.st === DOUBT ? 'was' : 'may have been'} applied at ${x.when} while its file was written again`, files]);
      else if (textOf(root, files) !== text) old.push([n, `${{ applied: 'was applied', settled: 'was settled' }[x.st] || 'may have been applied'} at ${x.when} from another text than its file holds now`, files]);
    }
    for (const [n, how, files] of old) console.log(`note: ${n} ${how}, so the database may hold another text than the branch's: ${settleStep([n], onBase(n, files))}`);
    return old.map(([n]) => n);
  };
  const nonePending = () => { console.log('none pending'); oldDoubts(); return 0; };
  // Another migrate of this project that applies now logs what it found only when it ends: apply says so in the
  // owner file, that migrate runs, and so does its apply's process group, or it just ended (the log is written then).
  // Not one that ran on another host, a dead one, or one whose process id another process took (no group for 5 s);
  // nor, after 5 s, one whose apply's worker left its process group: nothing here sees that worker.
  // null: none such; waited: one ended, or was none such after all; still: one still applies after 60 s.
  const othersApply = async () => {
    let quiet = 0;
    for (let waited = null, end = Date.now() + 60000; ; waited = 'waited') {
      const o = lockOwner(lock);
      if (!o || o.applying !== true || o.host !== os.hostname() || !pidAlive(o.pid) || lockState(lock) !== 'held') return waited;
      quiet = pidAlive(o.child, true) ? 0 : quiet + 1;
      if (quiet > 10) return 'waited';
      if (Date.now() > end) return 'still';
      await new Promise((r) => setTimeout(r, 500));
    }
  };
  try {
    // A first read without the lock: with nothing pending, or a list it cannot read, there is nothing to
    // wait for, so a run on another branch never waits on this project's apply, but for one that applies now.
    const first = await readSteady(track);
    await settle();
    if (!first.names) { console.log(first.line); return first.code; }
    if (!first.names.length) {
      const other = await othersApply();
      await settle();
      if (other === 'still') { console.log(`UNKNOWN another migrate of this project still applies (${lock}); nothing is pending here, but what it finds is not logged yet; run migrate again once it ends`); return 2; }
      const gone = other === 'waited' && moved();
      if (gone) { console.log(`${gone}; nothing applied; ${back}`); return 2; }
      return nonePending();
    }
    try { held = await takeLock(lock, owner, 60000); } catch (e) { console.log(`UNKNOWN cannot take the lock ${lock}: ${firstLine(e)}; nothing applied`); return 2; }
    await settle();
    if (!held) {
      const group = lockGroup(lock);
      const o = lockOwner(lock);
      console.log(group ? `UNKNOWN what the apply of an earlier migrate left running, process group ${group}, holds ${lock} until ${localTime(statSync(lock, { throwIfNoEntry: false })?.mtimeMs + LOCK_STALE_MS)} at most; nothing applied; ${waitOrStop(group)}`
        : o && o.hold === true && o.what === 'apply' && !pidAlive(o.pid) ? `UNKNOWN a process the apply of an earlier migrate started outside its process group may still apply its migrations, so ${lock} stays until ${localTime(o.until)}; nothing applied`
          : `UNKNOWN another apply holds ${lock} (a second run on this project, or a lock left behind); nothing applied`);
      return 2;
    }
    // Read again under the lock, and use only this list: the first could name a migration another run
    // applied while this one waited.
    const p = await readSteady(track);
    await settle();
    if (!p.names) { console.log(p.line); return p.code; }
    // Another run only takes names off the list, so a new one means the files changed under the same commit.
    const late = p.names.filter((n) => !first.names.includes(n));
    if (late.length) { console.log(`UNKNOWN the pending list gained ${late.slice(0, 5).join(', ')}${late.length > 5 ? ', ...' : ''} while migrate ran, so the migration files changed under it; nothing applied; run migrate again once they stay as they are`); return 2; }
    if (!p.names.length) return nonePending();
    watch = migrationWatch(p.names, base, root);
    const gone0 = moved();
    await settle();
    if (gone0) { console.log(`${gone0}; nothing applied; ${back}`); return 2; }
    names = p.names;
    // In the lock's owner file as apply starts, for a migrate that finds none pending meanwhile (othersApply).
    owner.applying = true;
    const r = await runShell(`${m.apply} ${names.map(sh).join(' ')}`, { cwd: root, timeoutMs: applyMs, env, onChild: track, onLine: hear });
    await settle();
    const missing = names.filter((n) => !said.applied.has(n));
    const did = r.code === 0 && !missing.length;
    // All applied with exit 0: a FAILED line that does not start with the name is a remark (to warm a cache after it).
    if (did) for (const [n, all] of [...said.failed]) if (!all.some((l) => wordAt(l.slice(7).trim(), n, /[^\s:]/) === 0)) { said.failed.delete(n); for (const l of all) said.stray.add(l); }
    let still = '';
    if (r.open) { holdLock(); still = `a process the apply command started outside its process group still runs and may still apply them, so the lock stays until ${localTime(owner.until)}`; }
    else if (!did && running()) { keepLock = true; still = `part of the apply command still runs in process group ${child.pid} and may still be applying, so the lock stays while it does, until ${localTime(statSync(lock).mtimeMs + LOCK_STALE_MS)} at most; ${waitOrStop(child.pid)}`; }
    const andStill = still && `; ${still}`;
    const gone = missing.length || said.failed.size ? moved() : null;
    const doubt = names.filter((n) => outcome(n) === DOUBT);
    // Only on the commit migrate started on: after a switch the files are another commit's, and the next migrate
    // compares the logged text with whatever is checked out then.
    const drift = moved() ? [] : names.filter(drifted);
    const before = oldDoubts(names);
    const failed = names.filter((n) => outcome(n) === 'failed');
    const shaky = failed.filter((n) => said.shaken.has(n));
    const state = (n) => { const o = logged(n); return o === 'failed' && (gone || shaky.length || doubt.length || drift.length || before.length) ? 'unknown' : o || silent(n, 'not applied'); };
    const why = (n) => { const f = said.failed.has(n) ? said.failed.get(n)[0].slice(7).trim() : ''; return f && `\t${oneLine(f.startsWith(n) ? f.slice(n.length).replace(/^[\s:]+/, '') : f)}`; };
    const when = new Date().toISOString();
    try { appendFileSync(logFile, [...names.map((n) => { const st = state(n); return `${when}\t${at}\t${st}\t${n}${why(n)}${kept(n, st)}`; }), ...[...said.extra].map((n) => `${when}\t${at}\tapplied, not asked for\t${n}`)].join('\n') + '\n'); } catch (e) { console.log(`note: ${logFile} could not be written: ${firstLine(e)}`); }
    for (const n of names) if (outcome(n) === 'applied') console.log(`APPLIED ${n}`);
    if (doubt.length) console.log(`UNKNOWN what the database holds of ${doubt.join(', ')}: apply printed APPLIED, but the file was written again while it ran (the checkout is ${place(commit())} now), so the database may hold another text than the branch's, and no later migrate applies it again: ${settleStep(doubt)}`);
    if (drift.length) console.log(`UNKNOWN what the database holds of ${drift.join(', ')}: apply applied ${drift.length > 1 ? 'them' : 'it'}, but ${drift.length > 1 ? 'their files' : 'its file'} changed after that, so the database holds another text than the branch's, and no later migrate applies ${drift.length > 1 ? 'them' : 'it'} again: ${settleStep(drift)}`);
    for (const n of [...said.extra].slice(0, 5)) console.log(`note: the apply command also printed APPLIED ${oneLine(n, 120)}, a migration it was not given`);
    const stray = [...said.stray];
    for (const l of stray.slice(0, 5)) console.log(`note: the apply command also printed ${JSON.stringify(oneLine(l))}, which ${!l.startsWith('FAILED') ? 'is not APPLIED and a name as it was given' : did ? 'is no failure of a migration it was given: it applied them all' : 'names no migration it was given'}`);
    if (stray.length > 5) console.log(`note: and ${stray.length - 5} more such lines`);
    if (gone) { console.log(`${gone}, so what apply said of ${names.filter((n) => !['applied', DOUBT].includes(outcome(n))).join(', ')} proves nothing about the run's branch: ${oneLine(r.out) || '(no output)'}; ${back}${andStill}`); return 2; }
    if (shaky.length) { console.log(`UNKNOWN the migration files changed while migrate ran: ${shaky.join(', ')}, so what apply said of ${shaky.length > 1 ? 'them' : 'it'} proves nothing about the branch: ${said.failed.get(shaky[0])[0]}; run migrate again once they stay as they are${andStill}`); return 2; }
    if (failed.length && (doubt.length || drift.length || before.length)) { console.log(`UNKNOWN whether ${failed.join(', ')} fails by itself: the database may hold another text of ${[...before, ...doubt, ...drift].join(', ')} than the branch's: ${said.failed.get(failed[0])[0]}; settle that one first, then run migrate again${andStill}`); return 2; }
    for (const l of new Set(failed.flatMap((n) => said.failed.get(n)))) console.log(l);
    if (failed.length && still) console.log(`note: ${still}`);
    const unsure = names.filter(both);
    if (unsure.length) console.log(`UNKNOWN the apply command printed both APPLIED and FAILED for ${unsure.join(', ')} (${said.failed.get(unsure[0])[0]}); the next migrate reads from the database which holds${failed.length ? '' : andStill}`);
    if (failed.length) return 1;
    if (unsure.length) return 2;
    if (did) return doubt.length || drift.length ? 2 : 0;
    // Its own FAILED about a name nobody gave it may still be the branch's: the line says so, for whoever reads it.
    const unnamed = stray.filter((l) => l.startsWith('FAILED'));
    console.log(`UNKNOWN the apply command ${r.timedOut ? 'timed out' : `exited ${r.code}`} with ${missing.length} not applied (${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', ...' : ''})${unnamed.length ? `, after it said ${JSON.stringify(oneLine(unnamed[unnamed.length - 1]))} of no migration it was given` : ''}: ${oneLine(r.out) || '(no output)'}${andStill}`);
    return 2;
  } finally {
    if (!stopped) {
      for (const s of Object.keys(SIGNALS)) process.removeListener(s, onStop);
      if (held && !keepLock) dropLock(lock, owner.token);
    }
  }
}

// ---------- tidy ----------

// A ticket folder holds only these folders (references/config.md, Where it lives). An older version of the
// plugin wrote its records, bugfix prompts and replay command at the folder's top; tidy moves them in, never over a
// file that is there already, and never deletes.
const TICKET_DIRS = ['reports', 'bugfix-prompts', 'repros', 'runs', 'media', 'superseded'];
const TOP_FILES = [
  { re: /^(?:report|lite-report|lite-round|bugs|pass)-.+\.md$/, dir: 'reports' },
  { re: /^(?:lite-)?(?:briefs?|bugfix-prompts?)-.+\.md$/, dir: 'bugfix-prompts' },
];
// Bugfix prompts were called fix briefs before: briefs/, brief-<sha>-g1.md, the index briefs-<sha>.md, and their
// lite- forms. tidy moves them to bugfix-prompts/ under the new names.
const OLD_PROMPT_DIR = 'briefs';
const promptName = (name) => name.replace(/^(lite-)?brief(s?)-/, '$1bugfix-prompt$2-');
const HERE = path.dirname(fileURLToPath(import.meta.url));

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const lexists = (p) => { try { lstatSync(p); return true; } catch { return false; } };
const isLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

// The real path of a place that may not exist yet: its nearest existing parent's real path, as the disk
// spells it, with the rest added. null when that parent is a link that leads nowhere.
function realPlace(p) {
  let dir = path.resolve(p);
  const rest = [];
  while (!lexists(dir) && path.dirname(dir) !== dir) { rest.unshift(path.basename(dir)); dir = path.dirname(dir); }
  try { return path.join(realpathSync.native(dir), ...rest); } catch { return null; }
}

// The one check for a ticket folder a command writes in (tidy, replay.mjs install): it is
// <QA_HOME>/<project>/tickets/<TICKET> by its real path (QA_HOME's real path too), or by its plain absolute
// path when a project or tickets folder links elsewhere (a synced folder); it is not a link itself; and its
// real path is not in this checkout's repository. So a checkout's folder, a relative path that resolves
// into one, or a ticket folder that links into one is refused before anything is written. Returns { dir }
// (the real path) or { why }.
export function ticketFolder(p) {
  const given = path.resolve(expandHome(String(p)));
  const want = `A ticket folder is ${QA_HOME}/<project>/tickets/<TICKET>`;
  if (isLink(given)) return { why: `not a ticket folder: ${given} is a link. ${want}, a real folder.` };
  const fits = (home, d) => {
    if (!home || !d) return false;
    const rel = path.relative(home, d);
    const parts = rel.split(path.sep);
    return !path.isAbsolute(rel) && parts.length === 3 && parts[1] === 'tickets' && parts.every((x) => x && x !== '.' && x !== '..');
  };
  const dir = realPlace(given);
  if (!dir || !(fits(realPlace(QA_HOME), dir) || fits(path.resolve(QA_HOME), given))) {
    return { why: `not a ticket folder: ${given}${dir && dir !== given ? ` (${dir})` : ''}. ${want}.` };
  }
  if (inRepository(dir)) return { why: `not a ticket folder: ${given} leads into this checkout's repository (${dir}). ${want}, outside it.` };
  // Nor into any other git work tree, wherever tidy runs from, unless that work tree is the QA home, holds
  // it (a QA home kept in git), or sits inside it (a project folder kept as its own repo).
  let near = dir;
  while (!existsSync(near) && path.dirname(near) !== near) near = path.dirname(near);
  const top = gitPlain(['rev-parse', '--show-toplevel'], near);
  const home = realPlace(QA_HOME);
  const t = top ? diskPath(top) : null;
  if (t && home && !(home === t || home.startsWith(t + path.sep) || t.startsWith(home + path.sep))) {
    return { why: `not a ticket folder: ${given} leads into the git work tree ${diskPath(top)} (${dir}). ${want}, outside any checkout.` };
  }
  return { dir };
}

// ---------- page helpers Flawless took back ----------

// A starter helper whose shipped version had a fault that can turn a verdict, known by its code: no comment line, no white
// space, its default selector blanked (setup fits it), the first <size> characters from its declaration. The kept library's
// checks (kept-helpers.mjs lint, check, keep), the builder that pastes helpers into clip and replay scripts (page-script.mjs
// module), the clip runner and replay.mjs refresh refuse it or name it: a library gets the new version from setup's warm-up,
// a script from its next build. This loader is in every copy of the runner, a ticket folder's included.
const RETIRED_HELPERS = {
  watchNotices: {
    why: 'the 1.0.0 version, which recorded a notice that stays on the page only with its first text (a status going from "Saving…" to "Saved" gave "Saving…" alone), and recorded hidden text',
    size: 660,
    sha256: 'f1eb72b8d5f084e5995a246de0cf72a94e6ba49144279296b618ed250c52e527',
  },
};
const helperCode = (text) => String(text).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('').replace(/\s+/g, '').replace(/sel='(?:[^'\\]|\\.)*'/g, "sel=''");
// Why the helper <name> that <text> holds (its kept file, or a script's pasted block) is one Flawless took back, or null.
export function retiredHelper(name, text) {
  const r = Object.hasOwn(RETIRED_HELPERS, name) ? RETIRED_HELPERS[name] : null;
  if (!r) return null;
  const code = helperCode(text);
  for (let at = code.indexOf(`const${name}=`); at >= 0; at = code.indexOf(`const${name}=`, at + 1)) {
    if (createHash('sha256').update(code.slice(at, at + r.size)).digest('hex') === r.sha256) return r.why;
  }
  return null;
}
// The helpers Flawless took back that a clip or replay script's pasted block holds: [{ name, why }].
export function retiredInScript(src) {
  const lines = String(src).replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => l.startsWith('// ---- helpers pasted by page-script.mjs'));
  const end = lines.findIndex((l, i) => i > start && l.trimEnd() === '// ---- end of pasted helpers ----');
  if (start < 0 || end < 0) return [];
  const block = lines.slice(start + 1, end).join('\n');
  return Object.keys(RETIRED_HELPERS).map((name) => ({ name, why: retiredHelper(name, block) })).filter((x) => x.why);
}

// ---------- the replay command's kit ----------

// What a ticket folder's replay command is made of (replay.mjs install): repros/replay, one shell line that
// runs .replay/replay.mjs, and these files in repros/.replay/, with installed.json. A kit from 1.0.2 or
// before has no local-guard.cjs, and its installed.json no `files`: it is judged by what it names and by
// whether it loads.
export const KIT_FILES = ['replay.mjs', 'clip-runner.mjs', 'qa-config.mjs', 'local-guard.cjs'];
const KIT_RUNS = /^exec node "\$\(dirname "\$0"\)\/\.replay\/replay\.mjs" "\$@"$/m;
const nonEmptyFile = (p) => { try { const s = statSync(p); return s.isFile() && s.size > 0; } catch { return false; } };
const errorLine = (r) => {
  const lines = `${r.stdout || ''}\n${r.stderr || ''}`.split('\n').map((l) => l.trim()).filter(Boolean);
  return oneLine(lines.find((l) => /^\w*Error\b|^RESULT: |^DETAIL: /.test(l)) || lines.slice(-2).join(' ') || `exit ${r.status}`, 200);
};

// Does the kit in <kit> (a .replay/ folder, or a staged copy of one) load: its runner prints its usage
// (exit 0), its replay.mjs prints its usage (exit 64) through the loader and the guard, and its guard, when
// it has one, exports the stop and the localhost rule. A file cut short where it still parses does not pass:
// it prints no usage, or exports nothing. Returns null, or what fails. It runs the kit's own code (--help,
// which writes nothing), with a minute's cap for each.
export function probeKit(kit) {
  const run = (args) => spawnSync(process.execPath, args, { cwd: kit, encoding: 'utf8', timeout: 60000 });
  const runner = run([path.join(kit, 'clip-runner.mjs'), '--help']);
  if (runner.status !== 0 || !/^usage:/m.test(runner.stdout || '')) return `clip-runner.mjs does not load: ${runner.status === 0 ? 'it prints no usage' : errorLine(runner)}`;
  const replay = run([path.join(kit, 'replay.mjs'), '--help']);
  if (replay.status !== 64 || !/usage/.test(replay.stdout || '') || /^\w*Error\b/m.test(`${replay.stdout}${replay.stderr}`)) return `replay.mjs does not load: ${errorLine(replay)}`;
  const guard = path.join(kit, 'local-guard.cjs');
  if (existsSync(guard)) {
    const g = run(['-e', "const g = require(require('path').resolve(process.argv[1])); process.exit(typeof g.guardDocuments === 'function' && typeof g.isLocalHost === 'function' ? 0 : 1)", guard]);
    if (g.status !== 0) return `local-guard.cjs does not load: ${g.status === 1 && !g.stderr ? 'it exports no guardDocuments' : errorLine(g)}`;
  }
  return null;
}

// The state of the replay command in <repros>, the one check refresh, install and tidy share:
//   none        neither repros/replay nor repros/.replay is there;
//   linked      repros/, repros/replay, repros/.replay or a file in it is a link, or leads out of the ticket folder;
//   partial     the command, replay.mjs, clip-runner.mjs, qa-config.mjs or a file installed.json names is
//               missing, empty or not readable, the command is not executable, a file differs from the sha256
//               installed.json recorded for it, installed.json is not JSON, or the kit does not load (probeKit);
//   unverified  every file is there, but installed.json records no sha256 of one of them or of the command (a
//               kit an earlier version installed records none): nothing proves that file is whole, so it is
//               never trusted as complete, and refresh and tidy install it again (the defect scripts and
//               groups.json are not touched). Only the files in the folder count: a kit from before a file was
//               added to KIT_FILES is not unverified for that file, nor for a file of the user's beside them;
//   complete    none of those.
// Returns { state, why: [...], links: [absolute paths], verdictLogic } (verdictLogic: the runner's, when it
// is complete or unverified). A file or folder it cannot read never makes it throw: installing again renames
// that away.
export function kitState(repros) {
  const kit = path.join(repros, '.replay');
  const command = path.join(repros, 'replay');
  const ticket = path.dirname(repros);
  if (!lexists(command) && !lexists(kit)) return { state: 'none', why: [], links: [] };
  const links = [repros, kit, command].filter(isLink);
  if (!links.length && existsSync(kit) && statSync(kit).isDirectory()) {
    let names;
    try { names = readdirSync(kit); } catch (e) { return { state: 'partial', why: [`.replay/ cannot be read (${e.code || e.message})`], links: [] }; }
    for (const n of names) if (isLink(path.join(kit, n))) links.push(path.join(kit, n));
  }
  const top = realPlace(ticket);
  for (const p of [kit, command]) {
    const r = lexists(p) ? realPlace(p) : null;
    if (r && top && !r.startsWith(top + path.sep) && !links.includes(p)) links.push(p);
  }
  if (links.length) return { state: 'linked', why: links.map((p) => `${path.relative(ticket, p)} is a link or leads out of the ticket folder`), links };
  const why = [];
  const canRead = (p) => { try { accessSync(p, constants.R_OK); return true; } catch { return false; } };
  const canRun = (p) => { try { accessSync(p, constants.X_OK); return true; } catch { return false; } };
  if (!nonEmptyFile(command)) why.push('no command (repros/replay)');
  else if (!canRead(command)) why.push('repros/replay cannot be read');
  else if (!KIT_RUNS.test(readFileSync(command, 'utf8'))) why.push('repros/replay is not the replay command');
  else if (!canRun(command)) why.push('repros/replay is not executable');
  let installed = null;
  const record = path.join(kit, 'installed.json');
  if (isFile(record)) {
    if (!canRead(record)) why.push('installed.json cannot be read');
    else { try { installed = JSON.parse(readFileSync(record, 'utf8')); } catch { why.push('installed.json is not JSON'); } }
  }
  const recorded = installed && isPlainObject(installed.files) ? installed.files : {};
  const need = [...new Set(['replay.mjs', 'clip-runner.mjs', 'qa-config.mjs', ...Object.keys(recorded)])];
  if (!existsSync(kit) || !statSync(kit).isDirectory()) why.push('no .replay/ folder');
  else {
    for (const f of need) {
      const p = path.join(kit, f);
      if (!lexists(p)) why.push(`missing ${f}`);
      else if (!nonEmptyFile(p)) why.push(`${f} is empty`);
      else if (!canRead(p)) why.push(`${f} cannot be read`);
      else if (typeof recorded[f] === 'string' && sha256(p) !== recorded[f]) why.push(`${f} is not the copy installed`);
    }
    if (installed && typeof installed.command === 'string' && nonEmptyFile(command) && canRead(command) && sha256(command) !== installed.command) why.push('repros/replay is not the copy installed');
  }
  if (why.length) return { state: 'partial', why, links: [] };
  const m = /^const VERDICT_LOGIC = (\d+);/m.exec(readFileSync(path.join(kit, 'clip-runner.mjs'), 'utf8'));
  const verdictLogic = m ? Number(m[1]) : 1;
  // The load check runs for both, so an unrecorded copy that is broken is named as incomplete, with why.
  const bad = probeKit(kit);
  if (bad) return { state: 'partial', why: [bad], links: [] };
  const bare = [...new Set([...KIT_FILES, ...Object.keys(recorded)])].filter((f) => lexists(path.join(kit, f)) && typeof recorded[f] !== 'string');
  if (!installed || typeof installed.command !== 'string') bare.push('repros/replay');
  if (bare.length) return { state: 'unverified', why: [`it recorded no sha256 of ${Object.keys(recorded).length ? bare.join(', ') : 'its files'}`], links: [], verdictLogic };
  return { state: 'complete', why: [], links: [], verdictLogic };
}

const OLD_PROMPT_FILE = /^(?:lite-)?briefs?-.+\.md$/;

// This machine's paths to files tidy moves, inside the ticket's own .md files as they will be once the moves
// are made: a record's bugfix prompt line or an old bugfix prompt's replay line then still names a file that
// exists. Only the ticket's reports, bugfix prompts and the top of each run folder are read; a path already
// under its new folder never matches again. Each entry is { rel, src, text }: the file's planned place, where
// it is read from now, and its new text. Reads only.
function rewritesFor(ticket, prefixesFor, moves, pointers) {
  if (!pointers.length) return [];
  const swaps = [];
  for (const prefix of prefixesFor) {
    for (const { from, to } of pointers) swaps.push([new RegExp(`${escapeRegExp(`${prefix}/${from}`)}(?![\\w.-])`, 'g'), `${prefix}/${to}`]);
  }
  const files = new Map();
  const mdIn = (rel) => {
    const dir = path.join(ticket, rel);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return;
    for (const f of readdirSync(dir)) if (f.endsWith('.md')) files.set(`${rel}/${f}`, path.join(dir, f));
  };
  mdIn('reports');
  mdIn('bugfix-prompts');
  const runs = path.join(ticket, 'runs');
  if (existsSync(runs) && statSync(runs).isDirectory()) {
    for (const r of readdirSync(runs)) if (statSync(path.join(runs, r)).isDirectory()) mdIn(`runs/${r}`);
  }
  for (const { from, to } of moves) {
    if (/^(reports|bugfix-prompts)\/[^/]+\.md$/.test(to)) files.set(to, path.join(ticket, from));
  }
  const out = [];
  for (const [rel, src] of [...files].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    if (!isFile(src)) continue;
    const before = readFileSync(src, 'utf8');
    let after = before;
    for (const [re, to] of swaps) after = after.replace(re, to);
    if (after !== before) out.push({ rel, src, text: after });
  }
  return out;
}

// Moves src to dst only when nothing is there, as the disk reads names (abc and ABC can be one file, and so
// can two forms of an accent): false when the place is taken, nothing moved. A file goes by a hard link and
// the removal of its old name, which no file that appears meanwhile can slip under; on a disk with no hard
// links, and for a folder (which a rename never puts over a folder that holds something), by a rename right
// after the check.
function moveNew(src, dst) {
  mkdirSync(path.dirname(dst), { recursive: true });
  if (lexists(dst)) return false;
  if (!isLink(src) && isFile(src)) {
    let linked = false;
    try { linkSync(src, dst); linked = true; } catch (e) { if (e.code === 'EEXIST') return false; }
    if (linked) {
      try { unlinkSync(src); } catch (e) { if (e.code === 'ENOENT') return true; try { unlinkSync(dst); } catch { /* both names stay, the text is safe */ } throw e; }
      return true;
    }
    if (lexists(dst)) return false;
  }
  renameSync(src, dst);
  return true;
}

// Everything tidy would do to one ticket folder, worked out before anything is written. A source or a place
// that is a link, or whose real path leads out of the ticket folder, goes in `refused`, and then nothing at
// all is done there.
function planTidy(ticket, given) {
  const plan = { refused: [], moves: [], left: [], kit: null, groups: null, groupsError: null, rewrites: [], pointers: [], kitPointers: [], strangers: [] };
  const inside = (abs) => { const r = realPlace(abs); return r !== null && (r === ticket || r.startsWith(ticket + path.sep)); };
  const guard = (rel) => { const abs = path.join(ticket, rel); if ((isLink(abs) || !inside(abs)) && !plan.refused.includes(rel)) plan.refused.push(rel); };
  for (const d of [...TICKET_DIRS, OLD_PROMPT_DIR]) if (lexists(path.join(ticket, d))) guard(d);
  // Whether the disk reads two planned places as one: asked with the file that goes to the first, under the
  // name that would bring it to the second (a new name changes only the prompt prefix, promptName). Writes
  // nothing, and on a disk that tells abc from ABC it says no.
  const tail = (p) => path.basename(p).replace(/^(?:lite-)?bugfix-prompts?-/, '');
  const onePlace = (a, to) => {
    if (a.to === to) return true;
    const head = (p) => p.slice(0, p.length - tail(p).length);
    if (head(a.to) !== head(to) || !a.from.endsWith(tail(a.to))) return false;
    try {
      const x = lstatSync(path.join(ticket, a.from), { bigint: true });
      const y = lstatSync(path.join(ticket, `${a.from.slice(0, a.from.length - tail(a.to).length)}${tail(to)}`), { bigint: true });
      return x.ino === y.ino && x.dev === y.dev;
    } catch { return false; }
  };
  // A move marked kit happens only once repros/ holds a complete replay command (tidyOne).
  const move = (from, to, kit = false) => {
    guard(from);
    guard(to);
    if (lexists(path.join(ticket, to)) || plan.moves.some((m) => onePlace(m, to))) { plan.left.push(`left at the top: ${from} (${to} is there already)`); return false; }
    plan.moves.push({ from, to, kit });
    if (!to.startsWith('superseded/')) plan.pointers.push({ from, to });
    return true;
  };

  const top = readdirSync(ticket).sort();
  for (const name of top) {
    const rule = TOP_FILES.find((r) => r.re.test(name));
    const abs = path.join(ticket, name);
    if (rule && (isLink(abs) || isFile(abs))) move(name, `${rule.dir}/${rule.dir === 'bugfix-prompts' ? promptName(name) : name}`);
  }

  // An old briefs/ folder: the bugfix prompts an older version wrote there (brief-*.md, briefs-*.md and their
  // lite- forms) move to bugfix-prompts/ under their new names. Any other file stays and is named; the folder
  // goes once empty.
  const oldDir = path.join(ticket, OLD_PROMPT_DIR);
  if (top.includes(OLD_PROMPT_DIR) && !isLink(oldDir) && statSync(oldDir).isDirectory()) {
    for (const name of readdirSync(oldDir).sort()) {
      if (OLD_PROMPT_FILE.test(name)) move(`${OLD_PROMPT_DIR}/${name}`, `bugfix-prompts/${promptName(name)}`);
      else if (name !== '.DS_Store') plan.left.push(`left: ${OLD_PROMPT_DIR}/${name} (not a file this plugin writes)`);
    }
  }

  // The replay command: an old one at the top runs the old layout, so it is retired into superseded/, but
  // only once repros/ holds a complete one (kitState): until then the old one, its groups.json and the
  // links to it stay as they are. A complete one in repros/ is kept as it is: tidy never installs over it.
  // An incomplete one, or none, is installed (again) by a copy of this loader that sits beside the replay
  // command's own files, before anything of the old one moves; any other copy leaves the old one, with its
  // groups.json, for one that does.
  const oldKit = ['replay', '.replay'].filter((n) => top.includes(n));
  const kitNow = oldKit.length ? kitState(path.join(ticket, 'repros')) : { state: 'none', why: [], links: [] };
  const current = kitNow.state === 'complete';
  const canInstall = KIT_FILES.every((f) => existsSync(path.join(HERE, f)));
  const stays = [...oldKit, ...(top.includes('groups.json') ? ['groups.json'] : [])].join(', ');
  if (kitNow.state === 'linked') {
    for (const p of kitNow.links) { const rel = path.relative(ticket, p); if (!plan.refused.includes(rel)) plan.refused.push(rel); }
  } else if (oldKit.length && !current && !canInstall) {
    // An unverified kit is left for a copy that can install, like none: nothing says it is broken.
    if (kitNow.state === 'partial') {
      plan.left.push(`left at the top: ${stays} (repros/ holds an incomplete replay command: ${kitNow.why.join('; ')}; the old one stays until a complete one is in place)`);
      plan.kitBroken = true;
    } else plan.left.push(`left at the top: ${stays} (the replay command moves with the next skill that installs it)`);
  } else {
    if (oldKit.length) {
      let dir = `superseded/${stamp()}`;
      for (let n = 2; lexists(path.join(ticket, dir)); n++) dir = `superseded/${stamp()}-${n}`;
      for (const n of oldKit) move(n, `${dir}/${n}`, true);
    }
    if (top.includes('groups.json')) move('groups.json', 'repros/groups.json', oldKit.length > 0);
    if (oldKit.length) {
      plan.kitPointers = oldKit.map((n) => ({ from: n, to: `repros/${n}` }));
      plan.kitStays = stays;
      if (current) {
        let note = 'no installed.json';
        try {
          const j = JSON.parse(readFileSync(path.join(ticket, 'repros', '.replay', 'installed.json'), 'utf8'));
          note = `installed ${String(j.installed || '?').slice(0, 10)}, ${j.version || 'version unknown'}`;
        } catch { /* the note says there is none */ }
        plan.kit = { kind: 'kept', line: `left: repros/ already holds a replay command (${note}), kept` };
      } else {
        guard('repros/replay');
        guard('repros/.replay');
        plan.kit = { kind: 'install', command: path.join(ticket, 'repros', 'replay'), was: kitNow.state, why: kitNow.why };
      }
    }
  }

  // An older groups.json names its set's index by file name, so it follows the index's new name: read where
  // the file is now, written where it will be.
  const groupsMove = plan.moves.find((m) => m.to === 'repros/groups.json');
  const groupsSrc = groupsMove ? path.join(ticket, groupsMove.from) : path.join(ticket, 'repros', 'groups.json');
  if (isFile(groupsSrc)) {
    if (!groupsMove) guard('repros/groups.json');
    try {
      const g = JSON.parse(readFileSync(groupsSrc, 'utf8'));
      if (typeof g.index === 'string' && promptName(g.index) !== g.index) {
        plan.groups = { from: g.index, to: promptName(g.index), text: `${JSON.stringify({ ...g, index: promptName(g.index) }, null, 2)}\n` };
      }
    } catch (e) {
      plan.groupsError = firstLine(e);
    }
  }

  const known = new Set([...TICKET_DIRS, OLD_PROMPT_DIR, ...plan.moves.map((m) => m.from), 'replay', '.replay', 'groups.json', '.DS_Store']);
  plan.strangers = top.filter((n) => !known.has(n) && !TOP_FILES.some((r) => r.re.test(n)));
  if (plan.strangers.length) plan.left.push(`left at the top: ${plan.strangers.join(', ')} (not a file this plugin writes)`);

  // Paths in the .md files are written as the skill was given the folder: its real path, the path given,
  // and either one under ~.
  const home = os.homedir();
  plan.prefixes = [...new Set([ticket, given].flatMap((t) => (t.startsWith(`${home}/`) ? [t, `~${t.slice(home.length)}`] : [t])))];
  plan.rewrites = rewritesFor(ticket, plan.prefixes, plan.moves, [...plan.pointers, ...plan.kitPointers]);
  for (const { rel } of plan.rewrites) guard(rel);
  return plan;
}

// One ticket folder: the plan, then each step of it. A dry run prints the same lines, each verb as
// "would <verb>" where the real run says what it did ("would move" for "moved").
function tidyOne(folder, dryRun) {
  const given = path.resolve(expandHome(folder));
  const t = ticketFolder(folder);
  if (!t.dir) { console.log(t.why); return 64; }
  const ticket = t.dir;
  if (!existsSync(ticket)) { console.log(`TIDY: ${ticket}: nothing there yet`); return 0; }
  const plan = planTidy(ticket, given);
  if (plan.refused.length) {
    console.log(`refused: ${plan.refused.join(', ')} ${plan.refused.length > 1 ? 'are links or lead' : 'is a link or leads'} out of the ticket folder; nothing moved`);
    console.log(`TIDY: ${ticket}: refused`);
    return 1;
  }
  let failed = 0;
  const done = new Set();

  // The replay command first: the old one moves, and the links to it are rewritten, only once repros/
  // holds a complete one.
  let kitOk = !!plan.kit && plan.kit.kind === 'kept';
  if (plan.kit && plan.kit.kind === 'kept') console.log(plan.kit.line);
  if (plan.kit && plan.kit.kind === 'install') {
    const note = plan.kit.was === 'partial' ? ` (repros/ held an incomplete one: ${plan.kit.why.join('; ')})`
      : plan.kit.was === 'unverified' ? ' (repros/ held one that records no sha256 of its files; its defect scripts and groups.json are kept)' : '';
    let ok = dryRun;
    if (!dryRun) {
      const r = spawnSync(process.execPath, [path.join(HERE, 'replay.mjs'), 'install', ticket], { encoding: 'utf8' });
      // The copy step's KEPT: lines name where files of the user's in the old repros/.replay/ went.
      for (const l of String(r.stdout || '').split('\n')) if (l.startsWith('KEPT: ')) console.log(l);
      const after = r.status === 0 ? kitState(path.join(ticket, 'repros')) : null;
      ok = !!after && after.state === 'complete';
      if (!ok) {
        console.log(`FAIL the replay command was not installed again (${r.status === 0 ? `it does not work: ${after.why.join('; ')}` : `exit ${r.status}: ${oneLine(`${r.stdout || ''}${r.stderr || ''}`)}`})`);
        console.log(`left at the top: ${plan.kitStays} (the old one stays until a complete one is in place)`);
      }
    }
    if (ok) { kitOk = true; console.log(`${dryRun ? 'would install' : 'installed'} the replay command again: ${plan.kit.command}${note}`); }
    else failed++;
  }
  if (plan.kitBroken) failed++;

  for (const { from, to, kit } of plan.moves) {
    if (kit && !kitOk) continue;
    try {
      // The place may have been taken since the plan (another session, or the reinstall above).
      if (!dryRun && !moveNew(path.join(ticket, from), path.join(ticket, to))) { plan.left.push(`left where it was: ${from} (${to} is there already)`); continue; }
      console.log(`${dryRun ? 'would move' : 'moved'} ${from} -> ${to}`);
      done.add(from);
    } catch (e) {
      failed++;
      console.log(`FAIL ${from}: ${firstLine(e)}`);
    }
  }
  const oldDir = path.join(ticket, OLD_PROMPT_DIR);
  if (!dryRun && existsSync(oldDir) && statSync(oldDir).isDirectory() && !readdirSync(oldDir).length) rmdirSync(oldDir);

  if (plan.groupsError) { failed++; console.log(`FAIL repros/groups.json: ${plan.groupsError}`); }
  else if (plan.groups) {
    // Where the file is now: repros/groups.json, or still at the top when its move failed.
    const moved = plan.moves.find((m) => m.to === 'repros/groups.json');
    const file = path.join(ticket, moved && !dryRun && !done.has(moved.from) ? moved.from : 'repros/groups.json');
    try {
      if (!dryRun) writeFileSync(file, plan.groups.text);
      console.log(`${dryRun ? 'would rename' : 'renamed'} the index in repros/groups.json: ${plan.groups.from} -> ${plan.groups.to}`);
    } catch (e) {
      failed++;
      console.log(`FAIL repros/groups.json: ${firstLine(e)}`);
    }
  }

  for (const l of plan.left) console.log(l);

  // The real run works the rewrites out again from the moves that were made, reading each file at its new
  // place; with every move made, they are the planned ones. A path a failed move left is not rewritten.
  let rewrites = plan.rewrites;
  if (!dryRun) {
    const made = plan.pointers.filter((m) => done.has(m.from));
    const kit = kitOk ? plan.kitPointers.filter((m) => done.has(m.from)) : [];
    rewrites = rewritesFor(ticket, plan.prefixes, [], [...made, ...kit]);
    for (const { rel, text } of rewrites) writeFileSync(path.join(ticket, rel), text);
  }
  if (rewrites.length) console.log(`${dryRun ? 'would rewrite' : 'rewrote'} this machine's paths in ${rewrites.length} file${rewrites.length > 1 ? 's' : ''}: ${rewrites.map((r) => r.rel).join(', ')}`);
  const n = dryRun ? plan.moves.filter((m) => !m.kit || kitOk).length : done.size;
  console.log(`TIDY: ${ticket}: ${n ? `${n} ${dryRun ? 'to move' : 'moved'}` : 'already tidy'}${failed ? `, ${failed} failed` : ''}`);
  return failed ? 1 : 0;
}

async function cmdTidy(folders, dryRun) {
  const refused = homeStop();
  if (refused) throw refused;
  let targets = folders;
  if (!targets.length) {
    const loc = await locate();
    const cfg = resolve(loc);
    if (typeof cfg.project !== 'string') { console.error('tidy: the config names no project'); return 1; }
    const tickets = path.join(QA_HOME, cfg.project, 'tickets');
    targets = existsSync(tickets) ? readdirSync(tickets).filter((n) => !n.startsWith('.') && statSync(path.join(tickets, n)).isDirectory()).map((n) => path.join(tickets, n)) : [];
    if (!targets.length) { console.log(`TIDY: no ticket folders in ${tickets}`); return 0; }
  }
  let code = 0;
  for (const t of targets) code = Math.max(code, tidyOne(t, dryRun));
  return code;
}

// sync: leave out from here
// ---------- self-test ----------

// tidy's cases: a checkout's ticket-like folder by an absolute and a relative path, a ticket folder that links
// into a checkout, the old layout, a repros/ that already holds a replay command, and a dry run that prints
// the real run's lines. Returns true when every case passed.
function tidySelftest(tmp, base, self) {
  const qaHome = path.join(tmp, 'tidy-qa');
  const co = path.join(tmp, 'tidy-checkout');
  const put = (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };
  const g = (...a) => spawnSync('git', ['-c', `core.hooksPath=${path.join(tmp, 'no-hooks')}`, '-c', 'commit.gpgsign=false', '-c', 'user.name=selftest', '-c', 'user.email=selftest@example.test', ...a], { cwd: co, env: base, encoding: 'utf8' });
  const tidy = (args, cwd = co) => {
    const r = spawnSync(process.execPath, [self, 'tidy', ...args], { cwd, env: { ...base, QA_HOME: qaHome }, encoding: 'utf8' });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  };
  // Every file and link under a folder with what it holds, so a case can see that nothing changed.
  const sums = (dir) => {
    const out = [];
    const walk = (d, rel) => {
      for (const n of readdirSync(d).sort()) {
        const abs = path.join(d, n);
        const st = lstatSync(abs);
        if (st.isSymbolicLink()) out.push(`${rel}${n} -> link`);
        else if (st.isDirectory()) walk(abs, `${rel}${n}/`);
        else out.push(`${rel}${n} ${createHash('sha256').update(readFileSync(abs)).digest('hex').slice(0, 12)}`);
      }
    };
    if (existsSync(dir)) walk(dir, '');
    return out.join('\n');
  };
  let good = true;
  const check = (name, ok, detail) => {
    if (ok) { console.log(`ok ${name}`); return; }
    good = false;
    console.log(`FAIL ${name}: ${detail}`);
  };
  // The old layout: records, a bugfix prompt and its index at the top, an old briefs/ folder with a prompt
  // and a file of someone else's, an old replay command and a groups.json naming the old index.
  const legacy = (t) => {
    put(path.join(t, 'report-abc.md'), `**Bugfix prompt:** ${t}/brief-abc-g1.md\n`);
    put(path.join(t, 'brief-abc-g1.md'), `Replay: "${t}/replay" 1\n`);
    put(path.join(t, 'briefs', 'brief-old-g1.md'), 'an older prompt\n');
    put(path.join(t, 'briefs', 'notes.txt'), 'not ours\n');
    put(path.join(t, 'groups.json'), '{"sha":"abc","index":"briefs-abc.md","groups":[{"group":1,"defects":[1]}]}\n');
    put(path.join(t, 'replay'), '#!/bin/sh\necho old\n');
    put(path.join(t, '.replay', 'replay.mjs'), '// old\n');
  };
  // A replay command in repros/ as replay.mjs install writes it: the command, and the kit's files from beside
  // this loader (those named, or all of them), with no installed.json unless one is given.
  const shim = '#!/bin/sh\nexec node "$(dirname "$0")/.replay/replay.mjs" "$@"\n';
  const kitIn = (t, files = KIT_FILES, record = null) => {
    put(path.join(t, 'repros', 'replay'), shim);
    chmodSync(path.join(t, 'repros', 'replay'), 0o755);
    for (const f of files) put(path.join(t, 'repros', '.replay', f), readFileSync(path.join(HERE, f)));
    if (record) put(path.join(t, 'repros', '.replay', 'installed.json'), record);
  };
  // A complete one, with the sha256 of each file recorded as the copy step records them.
  const recorded = (version) => JSON.stringify({ installed: '2026-12-01T00:00:00Z', version, files: Object.fromEntries(KIT_FILES.map((f) => [f, sha256(path.join(HERE, f))])), command: createHash('sha256').update(shim).digest('hex') });
  const occupied = (t) => {
    put(path.join(t, 'replay'), '#!/bin/sh\necho old\n');
    put(path.join(t, '.replay', 'replay.mjs'), '// old\n');
    kitIn(t, KIT_FILES, `${recorded('1.0.0-pinned')}\n`);
  };
  const canInstall = KIT_FILES.every((f) => existsSync(path.join(HERE, f)));

  mkdirSync(co, { recursive: true });
  g('init', '-q');
  legacy(path.join(co, 'tickets', 'G-2'));
  put(path.join(co, 'notes', 'replay'), '#!/bin/sh\necho mine\n');
  g('add', '-A');
  g('commit', '-q', '-m', 'selftest');
  const clean = () => g('status', '--porcelain').stdout === '';
  const want = 'not a ticket folder';

  let r = tidy([path.join(co, 'tickets', 'G-2')]);
  check('tidy refuses a checkout folder by its absolute path, writing nothing', r.code === 64 && r.out.includes(want) && clean(), `exit ${r.code}, clean ${clean()}: ${r.out.trim()}`);
  r = tidy(['tickets/G-2', '--dry-run']);
  check('and by a relative path, dry run or not', r.code === 64 && clean(), `exit ${r.code}: ${r.out.trim()}`);
  r = tidy(['tickets/G-2']);
  check('a relative path that resolves into the checkout writes nothing', r.code === 64 && clean(), `exit ${r.code}, clean ${clean()}: ${r.out.trim()}`);
  mkdirSync(path.join(qaHome, 'p', 'tickets'), { recursive: true });
  symlinkSync(path.join(co, 'notes'), path.join(qaHome, 'p', 'tickets', 'T-LINK'));
  r = tidy([path.join(qaHome, 'p', 'tickets', 'T-LINK')]);
  check('a ticket folder that links into a checkout is refused', r.code === 64 && r.out.includes('is a link') && clean(), `exit ${r.code}, clean ${clean()}: ${r.out.trim()}`);
  const linkedRepros = path.join(qaHome, 'p', 'tickets', 'T-REPROS');
  put(path.join(linkedRepros, 'groups.json'), '{"sha":"abc","groups":[]}\n');
  put(path.join(linkedRepros, 'report-x.md'), 'x\n');
  symlinkSync(path.join(co, 'notes'), path.join(linkedRepros, 'repros'));
  const beforeLinked = sums(linkedRepros);
  r = tidy([linkedRepros]);
  check('a ticket folder whose repros/ links out is refused, nothing moved', r.code === 1 && r.out.includes('refused: repros') && sums(linkedRepros) === beforeLinked && clean(), `exit ${r.code}: ${r.out.trim()}`);

  // A project or tickets folder that links to a synced folder outside the checkout is the user's own;
  // one that links into the checkout is not.
  const synced = path.join(tmp, 'synced');
  mkdirSync(path.join(synced, 'p2', 'tickets', 'T-1'), { recursive: true });
  mkdirSync(path.join(synced, 'p3-tickets', 'T-1'), { recursive: true });
  put(path.join(synced, 'p2', 'tickets', 'T-1', 'report-a.md'), 'a\n');
  put(path.join(synced, 'p3-tickets', 'T-1', 'report-a.md'), 'a\n');
  symlinkSync(path.join(synced, 'p2'), path.join(qaHome, 'p2'));
  mkdirSync(path.join(qaHome, 'p3'), { recursive: true });
  symlinkSync(path.join(synced, 'p3-tickets'), path.join(qaHome, 'p3', 'tickets'));
  r = tidy([path.join(qaHome, 'p2', 'tickets', 'T-1')]);
  check('a project folder that links to a synced folder is tidied', r.code === 0 && existsSync(path.join(synced, 'p2', 'tickets', 'T-1', 'reports', 'report-a.md')), `exit ${r.code}: ${r.out.trim()}`);
  r = tidy([path.join(qaHome, 'p3', 'tickets', 'T-1')]);
  check('and so is a linked tickets folder', r.code === 0 && existsSync(path.join(synced, 'p3-tickets', 'T-1', 'reports', 'report-a.md')), `exit ${r.code}: ${r.out.trim()}`);
  symlinkSync(co, path.join(qaHome, 'p4'));
  r = tidy([path.join(qaHome, 'p4', 'tickets', 'G-2')]);
  check('a project folder that links into the checkout is refused', r.code === 64 && r.out.includes("leads into this checkout's repository") && clean(), `exit ${r.code}, clean ${clean()}: ${r.out.trim()}`);
  r = tidy([path.join(qaHome, 'p4', 'tickets', 'G-2'), '--dry-run'], tmp);
  check('and so it is when tidy runs from outside that checkout', r.code === 64 && r.out.includes('leads into the git work tree') && !r.out.includes('would move') && clean(), `exit ${r.code}: ${r.out.trim()}`);
  const gitHome = path.join(tmp, 'tidy-git-qa');
  mkdirSync(path.join(gitHome, 'p', 'tickets', 'T-1'), { recursive: true });
  put(path.join(gitHome, 'p', 'tickets', 'T-1', 'report-a.md'), 'a\n');
  spawnSync('git', ['init', '-q'], { cwd: gitHome, env: base });
  const rg = spawnSync(process.execPath, [self, 'tidy', path.join(gitHome, 'p', 'tickets', 'T-1')], { cwd: tmp, env: { ...base, QA_HOME: gitHome }, encoding: 'utf8' });
  const projRepo = path.join(gitHome, 'q');
  mkdirSync(path.join(projRepo, 'tickets', 'T-1'), { recursive: true });
  put(path.join(projRepo, 'tickets', 'T-1', 'report-b.md'), 'b\n');
  spawnSync('git', ['init', '-q'], { cwd: projRepo, env: base });
  const notesRepo = path.join(gitHome, '.shared-notes');
  mkdirSync(path.join(notesRepo, 'tickets', 'T-1'), { recursive: true });
  put(path.join(notesRepo, 'tickets', 'T-1', 'report-c.md'), 'c\n');
  spawnSync('git', ['init', '-q'], { cwd: notesRepo, env: base });
  mkdirSync(path.join(gitHome, 's'), { recursive: true });
  symlinkSync(path.join(notesRepo, 'tickets'), path.join(gitHome, 's', 'tickets'));
  const rq = spawnSync(process.execPath, [self, 'tidy', path.join(projRepo, 'tickets', 'T-1'), path.join(gitHome, 's', 'tickets', 'T-1')], { cwd: tmp, env: { ...base, QA_HOME: gitHome }, encoding: 'utf8' });
  check('a project kept as its own repo, and tickets linked into a notes repo in the QA home, are tidied', rq.status === 0 && existsSync(path.join(projRepo, 'tickets', 'T-1', 'reports', 'report-b.md')) && existsSync(path.join(notesRepo, 'tickets', 'T-1', 'reports', 'report-c.md')), `exit ${rq.status}: ${rq.stdout}${rq.stderr}`);
  check('a QA home kept in git is still tidied', rg.status === 0 && existsSync(path.join(gitHome, 'p', 'tickets', 'T-1', 'reports', 'report-a.md')), `exit ${rg.status}: ${rg.stdout}${rg.stderr}`);

  // Two names the disk may read as one (letter case; the two forms of an accent): both prompts survive on any
  // disk, and the dry run foretells the moves.
  for (const [what, a, b] of [['letter case', 'abc', 'ABC'], ['the form of an accent', 'jos\u00e9', 'jose\u0301']]) {
    const t = path.join(qaHome, 'p', 'tickets', `T-TWIN-${a.length}`);
    put(path.join(t, `brief-${a}.md`), 'the first\n');
    put(path.join(t, 'briefs', `brief-${b}.md`), 'the second\n');
    const n = (out) => Number((/: (\d+) (?:to move|moved)/.exec(out) || [0, 0])[1]);
    const dry = tidy([t, '--dry-run']);
    const real = tidy([t]);
    const texts = readdirSync(t, { recursive: true }).filter((f) => f.endsWith('.md')).map((f) => readFileSync(path.join(t, f), 'utf8'));
    check(`two prompts whose names differ only by ${what} are both kept`, real.code === 0 && texts.includes('the first\n') && texts.includes('the second\n') && n(dry.out) === n(real.out), `exit ${real.code}: ${dry.out}${real.out}`);
  }
  // A move stopped between the link and the unlink leaves one file under both names: both stay, and are named.
  {
    const t = path.join(qaHome, 'p', 'tickets', 'T-HALF');
    put(path.join(t, 'brief-abc.md'), 'the prompt\n');
    mkdirSync(path.join(t, 'bugfix-prompts'));
    linkSync(path.join(t, 'brief-abc.md'), path.join(t, 'bugfix-prompts', 'bugfix-prompt-abc.md'));
    const x = tidy([t]);
    check('a move that was stopped halfway loses nothing and is named', x.code === 0 && readFileSync(path.join(t, 'brief-abc.md'), 'utf8') === 'the prompt\n' && readFileSync(path.join(t, 'bugfix-prompts', 'bugfix-prompt-abc.md'), 'utf8') === 'the prompt\n' && x.out.includes('left at the top: brief-abc.md'), `exit ${x.code}: ${x.out}`);
  }
  // A prompt another session writes while the replay command is installed again, between the plan and the moves.
  if (canInstall) {
    const t = path.join(qaHome, 'p', 'tickets', 'T-MEANWHILE');
    put(path.join(t, 'brief-abc-g1.md'), 'the old prompt\n');
    put(path.join(t, 'replay'), '#!/bin/sh\necho old\n');
    put(path.join(t, '.replay', 'replay.mjs'), '// old\n');
    const there = path.join(t, 'bugfix-prompts', 'bugfix-prompt-abc-g1.md');
    const hook = path.join(tmp, 'meanwhile.mjs');
    put(hook, `import fs from 'node:fs'; import path from 'node:path';\nif (/replay\\.mjs$/.test(process.argv[1] || '') && process.argv[2] === 'install') { fs.mkdirSync(path.dirname(${JSON.stringify(there)}), { recursive: true }); fs.writeFileSync(${JSON.stringify(there)}, 'the new prompt\\n'); }\n`);
    const x = spawnSync(process.execPath, [self, 'tidy', t], { cwd: co, env: { ...base, QA_HOME: qaHome, NODE_OPTIONS: `--import ${pathToFileURL(hook).href}` }, encoding: 'utf8' });
    check('a file written there between the plan and the move is never overwritten', x.status === 0 && readFileSync(there, 'utf8') === 'the new prompt\n' && existsSync(path.join(t, 'brief-abc-g1.md')) && x.stdout.includes('left where it was: brief-abc-g1.md'), `exit ${x.status}: ${x.stdout}${x.stderr}`);
  }

  // A move that fails (repros/ cannot be written): the moves that were made still get their paths
  // rewritten, and groups.json is renamed where it stayed, with no second copy.
  const partial = path.join(qaHome, 'p', 'tickets', 'T-PART');
  legacy(partial);
  mkdirSync(path.join(partial, 'repros'), { recursive: true });
  chmodSync(path.join(partial, 'repros'), 0o555);
  r = tidy([partial]);
  chmodSync(path.join(partial, 'repros'), 0o755);
  const partReport = readFileSync(path.join(partial, 'reports', 'report-abc.md'), 'utf8');
  const topGroups = existsSync(path.join(partial, 'groups.json')) ? JSON.parse(readFileSync(path.join(partial, 'groups.json'), 'utf8')) : {};
  check('a failed move: the others are rewritten, groups.json renamed where it stayed', r.code === 1 && partReport.includes(`${partial}/bugfix-prompts/bugfix-prompt-abc-g1.md`) && topGroups.index === 'bugfix-prompts-abc.md' && !existsSync(path.join(partial, 'repros', 'groups.json')), `exit ${r.code}; report ${partReport.trim()}; groups ${JSON.stringify(topGroups)}\n${r.out.trim()}`);
  if (canInstall) {
    const prompt = readFileSync(path.join(partial, 'bugfix-prompts', 'bugfix-prompt-abc-g1.md'), 'utf8');
    check('an install that fails retires nothing: the old command stays, and so do the links to it', ['replay', '.replay/replay.mjs'].every((f) => existsSync(path.join(partial, f))) && prompt.includes(`"${partial}/replay" 1`) && r.out.includes('left at the top: replay, .replay, groups.json (the old one stays'), `${prompt.trim()}\n${r.out.trim()}`);
  }
  // A file in repros/.replay/ that links out of the ticket folder: the folder is refused, nothing moved.
  const linkedKit = path.join(qaHome, 'p', 'tickets', 'T-KITLINK');
  legacy(linkedKit);
  put(path.join(tmp, 'kit-elsewhere.mjs'), '// not the plugin\'s\n');
  mkdirSync(path.join(linkedKit, 'repros', '.replay'), { recursive: true });
  symlinkSync(path.join(tmp, 'kit-elsewhere.mjs'), path.join(linkedKit, 'repros', '.replay', 'replay.mjs'));
  const beforeKitLink = sums(linkedKit);
  r = tidy([linkedKit]);
  check('a linked file in repros/.replay/ beside the old layout is refused, nothing moved', r.code === 1 && r.out.includes('refused: repros/.replay/replay.mjs') && sums(linkedKit) === beforeKitLink, `exit ${r.code}: ${r.out.trim()}`);
  // The old layout beside an unrecorded repros/ kit that holds a file of the user's: the kit's move and
  // tidy's never meet (superseded/<stamp>/repros/.replay and superseded/<stamp>/.replay), tidy passes the
  // copy step's KEPT: line on, and exits 0.
  if (canInstall) {
    const both = path.join(qaHome, 'p', 'tickets', 'T-BOTH');
    legacy(both);
    kitIn(both, KIT_FILES, '{"installed":"2026-12-01T00:00:00Z","version":"1.0.2"}\n');
    put(path.join(both, 'repros', '.replay', 'my-notes.txt'), 'mine\n');
    r = tidy([both]);
    const sup = existsSync(path.join(both, 'superseded')) ? readdirSync(path.join(both, 'superseded')) : [];
    const notes = sup.map((d) => path.join(both, 'superseded', d, 'repros', '.replay', 'my-notes.txt')).find((f) => existsSync(f));
    const oldTop = sup.some((d) => existsSync(path.join(both, 'superseded', d, '.replay', 'replay.mjs')));
    check('the old layout beside a kit holding a file of the user\'s: both retired apart, KEPT: passed on, exit 0', r.code === 0 && r.out.includes('KEPT: my-notes.txt') && notes && readFileSync(notes, 'utf8') === 'mine\n' && oldTop && !existsSync(path.join(both, '.replay')), `exit ${r.code}: ${r.out.trim()}`);
  }
  // A copy of this loader with no replay command beside it (bug-report's, say) leaves the old layout at the
  // top; beside an incomplete one in repros/, it says so and fails (exit 1), and moves nothing of it.
  const loaderOnly = path.join(tmp, 'loader-only');
  mkdirSync(loaderOnly, { recursive: true });
  for (const f of ['qa-config.mjs', 'local-guard.cjs']) writeFileSync(path.join(loaderOnly, f), readFileSync(path.join(HERE, f)));
  const tidyFrom = (t) => { const x = spawnSync(process.execPath, [path.join(loaderOnly, 'qa-config.mjs'), 'tidy', t], { cwd: tmp, env: { ...base, QA_HOME: qaHome }, encoding: 'utf8' }); return { code: x.status, out: `${x.stdout}${x.stderr}` }; };
  const plainOld = path.join(qaHome, 'p', 'tickets', 'T-LOADER');
  legacy(plainOld);
  r = tidyFrom(plainOld);
  check('a loader that cannot install leaves the old command for one that can (exit 0)', r.code === 0 && existsSync(path.join(plainOld, 'replay')) && r.out.includes('moves with the next skill that installs it'), `exit ${r.code}: ${r.out.trim()}`);
  const halfOld = path.join(qaHome, 'p', 'tickets', 'T-LOADER-HALF');
  legacy(halfOld);
  mkdirSync(path.join(halfOld, 'repros', '.replay'), { recursive: true });
  r = tidyFrom(halfOld);
  check('...and beside an incomplete one in repros/, says so and fails, moving nothing of it', r.code === 1 && existsSync(path.join(halfOld, 'replay')) && existsSync(path.join(halfOld, 'groups.json')) && r.out.includes('repros/ holds an incomplete replay command') && readFileSync(path.join(halfOld, 'bugfix-prompts', 'bugfix-prompt-abc-g1.md'), 'utf8').includes(`"${halfOld}/replay" 1`), `exit ${r.code}: ${r.out.trim()}`);
  // A kit file nobody can read is an incomplete kit, never a crash: the ticket folders after it are tidied too.
  if (!(process.getuid && process.getuid() === 0)) {
    const unread = path.join(qaHome, 'p', 'tickets', 'T-UNREAD');
    const after = path.join(qaHome, 'p', 'tickets', 'T-AFTER');
    occupied(unread);
    chmodSync(path.join(unread, 'repros', '.replay', 'qa-config.mjs'), 0);
    put(path.join(after, 'report-a.md'), 'a\n');
    r = tidy([unread, after]);
    check('a kit file that cannot be read: its folder is mended or left, and the next one is tidied', r.code === (canInstall ? 0 : 1) && r.out.includes('qa-config.mjs cannot be read') && existsSync(path.join(after, 'reports', 'report-a.md')), `exit ${r.code}: ${r.out.trim()}`);
  }

  // The old layout, a dry run, then the real run on the same folder: the dry run writes nothing and prints
  // the real run's lines, its verbs as "would <verb>".
  const asDone = (out, t) => out.split(t).join('<T>').replace(/superseded\/\d{8}-\d{6}(-\d+)?/g, 'superseded/<stamp>')
    .replace(/^would (move|rename|install|rewrite) /gm, (m, v) => `${{ move: 'moved', rename: 'renamed', install: 'installed', rewrite: 'rewrote' }[v]} `)
    .replace(/: (\d+) to move$/gm, ': $1 moved');
  // Beside the old layout, a repros/ whose replay command is incomplete: tidy installs a complete one before
  // it retires the old one, and the links then name a command that runs.
  const incomplete = [
    ['an empty repros/.replay/', 'T-EMPTY', (t) => mkdirSync(path.join(t, 'repros', '.replay'), { recursive: true })],
    ['a repros/ with the command alone', 'T-CMD', (t) => put(path.join(t, 'repros', 'replay'), shim)],
    ['a repros/ kit with no local-guard.cjs', 'T-NOGUARD', (t) => kitIn(t, KIT_FILES.filter((f) => f !== 'local-guard.cjs'))],
    ['a repros/ kit whose command is not executable', 'T-NOEXEC', (t) => { kitIn(t, KIT_FILES, `${recorded('1.0.0-pinned')}\n`); chmodSync(path.join(t, 'repros', 'replay'), 0o644); }],
    ['a repros/ kit that records no sha256 of its runner', 'T-UNREC-1', (t) => { const j = JSON.parse(recorded('1.0.0-pinned')); delete j.files['clip-runner.mjs']; kitIn(t, KIT_FILES, `${JSON.stringify(j)}\n`); }],
    ['a repros/ kit that records no sha256', 'T-UNREC', (t) => kitIn(t, KIT_FILES, '{"installed":"2026-12-01T00:00:00Z","version":"1.0.2"}\n')],
  ];
  const cases = [['the old layout', 'T-OLD', legacy], ['a repros/ that holds a replay command', 'T-KIT', occupied]];
  if (canInstall) for (const [name, dir, fill] of incomplete) cases.push([`the old layout beside ${name}`, dir, (t) => { legacy(t); fill(t); }]);
  else console.log('skip the incomplete repros/ cases: this copy has no replay command beside it to install');
  for (const [name, dir, fill] of cases) {
    const t = path.join(qaHome, 'p', 'tickets', dir);
    if (name === 'a repros/ that holds a replay command' && !canInstall) continue;
    fill(t);
    const before = sums(t);
    const dry = tidy([t, '--dry-run']);
    check(`${name}: the dry run writes nothing`, dry.code === 0 && sums(t) === before, `exit ${dry.code}: ${dry.out.trim()}`);
    const real = tidy([t]);
    check(`${name}: the dry run prints the real run's lines`, real.code === 0 && asDone(dry.out, t) === asDone(real.out, t), `\n--- dry\n${dry.out.trim()}\n--- real\n${real.out.trim()}`);
    if (name === 'the old layout') {
      const report = readFileSync(path.join(t, 'reports', 'report-abc.md'), 'utf8');
      const groups = JSON.parse(readFileSync(path.join(t, 'repros', 'groups.json'), 'utf8'));
      const there = ['bugfix-prompts/bugfix-prompt-abc-g1.md', 'bugfix-prompts/bugfix-prompt-old-g1.md', 'briefs/notes.txt', 'repros/replay', 'repros/.replay/replay.mjs'].every((f) => existsSync(path.join(t, f)));
      check('the old layout moves as before, the rest of briefs/ stays', there && !existsSync(path.join(t, 'report-abc.md')) && report.includes(`${t}/bugfix-prompts/bugfix-prompt-abc-g1.md`) && groups.index === 'bugfix-prompts-abc.md' && real.out.includes('left: briefs/notes.txt') && real.out.includes('renamed the index'), real.out.trim());
      check('the dry run named the index rename and the rewrite', dry.out.includes('would rename the index in repros/groups.json: briefs-abc.md -> bugfix-prompts-abc.md') && /would rewrite this machine's paths in 2 files/.test(dry.out), dry.out.trim());
    } else if (name === 'a repros/ that holds a replay command') {
      const kit = (x) => x.split('\n').filter((l) => l.startsWith('repros/')).join('\n');
      check('a repros/ replay command is kept as it was, and named', kit(sums(t)) === kit(before) && real.out.includes('left: repros/ already holds a replay command (installed 2026-12-01, 1.0.0-pinned), kept') && !real.out.includes('installed the replay command'), real.out.trim());
    } else {
      const prompt = readFileSync(path.join(t, 'bugfix-prompts', 'bugfix-prompt-abc-g1.md'), 'utf8');
      const state = kitState(path.join(t, 'repros'));
      const said = dir.startsWith('T-UNREC') ? '(repros/ held one that records no sha256 of its files' : '(repros/ held an incomplete one: ';
      check(`${name}: a complete command is installed first, then the old one retired and the links rewritten`, state.state === 'complete' && prompt.includes(`"${t}/repros/replay" 1`) && !existsSync(path.join(t, 'replay')) && real.out.includes(said) && !real.out.includes('already holds a replay command'), `${state.state} ${state.why.join('; ')}; ${prompt.trim()}\n${real.out.trim()}`);
    }
  }
  return good;
}


// The approval, QA_CONFIG and QA_HOME cases: each one runs this file's where, approve, tidy, health or
// browsers in a throwaway QA home and checkout (with a worktree and two levels of submodule nested in it). Every config appends its project to a
// marker file when it loads, so a case also sees which config code ran. The caller's GIT_* variables (a
// git hook sets GIT_DIR) are left out, so nothing lands in the caller's repository.
async function cmdSelftest() {
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && k !== 'QA_CONFIG'));
  const tmp = real(mkdtempSync(path.join(os.tmpdir(), 'qa-config-selftest-')));
  const qaHome = path.join(tmp, 'qa');
  const checkout = path.join(tmp, 'checkout');
  const ran = path.join(tmp, 'ran');
  const self = fileURLToPath(import.meta.url);
  const put = (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };
  const config = (project) => `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(ran)}, ${JSON.stringify(`${project}\n`)});
export default { project: ${JSON.stringify(project)}, match: { path: ${JSON.stringify(checkout)} }, app: { baseURL: 'http://localhost:3000', start: 'none' }, login: null };
`;
  // No hooks and no signing from the user's git config: the commit only gives the worktree a head.
  const g = (cwd, ...a) => spawnSync('git', ['-c', `core.hooksPath=${path.join(tmp, 'no-hooks')}`, '-c', 'commit.gpgsign=false', '-c', 'user.name=selftest', '-c', 'user.email=selftest@example.test', ...a], { cwd, env: base, encoding: 'utf8' });
  const sub = path.join(checkout, 'sub');
  mkdirSync(qaHome, { recursive: true });
  mkdirSync(sub, { recursive: true });
  g(checkout, 'init', '-q');
  g(checkout, 'commit', '-q', '--allow-empty', '-m', 'selftest');
  const worktree = path.join(checkout, '.claude', 'worktrees', 'wt');
  g(checkout, 'worktree', 'add', '-q', '--detach', worktree);
  g(sub, 'init', '-q');
  g(sub, 'commit', '-q', '--allow-empty', '-m', 'selftest');
  const subsub = path.join(sub, 'subsub');
  mkdirSync(subsub, { recursive: true });
  g(subsub, 'init', '-q');
  g(subsub, 'commit', '-q', '--allow-empty', '-m', 'selftest');
  g(sub, '-c', 'advice.addEmbeddedRepo=false', 'add', 'subsub');
  g(checkout, '-c', 'advice.addEmbeddedRepo=false', 'add', 'sub');
  const repoFile = path.join(checkout, '.claude', 'qa', 'qa.config.mjs');
  const otherFile = path.join(checkout, 'tools', 'qa.mjs');
  const outside = path.join(tmp, 'outside', 'qa.config.mjs');
  const link = path.join(tmp, 'link.mjs');
  put(repoFile, config('repo'));
  put(otherFile, config('other'));
  put(outside, config('outside'));
  symlinkSync(otherFile, link);
  if (!existsSync(worktree) || !existsSync(path.join(sub, '.git'))) { console.log(`FAIL setup: git could not add a worktree or a submodule in ${checkout}`); console.log('SELFTEST: FAILED'); return 1; }

  let good = true;
  const run = (name, args, { cwd = checkout, qaConfig = null, extra = {}, code = 0, has = [], source = null, runs = '' } = {}) => {
    rmSync(ran, { force: true });
    const env = { ...base, QA_HOME: qaHome, ...extra };
    if (qaConfig) env.QA_CONFIG = qaConfig;
    const r = spawnSync(process.execPath, [self, ...args], { cwd, env, encoding: 'utf8' });
    const out = `${r.stdout}${r.stderr}`;
    const loaded = existsSync(ran) ? readFileSync(ran, 'utf8').trim().split('\n').join(', ') : '';
    const problems = [];
    if (r.status !== code) problems.push(`exit ${r.status} (wanted ${code})`);
    for (const s of has) if (!out.includes(s)) problems.push(`missing ${JSON.stringify(s)}`);
    if (source && !out.includes(`"source": "${source}"`)) problems.push(`source is not ${source}`);
    if (loaded !== runs) problems.push(`config code that ran: ${loaded || 'none'} (wanted ${runs || 'none'})`);
    if (!problems.length) { console.log(`ok ${name}`); return out; }
    good = false;
    console.log(`FAIL ${name}: ${problems.join('; ')}\n${out.trim().split('\n').map((l) => `    ${l}`).join('\n')}`);
    return out;
  };

  {
    // smoke's reading of the ready page's own answer (readyStatus); the browser cases are in tools/smoke-status.mjs.
    const rs = (name, got, code, has = '') => {
      const ok = code === null ? got === null : !!got && got.code === code && got.line.includes(has);
      if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${JSON.stringify(got)}`); }
    };
    rs('smoke: no answer (a same-document navigation) skips the status check', readyStatus(null, '/', '/'), null);
    rs('smoke: a 200 ready page passes', readyStatus(200, '/', '/'), null);
    rs('smoke: a 304 ready page passes', readyStatus(304, '/', '/'), null);
    rs('smoke: a 401 ready page gives 2', readyStatus(401, '/home', '/home'), 2, '/home answered 401: the sign-in did not hold');
    rs('smoke: a 403 ready page gives 2', readyStatus(403, '/home', '/home'), 2, 'answered 403');
    rs('smoke: a 404 ready page gives 3', readyStatus(404, '/home', '/home'), 3, 'check ready.path');
    rs('smoke: a 500 ready page gives 2, as the app failing', readyStatus(500, '/home', '/home'), 2, 'the app failed on the ready page');
    rs('smoke: a redirect to an error page is named', readyStatus(401, '/home', '/signin'), 2, '/home answered 401 (after a redirect to /signin)');
    rs('smoke: a status in ready.allowStatus passes', readyStatus(404, '/', '/', [404]), null);
    rs('smoke: a status not in ready.allowStatus still fails', readyStatus(500, '/', '/', [404]), 2, 'answered 500');
    const ready = (r) => { const errs = []; checkReady({ path: '/', waitFor: null, goneText: null, timeoutMs: 1000, allowStatus: [], ...r }, 'app.ready', (m) => errs.push(m)); return errs.join('; '); };
    const said = (name, got, want) => { if (got === want) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${JSON.stringify(got)}`); } };
    said('check: ready.allowStatus [404] is valid', ready({ allowStatus: [404] }), '');
    said('check: ready.allowStatus refuses a status below 400', ready({ allowStatus: [200] }), 'app.ready.allowStatus: a list of the 4xx statuses other than 401 and 403 that the working ready page answers (a 404 fallback), or []; a clip whose claim is an error page lists that status in the allowStatus of its clip script');
    said('check: ready.allowStatus refuses a word', ready({ allowStatus: ['404'] }), 'app.ready.allowStatus: a list of the 4xx statuses other than 401 and 403 that the working ready page answers (a 404 fallback), or []; a clip whose claim is an error page lists that status in the allowStatus of its clip script');
    said('check: ready.allowStatus refuses 401 and 403, a sign-in that did not hold', [ready({ allowStatus: [401] }), ready({ allowStatus: [403] })].every((m) => m.startsWith('app.ready.allowStatus:')), true);
    said('check: ready.allowStatus refuses a 5xx, the app failing', ready({ allowStatus: [500] }).startsWith('app.ready.allowStatus:'), true);
    said('check: ready.allowStatus takes 410', ready({ allowStatus: [410] }), '');
    // The clip runner reads ready.allowStatus too, so the loader never calls the key unknown (ignored).
    said('check: ready.allowStatus is a known key of app.ready', KNOWN['app.ready'].includes('allowStatus'), true);
    said('check: ready.allowStatus refuses a lone number', ready({ allowStatus: 404 }), 'app.ready.allowStatus: a list of the 4xx statuses other than 401 and 403 that the working ready page answers (a 404 fallback), or []; a clip whose claim is an error page lists that status in the allowStatus of its clip script');
    // Where a page that was sent to the ready path is, by the loader and by the text lite-test's ready script carries.
    const carried = new Function('URL', `${READY_RULE}\nreturn landing;`)(undefined);
    for (const [at, ready, want, signsIn = true, base = 'http://Localhost:80'] of [
      ['/home', '/home', 'on'], ['/home/?tab=1', '/home', 'on'], ['/home', '/', 'away'], ['/login', '/home', 'signin'], ['/login', '/home', 'away', false], ['/login', '/login', 'on'],
      ['/#/login', '/#/home', 'signin'], ['/#/home', '/#/old', 'away'], ['/#/home/?tab=1', '/#/home', 'on'], ['/#!/login', '/#!/home', 'signin'], ['/#/settings/auth', '/#/settings/auth', 'on'],
      ['/#/home', '/', 'on'], ['/#/home', '/#/', 'on'], ['/#/login', '/', 'signin'], ['/#/login', '/#/', 'signin'], ['/#/login', '/', 'on', false],
      ['/home#part', '/home', 'on'], ['/home', '/home#part', 'on'], ['/home#login', '/home', 'on'],
      ['/app/#/home', '/', 'on', true, 'http://[::1]:3000/app'], ['/app/login', '/home', 'signin', true, 'http://[::1]:3000/app'], ['/application', '/', 'away', true, 'http://[::1]:3000/app'],
    ]) {
      const href = new URL(at, base).href;
      said(`ready: at ${at}, sent to ${ready}${base.endsWith('/app') ? ' under /app' : ''}${signsIn ? '' : ', no sign-in'}: ${want}`, [landedOn(href, base + ready, base, signsIn), carried(href, hrefOf(base + ready), hrefOf(base), signsIn)].join(), [want, want].join());
    }
  }
  {
    // A user the config does not list (dropped since a replay kit was saved) is refused before any sign-in, by smoke and login;
    // a listed user, users.default, and any id when the list names no one still sign in.
    const users = { default: 'alpha', list: [{ id: 'alpha' }, { id: 'robin' }] };
    const ro = (name, got, want) => { if (got === want) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${JSON.stringify(got)}`); } };
    ro('roster: a listed user may sign in', offRoster(users, 'robin'), null);
    ro('roster: users.default may sign in when the list does not hold it', offRoster({ ...users, default: 'dana' }, 'dana'), null);
    ro('roster: no user named goes to the login', offRoster(users, null), null);
    ro('roster: a user the list no longer holds is refused', offRoster(users, 'bob'), "bob is not a test user of this project's config (users.list: alpha, robin)");
    ro('roster: a list that names no one refuses no one', offRoster({ default: 'alpha', list: [] }, 'bob'), null);
    ro('roster: an id is compared as written', offRoster(users, 'Robin'), "Robin is not a test user of this project's config (users.list: alpha, robin)");
    const rosterFile = path.join(tmp, 'roster', 'roster.mjs');
    const signedIn = path.join(tmp, 'roster-signed-in');
    const state = path.join(tmp, 'roster-state.json');
    put(rosterFile, `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(ran)}, 'roster\\n');
export default { project: 'roster', match: { path: ${JSON.stringify(checkout)} }, app: { baseURL: 'http://localhost:3000', start: 'none' }, users: ${JSON.stringify(users)},
  async login({ user }) { appendFileSync(${JSON.stringify(signedIn)}, user); return user; } };
`);
    run('login: a user the config no longer lists is refused before any sign-in', ['login', 'bob', '--state', state], { qaConfig: rosterFile, code: 2, has: ["login failed: bob is not a test user of this project's config (users.list: alpha, robin); nothing was signed in"], runs: 'roster' });
    run('smoke: the same, before any browser starts', ['smoke', 'bob'], { qaConfig: rosterFile, code: 2, has: ["smoke failed: bob is not a test user of this project's config"], runs: 'roster' });
    ro('roster: the login never ran and no state was saved', existsSync(signedIn) || existsSync(state), false);
  }
  run('an unapproved repo config does not load', ['where'], { code: 3, has: [`unapproved repo config: ${repoFile}`] });
  run('QA_CONFIG naming it does not load it either', ['where'], { qaConfig: repoFile, code: 3, has: [`unapproved repo config: ${repoFile}`, 'QA_CONFIG names this file'] });
  run('QA_CONFIG naming another file in the checkout, relative', ['where'], { qaConfig: 'tools/qa.mjs', code: 3, has: [`unapproved repo config: ${otherFile}`] });
  run('QA_CONFIG naming a link outside the checkout to a file in it', ['where'], { qaConfig: link, code: 3, has: [`unapproved repo config: ${link}`] });
  run('QA_CONFIG naming the main checkout\'s file from a nested worktree', ['where'], { cwd: worktree, qaConfig: '../../../tools/qa.mjs', code: 3, has: [`unapproved repo config: ${otherFile}`] });
  run('QA_CONFIG naming the superproject\'s file from a submodule', ['where'], { cwd: sub, qaConfig: '../tools/qa.mjs', code: 3, has: [`unapproved repo config: ${otherFile}`] });
  run('GIT_DIR set elsewhere does not hide the repository', ['where'], { qaConfig: otherFile, extra: { GIT_DIR: path.join(tmp, 'nowhere') }, code: 3, has: ['unapproved repo config:'] });
  const upper = path.join(tmp, 'CHECKOUT', 'tools', 'qa.mjs');
  if (existsSync(upper)) run('QA_CONFIG in another letter case, on a disk that ignores case', ['where'], { qaConfig: upper, code: 3, has: [`unapproved repo config: ${upper}`] });
  else console.log('ok QA_CONFIG in another letter case: not needed, this disk tells case apart');
  run('QA_CONFIG naming a folder', ['where'], { qaConfig: path.join(checkout, 'tools'), code: 1, has: ['which is not a file'] });
  run('approve of a folder', ['approve'], { qaConfig: path.join(checkout, 'tools'), code: 3, has: ['which is not a file'] });
  run('browsers does not load an unapproved QA_CONFIG file', ['browsers'], { qaConfig: otherFile });
  run('approve approves the QA_CONFIG file without loading it', ['approve'], { qaConfig: otherFile, has: [`approved: ${otherFile}`] });
  run('the approved QA_CONFIG file loads as a repo config', ['where'], { qaConfig: otherFile, source: 'repo', runs: 'other' });
  run('through the link too', ['where'], { qaConfig: link, source: 'repo', runs: 'other' });
  run('and from the nested worktree', ['where'], { cwd: worktree, qaConfig: '../../../tools/qa.mjs', source: 'repo', runs: 'other' });
  writeFileSync(otherFile, `${readFileSync(otherFile, 'utf8')}// changed\n`);
  run('a change to the QA_CONFIG file needs a new approval', ['where'], { qaConfig: otherFile, code: 3, has: ['unapproved repo config:'] });
  run('a QA_CONFIG file outside the repository loads as env', ['where'], { qaConfig: outside, source: 'env', runs: 'outside' });
  run('approve has nothing to approve for it', ['approve'], { qaConfig: outside, code: 3, has: ['loads without an approval'] });
  run('a QA_CONFIG file that does not exist', ['where'], { qaConfig: path.join(tmp, 'missing.mjs'), code: 1, has: ['which does not exist'] });
  run('approve with no QA_CONFIG approves .claude/qa/qa.config.mjs', ['approve'], { has: [`approved: ${repoFile}`] });
  run('which then loads as a repo config', ['where'], { source: 'repo', runs: 'repo' });
  put(path.join(qaHome, 'home', 'qa.config.mjs'), config('home'));
  run('a matching home config wins over the repo config', ['where'], { source: 'home', runs: 'home' });
  run('an unapproved QA_CONFIG file in the checkout still wins over it, unloaded', ['where'], { qaConfig: otherFile, code: 3, has: ['No personal config is read while QA_CONFIG is set'] });

  // A QA_HOME in the repository, holding a config that matches this checkout and an approval of the
  // QA_CONFIG file as it is now: neither may count.
  const inHome = path.join(checkout, '.qa');
  const later = path.join(checkout, 'later', 'qa');
  put(path.join(inHome, 'team', 'qa.config.mjs'), config('team'));
  put(path.join(inHome, '.approved-repo-configs'), `${sha256(otherFile)}\t${real(otherFile)}\n`);
  const refused = ['QA_HOME is', "inside this checkout's repository"];
  run('a QA_HOME inside the checkout is refused, its configs unread', ['where'], { extra: { QA_HOME: inHome }, code: 1, has: refused });
  run('a relative one too', ['where'], { extra: { QA_HOME: '.qa' }, code: 1, has: refused });
  run('its approvals unread too', ['where'], { qaConfig: otherFile, extra: { QA_HOME: inHome }, code: 1, has: refused });
  run('a QA_HOME in the main checkout, from a nested worktree', ['where'], { cwd: worktree, extra: { QA_HOME: '../../../.qa' }, code: 1, has: refused });
  run('a QA_HOME in the checkout that does not exist yet', ['where'], { extra: { QA_HOME: later }, code: 1, has: refused });
  run('health refuses it as no usable config', ['health'], { extra: { QA_HOME: inHome }, code: 5, has: refused });
  run('approve refuses it', ['approve'], { extra: { QA_HOME: later }, code: 1, has: refused });
  if (existsSync(later)) { good = false; console.log(`FAIL approve wrote ${later}`); } else console.log('ok and writes nothing there');
  run('tidy refuses it', ['tidy', path.join(inHome, 'team', 'tickets', 'T-1')], { extra: { QA_HOME: inHome }, code: 1, has: refused });
  if (!tidySelftest(tmp, base, self)) good = false;
  run('browsers falls back to the defaults without reading it', ['browsers'], { extra: { QA_HOME: inHome } });
  const homeLink = path.join(tmp, 'home-link');
  symlinkSync(inHome, homeLink);
  run('a QA_HOME outside the repository that links into it', ['where'], { extra: { QA_HOME: homeLink }, code: 1, has: refused });
  run('a QA_HOME not made yet, in the main checkout, from a nested worktree', ['where'], { cwd: worktree, extra: { QA_HOME: '../../../newdir/qa' }, code: 1, has: refused });
  run('a QA_HOME in the top checkout, from a submodule of a submodule', ['where'], { cwd: subsub, extra: { QA_HOME: '../../.qa' }, code: 1, has: refused });
  // QA_HOME at the checkout's parent: the checkout is one of its folders, so the repo's own root config
  // would read as a personal one. It is skipped; the matching config beside the checkout still loads.
  put(path.join(checkout, 'qa.config.mjs'), config('root'));
  const skippedRoot = [`skipped a home folder inside this checkout's repository: ${checkout}`];
  run('a QA_HOME holding the checkout skips the repo\'s root config', ['where'], { extra: { QA_HOME: tmp }, source: 'home', runs: 'outside', has: skippedRoot });
  run('QA_HOME=.. too', ['where'], { extra: { QA_HOME: '..' }, source: 'home', runs: 'outside', has: skippedRoot });

  // start: a home config whose two health checks are files, so a start can be seen to bring them up.
  const startCo = path.join(tmp, 'start-checkout');
  mkdirSync(startCo, { recursive: true });
  g(startCo, 'init', '-q');
  g(startCo, 'commit', '-q', '--allow-empty', '-m', 'selftest');
  const upA = path.join(tmp, 'start-up-a');
  const upB = path.join(tmp, 'start-up-b');
  const startPort = path.join(tmp, 'start-port'); // race: a second copy of the app finds the port taken
  const startRuns = path.join(tmp, 'start-runs');
  const startServer = path.join(tmp, 'start-server');
  // A server on a port that marks the app up once it listens, and writes its pid (the watched modes below).
  const serve = `${sh(process.execPath)} -e ${sh(`require("net").createServer((s) => s.destroy()).listen(Number(process.env.QA_SELFTEST_PORT), "localhost", () => { const fs = require("fs"); fs.writeFileSync(${JSON.stringify(startServer)}, String(process.pid)); for (const f of ${JSON.stringify([upA, upB])}) fs.writeFileSync(f, ""); })`)}`;
  const modes = {
    off: false,
    on: { command: `sleep 1; touch ${sh(upA)} ${sh(upB)}; exec sleep 60`, timeoutMs: 20000 },
    dies: { command: 'echo broke; exit 7', timeoutMs: 20000 },
    slow: { command: 'exec sleep 60', timeoutMs: 2000 },
    diesslow: { command: `echo run >> ${sh(startRuns)}; sleep 2; echo broke; exit 7`, timeoutMs: 20000 },
    slowup: { command: `echo run >> ${sh(startRuns)}; sleep 8; touch ${sh(upA)} ${sh(upB)}; exec sleep 60`, timeoutMs: 2000 },
    hang: { command: `echo run >> ${sh(startRuns)}; exec sleep 60`, timeoutMs: 2000 },
    bgslow: { command: `echo run >> ${sh(startRuns)}; (sleep 8; touch ${sh(upA)} ${sh(upB)}; exec sleep 60) >/dev/null 2>&1 & exit 0`, timeoutMs: 2000 },
    race: { command: `echo run >> ${sh(startRuns)}; if mkdir ${sh(startPort)} 2>/dev/null; then sleep 2; touch ${sh(upA)} ${sh(upB)}; exec sleep 60; else echo 'EADDRINUSE'; exit 1; fi`, timeoutMs: 20000 },
    some: { command: `sleep 1; touch ${sh(upB)}; exec sleep 60`, timeoutMs: 20000, starts: ['b'] },
    // Exits with an error and leaves a part of the app in its group; hands the app to a process of its own session.
    leaves: { command: `echo run >> ${sh(startRuns)}; sleep 60 >/dev/null 2>&1 & sleep 1; echo boom; exit 7`, timeoutMs: 20000 },
    leavesup: { command: `(sleep 2; touch ${sh(upA)} ${sh(upB)}; exec sleep 60) >/dev/null 2>&1 & exit 7`, timeoutMs: 20000 },
    hands: { command: `${sh(process.execPath)} -e ${sh(`const c = require("child_process").spawn("sleep", ["8"], { detached: true, stdio: "ignore" }); c.unref(); for (const f of ${JSON.stringify([upA, upB])}) require("fs").writeFileSync(f, "")`)}`, timeoutMs: 20000 },
    // A server on a port, and beside it a process that outlives it, as a watcher does.
    watched: { command: `echo run >> ${sh(startRuns)}; ${serve} & exec sleep 60`, timeoutMs: 9000 },
    // The same server with a worker beside it (a second child of the shell), as concurrently "web" "worker" runs them.
    besides: { command: `echo run >> ${sh(startRuns)}; ${serve} & sleep 61 & exec sleep 60`, timeoutMs: 5000 },
    // The watched app with b as a piece the command needs and does not start (a database). Both wait one look (5 s).
    watchedneeds: { command: `echo run >> ${sh(startRuns)}; ${serve} & exec sleep 60`, timeoutMs: 5000, starts: ['a'], needs: ['b'] },
    again: { command: `echo run >> ${sh(startRuns)}; touch ${sh(upA)} ${sh(upB)}; exec sleep 60`, timeoutMs: 4000 },
    badstarts: { starts: ['b', 'nope'] },
    built: { command: `sleep 1; touch ${sh(upA)} ${sh(upB)}; exec sleep 60`, timeoutMs: 20000, starts: ['b'], needs: [] },
    badneeds: { starts: ['b'], needs: ['b'] },
    bad: 'npm start',
  };
  const checks = [{ name: 'a', command: `test -f ${sh(upA)}` }, { name: 'b', command: `test -f ${sh(upB)}` }];
  // app.repairs for a partly up app, picked by another variable. In fixes, the first entry names another
  // check than the failing one, so the second, which names b, is the one start applies.
  const fixB = { symptom: 'b is down', checks: ['b'], command: `touch ${sh(upB)}`, waitFor: `test -f ${sh(upB)}`, boundSeconds: 5 };
  const repairSets = {
    none: [],
    fixes: [{ ...fixB, checks: ['a'] }, fixB],
    other: [{ ...fixB, checks: ['a'] }, { ...fixB, checks: ['a', 'b'] }],
    nowait: [{ ...fixB, command: 'true', waitFor: 'false', boundSeconds: 1 }],
    nohelp: [{ ...fixB, command: 'true', waitFor: 'true' }],
    slowfix: [{ ...fixB, command: `echo run >> ${sh(startRuns)}; sleep 2; touch ${sh(upB)}`, boundSeconds: 10 }],
    // The part that brings b back leaves the command's process group, so the group ends with the command and
    // only hold keeps the lock through the wait.
    slowwait: [{ ...fixB, command: `echo run >> ${sh(startRuns)}; ${sh(process.execPath)} -e ${sh(`require("child_process").spawn("sh", ["-c", ${JSON.stringify(`sleep 4; touch ${sh(upB)}`)}], { detached: true, stdio: "ignore" }).unref()`)}`, boundSeconds: 20 }],
    slowfail: [{ ...fixB, command: `echo run >> ${sh(startRuns)}; sleep 2; exit 1`, boundSeconds: 20 }],
    badchecks: [{ ...fixB, checks: ['b', 'nope'] }],
  };
  // The team's bug ticket format (tracker.bugTicket) rides in the same config, picked by another variable.
  const ticketFormats = {
    none: null,
    good: { learned: '2026-11-12', fields: { Type: 'Bug', Labels: 'qa' }, priority: { Blocker: 'Highest', Serious: 'High', Minor: 'Low' }, title: '[Bug] {title}', headings: { steps: 'How to reproduce' } },
    bad: { learned: 'last week', priority: { Blocker: 'Highest' }, title: 'Bug', headings: { steps: 'Steps', what: 'steps' } },
  };
  const startConfig = `const modes = ${JSON.stringify(modes)};
const ticketFormats = ${JSON.stringify(ticketFormats)};
const repairSets = ${JSON.stringify(repairSets)};
export default { project: 'start', match: { path: ${JSON.stringify(startCo)} }, app: { baseURL: 'http://localhost:' + (process.env.QA_SELFTEST_PORT || 3000), start: 'none', restart: modes[process.env.QA_SELFTEST_START || 'off'], healthChecks: ${JSON.stringify(checks)}, repairs: repairSets[process.env.QA_SELFTEST_REPAIRS || 'none'] }, tracker: { kind: 'jira', bugTicket: ticketFormats[process.env.QA_SELFTEST_TICKET || 'none'] }, options: process.env.QA_SELFTEST_BUGBODY ? { bugBody: process.env.QA_SELFTEST_BUGBODY } : {}, login: null };
`;
  put(path.join(qaHome, 'start', 'qa.config.mjs'), startConfig);
  // The same config as a repo config: a QA_CONFIG file inside the start checkout, approved.
  const startRepoFile = path.join(startCo, 'tools', 'qa.mjs');
  put(startRepoFile, startConfig);
  const startLog = path.join(tmp, 'start.log');
  const as = (mode) => ({ cwd: startCo, extra: { QA_SELFTEST_START: mode }, runs: 'home' }); // every home config loads to read its match
  const stopGroup = (out) => { const m = /kill -TERM -(\d+)/.exec(out || ''); if (m) try { process.kill(-Number(m[1]), 'SIGTERM'); } catch { /* gone */ } };
  run('start needs --log', ['start'], { cwd: startCo, code: 64 });
  run('start with app.restart off starts nothing', ['start', '--log', startLog], { ...as('off'), code: 3, has: ['app.restart is off'] });
  run('start --asked runs app.start with app.restart off', ['start', '--asked', '--log', startLog], { ...as('off'), code: 2, has: ['STARTED pid', ': none (log', 'EXITED 127'] });
  stopGroup(run('start brings up an app that nothing of answers', ['start', '--log', startLog], { ...as('on'), has: ['STARTED pid', 'UP after'] }));
  {
    const o = run('start leaves an app that is up alone', ['start', '--log', startLog], { ...as('on'), has: ['UP already'] });
    // A start that saw its own app up leaves no record behind, so this line names nothing else.
    if (o.trim() === 'UP already: nothing started') console.log('ok after a start that saw its app up, the next one says only UP already');
    else { good = false; console.log(`FAIL after a start that saw its app up, the next one says only UP already: ${o.trim()}`); }
  }
  rmSync(upB, { force: true });
  run('start leaves a partly up app to the user', ['start', '--log', startLog], { ...as('on'), code: 4, has: ['PARTLY UP: b'] });
  const repairAs = (set) => ({ cwd: startCo, extra: { QA_SELFTEST_START: 'on', QA_SELFTEST_REPAIRS: set }, runs: 'home' });
  const stillDown = (name) => { if (!existsSync(upB)) { console.log(`ok ${name}: b is still down`); return; } good = false; console.log(`FAIL ${name}: b came up`); rmSync(upB, { force: true }); };
  run('start ignores repairs whose checks are not the failing ones', ['start', '--log', startLog], { ...repairAs('other'), code: 4, has: ['PARTLY UP: b down while the rest runs; nothing started\n'] });
  stillDown('start ignores repairs whose checks are not the failing ones');
  run('start says when a repair\'s waitFor does not pass', ['start', '--log', startLog], { ...repairAs('nowait'), code: 4, has: ['PARTLY UP: b down while the rest runs; app.repairs[0] (true) ran, but its waitFor did not pass in 1 s'] });
  run('start says when a repair does not bring the check back', ['start', '--log', startLog], { ...repairAs('nohelp'), code: 4, has: ['app.repairs[0] (true) ran and its waitFor passed, but b still fails'] });
  run('approve the start checkout\'s repo config', ['approve'], { cwd: startCo, qaConfig: startRepoFile, has: [`approved: ${startRepoFile}`] });
  run('start runs no repair of a repo config', ['start', '--log', startLog], { cwd: startCo, qaConfig: startRepoFile, extra: { QA_SELFTEST_START: 'on', QA_SELFTEST_REPAIRS: 'fixes' }, code: 4, has: ['PARTLY UP: b down while the rest runs; app.repairs[1] (touch', "a repo config's repair runs only on the user's yes; nothing started or run"] });
  stillDown('start runs no repair of a repo config');
  run('start brings a partly up app back with the repair that names the down check', ['start', '--log', startLog], { ...repairAs('fixes'), has: ['REPAIRED after', 's: b back with app.repairs[1]: touch', 'nothing started or stopped'] });
  rmSync(upB, { force: true });
  run('check accepts app.repairs checks', ['check'], { ...repairAs('fixes'), has: ['valid:'] });
  run('check refuses an app.repairs checks name that is no health check', ['check'], { ...repairAs('badchecks'), code: 1, has: ['app.repairs[0].checks: "nope" is not the name of an app.healthChecks entry'] });
  rmSync(upA, { force: true });
  {
    for (const f of [upA, upB, startRuns]) rmSync(f, { force: true });
    rmSync(startPort, { recursive: true, force: true });
    const one = () => {
      const c = spawn(process.execPath, [self, 'start', '--log', startLog], { cwd: startCo, env: { ...base, QA_HOME: qaHome, QA_SELFTEST_START: 'race' } });
      let o = '';
      c.stdout.on('data', (d) => { o += d; });
      c.stderr.on('data', (d) => { o += d; });
      return new Promise((ok) => c.on('close', (code) => ok({ code, o: o.trim() })));
    };
    const first = one();
    await new Promise((r) => setTimeout(r, 300));
    const [a, b] = await Promise.all([first, one()]);
    const runs = existsSync(startRuns) ? readFileSync(startRuns, 'utf8').trim().split('\n').length : 0;
    const ok = a.code === 0 && b.code === 0 && runs === 1 && /UP after \d+ s; stop it/.test(a.o) && /UP after \d+ s: started by another run/.test(b.o);
    if (ok) console.log('ok two starts at once start the app once, and both see it up');
    else { good = false; console.log(`FAIL two starts at once start the app once, and both see it up: exits ${a.code}, ${b.code}; command ran ${runs} times; ${a.o} | ${b.o}`); }
    stopGroup(a.o);
    for (const f of [upA, upB]) rmSync(f, { force: true });
    rmSync(startPort, { recursive: true, force: true });
  }
  {
    // The other start ends without bringing the app up: its lock goes, and the waiter ends at its next check.
    for (const f of [upA, upB, startRuns]) rmSync(f, { force: true });
    const startLock = path.join(qaHome, 'start', '.start.lock');
    mkdirSync(startLock, { recursive: true });
    writeFileSync(path.join(startLock, 'owner'), JSON.stringify({ pid: process.pid, host: os.hostname(), token: 'other', child: null }));
    // Long enough for a slow machine to start node and see the lock held.
    setTimeout(() => rmSync(startLock, { recursive: true, force: true }), 3000);
    const t0 = Date.now();
    const c = spawn(process.execPath, [self, 'start', '--log', startLog], { cwd: startCo, env: { ...base, QA_HOME: qaHome, QA_SELFTEST_START: 'race' } });
    let o = '';
    c.stdout.on('data', (d) => { o += d; });
    c.stderr.on('data', (d) => { o += d; });
    const code = await new Promise((ok) => c.on('close', ok));
    const secs = Math.round((Date.now() - t0) / 1000);
    const ok = code === 2 && o.includes("NOT UP: the other run's start ended without bringing it up") && secs < 15 && !existsSync(startRuns);
    if (ok) console.log('ok a start waiting on another start ends once that start ends with the app down');
    else { good = false; console.log(`FAIL a start waiting on another start ends once that start ends with the app down: exit ${code} after ${secs} s; command ${existsSync(startRuns) ? 'ran' : 'did not run'}; ${o.trim()}`); }
    rmSync(startLock, { recursive: true, force: true });
  }
  {
    // A stale lock another start is breaking (its .break folder) when this one tries: this start must not
    // read the stale lock as a start that ended, but take the lock once the break is done.
    for (const f of [upA, upB, startRuns]) rmSync(f, { force: true });
    const startLock = path.join(qaHome, 'start', '.start.lock');
    const old = new Date(Date.now() - 31 * 60000);
    mkdirSync(startLock, { recursive: true });
    utimesSync(startLock, old, old);
    mkdirSync(`${startLock}.break`);
    setTimeout(() => rmSync(`${startLock}.break`, { recursive: true, force: true }), 1500);
    const c = spawn(process.execPath, [self, 'start', '--log', startLog], { cwd: startCo, env: { ...base, QA_HOME: qaHome, QA_SELFTEST_START: 'dies' } });
    let o = '';
    c.stdout.on('data', (d) => { o += d; });
    c.stderr.on('data', (d) => { o += d; });
    const code = await new Promise((ok) => c.on('close', ok));
    const ok = code === 2 && o.includes('EXITED 7') && !o.includes('ended without') && !existsSync(startLock);
    if (ok) console.log('ok a start that meets a lock being broken takes it once the break is done');
    else { good = false; console.log(`FAIL a start that meets a lock being broken takes it once the break is done: exit ${code}; lock ${existsSync(startLock) ? 'left' : 'gone'}; ${o.trim()}`); }
    rmSync(startLock, { recursive: true, force: true });
    rmSync(`${startLock}.break`, { recursive: true, force: true });
  }
  {
    // A start stopped by a signal while the app it launched still comes up (the user stopped the call, or the
    // session ended): the start right after it waits for that app, never launches a second copy, and names
    // the stop command no run has printed yet. Then the same for a repair, an app that exits, the lock's
    // deadline, and a start that ran out of time (<home>/.start.left).
    const startLock = path.join(qaHome, 'start', '.start.lock');
    const leftFile = path.join(qaHome, 'start', '.start.left');
    {
      // The readings a record is judged by, given here instead of read: ps lines, the uptime, the clock.
      const unit = (name, ok, why) => { if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${why}`); } };
      const at = Date.UTC(2026, 11, 17, 5, 13, 35);
      const line = (pg, pid, stat, sec = 35, ppid = 1) => `${String(pg).padStart(5)} ${String(pid).padStart(5)} ${String(ppid).padStart(5)} ${stat.padEnd(4)} Thu Dec 17 05:13:${sec} 2026`;
      const zombies = parsePs([line(1, 1, 'Ss'), line(500, 500, 'Z'), line(500, 501, 'Z+')].join('\n'), 500);
      unit('a group whose processes are all zombies does not run', zombies && zombies.alive === false && zombies.leader === at, JSON.stringify(zombies));
      const mixed = parsePs([line(500, 500, 'Z'), line(500, 502, 'S+')].join('\n'), 500);
      unit('a group with one live process runs', mixed && mixed.alive === true, JSON.stringify(mixed));
      unit('ps output that does not parse reads as no reading, not as a group gone', parsePs('  500   500 S    2026-Dec-17T05:13:35\n', 500) === null, 'parsed');
      const rec = { pgid: 500, lstart: at, at: new Date(at).toISOString(), until: at + 60000 };
      const probe = (over = {}) => ({ group: () => ({ alive: true, leader: at }), alive: () => true, uptime: () => 7200, now: () => at + 1000, ...over });
      unit('a record the readings confirm counts', recordedGroup(rec, probe()) === true, 'not counted');
      unit('a record from before the last boot never counts', recordedGroup(rec, probe({ uptime: () => 0.5 })) === false, 'counted');
      unit('a leader start time 1.5 s off still matches', recordedGroup(rec, probe({ group: () => ({ alive: true, leader: at + 1500 }) })) === true, 'not counted');
      unit('a leader start time 2.5 s off is another process', recordedGroup(rec, probe({ group: () => ({ alive: true, leader: at + 2500 }) })) === false, 'counted');
      const left = { ...rec, until: at + 500, members: [{ pid: 501, start: at + 1000 }] };
      const orphans = (...members) => probe({ group: () => ({ alive: true, leader: null, members }) });
      unit('with the leader gone and the deadline past, a process the record names as left counts', recordedGroup(left, orphans({ pid: 501, start: at + 2000 })) === true, 'not counted');
      unit('   and another process, or that pid started at another time, does not', recordedGroup(left, orphans({ pid: 502, start: at + 1000 }, { pid: 501, start: at + 9000 })) === false, 'counted');
      unit('ps lists the live processes of a group, each with its parent and start time', JSON.stringify(mixed.members) === JSON.stringify([{ pid: 502, ppid: 1, start: at }]), JSON.stringify(mixed.members));
      unit('   and a line without the parent pid does not parse', parsePs('  500   502 S+   Thu Dec 17 05:13:35 2026\n', 500) === null, 'parsed');
      // What runs of a group whose server is gone: the shell (600), a watcher (601) above the server (602); a worker (603)
      // beside the watcher, as concurrently runs it.
      const sh0 = { pid: 600, ppid: 1, start: at };
      const watcher = { pid: 601, ppid: 600, start: at };
      const server = { pid: 602, ppid: 601, start: at + 1000 };
      const worker = { pid: 603, ppid: 600, start: at };
      const runsNow = (...members) => ({ group: () => ({ alive: members.length > 0, leader: at, members }) });
      const watchedRec = { pgid: 600, members: [sh0, watcher, server] };
      unit('a group whose server ended and whose watcher and shell wait only waits', onlyWaits(watchedRec, runsNow(sh0, watcher)) === true, 'not so');
      unit('   but not with a worker beside the watcher', onlyWaits({ pgid: 600, members: [sh0, watcher, server, worker] }, runsNow(sh0, watcher, worker)) === false, 'only waits');
      unit('   nor when no process of it ended (the server\'s own process lives, its port closed)', onlyWaits(watchedRec, runsNow(sh0, watcher, server)) === false, 'only waits');
      unit('   nor beside a process the record does not name (a server the watcher started again)', onlyWaits(watchedRec, runsNow(sh0, watcher, { pid: 604, ppid: 601, start: at + 9000 })) === false, 'only waits');
      unit('   nor beside a pid that came back as another process', onlyWaits(watchedRec, runsNow(sh0, { ...watcher, start: at + 9000 })) === false, 'only waits');
      unit('   nor from a record without parent pids, or with no ps reading', onlyWaits({ pgid: 600, members: [sh0, watcher, { pid: 602, start: at }] }, runsNow(sh0, watcher)) === false && onlyWaits(watchedRec, { group: () => null }) === false && onlyWaits({ pgid: 600 }, runsNow(sh0)) === false, 'only waits');
      unit('a zombie-only group does not count', recordedGroup(rec, probe({ group: () => ({ alive: false, leader: at }) })) === false, 'counted');
      unit('with the leader gone, the group counts up to the deadline', recordedGroup(rec, probe({ group: () => ({ alive: true, leader: null }) })) === true && recordedGroup(rec, probe({ group: () => ({ alive: true, leader: null }), now: () => at + 61000 })) === false, 'wrong');
      unit('with no ps reading, kill and the deadline decide', recordedGroup(rec, probe({ group: () => null })) === true && recordedGroup(rec, probe({ group: () => null, alive: () => false })) === false, 'wrong');
    }
    const spawnStart = (extra) => {
      const c = spawn(process.execPath, [self, 'start', '--log', startLog], { cwd: startCo, env: { ...base, QA_HOME: qaHome, ...extra } });
      let o = '';
      c.stdout.on('data', (d) => { o += d; });
      c.stderr.on('data', (d) => { o += d; });
      return { child: c, out: () => o, done: new Promise((ok) => c.on('close', (code) => ok({ code, o: o.trim() }))) };
    };
    const until = async (test) => { const end = Date.now() + 15000; while (!test() && Date.now() < end) await new Promise((r) => setTimeout(r, 50)); };
    const startRunCount = () => (existsSync(startRuns) ? readFileSync(startRuns, 'utf8').trim().split('\n').filter(Boolean).length : 0);
    const startedPid = (o) => (/STARTED pid (\d+)/.exec(o) || [])[1];
    const check = (name, ok, why) => { if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${why}`); } };
    const fresh = () => {
      for (const f of [upA, upB, startRuns, leftFile]) rmSync(f, { force: true });
      rmSync(startPort, { recursive: true, force: true });
      rmSync(startLock, { recursive: true, force: true });
    };
    {
      // An app that was up and fails every check while its group runs: no second copy, a moment to come back, its stop
      // command when it does not, and a launch again once it is gone.
      fresh();
      const start = () => spawnStart({ QA_SELFTEST_START: 'again' });
      const sick = () => { for (const f of [upA, upB]) rmSync(f, { force: true }); };
      const a = await start().done;
      const pid = startedPid(a.o);
      sick();
      const b = await start().done;
      check('an app that was up and is down now while it runs is never launched twice', a.code === 0 && b.code === 4 && b.o.startsWith('NOT STARTED: a start launched `') && b.o.includes(`stop it with: kill -TERM -${pid} (-KILL when it does not end); nothing started`) && startRunCount() === 1, `exits ${a.code}, ${b.code}; command ran ${startRunCount()} times; ${b.o}`);
      // Once a start holds the lock it looks at once, and again 5 s later.
      const looked = async () => { await until(() => existsSync(startLock)); await new Promise((r) => setTimeout(r, 1500)); };
      const c = start();
      await looked();
      for (const f of [upA, upB]) writeFileSync(f, '');
      const back = await c.done;
      check('   and one that comes back by itself is up already', back.code === 0 && /^UP already: nothing started \(it came back after \d+ s\)$/.test(back.o) && startRunCount() === 1, `exit ${back.code}; ${back.o}`);
      sick();
      stopGroup(`kill -TERM -${pid}`);
      await until(() => !pidAlive(Number(pid), true));
      const d = await start().done;
      check('   and is launched again once it was stopped', d.code === 0 && startRunCount() === 2 && startedPid(d.o) !== pid, `exit ${d.code}; command ran ${startRunCount()} times; ${d.o}`);
      // It ends during that minute: read again, then launched.
      sick();
      const e = start();
      await looked();
      stopGroup(d.o);
      const f = await e.done;
      check('   and is launched again when it ends during that wait', f.code === 0 && startRunCount() === 3 && startedPid(f.o) !== startedPid(d.o), `exit ${f.code}; command ran ${startRunCount()} times; ${f.o}`);
      // A part of it is back after that wait: the partly up answer, its repair included.
      sick();
      const h = spawnStart({ QA_SELFTEST_START: 'again', QA_SELFTEST_REPAIRS: 'fixes' });
      await looked();
      writeFileSync(upA, '');
      const mended = await h.done;
      check('   and is repaired when only a part comes back', mended.code === 0 && mended.o.startsWith('REPAIRED after ') && startRunCount() === 3, `exit ${mended.code}; ${mended.o}`);
      stopGroup(f.o);
    }
    {
      // Its server is gone and what is left only waits (a watcher after a crash): launched again, twice in one night too.
      fresh();
      const { createServer } = net;
      const port = await new Promise((done) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); }); });
      const start = (more = {}) => spawnStart({ QA_SELFTEST_START: 'watched', QA_SELFTEST_PORT: String(port), ...more }).done;
      const crash = () => { process.kill(Number(readFileSync(startServer, 'utf8')), 'SIGKILL'); for (const f of [upA, upB]) rmSync(f, { force: true }); };
      const all = [await start()];
      for (const name of ['an app whose server is gone and whose watcher runs is launched again', '   and the second time too, each time naming the group before it']) {
        crash();
        const old = startedPid(all[all.length - 1].o);
        const r = await start();
        all.push(r);
        check(name, r.code === 0 && startRunCount() === all.length && startedPid(r.o) !== old && r.o.startsWith('note: a start launched `') && r.o.includes(`nothing listens at localhost:${port} any more`) && r.o.split('\n')[0].includes(`kill -TERM -${old} `) && r.o.endsWith(`kill -TERM -${startedPid(r.o)}`), `exit ${r.code}; command ran ${startRunCount()} times; ${r.o}`);
      }
      // The same app failing its checks while its server still listens.
      for (const f of [upA, upB]) rmSync(f, { force: true });
      const lives = await start();
      check('   but never beside a server that still listens', lives.code === 4 && lives.o.startsWith('NOT STARTED: ') && startRunCount() === all.length, `exit ${lives.code}; ${lives.o}`);
      // As with no local port left: the connection to the living server fails, and not because it was refused.
      const noPort = path.join(tmp, 'no-port.mjs');
      put(noPort, `import net from 'node:net'; import { syncBuiltinESMExports } from 'node:module'; const c = net.connect; net.connect = (o) => { if (o.host !== '127.0.0.1') return c({ host: '127.0.0.1', port: 1 }); const s = new net.Socket(); setImmediate(() => s.emit('error', Object.assign(new Error('stub'), { code: 'EADDRNOTAVAIL' }))); return s; }; syncBuiltinESMExports();\n`);
      const full = await start({ NODE_OPTIONS: `--import ${pathToFileURL(noPort)}` });
      check('   nor when no local port is left to look', full.code === 4 && full.o.startsWith('NOT STARTED: ') && startRunCount() === all.length, `exit ${full.code}; ${full.o}`);
      // It listens as the minute begins and is down at its end: a restart, not a crash.
      const t = start();
      await until(() => existsSync(startLock));
      await new Promise((r) => setTimeout(r, 1500));
      crash();
      const late = await t;
      check('   nor when the server listened at any look of the wait', late.code === 4 && late.o.startsWith('NOT STARTED: ') && startRunCount() === all.length, `exit ${late.code}; ${late.o}`);
      for (const r of all) stopGroup(`kill -TERM -${startedPid(r.o)}`);
      // Its server is gone and a worker beside it still runs: a second copy would run a second worker.
      fresh();
      const w = await start({ QA_SELFTEST_START: 'besides' });
      crash();
      const beside = await start({ QA_SELFTEST_START: 'besides' });
      check('   nor when a worker of it still runs beside the server that is gone', w.code === 0 && beside.code === 4 && beside.o.startsWith('NOT STARTED: a start launched `') && beside.o.includes('may be more than a watcher') && beside.o.includes(`stop it with: kill -TERM -${startedPid(w.o)} `) && startRunCount() === 1, `exits ${w.code}, ${beside.code}; command ran ${startRunCount()} times; ${beside.o}`);
      for (const r of [w, beside]) if (startedPid(r.o)) stopGroup(`kill -TERM -${startedPid(r.o)}`);
      // A piece the command needs fails during the wait: nothing is launched while it is down.
      fresh();
      writeFileSync(upB, '');
      const n = await start({ QA_SELFTEST_START: 'watchedneeds' });
      try { process.kill(Number(readFileSync(startServer, 'utf8')), 'SIGKILL'); } catch { /* judged below by n */ }
      rmSync(upA, { force: true });
      const t1 = Date.now();
      const p = start({ QA_SELFTEST_START: 'watchedneeds' });
      await until(() => existsSync(startLock));
      await new Promise((r) => setTimeout(r, 1500));
      rmSync(upB, { force: true });
      const needs = await p;
      // After the wait, not before it (b was still up then).
      const took = Date.now() - t1;
      check('   nor when a piece the command needs goes down during the wait', n.code === 0 && needs.code === 4 && needs.o.startsWith('NOT STARTED: b down, which the restart command needs') && took >= 4500 && startRunCount() === 1, `exits ${n.code}, ${needs.code} after ${took} ms; command ran ${startRunCount()} times; ${needs.o}`);
      for (const r of [n, needs]) if (startedPid(r.o)) stopGroup(`kill -TERM -${startedPid(r.o)}`);
    }
    for (const sig of ['SIGTERM', 'SIGKILL']) {
      fresh();
      const a = spawnStart({ QA_SELFTEST_START: 'race' });
      await until(() => /STARTED pid/.test(a.out()));
      a.child.kill(sig);
      await a.done;
      const b = await spawnStart({ QA_SELFTEST_START: 'race' }).done;
      const pid = startedPid(a.out());
      check(`a start right after one stopped by ${sig} waits for its app, starts nothing, and names its stop command`,
        b.code === 0 && /UP after \d+ s: started by another run; nothing started; the start that launched `.*` at .* in process group \d+ was stopped/.test(b.o) && b.o.endsWith(`kill -TERM -${pid}`) && startRunCount() === 1,
        `exit ${b.code}; command ran ${startRunCount()} times; ${b.o}`);
      stopGroup(`kill -TERM -${pid}`);
      stopGroup(b.o);
    }
    {
      // Stopped right after the launch, with the app up before the next start looks: its first look says so.
      fresh();
      const a = spawnStart({ QA_SELFTEST_START: 'on' });
      await until(() => /STARTED pid/.test(a.out()));
      a.child.kill('SIGKILL');
      await a.done;
      await until(() => existsSync(upA) && existsSync(upB));
      const b = await spawnStart({ QA_SELFTEST_START: 'on' }).done;
      const pid = startedPid(a.out());
      check('a start that finds a stopped start\'s app already up names its stop command', b.code === 0 && b.o.startsWith('UP already: nothing started; the start that launched `') && b.o.includes(`in process group ${pid} was stopped`) && b.o.endsWith(`kill -TERM -${pid}`), `exit ${b.code}; ${b.o}`);
      const c = await spawnStart({ QA_SELFTEST_START: 'on' }).done;
      check('the start after it does not name that app again', c.code === 0 && c.o === 'UP already: nothing started', `exit ${c.code}; ${c.o}`);
      stopGroup(`kill -TERM -${pid}`);
    }
    {
      // The same while the start runs an app.repairs command: the next start does not run it a second time
      // at once, and gives no stop command, since the repair's group is no app.
      fresh();
      writeFileSync(upA, '');
      const a = spawnStart({ QA_SELFTEST_START: 'on', QA_SELFTEST_REPAIRS: 'slowfix' });
      await until(startRunCount);
      a.child.kill('SIGTERM');
      await a.done;
      const b = await spawnStart({ QA_SELFTEST_START: 'on', QA_SELFTEST_REPAIRS: 'slowfix' }).done;
      check('a start right after one stopped during its repair does not run the repair again at once', b.code === 0 && /UP after \d+ s: started by another run; nothing started$/.test(b.o) && startRunCount() === 1, `exit ${b.code}; repair ran ${startRunCount()} times; ${b.o}`);
    }
    {
      // Stopped during the repair's wait, its command done: the lock still holds, so the repair runs once.
      fresh();
      writeFileSync(upA, '');
      const a = spawnStart({ QA_SELFTEST_START: 'on', QA_SELFTEST_REPAIRS: 'slowwait' });
      await until(startRunCount);
      await new Promise((r) => setTimeout(r, 1000));
      a.child.kill('SIGTERM');
      await a.done;
      const b = await spawnStart({ QA_SELFTEST_START: 'on', QA_SELFTEST_REPAIRS: 'slowwait' }).done;
      check('a start right after one stopped during its repair\'s wait does not run the repair again', b.code === 0 && /UP after \d+ s: started by another run; nothing started$/.test(b.o) && startRunCount() === 1, `exit ${b.code}; repair ran ${startRunCount()} times; ${b.o}`);
    }
    {
      // Stopped during a repair that then fails: the lock is free once the command ends, and the waiter says
      // the repair ended, never that another run is starting the app.
      fresh();
      writeFileSync(upA, '');
      const a = spawnStart({ QA_SELFTEST_START: 'on', QA_SELFTEST_REPAIRS: 'slowfail' });
      await until(startRunCount);
      a.child.kill('SIGKILL');
      await a.done;
      const t0 = Date.now();
      const b = await spawnStart({ QA_SELFTEST_START: 'on', QA_SELFTEST_REPAIRS: 'slowfail' }).done;
      const secs = Math.round((Date.now() - t0) / 1000);
      check('a start right after one stopped during a repair that fails ends once the repair ends', b.code === 2 && /^NOT UP: the repair a stopped start ran ended without bringing it back \(b still down after \d+ s\); nothing started$/.test(b.o) && secs < 15 && startRunCount() === 1 && lockState(startLock) !== 'held', `exit ${b.code} after ${secs} s; repair ran ${startRunCount()} times; lock ${lockState(startLock)}; ${b.o}`);
    }
    {
      // Stopped, and its app hangs: the waiter's own wait ends with that app's stop command, never a second copy.
      fresh();
      const a = spawnStart({ QA_SELFTEST_START: 'hang' });
      await until(() => /STARTED pid/.test(a.out()));
      a.child.kill('SIGKILL');
      await a.done;
      const b = await spawnStart({ QA_SELFTEST_START: 'hang' }).done;
      const pid = startedPid(a.out());
      check('a start waiting on a stopped start\'s hung app ends with its stop command', b.code === 4 && /^NOT STARTED: the start that launched `.*` at .* in process group \d+ was stopped, and that app still runs without passing its health checks/.test(b.o) && b.o.includes(`stop it with: kill -TERM -${pid}; nothing started`) && startRunCount() === 1, `exit ${b.code}; command ran ${startRunCount()} times; ${b.o}`);
      stopGroup(`kill -TERM -${pid}`);
    }
    {
      // A start command that leaves its app in the background and exits: the group runs on without its leader,
      // and is still the app a later start must not launch again.
      fresh();
      const a = await spawnStart({ QA_SELFTEST_START: 'bgslow' }).done;
      const pid = startedPid(a.o);
      const b = await spawnStart({ QA_SELFTEST_START: 'bgslow' }).done;
      check('a group whose leader exited still counts as the app a start launched', a.code === 2 && b.code === 4 && b.o.includes(`stop it with: kill -TERM -${pid} (-KILL when it does not end); nothing started`) && startRunCount() === 1, `exits ${a.code}, ${b.code}; command ran ${startRunCount()} times; ${a.o} | ${b.o}`);
      stopGroup(`kill -TERM -${pid}`);
    }
    {
      // A start command that exits with an error while a part of what it started runs on: that part is named with its
      // stop command, and no second copy is launched beside it, its record's deadline past or not.
      fresh();
      const a = await spawnStart({ QA_SELFTEST_START: 'leaves' }).done;
      const pid = startedPid(a.o);
      check('a start whose command exits with an error names what it left running', a.code === 2 && /\nEXITED 7 after \d+ s: boom; what it started still runs in process group \d+ without passing its health checks \(a, b down\); stop it with: kill -TERM -\d+$/.test(a.o) && a.o.endsWith(`kill -TERM -${pid}`), `exit ${a.code}; ${a.o}`);
      if (existsSync(leftFile)) writeFileSync(leftFile, JSON.stringify({ ...JSON.parse(readFileSync(leftFile, 'utf8')), until: Date.now() - 1000 }));
      const b = await spawnStart({ QA_SELFTEST_START: 'leaves' }).done;
      check('the next start launches no second copy beside it, past the deadline too', b.code === 4 && b.o.startsWith('NOT STARTED: a start launched `') && b.o.includes(`stop it with: kill -TERM -${pid} (-KILL when it does not end); nothing started`) && startRunCount() === 1, `exit ${b.code}; command ran ${startRunCount()} times; ${b.o}`);
      writeFileSync(upA, '');
      const c = await spawnStart({ QA_SELFTEST_START: 'leaves' }).done;
      check('a start that finds the app partly up names it too', c.code === 4 && c.o.startsWith('PARTLY UP: b down') && c.o.endsWith(`kill -TERM -${pid}`) && startRunCount() === 1, `exit ${c.code}; ${c.o}`);
      rmSync(upA, { force: true });
      stopGroup(`kill -TERM -${pid}`);
      await until(() => !pidAlive(Number(pid), true));
      const d = await spawnStart({ QA_SELFTEST_START: 'dies' }).done;
      check('once it is stopped, a start launches again', d.code === 2 && /STARTED pid/.test(d.o) && /EXITED 7 after \d+ s: broke$/.test(d.o) && !existsSync(leftFile), `exit ${d.code}; ${d.o}`);
    }
    {
      // Two at once: the one that waited names what the other's start left too.
      fresh();
      const a = spawnStart({ QA_SELFTEST_START: 'leaves' });
      await until(() => /STARTED pid/.test(a.out()));
      const b = await spawnStart({ QA_SELFTEST_START: 'leaves' }).done;
      await a.done;
      const pid = startedPid(a.out());
      check('a start that waited for one that left a part running names it', b.code === 4 && b.o.startsWith('NOT STARTED: the other run\'s start ended and left `') && b.o.includes(`stop it with: kill -TERM -${pid}; nothing started`) && startRunCount() === 1 && existsSync(leftFile), `exit ${b.code}; command ran ${startRunCount()} times; ${b.o}`);
      stopGroup(`kill -TERM -${pid}`);
    }
    {
      fresh();
      const a = await spawnStart({ QA_SELFTEST_START: 'leavesup' }).done;
      check('a start whose command exits with an error but whose app comes up says UP, with its stop command', a.code === 0 && /UP after \d+ s; stop it with: kill -TERM -\d+$/.test(a.o), `exit ${a.code}; ${a.o}`);
      stopGroup(a.o);
      fresh();
      const b = await spawnStart({ QA_SELFTEST_START: 'hands' }).done;
      check('an app handed to a process outside the group comes up with no stop command, never a dead group\'s', b.code === 0 && /UP after \d+ s; no stop command is known: /.test(b.o) && !b.o.includes('kill -TERM'), `exit ${b.code}; ${b.o}`);
    }
    {
      // Stopped, and then its app exits without coming up: the next start sees that start end, and starts nothing.
      fresh();
      const a = spawnStart({ QA_SELFTEST_START: 'diesslow' });
      await until(() => /STARTED pid/.test(a.out()));
      a.child.kill('SIGKILL');
      await a.done;
      const t0 = Date.now();
      const b = await spawnStart({ QA_SELFTEST_START: 'diesslow' }).done;
      const secs = Math.round((Date.now() - t0) / 1000);
      check('a start right after one stopped whose app then exits ends once it exits, starting nothing', b.code === 2 && /the other run's start ended without bringing it up/.test(b.o) && startRunCount() === 1 && secs < 15, `exit ${b.code} after ${secs} s; command ran ${startRunCount()} times; ${b.o}`);
    }
    {
      // A dead start's lock whose app still runs past the lock's deadline is taken over: the wait is bounded.
      fresh();
      const live = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' });
      live.unref();
      mkdirSync(startLock, { recursive: true });
      writeFileSync(path.join(startLock, 'owner'), JSON.stringify({ pid: spawnSync(process.execPath, ['-e', '']).pid, host: os.hostname(), token: 'gone', what: 'start', child: live.pid, until: Date.now() - 1000 }));
      const b = await spawnStart({ QA_SELFTEST_START: 'on' }).done;
      check('a stopped start\'s lock is taken over once its deadline is past, though its group still runs', b.code === 0 && /STARTED pid/.test(b.o) && /UP after/.test(b.o), `exit ${b.code}; ${b.o}`);
      stopGroup(b.o);
      try { process.kill(-live.pid, 'SIGKILL'); } catch { /* gone */ }
    }
    {
      // A start that ran out of time leaves its app coming up: the next start launches no second copy while
      // that app runs down, and the first start that sees it up names its stop command, once.
      fresh();
      // The two starts run in another locale and time zone each: ps must read one start time.
      const a = await spawnStart({ QA_SELFTEST_START: 'slowup', LC_ALL: 'de_DE.UTF-8', LANG: 'de_DE.UTF-8', TZ: 'Asia/Tokyo' }).done;
      const pid = startedPid(a.o);
      const b = await spawnStart({ QA_SELFTEST_START: 'slowup', LC_ALL: 'C', LANG: 'C', TZ: 'America/Sao_Paulo' }).done;
      check('a start after one that ran out of time launches no second copy of the app still coming up, in another locale and time zone', a.code === 2 && /NOT UP after/.test(a.o) && b.code === 4 && b.o.startsWith('NOT STARTED: a start launched `') && b.o.includes(`stop it with: kill -TERM -${pid} (-KILL when it does not end); nothing started`) && startRunCount() === 1, `exits ${a.code}, ${b.code}; command ran ${startRunCount()} times; ${a.o} | ${b.o}`);
      await until(() => existsSync(upA) && existsSync(upB));
      const c = await spawnStart({ QA_SELFTEST_START: 'slowup' }).done;
      const d = await spawnStart({ QA_SELFTEST_START: 'slowup' }).done;
      check('the first start that finds it up names its stop command, and the next one does not', c.code === 0 && c.o.startsWith('UP already: nothing started; a start that ended before it saw the app up launched `') && c.o.endsWith(`kill -TERM -${pid}`) && d.code === 0 && d.o === 'UP already: nothing started' && startRunCount() === 1, `exits ${c.code}, ${d.code}; ${c.o} | ${d.o}`);
      stopGroup(`kill -TERM -${pid}`);
    }
    {
      // A record whose pid now names another process (another start time) or no process blocks nothing.
      fresh();
      const other = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' });
      other.unref();
      const recent = new Date(Date.now() - 5000).toISOString();
      writeFileSync(leftFile, JSON.stringify({ pgid: other.pid, host: os.hostname(), lstart: Date.now() - 3600000, at: recent, until: Date.now() + 600000, command: 'old' }));
      const b = await spawnStart({ QA_SELFTEST_START: 'on' }).done;
      check('a record of a launched app whose pid is another process now blocks no start', b.code === 0 && /STARTED pid/.test(b.o) && /UP after/.test(b.o), `exit ${b.code}; ${b.o}`);
      stopGroup(b.o);
      // With no start time to compare, the group id is trusted only to the record's deadline.
      for (const f of [upA, upB]) rmSync(f, { force: true });
      writeFileSync(leftFile, JSON.stringify({ pgid: other.pid, host: os.hostname(), lstart: null, at: recent, until: Date.now() - 1000, command: 'old' }));
      const c = await spawnStart({ QA_SELFTEST_START: 'on' }).done;
      check('a record with no leader start time blocks no start once its deadline is past', c.code === 0 && /STARTED pid/.test(c.o) && /UP after/.test(c.o), `exit ${c.code}; ${c.o}`);
      stopGroup(c.o);
      try { process.kill(-other.pid, 'SIGKILL'); } catch { /* gone */ }
    }
    fresh();
  }
  run('approve -n is a usage error', ['approve', '-n'], { cwd: startCo, code: 64, has: ['unknown option -n for approve'] });
  run('a command that takes no argument refuses one', ['health', 'extra'], { cwd: startCo, code: 64, has: ['health takes no argument: extra'] });
  run('start reports a command that exits non-zero', ['start', '--log', startLog], { ...as('dies'), code: 2, has: ['EXITED 7', 'broke'] });
  stopGroup(run('start reports an app not up in time, left running', ['start', '--log', startLog], { ...as('slow'), code: 2, has: ['NOT UP after', 'kill -TERM -'] }));
  run('start leaves a piece its command does not start to the user', ['start', '--log', startLog], { ...as('some'), code: 4, has: ['NOT STARTED: a down'] });
  stopGroup(run('start goes ahead when the down piece is not in app.restart.needs', ['start', '--log', startLog], { ...as('built'), has: ['STARTED pid', 'UP after'] }));
  rmSync(upB, { force: true });
  stopGroup(run('start brings up the pieces app.restart.starts names while the rest runs', ['start', '--log', startLog], { ...as('some'), has: ['STARTED pid', 'UP after'] }));
  rmSync(upB, { force: true });
  rmSync(upA, { force: true });
  run('check accepts app.restart as an object', ['check'], { ...as('on'), has: ['valid:'] });
  run('check accepts app.restart.starts', ['check'], { ...as('some'), has: ['valid:'] });
  run('check refuses an app.restart.starts name that is no health check', ['check'], { ...as('badstarts'), code: 1, has: ['app.restart.starts: "nope" is not the name of an app.healthChecks entry'] });
  run('check refuses an app.restart.needs name that app.restart.starts holds', ['check'], { ...as('badneeds'), code: 1, has: ['app.restart.needs: "b" is in app.restart.starts too'] });
  run('check refuses a bare command string', ['check'], { ...as('bad'), code: 1, has: ['app.restart: true, false, or { command, timeoutMs, starts, needs }'] });
  const ticketAs = (format) => ({ cwd: startCo, extra: { QA_SELFTEST_TICKET: format }, runs: 'home' });
  run('check accepts a bug ticket format', ['check'], { ...ticketAs('good'), has: ['valid:'] });
  run('get prints the bug ticket format', ['get', 'tracker.bugTicket.headings.steps'], { ...ticketAs('good'), has: ['"How to reproduce"'] });
  run('check refuses a broken bug ticket format', ['check'], { ...ticketAs('bad'), code: 1, has: ['tracker.bugTicket.learned:', 'tracker.bugTicket.priority.Serious:', 'tracker.bugTicket.title:', 'the heading "steps" is used twice'] });
  // bugBody symptom-cause-fix is the old name of symptom-cause: a config that still says it loads, read as the new name.
  const bodyAs = (value) => ({ cwd: startCo, extra: { QA_SELFTEST_BUGBODY: value }, runs: 'home' });
  run('get reads the old bugBody symptom-cause-fix as symptom-cause', ['get', 'options.bugBody'], { ...bodyAs('symptom-cause-fix'), has: ['"symptom-cause"'] });
  run('check accepts the old bugBody name and says it is renamed', ['check'], { ...bodyAs('symptom-cause-fix'), has: ['valid:', 'options.bugBody: "symptom-cause-fix" is renamed to "symptom-cause"'] });
  const newName = run('check accepts bugBody symptom-cause', ['check'], { ...bodyAs('symptom-cause'), has: ['valid:'] });
  if (newName.includes('options.bugBody')) { good = false; console.log(`FAIL check warns about bugBody symptom-cause:\n${newName.trim()}`); }
  else console.log('ok check gives no warning about bugBody symptom-cause');

  // migrate: a stub database of marker folders; pending lists the files with no applied marker, and apply
  // refuses a duplicate the way CREATE TABLE would. QA_SELFTEST_MIG picks the stub's shape.
  const migCo = path.join(tmp, 'mig-checkout');
  const migDb = path.join(tmp, 'mig-db');
  const migHome = path.join(qaHome, 'mig');
  const migLock = path.join(migHome, '.migrate.lock');
  mkdirSync(migCo, { recursive: true });
  g(migCo, 'init', '-q');
  g(migCo, 'commit', '-q', '--allow-empty', '-m', 'selftest');
  const migBase = (g(migCo, 'rev-parse', 'HEAD').stdout || '').trim();
  const pendingSh = path.join(migDb, 'pending.sh');
  const applySh = path.join(migDb, 'apply.sh');
  const applyLog = path.join(migDb, 'apply-calls');
  const applyPid = path.join(migDb, 'apply-pid');
  const appliedDir = sh(path.join(migDb, 'applied'));
  put(pendingSh, `for f in ${sh(path.join(migDb, 'files'))}/*; do [ -e "$f" ] || continue; n=$(basename "$f"); [ -e ${appliedDir}/"$n" ] && continue
  if [ "$QA_SELFTEST_MIG" = tty ] && [ -z "$NO_COLOR" ]; then printf '\\033[32m%s\\033[0m\\n' "$n"; else echo "$n"; fi; done
case "$QA_SELFTEST_MIG" in spaced) echo '002 with space.sql';; header) echo 'Pending:';; separator) echo '--------';;
  ansi) printf '\\033[32m002_c.sql\\033[0m\\n';; twice) echo '001_a.sql';; long) awk 'BEGIN{for(i=0;i<600;i++)printf "20261201%06d_add_column_number_to_t.sql\\n", i}';; esac
`);
  put(applySh, `echo $$ > ${sh(applyPid)}
for n in "$@"; do echo "$n" >> ${sh(applyLog)}; sleep "\${QA_SELFTEST_MIG_SLEEP:-0}"
  if [ "$QA_SELFTEST_MIG" = throws ]; then echo "FAILED $n: boom"; awk 'BEGIN{for(i=0;i<500;i++)print "    at frame " i " of a long trace .........................."}' >&2; exit 1; fi
  [ -e ${appliedDir}/"$n" ] && { echo "FAILED $n: already applied"; exit 1; }
  touch ${appliedDir}/"$n"; echo "APPLIED $n"
  [ "$QA_SELFTEST_MIG" = chatty ] && awk 'BEGIN{for(i=0;i<2500;i++)print "INSERT 0 1"}'
done; exit 0
`);
  put(path.join(migHome, 'qa.config.mjs'), `export default { project: 'mig', match: { path: ${JSON.stringify(migCo)} }, app: { baseURL: 'http://localhost:3000', start: 'none', migrate: { pending: process.env.QA_SELFTEST_MIG_PENDING || ${JSON.stringify(`sh ${sh(pendingSh)}`)}, apply: process.env.QA_SELFTEST_MIG_APPLY || ${JSON.stringify(`sh ${sh(applySh)}`)}, timeoutMs: Number(process.env.QA_SELFTEST_MIG_TIMEOUT || 300000) } }, data: { belowUiWrites: 'sandbox' }, login: null };
`);
  const migReset = (...files) => {
    for (const d of ['files', 'applied']) { rmSync(path.join(migDb, d), { recursive: true, force: true }); mkdirSync(path.join(migDb, d)); }
    rmSync(applyLog, { force: true });
    rmSync(migLock, { recursive: true, force: true });
    for (const f of files) writeFileSync(path.join(migDb, 'files', f), '');
  };
  const migAs = (shape = '', extra = {}) => ({ cwd: migCo, extra: { QA_SELFTEST_MIG: shape, ...extra }, runs: 'home' });
  const applyCalls = () => (existsSync(applyLog) ? readFileSync(applyLog, 'utf8').trim().split('\n').filter(Boolean) : []);
  const migCheck = (name, ok, detail) => { if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${detail}`); } };
  const noneApplied = (name) => migCheck(`${name}: nothing applied`, applyCalls().length === 0, `apply ran for ${applyCalls().join(', ')}`);
  const migSpawn = (extra = {}) => {
    const c = spawn(process.execPath, [self, 'migrate', migBase], { cwd: migCo, env: { ...base, QA_HOME: qaHome, QA_SELFTEST_MIG: '', ...extra } });
    let o = '';
    c.stdout.on('data', (d) => { o += d; });
    c.stderr.on('data', (d) => { o += d; });
    return { child: c, done: new Promise((ok) => c.on('close', (code, signal) => ok({ code, signal, o: () => o.trim() }))) };
  };
  migReset('001_a.sql');
  run('migrate --dry-run lists and applies nothing', ['migrate', migBase, '--dry-run'], { ...migAs(), has: ['PENDING 001_a.sql'] });
  noneApplied('migrate --dry-run');
  for (const typo of ['--dryrun', '--dry_run', '--dry-run=1', '-n', 'dry-run']) {
    migReset('001_a.sql');
    run(`migrate ${typo} is a usage error`, ['migrate', migBase, typo], { ...migAs(), runs: '', code: 64 });
    noneApplied(`migrate ${typo}`);
  }
  run('a user id that starts with - is not an option for get', ['get', '-x'], { ...migAs(), code: 1 });
  run('a bare -- ends the options', ['get', '--', 'project'], { ...migAs(), has: ['"mig"'] });
  run('tidy -n is a usage error', ['tidy', '-n'], { ...migAs(), runs: '', code: 64 });
  run('tidy --dryrun is a usage error', ['tidy', '--dryrun'], { ...migAs(), runs: '', code: 64, has: ['unknown option --dryrun for tidy'] });
  migReset('001_a.sql');
  run('a pending line with a space is unknown', ['migrate', migBase], { ...migAs('spaced'), code: 2, has: ['UNKNOWN the pending command printed a line that is not one migration name: "002 with space.sql"'] });
  noneApplied('a pending line with a space');
  migReset('001_a.sql');
  for (const [shape, line] of [['header', 'Pending:'], ['separator', '--------'], ['ansi', '\u001b[32m002_c.sql\u001b[0m']]) {
    migReset('001_a.sql');
    run(`a pending ${shape} line is unknown`, ['migrate', migBase], { ...migAs(shape), code: 2, has: [`not one migration name: ${JSON.stringify(line)}`] });
    noneApplied(`a pending ${shape} line`);
  }
  run('check warns when pending reads committed migrations only', ['check'], { ...migAs('', { QA_SELFTEST_MIG_PENDING: 'git diff --no-renames --name-only --diff-filter=A "$QA_BASE" HEAD -- db/migrate' }), has: ['valid:', 'app.migrate.pending: it compares "$QA_BASE" with HEAD'] });
  run('check warns on a diff of the index too', ['check'], { ...migAs('', { QA_SELFTEST_MIG_PENDING: 'git diff --cached --name-only "$QA_BASE" -- db/migrate' }), has: ['app.migrate.pending: it compares "$QA_BASE" with HEAD or the index'] });
  {
    const o = run('check takes a pending whose guard only counts commits', ['check'], { ...migAs('', { QA_SELFTEST_MIG_PENDING: '[ "$(git rev-list --count "$QA_BASE"..HEAD)" -ge 0 ] && git diff --no-renames --name-only --diff-filter=A "$QA_BASE" -- db/migrate' }), has: ['valid:'] });
    if (!o.includes('app.migrate.pending')) console.log('ok check warns of no counting guard');
    else { good = false; console.log(`FAIL check warns of no counting guard: ${o.trim()}`); }
  }
  {
    const o = run('check takes a pending that diffs the working tree from a merge base it found', ['check'], { ...migAs('', { QA_SELFTEST_MIG_PENDING: 'B=$(git merge-base "$QA_BASE" HEAD); git diff --no-renames --name-only --diff-filter=A "$B" -- db/migrate' }), has: ['valid:'] });
    if (!o.includes('app.migrate.pending')) console.log('ok check warns of no merge-base line');
    else { good = false; console.log(`FAIL check warns of no merge-base line: ${o.trim()}`); }
  }
  {
    const o = run('check takes the working tree\'s pending as it is', ['check'], { ...migAs('', { QA_SELFTEST_MIG_PENDING: "git diff --no-renames --name-only --diff-filter=A \"$QA_BASE\" -- 'db/migrate/[0-9]*.rb'" }), has: ['valid:'] });
    if (!o.includes('app.migrate.pending')) console.log('ok check warns of no working tree pending');
    else { good = false; console.log(`FAIL check warns of no working tree pending: ${o.trim()}`); }
  }
  migReset('001_a.sql');
  run('a pending list that names a migration twice is unknown', ['migrate', migBase], { ...migAs('twice'), code: 2, has: ['UNKNOWN the pending command printed "001_a.sql" more than once; it must print each name once, a file or folder name, never a bare version'] });
  noneApplied('a pending list that names a migration twice');
  run('a dry run refuses a name printed twice too', ['migrate', migBase, '--dry-run'], { ...migAs('twice'), code: 2, has: ['more than once'] });
  migReset('001_a.sql');
  run('pending and apply run with colours off', ['migrate', migBase], { ...migAs('tty'), has: ['APPLIED 001_a.sql'] });
  migReset('001_a.sql');
  run('a pending list longer than the cap is unknown', ['migrate', migBase], { ...migAs('long'), code: 2, has: ['UNKNOWN the pending command printed more than 20000 characters'] });
  noneApplied('a pending list longer than the cap');
  migReset('001_a.sql', '002_b.sql');
  run('an APPLIED line followed by 25 KB of output still counts', ['migrate', migBase], { ...migAs('chatty'), has: ['APPLIED 001_a.sql', 'APPLIED 002_b.sql'] });
  migReset('001_a.sql');
  run('a FAILED line followed by a long trace is still a failure', ['migrate', migBase], { ...migAs('throws'), code: 1, has: ['FAILED 001_a.sql: boom'] });
  migReset('001_a.sql');
  {
    const a = migSpawn({ QA_SELFTEST_MIG_SLEEP: '2' });
    await new Promise((r) => setTimeout(r, 500));
    const b = migSpawn({ QA_SELFTEST_MIG_SLEEP: '2' });
    const [ra, rb] = await Promise.all([a.done, b.done]);
    migCheck('two migrates at once apply each migration once, and both exit 0', ra.code === 0 && rb.code === 0 && applyCalls().length === 1, `exits ${ra.code}, ${rb.code}; apply calls ${applyCalls().length}; ${ra.o()} | ${rb.o()}`);
  }
  migReset('001_a.sql');
  {
    // The start lock's deadline (until) is start's own: a migrate's lock still holds while its apply runs.
    const a = migSpawn({ QA_SELFTEST_MIG_SLEEP: '3' });
    const end = Date.now() + 15000;
    while (applyCalls().length < 1 && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
    a.child.kill('SIGKILL');
    await a.done;
    const rb = await migSpawn({ QA_SELFTEST_MIG_SLEEP: '3' }).done;
    migCheck('a migrate right after one killed with SIGKILL during apply waits for that apply and applies nothing twice', rb.code === 0 && applyCalls().length === 1 && /none pending/.test(rb.o()), `exit ${rb.code}; apply calls ${applyCalls().join(', ')}; ${rb.o()}`);
  }
  migReset();
  mkdirSync(migLock);
  writeFileSync(path.join(migLock, 'owner'), JSON.stringify({ pid: process.pid, host: os.hostname(), token: 'live', child: null }));
  {
    const t0 = Date.now();
    run('with nothing pending, migrate does not wait for another apply\'s lock', ['migrate', migBase], { ...migAs(), has: ['none pending'] });
    migCheck('with nothing pending, migrate returns at once', Date.now() - t0 < 20000, `it took ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  // Beside a migrate whose apply runs now (its owner runs, and so does its apply's group), an empty list waits for it
  // to end, then reads what it logged. listed: pending's mark, so the wait is judged after the list was read.
  migReset();
  put(path.join(migCo, 'db', '009_x.sql'), 'x\n');
  const listed = path.join(migDb, 'listed');
  const listing = { QA_SELFTEST_MIG_PENDING: `touch ${sh(listed)}; sh ${sh(pendingSh)}` };
  const applying = spawn('sleep', ['60'], { detached: true, stdio: 'ignore' });
  mkdirSync(migLock);
  writeFileSync(path.join(migLock, 'owner'), JSON.stringify({ pid: process.pid, host: os.hostname(), token: 'live', child: applying.pid, applying: true }));
  {
    rmSync(listed, { force: true });
    const a = migSpawn(listing);
    for (const end = Date.now() + 15000; !existsSync(listed) && Date.now() < end;) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 3000));
    const waited = existsSync(listed) && a.child.exitCode === null;
    appendFileSync(path.join(migHome, 'migrations.log'), `${new Date().toISOString()}\tabc1234\tapplied, its file changed\t009_x.sql\tfiles:["db/009_x.sql"]\n`);
    rmSync(migLock, { recursive: true, force: true });
    const ra = await a.done;
    migCheck('with nothing pending beside a migrate whose apply runs, migrate waits for it and reads what it found', waited && ra.code === 0 && /^none pending\nnote: 009_x\.sql was applied at /.test(ra.o()), `${waited ? 'waited' : 'did not wait'}; exit ${ra.code}; ${ra.o()}`);
  }
  try { process.kill(-applying.pid, 'SIGKILL'); } catch { /* gone */ }
  rmSync(path.join(migCo, 'db'), { recursive: true, force: true });
  rmSync(path.join(migHome, 'migrations.log'), { force: true });
  {
    // An owner file that says applying, of a process that runs but has no apply group: a crashed migrate whose
    // process id another process took. Not waited for past a few seconds, and none pending stays exit 0.
    migReset();
    mkdirSync(migLock);
    writeFileSync(path.join(migLock, 'owner'), JSON.stringify({ pid: process.pid, host: os.hostname(), token: 'taken', child: spawnSync(process.execPath, ['-e', '']).pid, applying: true }));
    const t0 = Date.now();
    const ra = await migSpawn().done;
    const secs = Math.round((Date.now() - t0) / 1000);
    migCheck('with nothing pending beside an owner whose process id another process took, migrate says none pending soon', ra.code === 0 && ra.o() === 'none pending' && secs < 15, `exit ${ra.code} after ${secs} s; ${ra.o()}`);
    rmSync(migLock, { recursive: true, force: true });
  }
  migReset('001_a.sql');
  mkdirSync(migLock);
  const old = new Date(Date.now() - 31 * 60000);
  utimesSync(migLock, old, old);
  run('a lock left behind over 30 minutes ago is taken over', ['migrate', migBase], { ...migAs(), has: ['APPLIED 001_a.sql'] });
  migReset('001_a.sql');
  mkdirSync(migLock);
  writeFileSync(path.join(migLock, 'owner'), JSON.stringify({ pid: spawnSync(process.execPath, ['-e', '']).pid, host: os.hostname(), token: 'gone', child: null }));
  run('a fresh lock whose owner no longer runs is taken over at once', ['migrate', migBase], { ...migAs(), has: ['APPLIED 001_a.sql'] });
  migReset('001_a.sql', '002_b.sql');
  rmSync(applyPid, { force: true });
  {
    const a = migSpawn({ QA_SELFTEST_MIG_SLEEP: '2' });
    const until = Date.now() + 15000;
    while (applyCalls().length < 2 && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
    a.child.kill('SIGTERM');
    const ra = await a.done;
    const pid = existsSync(applyPid) ? Number(readFileSync(applyPid, 'utf8').trim()) : 0;
    const logged = existsSync(path.join(migHome, 'migrations.log')) ? readFileSync(path.join(migHome, 'migrations.log'), 'utf8') : '';
    migCheck('an interrupted migrate stops its apply, logs it and releases the lock',
      ra.code === 143 && !existsSync(migLock) && pid > 1 && !pidAlive(pid, true) && /\tapplied\t001_a\.sql\n/.test(logged) && /\tinterrupted\t002_b\.sql\t/.test(logged),
      `exit ${ra.code}; lock ${existsSync(migLock) ? 'left' : 'gone'}; apply ${pid > 1 && pidAlive(pid, true) ? 'still running' : 'stopped'}; ${ra.o()}; log: ${logged.trim()}`);
    if (pid > 1) try { process.kill(-pid, 'SIGKILL'); } catch { /* gone */ }
  }

  // What apply's lines say of a name it was given: each name is judged once, for the exit and the log alike.
  const migLog = path.join(migHome, 'migrations.log');
  const logTail = () => (existsSync(migLog) ? readFileSync(migLog, 'utf8').trim().split('\n').map((l) => l.split('\t').slice(2).join(' ')) : []);
  const did = `did() { touch ${appliedDir}/"$1"; echo "APPLIED $1"; }`;
  const applySays = (name, script, code, has, log, hasNot = null) => {
    migReset('001_a.sql', '002_b.sql');
    rmSync(migLog, { force: true });
    const o = run(name, ['migrate', migBase], { ...migAs('', { QA_SELFTEST_MIG_APPLY: `${did}; f() { ${script}; }; f` }), code, has });
    migCheck(`${name}: the log agrees`, JSON.stringify(logTail()) === JSON.stringify(log) && !(hasNot && o.includes(hasNot)), `log ${logTail().join(' ; ')}; ${o.trim()}`);
  };
  applySays('a FAILED line about no given name decides nothing and is shown', 'did "$1"; did "$2"; echo "FAILED job-17: mail queue" >&2', 0, ['APPLIED 001_a.sql', 'APPLIED 002_b.sql', 'note: the apply command also printed "FAILED job-17: mail queue"'], ['applied 001_a.sql', 'applied 002_b.sql']);
  applySays('a real failure beside such a line is still a failure', 'did "$1"; echo "FAILED job-17: mail queue"; echo "FAILED $2: boom" >&2; exit 1', 1, ['APPLIED 001_a.sql', '\nFAILED 002_b.sql: boom'], ['applied 001_a.sql', 'failed 002_b.sql boom']);
  applySays('such a line when the database goes away is no failure of the branch', 'echo "FAILED job-17: mail queue"; echo "could not connect" >&2; exit 2', 2, ['UNKNOWN the apply command exited 2 with 2 not applied'], ['not applied 001_a.sql', 'not applied 002_b.sql']);
  applySays('a name both FAILED and APPLIED is unknown', 'echo "FAILED $1: lock timeout"; did "$1"; did "$2"', 2, ['APPLIED 002_b.sql', 'UNKNOWN the apply command printed both APPLIED and FAILED for 001_a.sql (FAILED 001_a.sql: lock timeout)'], ['unknown 001_a.sql lock timeout', 'applied 002_b.sql'], 'APPLIED 001_a.sql\n');
  applySays('an APPLIED line for a name it was not given is shown and logged', 'did "$1"; did "$2"; echo "APPLIED 010_held.sql"', 0, ['note: the apply command also printed APPLIED 010_held.sql, a migration it was not given'], ['applied 001_a.sql', 'applied 002_b.sql', 'applied, not asked for 010_held.sql']);
  applySays('a failure named by its path is still a failure', 'did "$1"; echo "FAILED db/migrate/$2:3: boom"; exit 1', 1, ['FAILED db/migrate/002_b.sql:3: boom'], ['applied 001_a.sql', 'failed 002_b.sql db/migrate/002_b.sql:3: boom']);
  applySays('a failure in other words, quoted and coloured, is still a failure', `did "$1"; printf '\\033[31mFAILED to apply \\033[1m"%s"\\033[0m: boom\\n' "$2"; exit 1`, 1, ['\nFAILED to apply "002_b.sql": boom'], ['applied 001_a.sql', 'failed 002_b.sql to apply "002_b.sql": boom']);
  applySays('a FAILED remark after everything was applied is a note', 'did "$1"; did "$2"; echo "FAILED to warm the cache after $1"', 0, ['APPLIED 001_a.sql', 'APPLIED 002_b.sql', 'note: the apply command also printed "FAILED to warm the cache after 001_a.sql", which is no failure of a migration it was given'], ['applied 001_a.sql', 'applied 002_b.sql']);
  applySays('a failure that names no given migration is quoted in the UNKNOWN line', 'echo "FAILED the schema step: syntax error"; for i in 1 2 3 4 5 6; do echo "trace $i"; done; exit 1', 2, ['UNKNOWN the apply command exited 1 with 2 not applied (001_a.sql, 002_b.sql), after it said "FAILED the schema step: syntax error" of no migration it was given: '], ['not applied 001_a.sql', 'not applied 002_b.sql']);
  {
    const names = ['001_a.sql', '20260101_add_users.rb', 'svc/0002_b.sql', '001_a.sql.x', '003_a.sql', '003_b.sql', '7_x.sql', 'V2', 'V9__c.sql'];
    const want = {
      '001_a.sql: boom': '001_a.sql', '001_a.sql.x: boom': '001_a.sql.x', "'001_a.sql': boom": '001_a.sql', '`001_a.sql`: boom': '001_a.sql', '[001_a.sql] boom': '001_a.sql',
      '001_a.sql, boom': '001_a.sql', '001_a.sql(12): boom': '001_a.sql', '001_a.sql:12: boom': '001_a.sql', '001_a.sql:boom': '001_a.sql', 'to apply 001_a.sql: boom': '001_a.sql', 'migration 001_a.sql after 003_a.sql: boom': '001_a.sql',
      'db/migrate/001_a.sql: boom': '001_a.sql', '0002_b.sql boom': 'svc/0002_b.sql', '0002_b: boom': 'svc/0002_b.sql', '20260101: boom': '20260101_add_users.rb', 'AddUsers: boom': '20260101_add_users.rb', 'V2__add.sql: boom': 'V2', '9: boom': 'V9__c.sql', 'V9: boom': 'V9__c.sql', 'to apply 7: boom': '7_x.sql',
      '003: two files share version 003': '003_a.sql 003_b.sql',
      'job-17: mail': '', 'job-17: cannot read 001_a.sql': '', ': boom': '', '7 of 9 migrations': '', 'after 7 tries: no answer': '', 'with exit code 7: x': '', '7 jobs: x': '', 'migration 7: boom': '7_x.sql', '7: boom': '7_x.sql', 'old001_a.sql: boom': '', 'old_001_a.sql: boom': '', 'add: boom': '',
    };
    const got = Object.fromEntries(Object.keys(want).map((t) => [t, migrationsNamed(names, t).join(' ')]));
    const wrong = Object.keys(want).filter((t) => got[t] !== want[t]);
    migCheck('a FAILED line is about every given migration it names before its reason, in whatever wording, and about no other', !wrong.length, wrong.map((t) => `${JSON.stringify(t)}: ${got[t] || 'none'}, want ${want[t] || 'none'}`).join('; '));
  }
  {
    // A group is signalled only while it is the command's: its readings given here.
    const child = (exitCode) => ({ pid: 500, exitCode, signalCode: null });
    const reads = (alive, leader, up = true) => ({ alive: () => up, group: () => ({ alive, leader }) });
    const got = [stillRuns(child(null), reads(true, 1)), stillRuns(child(0), reads(true, null)), stillRuns(child(0), reads(true, 1)), stillRuns(child(0), reads(false, null)), stillRuns(child(0), reads(true, null, false)), stillRuns(child(0), { alive: () => true, group: () => null }), stillRuns({ pid: undefined, exitCode: null, signalCode: null }, reads(true, 1))];
    migCheck('a group counts as the command\'s own with its first process or what that left, never with a leader it cannot have', JSON.stringify(got) === JSON.stringify([true, true, false, false, false, true, false]), JSON.stringify(got));
  }

  // An apply whose first process exits while its worker applies: the worker is the apply. work: 2 s a name, its pid
  // and its start and end recorded. own: the worker in a session of its own, out of a group kill's reach.
  const workLog = path.join(migDb, 'work');
  const workSh = path.join(migDb, 'work.sh');
  put(workSh, `echo "start $$" >> ${sh(workLog)}; sleep 2; touch ${appliedDir}/"$1"; echo "end $$" >> ${sh(workLog)}; echo "APPLIED $1"\n`);
  const works = () => (existsSync(workLog) ? readFileSync(workLog, 'utf8').trim().split('\n').filter(Boolean) : []);
  const workSteps = () => works().map((l) => l.split(' ')[0]).join(' ');
  // A migrate that gives up on such a lock, in a project of its own: its 60 s run beside the cases below.
  const waitHome = path.join(qaHome, 'wait');
  const waitCo = path.join(tmp, 'wait-co');
  mkdirSync(waitCo);
  g(waitCo, 'init', '-q'); g(waitCo, 'commit', '-q', '--allow-empty', '-m', 'selftest');
  put(path.join(waitHome, 'qa.config.mjs'), `export default { project: 'wait', match: { path: ${JSON.stringify(waitCo)} }, app: { baseURL: 'http://localhost:3000', start: 'none', migrate: { pending: 'echo 001_a.sql', apply: 'f() { sleep 600 >/dev/null 2>&1 & echo "FAILED $1: boom"; exit 1; }; f' } }, data: { belowUiWrites: 'sandbox' }, login: null };\n`);
  const waitBase = (g(waitCo, 'rev-parse', 'HEAD').stdout || '').trim();
  const waitLeft = run('an apply fails and leaves a helper', ['migrate', waitBase], { cwd: waitCo, runs: 'home', code: 1, has: ['FAILED 001_a.sql: boom', 'stop it with: kill -TERM -'] });
  const waiter = spawn(process.execPath, [self, 'migrate', waitBase], { cwd: waitCo, env: { ...base, QA_HOME: qaHome } });
  const waited = { o: '' };
  waiter.stdout.on('data', (d) => { waited.o += d; });
  waited.done = new Promise((ok) => waiter.on('close', ok));
  // Nothing pending beside an apply that runs past the wait (60 s), in a project of its own, beside the cases below.
  const busyHome = path.join(qaHome, 'busy');
  const busyCo = path.join(tmp, 'busy-co');
  mkdirSync(busyCo);
  g(busyCo, 'init', '-q'); g(busyCo, 'commit', '-q', '--allow-empty', '-m', 'selftest');
  put(path.join(busyHome, 'qa.config.mjs'), `export default { project: 'busy', match: { path: ${JSON.stringify(busyCo)} }, app: { baseURL: 'http://localhost:3000', start: 'none', migrate: { pending: 'true', apply: 'true' } }, data: { belowUiWrites: 'sandbox' }, login: null };\n`);
  const busyApply = spawn('sleep', ['150'], { detached: true, stdio: 'ignore' });
  mkdirSync(path.join(busyHome, '.migrate.lock'));
  writeFileSync(path.join(busyHome, '.migrate.lock', 'owner'), JSON.stringify({ pid: process.pid, host: os.hostname(), token: 'busy', child: busyApply.pid, applying: true }));
  const busyT0 = Date.now();
  const busy = spawn(process.execPath, [self, 'migrate', (g(busyCo, 'rev-parse', 'HEAD').stdout || '').trim()], { cwd: busyCo, env: { ...base, QA_HOME: qaHome } });
  const busied = { o: '' };
  busy.stdout.on('data', (d) => { busied.o += d; });
  busied.done = new Promise((ok) => busy.on('close', ok));
  const ownSession = `${sh(process.execPath)} -e ${sh(`require("child_process").spawn("sh", [${JSON.stringify(workSh)}, process.argv[1]], { detached: true, stdio: "inherit" }).unref()`)}`;
  const leaving = { group: `f() { sh ${sh(workSh)} "$1" & exit 0; }; f`, own: ownSession, quiet: `f() { sh ${sh(workSh)} "$1" >/dev/null 2>&1 & exit 0; }; f` };
  const workReset = () => { migReset('001_a.sql'); rmSync(workLog, { force: true }); };
  const untilWork = async (n) => { const end = Date.now() + 15000; while (works().length < n && Date.now() < end) await new Promise((r) => setTimeout(r, 50)); };
  for (const [shape, sig, code] of [['group', 'SIGTERM', 143], ['group', 'SIGINT', 130], ['group', 'SIGHUP', 129], ['own', 'SIGTERM', 143]]) {
    workReset();
    const extra = { QA_SELFTEST_MIG_APPLY: leaving[shape], QA_SELFTEST_MIG_TIMEOUT: '20000' };
    const a = migSpawn(extra);
    await untilWork(1);
    await new Promise((r) => setTimeout(r, 300));
    // own: its worker is held for longer than migrate tries to stop it, so it outlives the stop.
    if (shape === 'own') try { process.kill(Number(works()[0].split(' ')[1]), 'SIGSTOP'); } catch { /* gone */ }
    a.child.kill(sig);
    const ra = await a.done;
    const first = Number(works()[0].split(' ')[1]);
    if (shape === 'group') {
      migCheck(`a migrate stopped by ${sig} after its launcher exited stops the worker too`, ra.code === code && !pidAlive(first) && ra.o().includes('; the apply command was stopped; the lock is released') && !existsSync(migLock), `exit ${ra.code}; worker ${pidAlive(first) ? 'still running' : 'gone'}; ${ra.o()}`);
    } else {
      migCheck('a migrate stopped while a worker outside its group still applies says so and keeps the lock', ra.code === code && pidAlive(first) && /a process it started outside its process group still runs and may still apply them; the lock stays until/.test(ra.o()) && lockState(migLock) === 'held', `exit ${ra.code}; worker ${pidAlive(first) ? 'still running' : 'gone'}; lock ${lockState(migLock)}; ${ra.o()}`);
      try { process.kill(first, 'SIGCONT'); } catch { /* gone */ }
      await untilWork(2);
      migCheck('   and the lock is free once its deadline is past', (() => { const o = lockOwner(migLock); writeLockOwner(migLock, { ...o, until: Date.now() - 1 }); return !!o && lockState(migLock) === 'stale'; })(), lockState(migLock));
    }
  }
  {
    // No signal: the launcher ends at once with nothing said, and a second migrate waits for the worker it left.
    workReset();
    const extra = { QA_SELFTEST_MIG_APPLY: leaving.quiet };
    const a = await migSpawn(extra).done;
    const b = await migSpawn(extra).done;
    migCheck('a migrate right after one whose apply left its worker running waits for it and applies nothing twice', a.code === 2 && /part of the apply command still runs in process group \d+ and may still be applying, so the lock stays while it does, until .* at most; wait until it ends, or, .*stop it with: kill -TERM -\d+$/.test(a.o()) && b.code === 0 && b.o() === 'none pending' && workSteps() === 'start end', `exits ${a.code}, ${b.code}; ${workSteps()}; ${a.o()} | ${b.o()}`);
    workReset();
    const t0 = Date.now();
    const c = await migSpawn({ QA_SELFTEST_MIG_APPLY: `${did}; f() { sleep 20 >/dev/null 2>&1 & did "$1"; }; f` }).done;
    migCheck('an apply that applied everything frees the lock, whatever it left running', c.code === 0 && !existsSync(migLock) && Date.now() - t0 < 15000, `exit ${c.code}; lock ${existsSync(migLock) ? 'left' : 'gone'}; ${c.o()}`);
  }
  {
    // After a FAILED too, what the apply left may be a worker its launcher gave up on: it is left alone, named at
    // once, and holds the lock, so nothing applies beside it.
    workReset();
    const a = await migSpawn({ QA_SELFTEST_MIG_APPLY: `f() { sleep 30 >/dev/null 2>&1 & echo $! > ${sh(workLog)}; echo "FAILED $1: boom"; exit 1; }; f` }).done;
    const helper = Number(readFileSync(workLog, 'utf8'));
    const group = Number((/kill -TERM -(\d+)$/.exec(a.o()) || [])[1]);
    migCheck('a FAILED apply that left something running leaves it, names it at once and keeps the lock', a.code === 1 && a.o().startsWith('FAILED 001_a.sql: boom\nnote: part of the apply command still runs in process group ') && pidAlive(helper) && group > 1 && pidAlive(group, true) && lockState(migLock) === 'held', `exit ${a.code}; helper ${pidAlive(helper) ? 'running' : 'gone'}; lock ${existsSync(migLock) ? 'left' : 'gone'}; ${a.o()}`);
    stopGroup(a.o());
    const end = Date.now() + 5000;
    while (pidAlive(helper) && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
    migCheck('   and its stop command frees the lock', lockState(migLock) !== 'held', lockState(migLock));
    workReset();
    const b = await migSpawn({ QA_SELFTEST_MIG_APPLY: `f() { sh ${sh(workSh)} "$1" >/dev/null 2>&1 & sleep 0.5; echo "FAILED $1: no answer in time"; exit 1; }; f` }).done;
    const c = await migSpawn({ QA_SELFTEST_MIG_APPLY: `sh ${sh(workSh)}` }).done;
    migCheck('a worker its launcher gave up on with FAILED never applies beside the next migrate', b.code === 1 && c.code === 0 && c.o() === 'none pending' && workSteps() === 'start end', `exits ${b.code}, ${c.code}; ${workSteps()}; ${b.o()} | ${c.o()}`);
  }
  {
    // Whose lock it is, once the migrate that took it is gone: named for the one that waits.
    migReset();
    const gone = spawnSync(process.execPath, ['-e', '']).pid;
    const group = spawn('sh', ['-c', 'sleep 30 & exit 0'], { detached: true, stdio: 'ignore' });
    await new Promise((ok) => group.on('exit', ok));
    const whole = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' });
    const owned = (o) => { mkdirSync(migLock, { recursive: true }); writeLockOwner(migLock, { pid: gone, host: os.hostname(), token: 'x', ...o }); return lockGroup(migLock); };
    const got = [owned({ child: group.pid }), owned({ child: whole.pid }), owned({ child: group.pid, pid: process.pid }), owned({ child: gone })];
    owned({ child: whole.pid });
    const past = new Date(Date.now() - 60000);
    utimesSync(path.join(migLock, 'owner'), past, past);
    got.push(lockGroup(migLock));
    migCheck('a lock whose owner is gone names the group that keeps it, never a live owner\'s or a stranger\'s', JSON.stringify(got) === JSON.stringify([group.pid, whole.pid, null, null, null]), `${JSON.stringify(got)}; want ${group.pid}, ${whole.pid}`);
    for (const c of [group, whole]) try { process.kill(-c.pid, 'SIGKILL'); } catch { /* gone */ }
  }
  {
    // TERM, then KILL before the stop is over, with a worker outside the group: the lock already stands for it.
    workReset();
    const a = migSpawn({ QA_SELFTEST_MIG_APPLY: ownSession, QA_SELFTEST_MIG_TIMEOUT: '20000' });
    await untilWork(1);
    await new Promise((r) => setTimeout(r, 300));
    const worker = Number(works()[0].split(' ')[1]);
    try { process.kill(worker, 'SIGSTOP'); } catch { /* gone */ }
    a.child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 1000));
    a.child.kill('SIGKILL');
    await a.done;
    migCheck('a migrate killed while it stops keeps the lock for a worker outside its group', pidAlive(worker) && lockState(migLock) === 'held', `worker ${pidAlive(worker) ? 'running' : 'gone'}; lock ${lockState(migLock)}`);
    try { process.kill(worker, 'SIGKILL'); } catch { /* gone */ }
    migReset();
  }
  {
    workReset();
    const t0 = Date.now();
    const holder = path.join(migDb, 'holder');
    const a = await migSpawn({ QA_SELFTEST_MIG_APPLY: `f() { ${sh(process.execPath)} -e ${sh(`const c = require("child_process").spawn("sleep", ["25"], { detached: true, stdio: "inherit" }); require("fs").writeFileSync(${JSON.stringify(holder)}, String(c.pid)); c.unref()`)}; }; f`, QA_SELFTEST_MIG_TIMEOUT: '1500' }).done;
    const secs = Math.round((Date.now() - t0) / 1000);
    migCheck('the time limit ends migrate though a process outside the group holds the output, and the lock stays', a.code === 2 && secs < 15 && /timed out with 1 not applied .* outside its process group still runs .* the lock stays until/.test(a.o()) && lockState(migLock) === 'held', `exit ${a.code} after ${secs} s; lock ${lockState(migLock)}; ${a.o()}`);
    try { process.kill(Number(readFileSync(holder, 'utf8')), 'SIGKILL'); } catch { /* gone */ }
  }
  migReset();

  // The checkout under migrate: base adds 001, feature 002, other 011, plain nothing, and late is the base moved on
  // (010) merged into feature. QA_SELFTEST_AT: the pending call (1, 2) or the apply (apply) that runs QA_SELFTEST_DO
  // once it has printed, as another terminal would.
  {
    const co = path.join(tmp, 'move-co');
    const home = path.join(qaHome, 'move');
    const w = (f, t = 'x\n') => put(path.join(co, f), t);
    const gc = (...a) => (g(co, ...a).stdout || '').trim();
    const add = (f) => { w(f); gc('add', '-A'); gc('commit', '-q', '-m', f); };
    mkdirSync(co, { recursive: true });
    gc('init', '-q');
    gc('checkout', '-q', '-b', 'trunk');
    add('db/001_base.sql');
    const at = gc('rev-parse', 'HEAD');
    gc('branch', 'plain');
    gc('checkout', '-q', '-b', 'other'); add('db/011_other.sql');
    gc('checkout', '-q', 'trunk'); add('db/010_held.sql');
    gc('checkout', '-q', '-b', 'feature', at); add('db/002_feature.sql');
    const head = gc('rev-parse', 'HEAD');
    gc('branch', 'same');
    gc('checkout', '-q', '-b', 'late'); gc('merge', '-q', '--no-edit', 'trunk');
    gc('checkout', '-q', 'feature');
    const recorded = path.join(tmp, 'move-db');
    const n = path.join(tmp, 'move-n');
    const pend = path.join(tmp, 'move-pending.sh');
    const appl = path.join(tmp, 'move-apply.sh');
    put(pend, `echo x >> ${sh(n)}; { git diff --no-renames --name-only --diff-filter=A "$QA_BASE" -- ':(glob)db/*.sql'; git ls-files --others --exclude-standard -- ':(glob)db/*.sql'; } | while read -r f; do f=$(basename "$f"); [ -e ${sh(recorded)}/"$f" ] || echo "$f"; done
[ "$QA_SELFTEST_AT" = "$(($(wc -l < ${sh(n)})))" ] && eval "$QA_SELFTEST_DO" >/dev/null 2>&1; exit 0\n`);
    put(appl, `for f in "$@"; do [ -f "db/$f" ] || { echo "FAILED $f: no such file"; exit 1; }; touch ${sh(recorded)}/"$f"; echo "APPLIED $f"; [ "$QA_SELFTEST_AT" = apply ] && sleep 0.5 && eval "$QA_SELFTEST_DO" >/dev/null 2>&1; done; exit 0\n`);
    put(path.join(home, 'qa.config.mjs'), `export default { project: 'move', match: { path: ${JSON.stringify(co)} }, app: { baseURL: 'http://localhost:3000', start: 'none', migrate: { pending: ${JSON.stringify(`sh ${sh(pend)}`)}, apply: ${JSON.stringify(`sh ${sh(appl)}`)} } }, data: { belowUiWrites: 'sandbox' }, login: null };\n`);
    const moves = (name, { when = '', then = '', args = [], code = 2, has, applied = '', on = 'feature' }) => {
      for (const d of [recorded, n]) rmSync(d, { recursive: true, force: true });
      mkdirSync(recorded);
      gc('checkout', '-q', on);
      const o = run(name, ['migrate', at, ...args], { cwd: co, runs: 'home', extra: { QA_SELFTEST_AT: when, QA_SELFTEST_DO: then }, code, has });
      const got = readdirSync(recorded).sort().join(' ');
      migCheck(`${name}: what was applied`, got === applied, `applied ${got || 'nothing'}; want ${applied || 'nothing'}`);
      gc('checkout', '-q', 'feature');
      return o;
    };
    const switched = ['UNKNOWN the checkout moved while migrate ran: it was feature at ', 'nothing applied'];
    moves('migrate applies the run\'s branch with its commit as --head', { args: ['--head', head], code: 0, has: ['APPLIED 002_feature.sql'], applied: '002_feature.sql' });
    moves('   and with a short sha of it', { args: ['--head', head.slice(0, 7)], code: 0, has: ['APPLIED 002_feature.sql'], applied: '002_feature.sql' });
    moves('   and with the short sha of a small core.abbrev', { args: ['--head', head.slice(0, 4)], code: 0, has: ['APPLIED 002_feature.sql'], applied: '002_feature.sql' });
    moves('migrate on another branch than the run\'s applies nothing', { on: 'other', args: ['--head', head], has: [`UNKNOWN the checkout is not the one the run tests: the run recorded ${head.slice(0, 9)}, now it is other at `, 'nothing applied'] });
    moves('a dry run on another branch lists nothing', { on: 'other', args: ['--head', head, '--dry-run'], has: ['UNKNOWN the checkout is not the one the run tests'] });
    moves('a switch between the two reads applies nothing', { when: '1', then: 'git checkout -q other', has: [...switched, 'now it is other at '] });
    moves('a switch to a branch that adds none is not none pending', { when: '1', then: 'git checkout -q plain', has: switched });
    moves('a switch during the second read applies nothing', { when: '2', then: 'git checkout -q other', has: switched });
    moves('the base merged in between the two reads applies nothing', { when: '1', then: 'git reset -q --hard late', has: switched });
    gc('reset', '-q', '--hard', head);
    moves('another name of the same commit is the same code', { when: '1', then: 'git checkout -q same', code: 0, has: ['APPLIED 002_feature.sql'], applied: '002_feature.sql' });
    moves('a name the second list gained applies nothing', { when: '1', then: 'echo x > db/003_new.sql', has: ['UNKNOWN the pending list gained 003_new.sql while migrate ran', 'nothing applied'] });
    rmSync(path.join(co, 'db/003_new.sql'), { force: true });
    rmSync(path.join(home, 'migrations.log'), { force: true });
    moves('a switch once all was applied is still exit 0', { when: 'apply', then: 'git checkout -q other', code: 0, has: ['APPLIED 002_feature.sql'], applied: '002_feature.sql' });
    migCheck('the log names the commit that was applied', (readFileSync(path.join(home, 'migrations.log'), 'utf8').split('\t')[1] || '-').startsWith(head.slice(0, 7)), readFileSync(path.join(home, 'migrations.log'), 'utf8').trim());
    w('db/003_more.sql');
    gc('add', '-A'); gc('commit', '-q', '-m', 'more');
    moves('a file a switch took away during apply is no failure of the branch', { when: 'apply', then: 'git checkout -q other', has: ['APPLIED 002_feature.sql', 'UNKNOWN the checkout moved while migrate ran: ', 'what apply said of 003_more.sql proves nothing'], applied: '002_feature.sql' });
    {
      const two = gc('rev-parse', 'HEAD');
      // red holds the same two names with another text: what a switch between two files makes apply read.
      gc('checkout', '-q', '-b', 'red', at); w('db/002_feature.sql', 'red\n'); w('db/003_more.sql', 'red\n'); gc('add', '-A'); gc('commit', '-q', '-m', 'red');
      gc('checkout', '-q', 'feature');
      const state = () => readFileSync(path.join(home, 'migrations.log'), 'utf8').trim().split('\n').slice(-2).map((l) => l.split('\t').slice(1, 4).join(' ')).join('; ');
      const both = '002_feature.sql 003_more.sql';
      const unsure = ['APPLIED 002_feature.sql', 'UNKNOWN what the database holds of 003_more.sql: '];
      moves('a file read from another branch is no plain success', { when: 'apply', then: 'git checkout -q red', has: unsure, applied: both });
      moves('   nor once the run\'s branch is back', { when: 'apply', then: 'git checkout -q $([ $(git branch --show-current) = red ] && echo feature || echo red)', has: unsure, applied: both });
      migCheck('   and the log says so', /applied 002_feature\.sql; \w+ applied, its file changed 003_more\.sql$/.test(state()), state());
      run('   and so does the next migrate, beside none pending', ['migrate', at], { cwd: co, runs: 'home', has: ['none pending', 'note: 003_more.sql was applied at ', ' --settle 003_more.sql; else undo it by hand and run migrate again'] });
      // The base took that migration in (the same tip, the same database): the database holds what it held.
      run('   and one whose base took that migration in', ['migrate', two], { cwd: co, runs: 'home', has: ['none pending', 'note: 003_more.sql was applied at ', " --settle 003_more.sql; else put its file's text in the database by hand (migrate never applies a migration the base holds), then run that command"] });
      {
        // A doubt logged before lines named their files is said wherever migrate runs, until it is settled.
        const log = path.join(home, 'migrations.log');
        const lines = readFileSync(log, 'utf8');
        writeFileSync(log, `${new Date().toISOString()}\tabc1234\tapplied, its file changed\t003_more.sql\n`);
        run('   and so does an older line of it, which names no file', ['migrate', two], { cwd: co, runs: 'home', has: ['none pending', 'note: 003_more.sql was applied at ', "else put its file's text in the database by hand"] });
        run('   which settles from the checkout\'s file, though the base holds it', ['migrate', two, '--settle', '003_more.sql'], { cwd: co, runs: 'home', has: ['SETTLED 003_more.sql: '] });
        writeFileSync(log, lines);
      }
      w('db/004_next.sql');
      run('   and one that applies a newer migration', ['migrate', at], { cwd: co, runs: 'home', has: ['APPLIED 004_next.sql', 'note: 003_more.sql was applied at '] });
      rmSync(path.join(recorded, '004_next.sql'), { force: true });
      const worked = readFileSync(appl, 'utf8');
      put(appl, 'echo "FAILED $1: no such column"; exit 1\n');
      run('   and a failure beside it is not the branch\'s', ['migrate', at], { cwd: co, runs: 'home', code: 2, has: ['UNKNOWN whether 004_next.sql fails by itself: ', 'another text of 003_more.sql', 'FAILED 004_next.sql: no such column'] });
      writeFileSync(path.join(home, 'migrations.log'), '');
      const alone = run('   until its line in the log is deleted', ['migrate', at], { cwd: co, runs: 'home', code: 1, has: ['FAILED 004_next.sql: no such column'] });
      migCheck('   and then no note names it', !String(alone).includes('003_more.sql'), alone);
      put(appl, worked);
      rmSync(path.join(co, 'db/004_next.sql'), { force: true });
      moves('a failure of a file that changed meanwhile is not the branch\'s', { when: 'apply', then: 'rm -f db/003_more.sql', has: ['UNKNOWN the migration files changed while migrate ran: 003_more.sql'], applied: '002_feature.sql' });
      gc('checkout', '-q', '--', 'db');
      // Written after its APPLIED line: the database holds the text apply read, the branch another one now.
      writeFileSync(path.join(home, 'migrations.log'), '');
      moves('a file written after its APPLIED line leaves the database in doubt', { when: 'apply', then: '[ -e db/.once ] || { echo units > db/002_feature.sql; touch db/.once; }', has: ['APPLIED 002_feature.sql', 'APPLIED 003_more.sql', 'UNKNOWN what the database holds of 002_feature.sql: apply applied it, but its file changed after that'], applied: both });
      rmSync(path.join(co, 'db/.once'), { force: true });
      run('   and the next migrate says so', ['migrate', at], { cwd: co, runs: 'home', has: ['none pending', 'note: 002_feature.sql was applied at ', 'from another text than its file holds now'] });
      w('db/004_next.sql');
      put(appl, 'echo "FAILED $1: no such column"; exit 1\n');
      run('   and a failure beside it is not the branch\'s', ['migrate', at], { cwd: co, runs: 'home', code: 2, has: ['UNKNOWN whether 004_next.sql fails by itself: ', 'another text of 002_feature.sql'] });
      put(appl, worked);
      rmSync(path.join(co, 'db/004_next.sql'), { force: true });
      gc('checkout', '-q', '--', 'db');
      {
        const o = run('   until the file holds the text apply read again', ['migrate', at], { cwd: co, runs: 'home', has: ['none pending'] });
        migCheck('   and then no note names it', !String(o).includes('002_feature.sql'), o);
      }
      // Two in doubt: each is compared and settled by its own command, never both by one.
      moves('two files written after their APPLIED lines get one command each', { when: 'apply', then: 'echo units >> db/$f', has: ['UNKNOWN what the database holds of 002_feature.sql, 003_more.sql: ', 'for each of them, compare what the database holds of it with its file, and only when they agree run its own command (for 002_feature.sql: ', ' --settle 002_feature.sql; for 003_more.sql: ', ' --settle 003_more.sql); else undo it by hand and run migrate again'], applied: both });
      gc('checkout', '-q', '--', 'db');
      w('db/002_feature.sql', 'x  \r\n\r\n');
      {
        const o = run('line endings and blanks at line ends written to an applied migration change no text', ['migrate', at], { cwd: co, runs: 'home', has: ['none pending'] });
        migCheck('   so no note names it', !String(o).includes('002_feature.sql'), o);
      }
      w('db/002_feature.sql', '-- reviewed\nx\n');
      run('a comment written to an applied migration is a doubt', ['migrate', at], { cwd: co, runs: 'home', has: ['note: 002_feature.sql was applied at ', `--settle 002_feature.sql; else undo it by hand and run migrate again`] });
      run('   which the person who compared the two settles', ['migrate', at, '--settle', '002_feature.sql'], { cwd: co, runs: 'home', has: ['SETTLED 002_feature.sql: '] });
      {
        const o = run('   and then no note names it', ['migrate', at], { cwd: co, runs: 'home', has: ['none pending'] });
        migCheck('   not even one', !String(o).includes('002_feature.sql'), o);
      }
      w('db/002_feature.sql', '-- again\nx\n');
      run('   and a later edit is a doubt again', ['migrate', at], { cwd: co, runs: 'home', has: ['note: 002_feature.sql was settled at ', 'from another text than its file holds now'] });
      run('a name the log has no line for is not settled', ['migrate', at, '--settle', '009_none.sql'], { cwd: co, runs: 'home', code: 2, has: ['has no line for 009_none.sql, so there is nothing to settle'] });
      gc('checkout', '-q', '--', 'db');
      // A line that never said applied (stopped, or no word from apply) is no proof the database holds it.
      writeFileSync(path.join(home, 'migrations.log'), `${new Date().toISOString()}\tabc1234\tinterrupted\t002_feature.sql\tmigrate was stopped by SIGTERM while apply ran\tsha256:0\tfiles:["db/002_feature.sql"]\n`);
      run('a recorded migration stopped on, whose file holds another text, may have been applied', ['migrate', at], { cwd: co, runs: 'home', has: ['note: 002_feature.sql may have been applied at ', 'from another text than its file holds now'] });
      {
        // Stopped after apply recorded it but before its APPLIED line, its file written meanwhile and put back.
        for (const d of [recorded, n]) rmSync(d, { recursive: true, force: true });
        mkdirSync(recorded);
        writeFileSync(path.join(home, 'migrations.log'), '');
        const keep = path.join(tmp, 'move-keep');
        const at2 = path.join(tmp, 'move-stop-at');
        put(appl, `for f in "$@"; do cp db/$f ${sh(keep)}; echo units > db/$f; touch ${sh(recorded)}/"$f"; cp ${sh(keep)} db/$f; touch ${sh(at2)}; sleep 30; echo "APPLIED $f"; done\n`);
        const c = spawn(process.execPath, [self, 'migrate', at], { cwd: co, env: { ...base, QA_HOME: qaHome } });
        const done = new Promise((ok) => c.on('close', ok));
        const end = Date.now() + 15000;
        while (!existsSync(at2) && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
        c.kill('SIGTERM');
        const code = await done;
        put(appl, worked);
        const logged = readFileSync(path.join(home, 'migrations.log'), 'utf8');
        migCheck('a migrate stopped before the APPLIED line of a file written meanwhile logs the doubt', code === 143 && /\tinterrupted, its file changed\t002_feature\.sql\t/.test(logged), `exit ${code}; ${logged.trim()}`);
        run('   and the next migrate says so', ['migrate', at], { cwd: co, runs: 'home', has: ['APPLIED 003_more.sql', 'note: 002_feature.sql may have been applied at '] });
        for (const f of [keep, at2]) rmSync(f, { force: true });
      }
      w('db/003_more.sql', 'edited\n');
      moves('a commit and a schema dump during apply change nothing', { when: 'apply', then: 'echo x > db/schema.txt; git -c user.name=selftest -c user.email=selftest@example.test -c commit.gpgsign=false commit -q --no-verify --allow-empty -m meanwhile', code: 0, has: ['APPLIED 003_more.sql'], applied: both });
      migCheck('   and the commits were made, one after each file', gc('rev-list', '--count', `${two}..HEAD`) === '2', gc('log', '--oneline', '-4'));
      rmSync(path.join(co, 'db/schema.txt'), { force: true });
      moves('   and so does a file named by a part of a migration\'s name', { when: 'apply', then: 'mkdir -p marks; date > marks/002; date > marks/003', code: 0, has: ['APPLIED 003_more.sql'], applied: both });
      put(path.join(co, 'marks/003'), 'x\n');
      const stems = readFileSync(pend, 'utf8');
      put(pend, '[ -e "$QA_SELFTEST_DB/003_more" ] || echo 003_more\n');
      const worked2 = readFileSync(appl, 'utf8');
      put(appl, 'touch "$QA_SELFTEST_DB/$1"; date >> marks/003; eval "$QA_SELFTEST_DO"; echo "APPLIED $1"; eval "$QA_SELFTEST_THEN"; exit 0\n');
      const stem = (name, more, code, has) => { rmSync(path.join(recorded, '003_more'), { force: true }); return run(name, ['migrate', at], { cwd: co, runs: 'home', extra: { QA_SELFTEST_DB: recorded, ...more }, code, has }); };
      stem('   nor a marker file per version, for a name without an extension', {}, 0, ['APPLIED 003_more']);
      stem('   whose own file is still watched', { QA_SELFTEST_DO: 'echo y >> db/003_more.sql' }, 2, ['UNKNOWN what the database holds of 003_more: ', '--settle 003_more; else undo it by hand']);
      stem('a file that changed stays in doubt when apply says both words', { QA_SELFTEST_DO: 'echo z >> db/003_more.sql', QA_SELFTEST_THEN: 'echo "FAILED $1: late"' }, 2, ['UNKNOWN the apply command printed both']);
      run('   and the next migrate says so', ['migrate', at], { cwd: co, runs: 'home', extra: { QA_SELFTEST_DB: recorded }, has: ['none pending', 'note: 003_more was applied at '] });
      put(pend, stems);
      put(appl, worked2);
      rmSync(path.join(co, 'marks'), { recursive: true, force: true });
      gc('checkout', '-q', '--', 'db');
      gc('reset', '-q', '--hard', two);
    }
    {
      // A stop that comes in while the loader runs git between the second read and the apply: no apply.
      for (const d of [recorded, n]) rmSync(d, { recursive: true, force: true });
      mkdirSync(recorded);
      const slow = path.join(tmp, 'slow-git');
      const inGit = path.join(tmp, 'slow-git-in');
      const git0 = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8', env: base }).stdout.trim();
      put(path.join(slow, 'git'), `#!/bin/sh\nif [ "$1" = ls-tree ] && [ "$(wc -l < ${sh(n)})" -ge 2 ]; then touch ${sh(inGit)}; sleep 1; fi\nexec ${sh(git0)} "$@"\n`);
      chmodSync(path.join(slow, 'git'), 0o755);
      const c = spawn(process.execPath, [self, 'migrate', at], { cwd: co, env: { ...base, QA_HOME: qaHome, PATH: `${slow}${path.delimiter}${base.PATH}` } });
      let o = '';
      c.stdout.on('data', (d) => { o += d; });
      const done = new Promise((ok) => c.on('close', ok));
      const end = Date.now() + 15000;
      while (!existsSync(inGit) && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
      c.kill('SIGTERM');
      const code = await done;
      migCheck('a stop between the second read and the apply starts no apply', existsSync(inGit) && code === 143 && !readdirSync(recorded).length && o.trim() === 'UNKNOWN migrate was stopped by SIGTERM; the lock is released', `exit ${code}; applied ${readdirSync(recorded).join(' ') || 'nothing'}; ${o.trim()}`);
    }
    // The same with a helper left: the line that says the checkout moved names it too.
    stopGroup(moves('a helper left by an apply the checkout moved under is named', { when: 'apply', then: 'git checkout -q other; sleep 60 &', has: ['UNKNOWN the checkout moved while migrate ran: ', 'part of the apply command still runs in process group ', 'stop it with: kill -TERM -'], applied: '002_feature.sql' }));
    rmSync(path.join(home, '.migrate.lock'), { recursive: true, force: true });
    for (const bad of [['--head'], ['--head', 'feature'], ['--head', '--dry-run'], ['--settle'], ['--settle', '-x'], ['--settle', '002_feature.sql', '--dry-run']]) run(`migrate ${bad.join(' ')} is a usage error`, ['migrate', at, ...bad], { cwd: co, runs: '', code: 64, has: ['usage: qa-config.mjs migrate <base sha> [--head <sha>] [--dry-run]'] });
    rmSync(home, { recursive: true, force: true });
  }

  // A name the base holds is never applied, whatever pending prints; one the branch adds under the same name is.
  {
    const co = path.join(tmp, 'held-co');
    const home = path.join(qaHome, 'held');
    for (const f of ['db/001_base.sql', 'db/init/readme.md', 'api/V2/x.ts', 'db/with space/007 odd name.sql', 'svc-a/0001_init.sql', 'prisma/20260101_old/migration.sql', 'docs/20260103/readme.md']) put(path.join(co, f), 'x\n');
    g(co, 'init', '-q'); g(co, 'add', '-A'); g(co, 'commit', '-q', '-m', 'base');
    const at = (g(co, 'rev-parse', 'HEAD').stdout || '').trim();
    g(co, 'rm', '-q', '--cached', 'db/001_base.sql');
    for (const f of ['db/migrations/init.sql', 'db/V2__b.sql', 'db/001_base.sql.bak', 'svc-b/0001_init.sql', 'db/002_new.sql', 'db/20260103_add.sql', 'prisma/20260104_new/migration.sql']) put(path.join(co, f), 'y\n');
    const lists = (...names) => put(path.join(home, 'qa.config.mjs'), `export default { project: 'held', match: { path: ${JSON.stringify(co)} }, app: { baseURL: 'http://localhost:3000', start: 'none', migrate: { pending: ${JSON.stringify(`printf '%s\\n' ${names.map(sh).join(' ')}`)}, apply: ${JSON.stringify(`f() { for n in "$@"; do echo "APPLIED $n"; done; }; f`)} } }, data: { belowUiWrites: 'sandbox' }, login: null };\n`);
    const dry = (name, want, left) => {
      const o = run(name, ['migrate', at, '--dry-run'], { cwd: co, runs: 'home', has: left ? [`note: left out ${left}: the base holds `] : [] });
      const got = o.split('\n').filter((l) => l.startsWith('PENDING ')).map((l) => l.slice(8)).join(' ');
      migCheck(`${name}: the list`, got === want && (left || !o.includes('note: left out')), o.trim());
    };
    lists('001_base.sql', '002_new.sql', '0001_init.sql', '20260101_old', '20260104_new');
    dry('migrate leaves out a file and a folder the base holds and the branch does not add', '002_new.sql 0001_init.sql 20260104_new', '001_base.sql, 20260101_old');
    lists('db/001_base.sql', 'db/002_new.sql', 'svc-a/0001_init.sql', 'svc-b/0001_init.sql');
    dry('   and the same for names that are paths', 'db/002_new.sql svc-b/0001_init.sql', 'db/001_base.sql, svc-a/0001_init.sql');
    lists('20260102', '20260103', '99_unknown.sql');
    dry('   and leaves alone a bare version and a name neither holds', '20260102 20260103 99_unknown.sql', '');
    lists('init', 'V2', '001_base.sql');
    dry('   and keeps a name without its extension that is also a folder of the base', 'init V2', '001_base.sql');
    lists('001_base.sql');
    const o = run('   and says none pending when nothing else is left', ['migrate', at], { cwd: co, runs: 'home', has: ['none pending', 'note: left out 001_base.sql'] });
    migCheck('   with one note', o.split('note: left out').length === 2, o.trim());
    rmSync(home, { recursive: true, force: true });
  }

  {
    const code = await waited.done;
    const group = (/kill -TERM -(\d+)/.exec(waitLeft) || [])[1];
    migCheck('a migrate that gives up on a lock an earlier apply\'s leftover keeps names its group, the same deadline and the stop command', code === 2 && waited.o.startsWith(`UNKNOWN what the apply of an earlier migrate left running, process group ${group}, holds `) && (/ until (.*) at most; nothing applied; /.exec(waited.o) || [])[1] === (/ until (.*) at most; /.exec(waitLeft) || [0, '-'])[1] && waited.o.trim().endsWith(`stop it with: kill -TERM -${group}`), `exit ${code}; ${waited.o.trim()}`);
    stopGroup(waitLeft);
    rmSync(waitHome, { recursive: true, force: true });
  }
  {
    const code = await busied.done;
    const secs = Math.round((Date.now() - busyT0) / 1000);
    migCheck('with nothing pending beside an apply that runs past the wait, migrate says what is true', code === 2 && secs >= 55 && busied.o.startsWith('UNKNOWN another migrate of this project still applies (') && busied.o.includes('nothing is pending here, but what it finds is not logged yet'), `exit ${code} after ${secs} s; ${busied.o.trim()}`);
    try { process.kill(-busyApply.pid, 'SIGKILL'); } catch { /* gone */ }
    rmSync(busyHome, { recursive: true, force: true });
  }

  // A section that is no object: check names it, and the commands a run reads exit 5, never 1.
  {
    const co = path.join(tmp, 'shape-co');
    const home = path.join(qaHome, 'shape');
    mkdirSync(co, { recursive: true });
    g(co, 'init', '-q'); g(co, 'commit', '-q', '--allow-empty', '-m', 'base');
    const at = (g(co, 'rev-parse', 'HEAD').stdout || '').trim();
    const sections = { app: { baseURL: 'http://localhost:3000', start: 'none', migrate: { pending: 'echo 001_a.sql', apply: 'f() { echo APPLIED $1; }; f' } }, data: { belowUiWrites: 'sandbox' } };
    const write = (over) => put(path.join(home, 'qa.config.mjs'), `export default ${JSON.stringify({ project: 'shape', match: { path: co }, login: null, ...sections, ...over })};\n`);
    for (const key of Object.keys(SECTIONS)) for (const bad of [null, 'x']) {
      write({ [key]: bad });
      run(`check names ${key}: ${JSON.stringify(bad)}`, ['check'], { cwd: co, runs: 'home', code: 1, has: [`${key}: ${SECTIONS[key]}`] });
      run('   and where says so beside its answer', ['where'], { cwd: co, runs: 'home', has: [`note: ${key} in `] });
      if (bad === null) for (const c of [['migrate', at], ['health']]) run(`   and ${c[0]} exits 5`, c, { cwd: co, runs: 'home', code: 5, has: ['has problems', `${key}: `] });
    }
    write({});
    mkdirSync(path.join(home, 'migrations.log'));
    run('a log migrate cannot write is a note, never a failed migration', ['migrate', at], { cwd: co, runs: 'home', has: ['APPLIED 001_a.sql', 'note: ', 'could not be written'] });
    rmSync(home, { recursive: true, force: true });
  }

  // The request guard follows redirects itself and checks each hop before it is sent. A stand-in for
  // Playwright's request context records what would have been sent; nothing is.
  const app = 'http://localhost:3000';
  const routes = {
    [`${app}/a`]: [302, '/b'], [`${app}/b`]: [307, 'http://127.0.0.1:3001/c'], 'http://127.0.0.1:3001/c': [200],
    [`${app}/out`]: [302, 'https://example.com/x'], [`${app}/dotted`]: [302, 'http://localhost.:3000/sink'],
    [`${app}/loop`]: [302, '/loop'], [`${app}/see-other`]: [303, '/done'], [`${app}/keep`]: [308, '/done'], [`${app}/done`]: [200],
  };
  let sent = [];
  const send = (method) => async (u, o = {}) => {
    const href = new URL(u, `${app}/`).href;
    sent.push({ href, method: method || (o.method || 'GET').toUpperCase(), o });
    const [status, location] = routes[href] || [404];
    return { status: () => status, headers: () => (location ? { location } : {}), url: () => href, dispose: async () => {} };
  };
  const fakeRequest = { get: send('GET'), post: send('POST'), fetch: send(null), dispose: async () => {} };
  const guarded = () => { sent = []; const st = { violation: null }; return { st, req: guardRequest(fakeRequest, app, st) }; };
  const same = (name, ok, detail) => { if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${detail}`); } };
  const outcome = async (p) => { try { return { res: await p }; } catch (e) { return { error: e.message }; } };
  {
    const { st, req } = guarded();
    const { res, error } = await outcome(req.get('/a', { headers: { Authorization: 'Bearer t', Cookie: 'a=1' } }));
    same('a redirect chain on this machine is followed', !error && res.status() === 200 && res.url() === 'http://127.0.0.1:3001/c' && sent.length === 3 && !st.violation, error || sent.map((s) => s.href).join(' > '));
    same('every hop goes out with maxRedirects 0', sent.every((s) => s.o.maxRedirects === 0), JSON.stringify(sent.map((s) => s.o.maxRedirects)));
    same('the cookie header is dropped on a hop', sent.slice(1).every((s) => !Object.keys(s.o.headers || {}).some((k) => k.toLowerCase() === 'cookie')), JSON.stringify(sent[1]?.o.headers));
    same('authorization stays on the same origin and is dropped on another', (sent[1]?.o.headers || {}).Authorization === 'Bearer t' && !('Authorization' in (sent[2]?.o.headers || {})), JSON.stringify(sent.map((s) => s.o.headers)));
  }
  {
    const { st, req } = guarded();
    const { error } = await outcome(req.get('/out'));
    same('a redirect off this machine is refused before it is sent', !!error && sent.length === 1 && st.violation === 'example.com', `${error}; sent ${sent.map((s) => s.href).join(', ')}; violation ${st.violation}`);
  }
  {
    const { st, req } = guarded();
    const { error } = await outcome(req.get('/dotted'));
    same('a redirect to a host spelling the rule refuses is refused', !!error && sent.length === 1 && st.violation === 'localhost.:3000', `${error}; violation ${st.violation}`);
  }
  {
    const { st, req } = guarded();
    const { error } = await outcome(req.get('https://example.com/direct'));
    same('a request off this machine is refused with nothing sent', !!error && sent.length === 0 && st.violation === 'example.com', `${error}; sent ${sent.length}`);
  }
  {
    const { req } = guarded();
    const { error } = await outcome(req.get('/loop'));
    same('a redirect loop stops at 20 redirects', error === 'Max redirect count exceeded' && sent.length === 21, `${error}; sent ${sent.length}`);
    const second = guarded();
    const capped = await outcome(second.req.get('/loop', { maxRedirects: 2 }));
    same("the call's own maxRedirects is the limit", capped.error === 'Max redirect count exceeded' && sent.length === 3, `${capped.error}; sent ${sent.length}`);
  }
  {
    const { req } = guarded();
    const { res, error } = await outcome(req.get('/out', { maxRedirects: 0 }));
    same('maxRedirects 0 returns the redirect itself and follows nothing', !error && res.status() === 302 && sent.length === 1, `${error}; sent ${sent.length}`);
  }
  {
    const { req } = guarded();
    const { res, error } = await outcome(req.post('/see-other', { data: { a: 1 }, headers: { 'Content-Type': 'application/json' } }));
    same('a POST answered 303 goes on as a GET with no body or content type', !error && res.status() === 200 && sent[1]?.method === 'GET' && sent[1].o.data === undefined && !('Content-Type' in (sent[1].o.headers || {})), `${error}; ${JSON.stringify(sent[1])}`);
  }
  {
    const { req } = guarded();
    const { res, error } = await outcome(req.post('/keep', { data: { a: 1 } }));
    same('a POST answered 308 goes on as a POST with its body', !error && res.status() === 200 && sent[1]?.method === 'POST' && sent[1].o.data?.a === 1, `${error}; ${JSON.stringify(sent[1])}`);
  }
  {
    const { req } = guarded();
    const { res, error } = await outcome(req.get('/done'));
    same('a local request with no redirect is sent once', !error && res.status() === 200 && sent.length === 1, `${error}; sent ${sent.length}`);
  }

  if (good) rmSync(tmp, { recursive: true, force: true });
  else console.log(`the self-test's files are kept in ${tmp}`);
  console.log(`SELFTEST: ${good ? 'ok' : 'FAILED'}`);
  return good ? 0 : 1;
}
// sync: leave out to here

// ---------- main ----------

const CONFIG_EXIT = {
  where: { none: 3, many: 4, broken: 1 },
  get: { none: 3, many: 4, broken: 1 },
  check: { none: 3, many: 4, broken: 1 },
  health: { none: 5, many: 5, broken: 5 },
  smoke: { none: 5, many: 5, broken: 5 },
  login: { none: 5, many: 5, broken: 5 },
  served: { none: 5, many: 5, broken: 5 },
  migrate: { none: 5, many: 5, broken: 5 },
  start: { none: 5, many: 5, broken: 5 },
};

// The options each command takes (USAGE). Any other word that starts with -- is a usage error, never
// ignored, so a mistyped --dry-run cannot write. So is a word that starts with one -, such as -n, except for
// the commands whose argument may start with one (a user id, a key path: LOOSE_FLAGS). A bare -- ends the
// options: every word after it is an argument. MAX_ARGS: the most arguments each command takes; more is a
// usage error too.
const LOOSE_FLAGS = ['smoke', 'login', 'get'];
const MAX_ARGS = { where: 0, get: 1, check: 0, browsers: 0, health: 0, smoke: 1, login: 1, served: Infinity, migrate: 1, start: 0, approve: 0, tidy: Infinity };
const COMMAND_FLAGS = {
  where: [], get: [], check: [], browsers: ['--json'], health: [], smoke: [], login: ['--state'], served: [],
  migrate: ['--head', '--dry-run', '--settle'], start: ['--log', '--asked'], approve: [], tidy: ['--dry-run'],
};

async function main(argv) {
  const [cmd, ...rest] = argv;
  // served takes no flags: its text is what the branch added, and may start with -- (a CSS custom
  // property), so every word after it is an argument.
  const plain = cmd === 'served';
  const flags = [];
  const args = [];
  let stateFile = null;
  let logFile = null;
  let runHead = null;
  const settles = [];
  let ended = plain;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!ended && a === '--') { ended = true; continue; }
    if (ended || !a.startsWith(LOOSE_FLAGS.includes(cmd) ? '--' : '-') || a === '-') { args.push(a); continue; }
    flags.push(a);
    if (a === '--state') stateFile = rest[++i] || null;
    if (a === '--log') logFile = rest[++i] || null;
    if (a === '--head') runHead = rest[++i] || '';
    if (a === '--settle') settles.push(rest[++i] || '');
  }

  // sync: leave out from here
  if (cmd === '--selftest') return cmdSelftest();
  // sync: leave out to here
  const unknownFlag = COMMAND_FLAGS[cmd] && flags.find((f) => !COMMAND_FLAGS[cmd].includes(f));
  if (unknownFlag) { console.error(`unknown option ${unknownFlag} for ${cmd}\n${USAGE}`); return 64; }
  if (cmd in MAX_ARGS && args.length > MAX_ARGS[cmd]) { console.error(`${cmd} takes ${MAX_ARGS[cmd] ? `at most ${MAX_ARGS[cmd]} argument` : 'no argument'}: ${args.slice(MAX_ARGS[cmd]).join(' ')}\n${USAGE}`); return 64; }
  if (cmd === 'browsers') {
    let b = DEFAULTS.browser;
    try { const loc = await locate(); b = resolve(loc).browser; } catch { /* no config: the defaults */ }
    const c = browserCap(merge(DEFAULTS.browser, isPlainObject(b) ? b : {}));
    console.log(flags.includes('--json') ? json(c) : String(c.cap));
    return 0;
  }
  if (cmd === 'approve') return cmdApprove();
  if (cmd === 'tidy') {
    try {
      return await cmdTidy(args, flags.includes('--dry-run'));
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      console.error(e.message);
      return { none: 3, many: 4, broken: 1 }[e.kind];
    }
  }
  if (!CONFIG_EXIT[cmd]) { console.error(USAGE); return 64; }
  if (cmd === 'login' && !stateFile) { console.error('usage: qa-config.mjs login [user] --state <file>'); return 64; }
  if (cmd === 'served' && args.length < 2) { console.error('usage: qa-config.mjs served <file> <text>'); return 64; }
  if (cmd === 'migrate' && (args.length !== 1 || !/^[0-9a-f]{7,40}$/.test(args[0]) || !/^[0-9a-f]{4,40}$/.test(runHead ?? args[0]) || (settles.length && flags.includes('--dry-run')) || settles.some((n) => !n || /[\s\p{Cc}]|^-|:$/u.test(n)))) { console.error('usage: qa-config.mjs migrate <base sha> [--head <sha>] [--dry-run] [--settle <name>]...'); return 64; }
  if (cmd === 'start' && !logFile) { console.error('usage: qa-config.mjs start --log <file> [--asked]'); return 64; }

  let loc;
  try {
    loc = await locate();
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(e.message);
    return CONFIG_EXIT[cmd][e.kind];
  }
  const cfg = resolve(loc);
  if (cmd === 'where') {
    // Skills that write no run read only this: a section that is no object would fall back to its defaults unseen.
    const odd = Object.keys(SECTIONS).filter((k) => isPlainObject(loc.raw) && loc.raw[k] !== undefined && !isPlainObject(loc.raw[k]));
    if (odd.length) console.error(`note: ${odd.join(', ')} in ${loc.file} ${odd.length > 1 ? 'are' : 'is'} not an object, so the defaults stand there; the check command says what to write`);
    return cmdWhere(loc, cfg);
  }
  if (cmd === 'get') return cmdGet(cfg, args[0]);

  const { errors, warnings } = validate(loc, cfg);
  if (cmd === 'check') {
    for (const w of warnings) console.log(`warn: ${w}`);
    if (errors.length) { for (const e of errors) console.log(e); return 1; }
    console.log(`valid: ${loc.file}`);
    return 0;
  }
  if (errors.length) {
    console.error(`the config at ${loc.file} has problems; run the check command to list them. First: ${errors[0]}`);
    return 5;
  }
  if (cmd === 'health' || cmd === 'smoke') {
    const code = cmd === 'health' ? await cmdHealth(cfg, loc.root) : await cmdSmoke(cfg, loc.root, args[0]);
    // The ground check's own record (references/stack.md): the heavy-test skill's state.sh accepts a free
    // `stack:` HOLD only when the newest line here, under 30 minutes old, is a failed check.
    if (process.env.QA_GROUND_LOG) {
      try { appendFileSync(process.env.QA_GROUND_LOG, `${new Date().toISOString()} ${cmd} exit ${code}\n`); } catch { /* the check itself stands */ }
    }
    return code;
  }
  if (cmd === 'login') return cmdLogin(cfg, loc.root, args[0], stateFile);
  if (cmd === 'served') return cmdServed(cfg, loc.root, args[0], args.slice(1).join(' '));
  if (cmd === 'migrate') return cmdMigrate(cfg, loc, args[0], flags.includes('--dry-run'), runHead, settles);
  if (cmd === 'start') return cmdStart(cfg, loc.root, logFile, flags.includes('--asked'), loc.source);
  return 64;
}

export { locate, resolve, validate, findPlaywright, browserCap, isLocalHost, normalizeRemote, remoteMatches, codeHostFromRemote, keepLocal, guardPage, guardRequest, homeInRepository, NON_LOCAL, QA_HOME, DEFAULTS, SANDBOX, PASSWORD_FIELD, signInAddress, routeOf, shownAt, landedOn, hrefOf, READY_RULE, besideVisitor, withTimeout };

const isMain = process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url));
if (isMain) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    // An error nobody caught is the loader's: never the exit 1 of migrate (a migration of the branch failed) or of served
    // (the app serves other code).
    (e) => { console.error(`qa-config: ${e && e.stack ? e.stack : e}`); process.exitCode = ['migrate', 'served'].includes(process.argv[2]) ? 2 : 1; },
  );
}
