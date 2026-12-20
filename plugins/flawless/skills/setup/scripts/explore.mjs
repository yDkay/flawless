#!/usr/bin/env node
// Read-only survey of a checkout for /flawless:setup: what a project config can be built from.
// It reads files and asks git and a few tools; it writes nothing, starts nothing, and never prints
// a value an env file or a command sets: names only. In the scripts and Procfile lines it shows, each
// value set inline is `<hidden>` (API_KEY=<hidden>, --token <hidden>, a URL's password), except a port,
// a host and a mode (PORT=3001, HOST=0.0.0.0, NODE_ENV=development), which setup needs. Run it from inside the checkout:
//
//   node explore.mjs            prints one JSON object
//   node explore.mjs --self-test
//
// Needs Node 20 or newer, as Playwright 1.63 does. Uses the loader next to it (qa-config.mjs) for the Playwright lookup.
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { locate, findPlaywright, browserCap, normalizeRemote, codeHostFromRemote, QA_HOME, DEFAULTS } from './qa-config.mjs';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'coverage', 'vendor', 'tmp', '.next', '.nuxt', '.turbo', '.cache', 'target', '__pycache__', '.venv', 'venv']);

function run(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: opts.timeout || 10000, cwd: opts.cwd });
  } catch {
    return null;
  }
}

function readJSON(p) {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; }
}

function rel(root, p) {
  return path.relative(root, p) || '.';
}

// Every file under root up to a depth, skipping build and dependency folders.
function walk(root, maxDepth, keep, limit = 400) {
  const out = [];
  const go = (dir, depth) => {
    if (out.length >= limit) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.length >= limit) return;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        // Skip dependency and build folders, hidden folders, and nested checkouts (a worktree or a submodule has its own .git).
        if (SKIP_DIRS.has(e.name) || (e.name.startsWith('.') && !['.github', '.devcontainer'].includes(e.name)) || depth >= maxDepth) continue;
        if (existsSync(path.join(full, '.git'))) continue;
        go(full, depth + 1);
      } else if (keep(full, e.name)) out.push(full);
    }
  };
  go(root, 0);
  return out;
}

