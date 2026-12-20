#!/usr/bin/env node
// The clip runner's look at the ready page, in a real browser, when a check passed on a page the app answered 403: it asks
// whether the app is up by opening the user's ready page. On a hash app whose home route is #/session, an address that
// only reads like a sign-in page, the signed-in user's ready page / is the app up (smoke's answer: a signed-out visitor
// gets #/login, another page), so the replay judges; a user whose session the app does not know gets the visitor's
// #/login, a lost sign-in, and the replay is NOT RUN.
//
//   node tools/tests/ready-probe.mjs --self-test
//
// It serves the app on 127.0.0.1 from this process, writes a home config for it in a scratch QA home whose .runtime is a
// link to the Playwright install of $QA_HOME (else ~/qa), and replays a defect script through shared/scripts/clip-runner.mjs
// once per user. HOME is a scratch folder too; it removes its folder at the end when every case passed. tools/test.mjs
// runs it in the browser group.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUNNER = path.join(root, 'shared', 'scripts', 'clip-runner.mjs');
if (process.argv[2] !== '--self-test') {
  console.error('usage: node tools/tests/ready-probe.mjs --self-test');
  process.exit(2);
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

// A hash router at /: a signed-in user (cookie sid=ok) lands on #/session, its home; anyone else on #/login, a sign-in form.
// /forbidden answers 403 with the app's own refusal.
const server = http.createServer((req, res) => {
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8' }); res.end(body); };
  if (req.url === '/forbidden') return send(403, '<!doctype html><main><h1>Forbidden</h1><p>Only an admin can open this page</p></main>');
  if (req.url !== '/') return send(404, '<!doctype html><main><h1>Not found</h1></main>');
  const signed = /(?:^|; )sid=ok(?:;|$)/.test(req.headers.cookie || '');
  return send(200, `<!doctype html><body>Loading<script>
const draw = () => {
  const at = location.hash.slice(1);
  if (${!signed} && at !== '/login') return location.replace('#/login');
  if (${signed} && at !== '/session') return location.replace('#/session');
  document.body.innerHTML = at === '/login' ? '<main><h1>Welcome</h1><input name="email"><input type="password" name="password"><button>Sign in</button></main>' : '<main><h1>Today</h1><p>Your session</p></main><a href="/out">Sign out</a>';
};
addEventListener('hashchange', draw); draw();</script></body>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const baseURL = `http://127.0.0.1:${server.address().port}`;

const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'ready-probe-')));
const qaHome = path.join(tmp, 'qa');
const checkout = path.join(tmp, 'checkout');
const repros = path.join(qaHome, 'probe', 'tickets', 'T-1', 'repros');
for (const d of [repros, path.join(tmp, 'home'), checkout]) mkdirSync(d, { recursive: true });
symlinkSync(realpathSync(runtime), path.join(qaHome, '.runtime'));
const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && k !== 'QA_CONFIG' && k !== 'QA_GROUND_LOG'));
const env = { ...base, HOME: path.join(tmp, 'home'), QA_HOME: qaHome, PLAYWRIGHT_BROWSERS_PATH: browsers };
const git = (...a) => spawnSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=selftest', '-c', 'user.email=selftest@example.test', '-c', `core.hooksPath=${path.join(tmp, 'no-hooks')}`, ...a], { cwd: checkout, env, encoding: 'utf8' });
git('init', '-q');
git('commit', '-q', '--allow-empty', '-m', 'selftest');
writeFileSync(path.join(qaHome, 'probe', 'qa.config.mjs'), `export default {
  project: 'probe',
  match: { path: ${JSON.stringify(checkout)} },
  app: { baseURL: ${JSON.stringify(baseURL)}, start: 'none', ready: { path: '/', waitFor: 'main', goneText: null, timeoutMs: 15000 } },
  users: { default: 'home', list: [{ id: 'home', role: 'member' }, { id: 'lost', role: 'member' }] },
  async login({ context, user, baseURL }) {
    await context.addCookies([{ name: 'sid', value: user === 'lost' ? 'stale' : 'ok', url: baseURL }]);
    return user;
  },
  browser: { cli: 'echo playwright-cli' },
  tracker: { kind: 'none' }, codeHost: { kind: 'none' },
};
`);

// The runner runs as a child that is awaited, so this process's app keeps answering.
const run = (args) => new Promise((resolve) => {
  const c = spawn(process.execPath, [RUNNER, ...args], { cwd: checkout, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  c.stderr.on('data', (d) => { out += d; });
  const kill = setTimeout(() => c.kill('SIGKILL'), 180000);
  c.on('close', (code) => { clearTimeout(kill); resolve({ code, out: out.trim() }); });
});
let good = true;
const report = (name, ok, detail) => { if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${detail}`); } };
const replay = async (n, user) => {
  const file = path.join(repros, `defect-${n}.mjs`);
  writeFileSync(file, `// T-1 defect ${n}: a member can open the admin page.
export default {
  kind: 'bug',
  title: 'Defect ${n}: a member can open the admin page',
  steps: ['Open the admin page'],
  expected: 'The page refuses a member',
  actual: 'The admin page opens',
  user: ${JSON.stringify(user)},
  start: '/forbidden',
  run: async ({ page, step, check, expect }) => {
    await step('Open the admin page');
    await check('The page refuses a member', async () => { await expect(page.getByText('Only an admin can open this page')).toBeVisible({ timeout: 3000 }); });
  },
};
`);
  return run([file, '--replay', `--out=${path.join(tmp, 'out')}`]);
};
try {
  const [home, lost] = await Promise.all([replay(1, 'home'), replay(2, 'lost')]);
  report('a ready page whose home route reads like a sign-in page (#/session) is the app up: the replay judges', home.code === 0 && /^RESULT: NOT REPRODUCED$/m.test(home.out) && /^NOTE: check "The page refuses a member" passed on a page that \/forbidden answered 403/m.test(home.out), home.out);
  report("a session the app does not know, sent to the visitor's #/login, is a lost sign-in: NOT RUN", lost.code === 3 && /^RESULT: NOT RUN$/m.test(lost.out) && /sign-in/.test(lost.out), lost.out);
} catch (e) {
  good = false;
  console.log(`FAIL the self-test stopped: ${e.stack || e.message}`);
} finally {
  server.closeAllConnections();
  server.close();
}
if (good) rmSync(tmp, { recursive: true, force: true });
else console.log(`the self-test's files are kept in ${tmp}`);
console.log(`SELFTEST: ${good ? 'ok' : 'FAILED'}`);
process.exit(good ? 0 : 1);
