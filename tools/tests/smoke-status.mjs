#!/usr/bin/env node
// The ready page's own answer, in a real browser: the loader's smoke and lite-test's generated ready
// scripts fail a ready page that answers 400 or more, at once or after the page moved on by itself, even
// when it shows the ready signal, unless ready.allowStatus names that status.
//
//   node tools/tests/smoke-status.mjs --self-test
//
// It serves a test app on 127.0.0.1 from this process, writes a home config for it in a scratch QA home
// whose .runtime is a link to the Playwright install of $QA_HOME (else ~/qa), runs `qa-config.mjs smoke
// <user>` from the shared source once per users.list entry, then lite-test's run-folder.mjs and its
// ready scripts against the same app. HOME is a scratch folder too; Playwright's browser cache stays the
// real one (PLAYWRIGHT_BROWSERS_PATH, else the platform's default under the real home). tools/test.mjs
// runs it in the browser group.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LOADER = path.join(root, 'shared', 'scripts', 'qa-config.mjs');
const RUN_FOLDER = path.join(root, 'plugins', 'flawless', 'skills', 'lite-test', 'scripts', 'run-folder.mjs');

if (process.argv[2] !== '--self-test') {
  console.error('usage: node tools/tests/smoke-status.mjs --self-test');
  process.exit(2);
}

// Every ready route renders a page with <main>, whatever its status, so only the status can fail it.
const page = (title, main) => `<!doctype html><html><head><title>${title}</title></head><body>${main ? `<main><h1>${title}</h1></main>` : `<h1>${title}</h1>`}</body></html>`;
function app() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (code, body, headers = {}) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', ...headers }); res.end(body); };
    let m;
    if (u.pathname === '/') return send(200, page('Home', true));
    if ((m = /^\/ready\/(\d{3})$/.exec(u.pathname))) return send(+m[1], page(`Status ${m[1]}`, true));
    if ((m = /^\/bare\/(\d{3})$/.exec(u.pathname))) return send(+m[1], page(`Bare ${m[1]}`, false));
    if (u.pathname === '/to-signin') return send(302, '', { location: '/signin' });
    if (u.pathname === '/signin') return send(200, page('Sign in', true));
    if (u.pathname === '/to-signin-401') return send(302, '', { location: '/signin-401' });
    if (u.pathname === '/signin-401') return send(401, page('Sign in', true));
    // A 200 page with no ready signal that moves on by itself to an error page that has one.
    if (u.pathname === '/client-to-401') return send(200, '<!doctype html><html><head><script>location.replace("/ready/401")</script></head><body>Loading</body></html>');
    // The same, on the ready path itself: the second answer is the one the browser shows (/late-bare: with no
    // ready signal on it).
    if ((m = /^\/late(-bare)?\/(\d{3})$/.exec(u.pathname))) return u.searchParams.has('r') ? send(+m[2], page(`Late ${m[2]}`, !m[1])) : send(200, '<!doctype html><script>location.replace("?r=1")</script>Loading');
    if (u.pathname === '/reload-502') return /seen=1/.test(req.headers.cookie || '') ? send(502, page('Bad gateway', true)) : send(200, '<!doctype html><script>location.reload()</script>Loading', { 'set-cookie': 'seen=1' });
    return send(404, page('Not found', false));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const realHome = os.homedir();
const expandHome = (p) => (p === '~' ? realHome : p.startsWith('~/') ? path.join(realHome, p.slice(2)) : p);
const runtime = path.join(path.resolve(expandHome(process.env.QA_HOME || '~/qa')), '.runtime');
if (!existsSync(runtime)) {
  console.log(`FAIL no Playwright install at ${runtime} (/flawless:setup puts one there)`);
  process.exit(1);
}
const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH
  || (process.platform === 'darwin' ? path.join(realHome, 'Library', 'Caches', 'ms-playwright') : path.join(realHome, '.cache', 'ms-playwright'));

const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'smoke-status-')));
const qaHome = path.join(tmp, 'qa');
const home = path.join(tmp, 'home');
const checkout = path.join(tmp, 'checkout');
for (const d of [path.join(qaHome, 'status'), home, checkout]) mkdirSync(d, { recursive: true });
symlinkSync(realpathSync(runtime), path.join(qaHome, '.runtime'));
const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && k !== 'QA_CONFIG' && k !== 'QA_GROUND_LOG'));
const env = { ...base, HOME: home, QA_HOME: qaHome, PLAYWRIGHT_BROWSERS_PATH: browsers };
const git = (...a) => spawnSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=selftest', '-c', 'user.email=selftest@example.test', '-c', `core.hooksPath=${path.join(tmp, 'no-hooks')}`, ...a], { cwd: checkout, env, encoding: 'utf8' });
git('init', '-q');
git('commit', '-q', '--allow-empty', '-m', 'selftest');

