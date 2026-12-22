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
//
// And a sign-in that did not hold: smoke fails a ready page that gives the user the sign-in page a signed-out visitor
// gets, and nothing else, as a sign-in (exit 2) when a signed-in ready signal never shows too, not as a page never ready
// (exit 3); a session restored on the sign-in route after the page first went quiet still passes. login opens no page of
// its own, so it uses up no session.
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
    if ((m = /^\/ready\/(\d{3})$/.exec(u.pathname))) return send(+m[1], page(`Status ${m[1]}`, true));
    if ((m = /^\/bare\/(\d{3})$/.exec(u.pathname))) return send(+m[1], page(`Bare ${m[1]}`, false));
    if (u.pathname === '/to-signin') return send(302, '', { location: '/signin' });
    if (u.pathname === '/signin') return send(200, page('Sign in', true));
    if (u.pathname === '/to-signin-401') return send(302, '', { location: '/signin-401' });
    if (u.pathname === '/signin-401') return send(401, page('Sign in', true));
    // The pages of an app that signs in (a cookie named sid).
    const cookie = (n) => new RegExp(`(?:^|; )${n}=([^;]*)`).exec(req.headers.cookie || '')?.[1];
    const signed = cookie('sid') === 'ok';
    const dash = (extra = '') => send(200, page('Dashboard', true) + `<input name="q"><a href="/out">Sign out</a>${extra}`);
    const form = (fields, extra = '') => `<main><h1>Welcome</h1>${fields}<button>Sign in</button></main>${extra}`;
    const password = '<input name="email"><input type="password" name="password">';
    const to = (where) => send(302, '', { location: where });
    // A hash router: it reads the session once, as it boots, sends a visitor to #/login and / to #/home, and adds a query to
    // #/tabs. The same app with #!/ at /bang.
    if (u.pathname === '/' || u.pathname === '/bang') {
      return send(200, `<!doctype html><body>Loading<script>
const P = '${u.pathname === '/' ? '#' : '#!'}';
let signed = ${signed};
const draw = () => {
  const at = location.hash.slice(P.length);
  if (!signed && !at.startsWith('/login')) return location.replace(P + '/login');
  if (at === '' || at === '/' || at === '/old') return location.replace(P + '/home');
  if (at === '/tabs') return location.replace(P + '/tabs?tab=1');
  document.body.innerHTML = at.startsWith('/login') ? ${JSON.stringify(form(password))} : '<main><h1>' + at + '</h1></main><a href="/out">Sign out</a>';
};
addEventListener('hashchange', draw); draw();</script></body>`);
    }
    // A hash router that shows its sign-in route while it asks who the user is.
    if (u.pathname === '/whoami') return setTimeout(() => send(200, signed ? 'user' : ''), Number(u.searchParams.get('ms')) || 250);
    if (u.pathname === '/restores') return send(200, `${form(password)}<script>location.replace('#/login'); fetch('/whoami' + location.search).then((r) => r.text()).then((who) => { if (who) { location.replace('#/home'); document.body.innerHTML = '<main><h1>/home</h1></main>'; } });</script>`);
    // The same, asking who the user is only 1.5 s after the page first went quiet; and one that restores with no request.
    if (u.pathname === '/late') return send(200, `${form(password)}<script>location.replace('#/login'); setTimeout(() => fetch('/whoami?ms=2500').then((r) => r.text()).then((who) => { if (who) { location.replace('#/home'); document.body.innerHTML = '<main><h1>/home</h1></main>'; } }), 1500);</script>`);
    // The session endpoint fails: the app shows its sign-in form to everyone.
    if (u.pathname === '/me') return send(500, 'db down');
    if (u.pathname === '/down') return send(200, `${form(password)}<script>location.replace('#/login'); fetch('/me');</script>`);
    if (u.pathname === '/timer') return send(200, `${form(password)}<script>location.replace('#/login'); setTimeout(() => { if (${signed}) { location.replace('#/home'); document.body.innerHTML = '<main><h1>/home</h1></main>'; } }, 4000);</script>`);
    // A shell that shows the ready signal, then moves on.
    if ((m = /^\/shell-(500|login)$/.exec(u.pathname))) return send(200, `${page('Shell', true)}<script>setTimeout(() => { if (${m[1] === '500' || !signed}) location.replace('${m[1] === '500' ? '/ready/500' : '/login'}'); }, 250)</script>`);
    if (u.pathname === '/dash') return signed ? dash() : to(cookie('sid') ? '/login?expired=1' : '/login');
    if (u.pathname === '/login') return send(200, form(password, u.searchParams.get('expired') ? '<p>Your session expired</p><button>Dismiss</button>' : ''));
    if (u.pathname === '/by-link') return signed ? dash() : to('/login-link');
    if (u.pathname === '/login-link') return send(200, form('<input name="email">'));
    if (u.pathname === '/by-text') return signed ? dash() : to('/login-text');
    if (u.pathname === '/login-text') return send(200, page('Please sign in', true));
    // A public page whose address reads like a sign-in page: only its sign-out link tells the user from a visitor.
    if (u.pathname === '/today') return to('/session/today');
    if (u.pathname === '/session/today') return send(200, `<main><h1>Today</h1><a href="/">Home</a>${signed ? '<a href="/out">Sign out</a>' : ''}</main>`);
    if (u.pathname === '/in-place') return signed ? dash() : send(200, form(password));
    if (u.pathname === '/home') return to('/dash');
    if (u.pathname === '/start') return to('/auth/home');
    if (u.pathname === '/auth/home') return signed ? dash() : send(200, form('<input name="email">'));
    if (u.pathname === '/account') return signed ? dash('<input type="password" name="current">') : send(200, form(password));
    if (u.pathname === '/public') return send(200, form(password));
    // The sign-in form for everyone, and a signed-in user's links beside it.
    if (u.pathname === '/shop') return send(200, form(password, signed ? '<a href="/out">Sign out</a><a href="/me">My account</a>' : ''));
    // A settings page whose script never yields again, so no look at it ends.
    if (u.pathname === '/busy') return signed ? dash('<script>setTimeout(() => { for (;;); }, 1200)</script>') : to('/login');
    // A 200 page with no ready signal that moves on by itself to an error page that has one.
    if (u.pathname === '/client-to-401') return send(200, '<!doctype html><html><head><script>location.replace("/ready/401")</script></head><body>Loading</body></html>');
    // The same, on the ready path itself: the second answer is the one the browser shows (/late-bare: with no
    // ready signal on it).
    if ((m = /^\/late(-bare)?\/(\d{3})$/.exec(u.pathname))) return u.searchParams.has('r') ? send(+m[2], page(`Late ${m[2]}`, !m[1])) : send(200, '<!doctype html><script>location.replace("?r=1")</script>Loading');
    if (u.pathname === '/reload-502') return /seen=1/.test(req.headers.cookie || '') ? send(502, page('Bad gateway', true)) : send(200, '<!doctype html><script>location.reload()</script>Loading', { 'set-cookie': 'seen=1' });
    return send(404, page('Not found', false));
  });
  server.readies = 0;
  server.on('request', (req) => { if (req.url === '/dash') server.readies += 1; });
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
const run = (cmd, args, cwd = checkout, vars = env) => new Promise((resolve) => {
  const c = spawn(cmd, args, { cwd, env: vars, stdio: ['ignore', 'pipe', 'pipe'] });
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

  // A project that signs in, in a QA home of its own. One user per route; the users named lost-... get a session the
  // app does not know.
  const home2 = path.join(tmp, 'qa2');
  mkdirSync(path.join(home2, 'signs-in'), { recursive: true });
  symlinkSync(realpathSync(runtime), path.join(home2, '.runtime'));
  const routes = { holds: '/dash', home: '/home', start: '/start', account: '/account', today: '/today', shop: '/shop', busy: '/busy', 'lost-dash': '/dash', 'lost-place': '/in-place', 'lost-link': '/by-link', 'lost-text': '/by-text', public: '/public',
    'hash-held': '/#/dashboard', 'lost-hash': '/#/dashboard', 'lost-memory': '/#/dashboard', 'bang-held': '/bang#!/dashboard', 'lost-bang': '/bang#!/dashboard', 'root-held': '/', 'lost-root': '/', 'hash-old': '/#/old', 'hash-tabs': '/#/tabs', 'hash-slash': '/#/home/', anchor: '/dash#part',
    'shell-500': '/shell-500', 'shell-held': '/shell-login', 'hash-restores': '/restores#/home', 'slow-restores': '/restores?ms=2500#/home', 'lost-restores': '/restores#/home', 'lost-shell': '/shell-login',
    'signal-held': '/dash', 'lost-signal': '/dash', 'signal-restores': '/restores?ms=6000#/home', 'late-restore': '/late#/home', 'timer-restore': '/timer#/home', 'down-me': '/down#/home' };
  // A ready signal only a signed-in user sees, as setup advises: a lost session's sign-in page never shows it.
  const home = 'h1:text-is("/home")';
  const waits = { 'signal-held': 'a[href="/out"]', 'lost-signal': 'a[href="/out"]', 'signal-restores': home, 'late-restore': home, 'timer-restore': home, 'down-me': home };
  writeFileSync(path.join(home2, 'signs-in', 'qa.config.mjs'), `export default {
  project: 'signs-in',
  match: { path: ${JSON.stringify(checkout)} },
  app: { baseURL: ${JSON.stringify(baseURL)}, start: 'none', ready: { path: '/dash', waitFor: 'main', goneText: null, timeoutMs: 15000 } },
  users: { default: 'holds', list: ${JSON.stringify(Object.entries(routes).map(([id, p]) => ({ id, role: 'member', ready: { path: p, ...(waits[id] ? { waitFor: waits[id] } : {}) } })))} },
  async login({ context, page, user, baseURL }) {
    if (user === 'lost-memory') { await page.goto(baseURL); await page.evaluate(() => { signed = true; location.hash = '#/home'; }); return user; }
    await context.addCookies([{ name: 'sid', value: user.startsWith('lost') ? 'stale' : 'ok', url: baseURL }]);
    return user;
  },
  browser: { cli: 'echo playwright-cli' },
  tracker: { kind: 'none' }, codeHost: { kind: 'none' },
};
`);
  const lost = (p, at) => new RegExp(`^smoke failed: \\S+: the sign-in did not hold: ${p} gives this user the same sign-in page as a signed-out visitor \\(${at}\\)`, 'm');
  const held = /^ok: /m;
  const signsIn = [
    ['a sign-in that holds passes', 'holds', 0, held],
    ['a ready page that sends its signed-in user on passes with its note', 'home', 0, /note: the page ended on \/dash, not \/home/],
    ['a signed-in page at an address that reads like a sign-in passes, where a visitor gets the form in place', 'start', 0, held],
    ['a signed-in page with a password field of its own passes', 'account', 0, held],
    ['a public page at such an address passes when only the user has a sign-out link', 'today', 0, held],
    ['a ready page with the sign-in form for everyone passes when only the user has a sign-out link', 'shop', 0, held],
    ['a ready page whose script never yields does not hold smoke up', 'busy', 0, held],
    ['a lost session sent to the sign-in page gives 2, its "expired" notice aside', 'lost-dash', 2, lost('/dash', '/login')],
    ['a lost session sent to a sign-in page with no password field gives 2', 'lost-link', 2, lost('/by-link', '/login-link')],
    ['a lost session sent to a sign-in page with no field at all gives 2', 'lost-text', 2, lost('/by-text', '/login-text')],
    ['a lost session that gets the form in place gives 2', 'lost-place', 2, lost('/in-place', '/in-place')],
    ['a ready page that shows everyone the same sign-in form gives 2', 'public', 2, lost('/public', '/public')],
    ['a lost session sent to the sign-in route of a hash router gives 2, and names it', 'lost-hash', 2, lost('/#/dashboard', '/#/login')],
    ['a session a hash router keeps only in memory gives 2', 'lost-memory', 2, lost('/#/dashboard', '/#/login')],
    ['a ready path / that a hash router moves to /#/home passes with no note', 'root-held', 0, /^ok: (?!.*note:)/m],
    ['a ready route a hash router moves to another route passes with its note', 'hash-old', 0, /note: the page ended on \/#\/home, not \/#\/old/],
    ['a hash router that shows its sign-in route while it restores the session passes with no note', 'hash-restores', 0, /^ok: (?!.*note:)/m],
    ['a lost session with a signed-in ready signal gives 2 for the sign-in, not 3 for a page never ready', 'lost-signal', 2, lost('/dash', '/login')],
    ['a signed-in ready signal that shows passes', 'signal-held', 0, held],
    ['a session restored for 6 s on the sign-in route, then the signal, passes', 'signal-restores', 0, /^ok: (?!.*note:)/m],
    ['a session restored on the sign-in route by a request made after the page first went quiet passes', 'late-restore', 0, /^ok: (?!.*note:)/m],
    ['a session restored on the sign-in route with no request, 4 s after load, passes', 'timer-restore', 0, /^ok: (?!.*note:)/m],
    ['a sign-in page everyone gets as the session endpoint fails gives 2, its line keeping the wait and the failed requests', 'down-me', 2, /^smoke failed: down-me: the sign-in did not hold: .*; after 15 s: "h1:text-is\("\/home"\)" never appeared; first failed requests: 500 \/me$/m],
    ['a page that shows the ready signal and moves on to a 500 during the look gives 2', 'shell-500', 2, /answered 500 \(after a redirect to \/ready\/500\)/],
  ];
  const vars = { ...env, QA_HOME: home2 };
  const before = server.readies;
  const li = await run(process.execPath, [LOADER, 'login', 'lost-dash', '--state', path.join(tmp, 'state.json')], checkout, vars);
  report('login: the state is saved without a look at the ready page', li.code === 0 && server.readies === before, `exit ${li.code}, ${server.readies - before} opened: ${li.out}`);
  // Four at a time.
  for (let i = 0; i < signsIn.length; i += 4) {
    const some = signsIn.slice(i, i + 4);
    const rs = await Promise.all(some.map(([, user]) => run(process.execPath, [LOADER, 'smoke', user], checkout, vars)));
    some.forEach(([name, , code, re], k) => report(`smoke: ${name}`, rs[k].code === code && re.test(rs[k].out), `exit ${rs[k].code} (wanted ${code}): ${rs[k].out}`));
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
      // The project that signs in, in a browser that already has the app open, signed out: the hardest start (--ready finds the
      // app open; a fresh signin.sh browser is blank).
      const folder2 = path.join(home2, 'signs-in', 'tickets', 'T-1', 'runs', 'lite-status');
      mkdirSync(path.dirname(folder2), { recursive: true });
      const rf2 = await run(process.execPath, [RUN_FOLDER, folder2], checkout, vars);
      report('lite: run-folder.mjs prepares the run folder of a project that signs in', rf2.code === 0, `exit ${rf2.code}: ${rf2.out}`);
      const on = /"onReadyPath":true/;
      const off = /"onReadyPath":false/;
      for (const [name, user, re, h1] of rf2.code !== 0 ? [] : [
        ['a user at a hash route is on the ready page, signed in', 'hash-held', on, '/dashboard'],
        ['a lost session sent to #/login is not', 'lost-hash', off],
        ['a user at a #!/ route is on the ready page', 'bang-held', on, '/dashboard'],
        ['a lost session sent to #!/login is not', 'lost-bang', off],
        ['a ready path / that the app moves to /#/home is on the ready page', 'root-held', on, '/home'],
        ['a ready path / whose lost session ends on /#/login is not', 'lost-root', off],
        ['a route the app moves to another route is not', 'hash-old', off],
        ['a route the app adds a query to is', 'hash-tabs', on, '/tabs?tab=1'],
        ['a trailing slash on a route is no difference', 'hash-slash', on],
        ['a plain anchor is no route', 'anchor', on, 'Dashboard'],
        ['a hash router that shows its sign-in route while it restores the session, 2.5 s long, is on the ready page', 'slow-restores', on, '/home'],
        ['one that stays there is not', 'lost-restores', off],
        ['a lost session a shell sends to /login a moment later is not on the ready page', 'lost-shell', off],
        ['a held one stays', 'shell-held', on],
        ['a shell that moves on to a 500 a moment later throws', 'shell-500', /^throws: the ready page answered 500 at /],
      ]) {
        const context = await browser.newContext();
        const p = await context.newPage();
        let got;
        try {
          await p.goto(baseURL);
          await p.getByText('Sign in').first().waitFor();
          await context.addCookies([{ name: 'sid', value: user.startsWith('lost') ? 'stale' : 'ok', url: baseURL }]);
          const fn = (0, eval)(`(${readFileSync(path.join(folder2, `ready-u${Object.keys(routes).indexOf(user)}.js`), 'utf8')})`);
          got = String(await fn(p));
          if (h1 && (await p.locator('h1').textContent()) !== h1) got = `the page shows ${await p.locator('h1').textContent()}: ${got}`;
        } catch (e) {
          got = `throws: ${String(e.message).split('\n')[0]}`;
        }
        await context.close();
        report(`lite: ${name}`, re.test(got) && !got.startsWith('the page shows'), got);
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  server.closeAllConnections();
  server.close();
}

if (good) rmSync(tmp, { recursive: true, force: true });
else console.log(`the self-test's files are kept in ${tmp}`);
console.log(`SELFTEST: ${good ? 'ok' : 'FAILED'}`);
process.exit(good ? 0 : 1);