function tokens(lines) {
  const keys = new Map();
  let hashes = 0;
  for (const l of lines) {
    for (const m of l.matchAll(/\b([A-Za-z][A-Za-z0-9]{1,9})-(\d{1,6})\b/g)) {
      const k = m[1].toUpperCase();
      if (/^(V|UTF|ES|SHA|ISO|RFC|WIP|FIX|FEAT)$/.test(k)) continue;
      keys.set(k, (keys.get(k) || 0) + 1);
    }
    if (/#\d+/.test(l)) hashes++;
  }
  return { keyPrefixes: [...keys.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${k} (${n})`), hashNumbers: hashes };
}

// ---------- values set inline in a command ----------
// A script or a Procfile line can set a secret inline (`API_KEY=sk_live_... next dev`, `--token ...`, a database
// URL with its password). The survey shows each such command with the value as <hidden>, and names it in
// hiddenValues, so the session never sees it. What setup needs stays: the command's words, its flags, the names
// it sets, a port, a host and a mode, and a URL's scheme, host, port, and (on this machine) its path.
const SEP = /[\s;&|()<>]/;
// A command's words as a shell splits them (quotes kept inside the word), with what lies between them.
function shellWords(cmd) {
  const parts = [];
  let i = 0;
  while (i < cmd.length) {
    let j = i;
    while (j < cmd.length && SEP.test(cmd[j])) j++;
    if (j > i) { parts.push({ text: cmd.slice(i, j), word: false }); i = j; continue; }
    let q = null;
    while (j < cmd.length) {
      const c = cmd[j];
      if (q) {
        if (c === '\\' && q === '"' && j + 1 < cmd.length) j += 2;
        else { if (c === q) q = null; j++; }
      } else if (c === '\\' && j + 1 < cmd.length) j += 2;
      else if (c === '"' || c === "'") { q = c; j++; }
      else if (SEP.test(c)) break;
      else j++;
    }
    parts.push({ text: cmd.slice(i, j), word: true });
    i = j;
  }
  return parts;
}
function unquote(w) {
  let out = '';
  let q = null;
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if (q) {
      if (c === q) q = null;
      else if (c === '\\' && q === '"' && i + 1 < w.length) out += w[++i];
      else out += c;
    } else if (c === '"' || c === "'") q = c;
    else if (c === '\\' && i + 1 < w.length) out += w[++i];
    else out += c;
  }
  return out;
}
// Names whose value setup needs and that hold no secret, when the value is a plain word, a number or a path.
const KEEP_NAME = /^(PORT|[A-Z][A-Z0-9_]*_PORT|HOST|HOSTNAME|BIND|NODE_ENV|APP_ENV|RAILS_ENV|RACK_ENV|MIX_ENV|FLASK_ENV|FLASK_APP|FLASK_DEBUG|DJANGO_SETTINGS_MODULE|BROWSER|CI|FORCE_COLOR|NO_COLOR|TZ|LOG_LEVEL|DEBUG|NODE_OPTIONS|NEXT_TELEMETRY_DISABLED|TURBO_UI|COMPOSE_PROFILES|COMPOSE_PROJECT_NAME|PUBLIC_URL|BASE_PATH)$/i;
const KEEP_VALUE = /^[\w.:/*,=+${}~ -]{0,120}$/;
// Values that are no secret under any name: empty, a switch, or a reference to another variable.
const SAFE_VALUE = /^(|true|false|yes|no|on|off|0|1|\$\{?[A-Za-z_][A-Za-z0-9_]*\}?)$/i;
const SECRET_FLAG = /^--?(?:[A-Za-z0-9]+-)*(?:token|secret|password|passwd|pass|pwd|api-?key|apikey|key|auth|credentials?)$/i;
const TOKEN = /\b(?:(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9_]{6,}|gh[pousr]_[A-Za-z0-9_]{10,}|github_pat_[A-Za-z0-9_]{10,}|glpat-[A-Za-z0-9_-]{10,}|xox[abposr]-[A-Za-z0-9-]{8,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|npm_[A-Za-z0-9]{20,}|sntry[su]_[A-Za-z0-9_=+/-]{10,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,})/g;
const URL_RE = /^([a-z][a-z0-9+.-]*:\/\/)([^/?#\s]*@)?([^/?#\s]*)([^?#\s]*)(\?[^#\s]*)?(#\S*)?$/i;
const URL_IN = /[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi;
// No host (sqlite:///db.sqlite3), localhost, a loopback address, or a one-word name such as a compose service (db, redis).
function hostHere(hostport) {
  const h = hostport.replace(/:\d*$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  return /^(|localhost|127(\.\d{1,3}){3}|::1|0\.0\.0\.0|[a-z0-9-]+\.localhost|[a-z][a-z0-9_-]*)$/.test(h);
}
// A URL without its user and password, query and fragment, and, on another machine, its path.
function bareURL(v) {
  const m = URL_RE.exec(v);
  if (!m) return null;
  const [, scheme, user, hostport, rest, query, frag] = m;
  const where = hostHere(hostport) || !rest || rest === '/' ? rest : '/<hidden>';
  return scheme + (user ? '<hidden>@' : '') + hostport + where + (query ? '?<hidden>' : '') + (frag ? '#<hidden>' : '');
}
function scrub(word, hidden, where) {
  const out = word.replace(URL_IN, (u) => bareURL(u) ?? u).replace(TOKEN, '<hidden>');
  if (out !== word) hidden.add(`${where}: a URL's password or path, or a token`);
  return out;
}
// Short flags that take a password in the tools that read one on the command line: the value is the next word
// (redis-cli -a pw, curl -u user:pw, mongosh -p pw) or glued to -p (mysql -ppw; a lone -p of mysql asks for it,
// and the word after it is the database).
const TOOL_FLAGS = { 'redis-cli': ['-a', '-u'], curl: ['-u', '--user'], mongo: ['-p'], mongosh: ['-p'] };
const GLUED_P = new Set(['mysql', 'mysqldump', 'mysqladmin', 'mariadb', 'mariadb-dump', 'mongo', 'mongosh']);
const LAUNCHERS = new Set(['env', 'cross-env', 'export', 'sudo', 'exec', 'command', 'nohup', 'time', 'npx', 'bunx', 'pnpx', 'dotenv']);
function redactCommand(cmd, hidden, where) {
  let next = null;
  let prev = '';
  let prog = null;
  const hide = (what) => { hidden.add(`${where}: ${what}`); return '<hidden>'; };
  return shellWords(String(cmd)).map((p) => {
    if (!p.word) { if (/[;&|()]/.test(p.text)) { prog = null; prev = ''; } return p.text; }
    const w = p.text;
    const bare = unquote(w);
    const before = prev;
    prev = bare;
    if (next) {
      const flag = next;
      next = null;
      if (!w.startsWith('-')) return hide(flag);
    }
    // A quoted command (sh -c "...") is a command of its own; a quoted NAME=value with a space is one value.
    const quoted = /^(["'])([\s\S]*)\1$/.exec(w);
    if (quoted && /\s/.test(quoted[2]) && (before === '-c' || !/^[A-Za-z_][A-Za-z0-9_]*=/.test(quoted[2]))) return quoted[1] + redactCommand(quoted[2], hidden, where) + quoted[1];
    // The word after Bearer, Basic or token (an Authorization header) is the credential itself.
    if (/^(bearer|basic|token)$/i.test(before) && !w.startsWith('-')) return hide(`a ${before} credential`);
    const a = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/.exec(bare);
    if (a) {
      const [, name, v] = a;
      if (SAFE_VALUE.test(v) || (KEEP_NAME.test(name) && KEEP_VALUE.test(v))) return w;
      const url = bareURL(v);
      if (url === v) return w;
      hidden.add(`${where}: ${name}`);
      return `${name}=${url ?? '<hidden>'}`;
    }
    // NAME:value after a flag that sets a variable (wrangler --var KEY:value, gcloud --set-env-vars KEY:value).
    const colon = /^(--var|--env|-e|--set-env-vars|--update-env-vars|--build-arg|--define)$/.test(before) && /^([A-Za-z_][A-Za-z0-9_]*):(.+)$/.exec(bare);
    if (colon && !SAFE_VALUE.test(colon[2])) { hidden.add(`${where}: ${colon[1]}`); return `${colon[1]}:<hidden>`; }
    if (prog === null && !LAUNCHERS.has(bare)) prog = path.basename(bare);
    const own = (prog && TOOL_FLAGS[prog]) || [];
    if (own.includes(bare)) { next = `${prog} ${bare}`; return w; }
    if (prog && GLUED_P.has(prog) && /^-p\S+$/.test(bare)) return `-p${hide(`${prog} -p`)}`;
    const f = /^(--?[A-Za-z0-9][\w-]*)(?:=([\s\S]*))?$/.exec(bare);
    if (f && SECRET_FLAG.test(f[1]) && !/^--no-/i.test(f[1])) {
      if (f[2] === undefined) { next = f[1]; return w; }
      if (f[2] === '') return w;
      hidden.add(`${where}: ${f[1]}`);
      return `${f[1]}=<hidden>`;
    }
    return scrub(w, hidden, where);
  }).join('');
}

async function answering(port) {
  try {
    const r = await fetch(`http://localhost:${port}/`, { redirect: 'manual', signal: AbortSignal.timeout(1500) });
    return r.status;
  } catch {
    return null;
  }
}

// ---------- self-test ----------
// The redaction on its own, then the survey of a checkout that keeps fictional secrets in every file it reads.
function selfTest() {
  let bad = 0;
  const ok = (name, cond, detail = '') => { if (cond) console.log(`ok   ${name}`); else { console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`); bad = 1; } };
  const cases = [
    ['API_KEY=sk_live_FAKE0001 PORT=3001 next dev -p 3001', 'API_KEY=<hidden> PORT=3001 next dev -p 3001'],
    ['DATABASE_URL=postgres://app:FAKE@localhost:5432/app node server.js', 'DATABASE_URL=postgres://<hidden>@localhost:5432/app node server.js'],
    ['vercel --prod --token FAKE', 'vercel --prod --token <hidden>'],
    ['vercel --api-key=FAKE deploy', 'vercel --api-key=<hidden> deploy'],
    ['cross-env STRIPE_SECRET_KEY=sk_test_FAKE node seed.js', 'cross-env STRIPE_SECRET_KEY=<hidden> node seed.js'],
    ['docker run -e POSTGRES_PASSWORD=FAKE -p 5432:5432 postgres', 'docker run -e POSTGRES_PASSWORD=<hidden> -p 5432:5432 postgres'],
    ["docker run -e 'GREETING=FAKE words' img", 'docker run -e GREETING=<hidden> img'],
    ["export JWT_SECRET='FAKE quoted' && node server.js", 'export JWT_SECRET=<hidden> && node server.js'],
    ['sh -c "API_TOKEN=FAKE node worker.js"', 'sh -c "API_TOKEN=<hidden> node worker.js"'],
    ['psql postgres://u:FAKE@localhost/db -f x.sql', 'psql postgres://<hidden>@localhost/db -f x.sql'],
    ['redis-cli -a FAKE ping; mysql -uroot -pFAKE shop; mysql -p shop', 'redis-cli -a <hidden> ping; mysql -uroot -p<hidden> shop; mysql -p shop'],
    ['curl -u admin:FAKE -H "Authorization: Bearer FAKE" http://localhost:3000/api', 'curl -u <hidden> -H "Authorization: Bearer <hidden>" http://localhost:3000/api'],
    ['SLACK_WEBHOOK=https://hooks.example.com/services/FAKE node notify.js', 'SLACK_WEBHOOK=https://hooks.example.com/<hidden> node notify.js'],
    ['node seed.js sk_live_FAKE0000000 ghp_FAKE0000000000', 'node seed.js <hidden> <hidden>'],
    ['HOST=admin:FAKE@db rails s', 'HOST=<hidden> rails s'],
    // what setup needs, word for word
    ['NODE_ENV=development HOST=0.0.0.0 PORT=8080 DEBUG=app:* node server.js', null],
    ['node --env-file=.env api.js --port 4000', null],
    ['E2E_BASE_URL=http://localhost:3001 FEATURE=true PORT=${PORT:-3000} playwright test', null],
    ['turbo run dev --ui=tui --filter=web', null],
    ['firebase emulators:start --no-auth dist', null],
    ['bin/rails s -p 3000 -b 0.0.0.0', null],
    ['DATABASE_URL=sqlite:///db/dev.sqlite3 python manage.py runserver 8000', null],
    ['wrangler dev --var API_KEY:FAKE --var DEBUG:true', 'wrangler dev --var API_KEY:<hidden> --var DEBUG:true'],
  ];
  for (const [cmd, want] of cases) {
    const got = redactCommand(cmd, new Set(), 'x');
    ok(`${cmd} -> ${want === null ? 'unchanged' : want}`, got === (want ?? cmd), got);
  }

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'explore-'));
  try {
    const co = path.join(tmp, 'co');
    const put = (f, t) => { mkdirSync(path.dirname(path.join(co, f)), { recursive: true }); writeFileSync(path.join(co, f), t); };
    put('package.json', JSON.stringify({ name: 'shop', scripts: { dev: 'API_KEY=sk_live_FAKE_A PORT=3001 node server.js', deploy: 'vercel --token FAKE_B', lint: 'eslint .' } }));
    put('apps/web/package.json', JSON.stringify({ name: 'web', scripts: { dev: 'SENTRY_AUTH_TOKEN=FAKE_C next dev --port 3002', build: 'SECRET=FAKE_D next build' } }));
    put('Procfile', 'web: SECRET_KEY_BASE=FAKE_E bundle exec rails s -p 3000\nworker: REDIS_URL=redis://:FAKE_F@localhost:6379/0 sidekiq\n');
    put('docker-compose.yml', 'services:\n  db:\n    environment:\n      POSTGRES_PASSWORD: FAKE_G\n    ports:\n      - "5432:5432"\n');
    put('Makefile', 'PW := FAKE_H\ndev:\n\tTOKEN=FAKE_I node server.js\n');
    put('.env', 'API_KEY=FAKE_J\n');
    put('.env.example', 'DATABASE_URL=postgres://u:FAKE_K@localhost/db\nPORT=3001\n');
    put('.env.test', 'TEST_PASSWORD=FAKE_L\n');
    put('db/seeds.rb', 'User.create!(email: "admin@example.test", password: "FAKE_M")\n');
    put('server.js', 'app.listen(process.env.PORT || 3001);\n');
    const bin = path.join(tmp, 'bin');
    mkdirSync(bin);
    for (const t of ['gh', 'glab', 'claude', 'docker']) { writeFileSync(path.join(bin, t), '#!/bin/sh\nexit 1\n'); chmodSync(path.join(bin, t), 0o755); }
    const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: tmp, QA_HOME: path.join(tmp, 'qa'), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
    delete env.QA_CONFIG;
    execFileSync('git', ['init', '-q'], { cwd: co, env });
    execFileSync('git', ['-c', 'user.name=selftest', '-c', 'user.email=selftest@example.test', '-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify', '--allow-empty', '-m', 'init'], { cwd: co, env });
    execFileSync('git', ['remote', 'add', 'origin', 'https://selftest:ghp_FAKE_N@github.com/acme/shop.git'], { cwd: co, env });
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { cwd: co, env, encoding: 'utf8', timeout: 120000 });
    let j = null;
    try { j = JSON.parse(r.stdout); } catch { /* reported below */ }
    ok('the survey of a checkout prints its JSON', j !== null, `${r.status} ${r.stderr}`);
    if (j) {
      ok('no value of a script, a Procfile, compose, the Makefile, an env file, a seed or the remote is printed', !/FAKE/.test(r.stdout), (r.stdout.match(/[^"]*FAKE[^"]*/g) || []).join(' | '));
      const scripts = Object.fromEntries(j.node.packages.map((p) => [p.file, p.scripts]));
      ok('the scripts keep their commands, ports and names', scripts['package.json'].dev === 'API_KEY=<hidden> PORT=3001 node server.js' && scripts['package.json'].lint === 'eslint .' && scripts['apps/web/package.json'].dev === 'SENTRY_AUTH_TOKEN=<hidden> next dev --port 3002', JSON.stringify(scripts));
      ok('the Procfile keeps its commands and the local host', JSON.stringify(j.procfiles.Procfile) === JSON.stringify(['web: SECRET_KEY_BASE=<hidden> bundle exec rails s -p 3000', 'worker: REDIS_URL=redis://<hidden>@localhost:6379/0 sidekiq']), JSON.stringify(j.procfiles));
      ok('hiddenValues says where, by name', ['package.json dev: API_KEY', 'package.json deploy: --token', 'apps/web/package.json dev: SENTRY_AUTH_TOKEN', 'Procfile web: SECRET_KEY_BASE', 'Procfile worker: REDIS_URL'].every((h) => (j.hiddenValues || []).includes(h)), JSON.stringify(j.hiddenValues));
      ok('the start file, env names, compose ports and seed emails still come through', JSON.stringify(j.startFilePorts) === '[{"file":"server.js","ports":[3001]}]' && JSON.stringify(j.env.templateNames['.env.example']) === '["DATABASE_URL","PORT"]' && JSON.stringify(j.compose[0].ports) === '[5432]' && JSON.stringify(j.seeds.emailsInThoseFiles) === '["admin@example.test"]' && j.git.remotes.origin === 'github.com/acme/shop', JSON.stringify([j.startFilePorts, j.env, j.compose, j.seeds.emailsInThoseFiles, j.git.remotes]));
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  console.log(bad ? 'SELFTEST: FAILED' : 'SELFTEST: ok');
  return bad;
}
if (process.argv[2] === '--self-test') process.exit(selfTest());

const root = run('git', ['rev-parse', '--show-toplevel'])?.trim() || null;
if (!root) {
  console.log(JSON.stringify({ error: 'not inside a git checkout; run /flawless:setup from inside the repo under test' }, null, 2));
  process.exit(3);
}

const out = { repoRoot: root };

// The existing config, if any.
try {
  const loc = await locate();
  out.existingConfig = { file: loc.file, source: loc.source };
} catch (e) {
  out.existingConfig = e && e.kind === 'many' ? { problem: 'more than one home config matches', detail: e.message } : e && e.kind === 'broken' ? { problem: 'a config exists but does not load', detail: e.message } : null;
}

// Git: remotes, default branch, ticket-like tokens in branch names and commit subjects.
const remotes = {};
for (const line of (run('git', ['remote', '-v'], { cwd: root }) || '').split('\n')) {
  const m = /^(\S+)\s+(\S+)\s+\(fetch\)/.exec(line);
  if (m) remotes[m[1]] = m[2];
}
const firstRemote = remotes.origin ? 'origin' : Object.keys(remotes)[0] || null;
const head = firstRemote ? run('git', ['symbolic-ref', '--short', `refs/remotes/${firstRemote}/HEAD`], { cwd: root })?.trim() : null;
const branches = (run('git', ['for-each-ref', '--sort=-committerdate', '--count=40', '--format=%(refname:short)', 'refs/heads', 'refs/remotes'], { cwd: root }) || '').split('\n').filter(Boolean);
const subjects = (run('git', ['log', '-60', '--format=%s'], { cwd: root }) || '').split('\n').filter(Boolean);
out.git = {
  currentBranch: run('git', ['branch', '--show-current'], { cwd: root })?.trim() || null,
  remotes: Object.fromEntries(Object.entries(remotes).map(([k, v]) => [k, normalizeRemote(v)])),
  remoteForConfig: firstRemote,
  codeHost: firstRemote ? codeHostFromRemote(remotes[firstRemote]) : 'none',
  defaultBranch: head ? head.replace(`${firstRemote}/`, '') : null,
  ticketTokens: { branches: tokens(branches), commitSubjects: tokens(subjects) },
};

// Package managers and scripts.
const pkgFiles = walk(root, 2, (f, n) => n === 'package.json');
const devScript = /^(dev|start|serve|server|up|tui|stack|e2e|test:e2e|seed|db:seed|db:setup|setup|bootstrap|docker|compose)(:|$)/;
const rootPkg = readJSON(path.join(root, 'package.json')) || {};
const pkgNode = [
  rootPkg.volta && typeof rootPkg.volta.node === 'string' ? `package.json volta.node: ${rootPkg.volta.node}` : null,
  rootPkg.engines && typeof rootPkg.engines.node === 'string' ? `package.json engines.node: ${rootPkg.engines.node}` : null,
].filter(Boolean);
// The scripts as written stay in this process, for the start files and ports below; the survey prints them with
// their inline values hidden.
const hidden = new Set();
const rawPackages = pkgFiles.slice(0, 40).map((f) => {
  const j = readJSON(f) || {};
  const scripts = Object.fromEntries(Object.entries(j.scripts || {}).filter(([k, v]) => typeof v === 'string' && (f === path.join(root, 'package.json') || devScript.test(k))));
  return { file: rel(root, f), name: j.name || null, packageManager: j.packageManager || undefined, engines: j.engines || undefined, workspaces: j.workspaces || undefined, scripts };
}).filter((p) => p.file === 'package.json' || Object.keys(p.scripts).length);
out.node = {
  version: process.version,
  wanted: ['.nvmrc', '.node-version'].map((f) => path.join(root, f)).filter(existsSync).map((f) => `${path.basename(f)}: ${readFileSync(f, 'utf8').trim()}`).concat(pkgNode),
  lockfiles: ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock'].filter((f) => existsSync(path.join(root, f))),
  dependenciesInstalled: existsSync(path.join(root, 'node_modules')),
  packages: rawPackages.map((p) => ({ ...p, scripts: Object.fromEntries(Object.entries(p.scripts).map(([k, v]) => [k, redactCommand(v, hidden, `${p.file} ${k}`)])) })),
};
const toolVersions = path.join(root, '.tool-versions');
if (existsSync(toolVersions)) out.node.wanted.push(`.tool-versions: ${readFileSync(toolVersions, 'utf8').split('\n').filter((l) => /^(nodejs|node|ruby|python|golang|java)\b/.test(l)).join('; ')}`);

// Other stacks and task runners.
const markers = ['Gemfile', 'Procfile', 'Procfile.dev', 'bin/dev', 'manage.py', 'pyproject.toml', 'requirements.txt', 'go.mod', 'Cargo.toml', 'composer.json', 'mix.exs', 'pom.xml', 'build.gradle', 'Makefile', 'justfile', 'Taskfile.yml', 'turbo.json', 'nx.json', 'devbox.json', 'Tiltfile'];
out.otherStack = markers.filter((m) => existsSync(path.join(root, m)));
const makefile = path.join(root, 'Makefile');
if (existsSync(makefile)) out.makeTargets = [...readFileSync(makefile, 'utf8').matchAll(/^([A-Za-z][\w.-]*):(?!=)/gm)].map((m) => m[1]).slice(0, 30);
const rawProcfiles = {};
for (const p of ['Procfile', 'Procfile.dev']) {
  const f = path.join(root, p);
  if (!existsSync(f)) continue;
  rawProcfiles[p] = readFileSync(f, 'utf8').split('\n').filter(Boolean).slice(0, 12);
  (out.procfiles ||= {})[p] = rawProcfiles[p].map((l) => {
    const m = /^([\w-]+:\s*)([\s\S]*)$/.exec(l);
    return m ? m[1] + redactCommand(m[2], hidden, `${p} ${m[1].replace(/:\s*$/, '')}`) : redactCommand(l, hidden, p);
  });
}

// Containers: compose files, their services and published ports.
const composeFiles = walk(root, 2, (f, n) => /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(n));
out.compose = composeFiles.map((f) => {
  const text = readFileSync(f, 'utf8');
  const services = [];
  let inServices = false;
  for (const line of text.split('\n')) {
    if (/^services:\s*$/.test(line)) { inServices = true; continue; }
    if (inServices && /^\S/.test(line)) inServices = false;
    const m = inServices && /^  ([\w.-]+):\s*$/.exec(line);
    if (m) services.push(m[1]);
  }
  const ports = [...text.matchAll(/["']?(?:[\d.]+:)?(\d{2,5}):(\d{2,5})["']?/g)].map((m) => Number(m[1])).filter((p) => p >= 80);
  return { file: rel(root, f), services, ports: [...new Set(ports)].slice(0, 20) };
});
out.docker = composeFiles.length ? (run('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 8000 }) ? 'running' : 'not running or not installed') : 'no compose files';

// Environment files: which exist, and the variable names of the templates (never a value).
const envFiles = readdirSync(root).filter((n) => /^\.env(\..+)?$/.test(n));
out.env = {
  files: envFiles,
  dotEnvPresent: envFiles.includes('.env'),
  templateNames: Object.fromEntries(envFiles.filter((n) => /example|sample|template|dist|defaults/i.test(n)).map((n) => {
    const names = readFileSync(path.join(root, n), 'utf8').split('\n').map((l) => /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(l)).filter(Boolean).map((m) => m[1]);
    return [n, names.filter((k) => /PORT|URL|HOST|ORIGIN|DB_|DATABASE|POSTGRES|MYSQL|MONGO|REDIS|SEED|TEST|E2E|AUTH|LOGIN|SESSION|NODE_ENV|APP_ENV|RAILS_ENV/i.test(k)).slice(0, 60)];
  })),
};

// Test env files anywhere in the tree (.env.test, .env.e2e, cypress.env.json, and their examples) can hold
// secrets next to a test user: their key names only, never a value, and never scanned for emails.
const secretFileRe = /(^|\/)(\.env(\.[^/]*)?|cypress\.env(\.[^/]*)?\.json)$/i;
const testEnvRe = /(^|\/)(\.env\.(test|e2e)(\.example)?|cypress\.env(\.example)?\.json)$/i;
out.env.testFiles = Object.fromEntries(walk(root, 6, (f) => testEnvRe.test(rel(root, f)), 2000).slice(0, 20).map((f) => {
  let names = [];
  try {
    const text = readFileSync(f, 'utf8');
    if (/\.json$/i.test(f)) {
      const j = JSON.parse(text);
      names = j && typeof j === 'object' && !Array.isArray(j) ? Object.keys(j) : [];
    } else {
      names = text.split('\n').map((l) => /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(l)).filter(Boolean).map((m) => m[1]);
    }
  } catch { names = []; }
  return [rel(root, f), names.slice(0, 60)];
}));

// Seed and fixture files, and sign-in helpers of the repo's own end-to-end suite.
const seedRe = /(^|[/._-])(seeds?|seeders?|seed[-_]?data|fixtures?|factories|test[-_]?users?|demo[-_]?data)([/._-]|$)/i;
// The lists below keep the first 40 seed files, 25 helpers and 40 emails in directory order; the
// counts and the emailsCapped flag say when something was left out.
const seedFilesAll = walk(root, 6, (f) => seedRe.test(rel(root, f)) && !secretFileRe.test(rel(root, f)) && !/(^|\/)migrations?\//i.test(rel(root, f)) && !/\.(png|jpe?g|gif|pdf|zip|mp4|webm|lock)$/i.test(f), 2000);
const seedFiles = seedFilesAll.slice(0, 40);
const e2eRe = /(^|\/)(e2e|playwright|cypress|integration|acceptance|tests?|spec)(\/|$)/i;
const authRe = /(login|log-in|signin|sign-in|auth|session|fake-?user|test-?user)/i;
const e2eHelpersAll = walk(root, 7, (f, n) => e2eRe.test(rel(root, f)) && authRe.test(n) && /\.(m?[jt]sx?|rb|py)$/.test(n) && !/[._-](spec|test)\.[^.]+$/.test(n), 3000);
const e2eHelpers = e2eHelpersAll.slice(0, 25);
const emails = new Set();
for (const f of [...seedFiles, ...e2eHelpers]) {
  let text = '';
  try { if (statSync(f).size < 2_000_000) text = readFileSync(f, 'utf8'); } catch { continue; }
  for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g)) {
    if (emails.size < 40 && !/\.(png|jpe?g|svg|gif)$/i.test(m[0]) && !/@(types|babel|vitejs|playwright|testing-library|storybook)/.test(m[0])) emails.add(m[0]);
  }
}
out.seeds = {
  files: seedFiles.map((f) => rel(root, f)),
  filesFound: seedFilesAll.length,
  e2eSignInHelpers: e2eHelpers.map((f) => rel(root, f)),
  helpersFound: e2eHelpersAll.length,
  emailsInThoseFiles: [...emails],
  emailsCapped: emails.size >= 40,
};

// Playwright: the repo's own install, else the shared runtime; and its browser build.
const pw = findPlaywright({ browser: { ...DEFAULTS.browser } }, root);
out.playwright = pw ? { dir: pw.dir, version: pw.version, source: pw.source, cli: pw.cli } : { found: false, runtimeFolder: path.join(QA_HOME, '.runtime') };
if (pw) {
  const cliJs = path.join(pw.dir, 'cli.js');
  const dry = existsSync(cliJs) ? run(process.execPath, [cliJs, 'install', '--dry-run', 'chromium'], { timeout: 20000 }) : null;
  const locations = dry ? [...dry.matchAll(/Install location:\s+(\S+)/g)].map((m) => m[1]).filter((l) => /chromium/i.test(l)) : [];
  out.playwright.chromiumBuilds = locations.map((l) => ({ path: l, present: existsSync(l) }));
}
const pwConfigs = walk(root, 3, (f, n) => /^playwright(\.[\w-]+)?\.config\.[cm]?[jt]s$/.test(n) || /^cypress\.config\.[cm]?[jt]s$/.test(n));
out.e2eConfigs = pwConfigs.map((f) => rel(root, f));

// The file a start script runs (`node --watch server.js`, `web: python app.py`) often sets the port
// itself: the numbers on its lines that name a port or call listen. One read per file, at most eight.
// A line names a port when one of its words, split at _ and at camelCase, is port or ports (PORT,
// SERVER_PORT, httpPort, port:), so import, export, support, report and transport never count.
const namesPort = (l) => /\.listen\s*\(/.test(l)
  || (l.match(/[A-Za-z0-9]+/g) || []).some((w) => w.split(/(?<=[a-z0-9])(?=[A-Z])/).some((p) => /^ports?$/i.test(p)));
const startCommands = [];
for (const p of rawPackages) {
  for (const [k, cmd] of Object.entries(p.scripts)) if (/^(start|dev|serve|server)(:|$)/.test(k)) startCommands.push([path.dirname(path.join(root, p.file)), cmd]);
}
for (const lines of Object.values(rawProcfiles)) for (const l of lines) startCommands.push([root, l.replace(/^[\w-]+:\s*/, '')]);
const startFiles = new Set();
for (const [dir, cmd] of startCommands) {
  for (const m of cmd.matchAll(/(?:^|\s)([\w./-]+\.(?:[cm]?[jt]sx?|py|rb))(?=\s|$)/g)) startFiles.add(path.resolve(dir, m[1]));
}
out.startFilePorts = [...startFiles].filter((f) => f.startsWith(root + path.sep)).slice(0, 8).map((f) => {
  let text = '';
  try { if (statSync(f).size < 500_000) text = readFileSync(f, 'utf8'); } catch { return null; }
  const ports = new Set();
  for (const l of text.split('\n')) if (namesPort(l)) for (const m of l.matchAll(/\b(\d{4,5})\b/g)) ports.add(Number(m[1]));
  return { file: rel(root, f), ports: [...ports].filter((n) => n >= 1024 && n < 65536).slice(0, 5) };
}).filter((x) => x && x.ports.length);

// Local ports that answer right now: from the start script's file first, then common dev ports, then
// those in scripts, compose files and Procfiles.
const candidates = new Set([...out.startFilePorts.flatMap((s) => s.ports), 3000, 3001, 4000, 4200, 5000, 5173, 8000, 8080, 8888]);
const texts = [JSON.stringify(rawPackages), JSON.stringify(out.compose), JSON.stringify(rawProcfiles)];
for (const t of texts) for (const m of t.matchAll(/(?:localhost|127\.0\.0\.1|port[=: ]+|-p\s*)(?::)?(\d{4,5})/gi)) candidates.add(Number(m[1]));
for (const c of out.compose) for (const p of c.ports) candidates.add(p);
const ports = [...candidates].filter((p) => p >= 1024 && p < 65536).slice(0, 30);
const answers = await Promise.all(ports.map(answering));
out.answeringNow = ports.map((p, i) => (answers[i] !== null ? { port: p, status: answers[i] } : null)).filter(Boolean);

// Tools and the machine.
out.tools = {
  gh: run('gh', ['--version']) ? (run('gh', ['auth', 'status'], { timeout: 8000 }) !== null ? 'signed in' : 'installed, not signed in (or no network)') : 'not installed',
  glab: run('glab', ['--version']) ? 'installed' : 'not installed',
  perl: run('perl', ['-v']) ? 'present' : 'missing',
  python3: run('python3', ['--version'])?.trim() || 'missing',
  claude: run('claude', ['--version'])?.trim() || 'not on PATH',
};
out.machine = { platform: process.platform, ...browserCap(DEFAULTS.browser) };
out.qaHome = { folder: QA_HOME, projects: existsSync(QA_HOME) ? readdirSync(QA_HOME).filter((d) => !d.startsWith('.') && !d.startsWith('_')) : [] };

// Where a value was hidden: the file, the script or Procfile entry, and the name it sets (never the value).
if (hidden.size) out.hiddenValues = [...hidden].slice(0, 40);

console.log(JSON.stringify(out, null, 2));