// The loader runs as a child that is awaited, so this process's app keeps answering.
const run = (cmd, args, cwd = checkout) => new Promise((resolve) => {
  const c = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  c.stderr.on('data', (d) => { out += d; });
  const kill = setTimeout(() => c.kill('SIGKILL'), 120000);
  c.on('close', (code) => { clearTimeout(kill); resolve({ code, out: out.trim() }); });
});

let good = true;
const report = (name, ok, detail) => { if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${detail}`); } };

const server = await app();
try {
  const baseURL = `http://127.0.0.1:${server.address().port}`;
  const users = [
    ['r200', { path: '/ready/200' }],
    ['r401', { path: '/ready/401' }],
    ['r404', { path: '/ready/404' }],
    ['r500', { path: '/ready/500' }],
    ['bare500', { path: '/bare/500', waitFor: null }],
    ['to-signin-401', { path: '/to-signin-401' }],
    ['to-signin', { path: '/to-signin' }],
    ['allow404', { path: '/ready/404', allowStatus: [404] }],
    ['client-to-401', { path: '/client-to-401' }],
    ['late503', { path: '/late/503' }],
    ['late-bare503', { path: '/late-bare/503', timeoutMs: 1000 }],
    ['reload502', { path: '/reload-502' }],
    ['late-gone500', { path: '/late/500', waitFor: null, goneText: 'Loading' }],
    ['late200', { path: '/late/200' }],
    ['late-allow404', { path: '/late/404', allowStatus: [404] }],
  ];
  writeFileSync(path.join(qaHome, 'status', 'qa.config.mjs'), `export default {
  project: 'status',
  match: { path: ${JSON.stringify(checkout)} },
  app: { baseURL: ${JSON.stringify(baseURL)}, start: 'none', ready: { path: '/ready/200', waitFor: 'main', goneText: null, timeoutMs: 15000 } },
  users: { default: null, list: ${JSON.stringify(users.map(([id, ready]) => ({ id, role: 'member', ready })))} },
  login: null,
  browser: { cli: 'echo playwright-cli' },
  tracker: { kind: 'none' }, codeHost: { kind: 'none' },
};
`);

  // The loader's smoke, one user per route.
  const smoke = [
    ['a 200 ready page passes', 'r200', 0, /^ok: .*\/ready\/200 ready in /m],
    ['a 401 ready page that shows the ready signal gives 2', 'r401', 2, /\/ready\/401 answered 401: the sign-in did not hold/],
    ['a 404 ready page gives 3', 'r404', 3, /\/ready\/404 answered 404: .*check ready\.path/],
    ['a 500 ready page that shows the ready signal gives 2, as the app failing', 'r500', 2, /\/ready\/500 answered 500: the app failed on the ready page/],
    ['a bare 500 page with no ready signal (waitFor null) gives 2', 'bare500', 2, /\/bare\/500 answered 500: the app failed/],
    ['a redirect to a 401 page gives 2 and names where it ended', 'to-signin-401', 2, /\/to-signin-401 answered 401 \(after a redirect to \/signin-401\)/],
    ['a redirect to a 200 sign-in page passes with its note', 'to-signin', 0, /ok: .*note: the page ended on \/signin, not \/to-signin/],
    ['a 404 ready page whose ready.allowStatus names 404 passes', 'allow404', 0, /^ok: .*\/ready\/404 ready in /m],
    ['a 200 page that moves on by itself to a 401 page gives 2', 'client-to-401', 2, /\/client-to-401 answered 401 \(after a redirect to \/ready\/401\)/],
    ['a 200 page that moves on to the same path, which answers 503, gives 2', 'late503', 2, /\/late\/503 answered 503/],
    ['   and so does one with no ready signal, by its status and not a timeout', 'late-bare503', 2, /\/late-bare\/503 answered 503/],
    ['a page that reloads to a 502 gives 2', 'reload502', 2, /\/reload-502 answered 502/],
    ['a page that moves on to a 500 with only goneText set gives 2', 'late-gone500', 2, /\/late\/500 answered 500/],
    ['a page that moves on to the same path and answers 200 passes', 'late200', 0, /^ok: .*\/late\/200 ready in /m],
    ['a late 404 that ready.allowStatus names passes', 'late-allow404', 0, /^ok: .*\/late\/404 ready in /m],
  ];
  for (const [name, user, code, re] of smoke) {
    const r = await run(process.execPath, [LOADER, 'smoke', user]);
    report(`smoke: ${name}`, r.code === code && re.test(r.out), `exit ${r.code} (wanted ${code}): ${r.out}`);
  }

  // Lite: run-folder.mjs writes ready.js (app.ready) and ready-u<i>.js (each entry's own ready); each is
  // run as the Playwright CLI's run-code runs it, an `async page => {...}` given a fresh page.
  // A run folder in the documented place, <home>/tickets/<TICKET>/runs/<folder>: run-folder.mjs takes the
  // ticket from it. This test opens its own browser, so it names none.
  const folder = path.join(qaHome, 'status', 'tickets', 'T-1', 'runs', 'lite-status');
  mkdirSync(path.dirname(folder), { recursive: true });
  const rf = await run(process.execPath, [RUN_FOLDER, folder]);
  report('lite: run-folder.mjs prepares the run folder', rf.code === 0 && existsSync(path.join(folder, 'ready.js')), `exit ${rf.code}: ${rf.out}`);
  if (rf.code === 0) {
    const pwDir = ['@playwright/test', 'playwright'].map((p) => path.join(qaHome, '.runtime', 'node_modules', p)).find(existsSync);
    const entry = ['index.mjs', 'index.js'].map((f) => path.join(pwDir, f)).find(existsSync);
    const mod = await import(pathToFileURL(entry).href);
    const chromium = mod.chromium || mod.default.chromium;
    process.env.PLAYWRIGHT_BROWSERS_PATH = browsers;
    const browser = await chromium.launch({ headless: true, chromiumSandbox: process.platform !== 'linux' });
    try {
      const own = (id) => `ready-u${users.findIndex(([u]) => u === id)}.js`;
      const lite = [
        ['a 200 ready page is on the ready path', 'ready.js', /"onReadyPath":true/],
        ['a 401 ready page throws, so signin.sh exits 2', 'ready-u1.js', /^throws: the ready page answered 401 at .*\/ready\/401$/],
        ['a 500 ready page throws', 'ready-u3.js', /^throws: the ready page answered 500 at /],
        ['a bare 500 page with waitFor null throws', 'ready-u4.js', /^throws: the ready page answered 500 at .*\/bare\/500$/],
        ['a redirect to a 401 page throws and names where it ended', 'ready-u5.js', /^throws: the ready page answered 401 at .*\/signin-401$/],
        ['a 404 ready page whose ready.allowStatus names 404 is on the ready path', 'ready-u7.js', /"onReadyPath":true/],
        ['a 200 page that moves on by itself to a 401 page throws', own('client-to-401'), /^throws: the ready page answered 401 at .*\/ready\/401$/],
        ['a 200 page that moves on to the same path, which answers 503, throws', own('late503'), /^throws: the ready page answered 503 at .*\/late\/503\?r=1$/],
        ['   and so does one with no ready signal, by its status and not a timeout', own('late-bare503'), /^throws: the ready page answered 503 at /],
        ['a page that reloads to a 502 throws', own('reload502'), /^throws: the ready page answered 502 at /],
        ['a page that moves on to a 500 with only goneText set throws', own('late-gone500'), /^throws: the ready page answered 500 at /],
        ['a page that moves on to the same path and answers 200 is on the ready path', own('late200'), /"onReadyPath":true/],
        ['a late 404 that ready.allowStatus names is on the ready path', own('late-allow404'), /"onReadyPath":true/],
      ];
      for (const [name, file, re] of lite) {
        const p = await browser.newPage();
        let got;
        try {
          const fn = (0, eval)(`(${readFileSync(path.join(folder, file), 'utf8')})`);
          got = String(await fn(p));
        } catch (e) {
          got = `throws: ${String(e.message).split('\n')[0]}`;
        }
        await p.close();
        report(`lite: ${name}`, re.test(got), got);
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}

if (good) rmSync(tmp, { recursive: true, force: true });
else console.log(`the self-test's files are kept in ${tmp}`);
console.log(`SELFTEST: ${good ? 'ok' : 'FAILED'}`);
process.exit(good ? 0 : 1);
