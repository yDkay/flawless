// The off-machine guard of every Flawless browser. make-pw.sh (heavy-test), run-folder.mjs (lite-test) and
// the warm-up (kept-helpers.mjs) copy it into a run folder's .playwright/ and name it under browser.initPage
// in .playwright/cli.config.json, so the Playwright CLI runs it on every page it opens. The loader
// (qa-config.mjs) imports guardDocuments from it for its own browsers (keepLocal), so both stop a page the
// same way.
//
// The stop (guardDocuments): one CDP session per browser has Chromium pause every document request at the
// Fetch domain's Request stage. Chromium pauses there before anything is sent, and again at each redirect
// hop, and a popup's first request too, since the session is browser-wide. A page's main-frame document
// headed for a host that is not this machine (localhost, 127.0.0.1, [::1] or a name ending in .localhost)
// is failed with BlockedByClient: the command that made it fails with net::ERR_BLOCKED_BY_CLIENT, and no
// request reaches that host. Full Chromium (the CLI's browser) may still open a connection to the host
// before the stop (a TCP connect, a TLS hello naming it); no request is sent on it. Chromium places the
// frame: a page target is a main frame; an iframe target, or no target at all (Chromium answers "No
// target with given id", which is an in-process iframe), is a subframe; any other answer or error counts
// as a main frame, so its request is stopped. The page's own requests to other hosts (a CDN font, an
// analytics call, a prefetch or prerender it asks for) and its iframes go through, as the docs allow.
//
// Two backstops stay. A route on the browser context aborts a main-frame navigation off this machine: it
// is set once by the context's first page, as keepLocal's is, since the CLI runs this only after a page
// exists. And a page found on another host anyway is replaced at once with a page that says so, so no
// step acts on that host. While a route is set, Playwright turns the HTTP cache off.
// NON_LOCAL and isLocalHost are copies of the loader's; tools/sync.mjs --check fails when they differ.
//
// sync: leave out from here
//   node local-guard.cjs --self-test [--playwright=<dir>]   both guards against loopback servers (needs
//                                                            Playwright: --playwright, else $QA_HOME/.runtime)
// sync: leave out to here

// Every http(s) or ws(s) URL whose host is not this machine (the loader's NON_LOCAL).
const NON_LOCAL = /^(?:https?|wss?):\/\/(?![^/?#]*@)(?!(?:localhost|127\.0\.0\.1|\[::1\]|[^/?#:]*\.localhost)(?::\d+)?(?:[/?#]|$))|^(?:https?|wss?):\/\/[^/?#]*@/i;

function isLocalHost(host) {
  const h = String(host || '').toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost');
}

// The host of a URL off this machine, or null.
function awayHost(url) {
  try {
    const u = new URL(url);
    return /^(https?|wss?):$/.test(u.protocol) && !isLocalHost(u.hostname) ? u.host : null;
  } catch {
    return null;
  }
}

// Whether a paused document request belongs to a page's main frame. A main frame's id is its page
// target's id. An in-process subframe is no target (Chromium answers "No target with given id"), and an
// out-of-process one is a target of type iframe. Any other answer counts as a main frame.
async function isMainFrame(cdp, frameId) {
  if (!frameId) return true;
  try {
    const { targetInfo } = await cdp.send('Target.getTargetInfo', { targetId: frameId });
    return !targetInfo || targetInfo.type !== 'iframe';
  } catch (e) {
    return !/no target with given id/i.test(String((e && e.message) || e));
  }
}

// The browsers whose stop is set (or being set): the promise of its CDP session.
const stopped = new WeakMap();

// Sets the stop on a browser, once. Rejects when it cannot be set (a browser with no CDP, so not
// Chromium), and the caller then opens nothing on it.
function guardDocuments(browser) {
  if (!browser || typeof browser.newBrowserCDPSession !== 'function') {
    return Promise.reject(new Error('the off-machine guard needs a Chromium browser object it can reach over CDP, and this one has none'));
  }
  if (!stopped.has(browser)) {
    stopped.set(browser, (async () => {
      const cdp = await browser.newBrowserCDPSession();
      cdp.on('Fetch.requestPaused', async (e) => {
        const host = awayHost(e.request && e.request.url);
        let stop = false;
        try { stop = !!host && await isMainFrame(cdp, e.frameId); } catch { stop = !!host; }
        const answer = stop
          ? cdp.send('Fetch.failRequest', { requestId: e.requestId, errorReason: 'BlockedByClient' })
          : cdp.send('Fetch.continueRequest', { requestId: e.requestId });
        await answer.catch(() => {}); // the page or the browser closed meanwhile
      });
      await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }] });
      return cdp;
    })());
  }
  return stopped.get(browser);
}

function blockedPage(host) {
  const h = host.replace(/[<>&"]/g, '');
  const html = `<!doctype html><title>Blocked: left this machine</title><body style="font:16px system-ui;margin:40px">
<h1>Blocked: this page reached ${h}, which is not this machine</h1>
<p>QA runs drive only the local app. The run folder's browser guard stops such a page before its request is sent; this one got there anyway, so the guard replaced it and no step acts on that host.</p></body>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

// The contexts whose route is set (or being set), so a second page does not add a second route.
const routed = new WeakMap();

function routeContext(context) {
  if (!routed.has(context)) {
    routed.set(context, context.route(NON_LOCAL, (route) => {
      const req = route.request();
      // A popup's first navigation comes before its frame exists, and frame() throws: that is a
      // main frame too.
      let sub = false;
      try { sub = !!req.frame().parentFrame(); } catch { sub = false; }
      const host = req.isNavigationRequest() && !sub ? awayHost(req.url()) : null;
      return host ? route.abort('blockedbyclient') : route.fallback();
    }));
  }
  return routed.get(context);
}

// The CLI loads an init page with require() and calls its default export with { page }.
module.exports.default = async ({ page }) => {
  await guardDocuments(page.context().browser());
  await routeContext(page.context());
  const replace = () => {
    const host = awayHost(page.url());
    if (host) page.goto(blockedPage(host)).catch(() => {});
  };
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) replace();
  });
  replace();
};

// For the loader, which stops its own browsers' pages with it.
module.exports.guardDocuments = guardDocuments;
// For tools/sync.mjs, which checks these against the loader's.
module.exports.NON_LOCAL = NON_LOCAL;
module.exports.isLocalHost = isLocalHost;

// sync: leave out from here
// ---------------------------------------------------------------------------------------------------------
// --self-test: both guards against two loopback servers, an app and a receiver that stands in for another
// host. The other host is `localhost.` on the receiver's port: both guards count it off this machine, and
// Chromium reaches it on loopback with no DNS lookup, so nothing can leave the machine. Each case counts
// the requests the receiver got. The loader's guard (keepLocal, as browser.mjs and the clip runner use it)
// runs in the headless shell the loader launches; the CLI's (this file's default export, run on every page
// as it opens, as the CLI runs an init page) runs in full Chromium, the CLI's browser, when it is installed.

async function selfTest() {
  const http = require('node:http');
  const path = require('node:path');
  const fs = require('node:fs');
  const { pathToFileURL } = require('node:url');
  const flag = (process.argv.find((a) => a.startsWith('--playwright=')) || '').slice(13);
  let fail = 0;
  const ok = (cond, name, more = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${!cond && more ? ` (${more})` : ''}`); if (!cond) fail = 1; };

  const loaderFile = path.join(__dirname, 'qa-config.mjs');
  if (!fs.existsSync(loaderFile)) { console.log(`NOT RUN: no qa-config.mjs beside this file in ${__dirname}`); process.exit(3); }
  const loader = await import(pathToFileURL(loaderFile).href);
  const home = path.join(loader.QA_HOME, '.runtime');
  const dir = flag ? path.resolve(flag.replace(/^~(?=\/)/, require('node:os').homedir())) : home;
  let chromium;
  let version;
  try {
    const req = require('node:module').createRequire(path.join(fs.realpathSync(dir), 'package.json'));
    ({ chromium } = req('playwright'));
    ({ version } = req('playwright/package.json'));
  } catch (e) {
    console.log(`NOT RUN: no Playwright at ${dir} (${String(e.message).split('\n')[0]}); /flawless:setup puts one in ${home}, or pass --playwright=<dir>`);
    process.exit(3);
  }

  let hits = [];
  const receiver = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      hits.push(`${req.method} ${req.url}${body ? ` ${body}` : ''}`);
      if (req.url === '/payload') {
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end("<!doctype html><h1>other host</h1><img src='/payload-img'><script>fetch('/payload-fetch');navigator.sendBeacon('/payload-beacon','x')</script>");
      }
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><h1>receiver</h1>');
    });
  });
  await new Promise((r) => receiver.listen(0, '127.0.0.1', r));
  const away = `http://localhost.:${receiver.address().port}`;
  const html = (body) => `<!doctype html><html><body>${body}</body></html>`;
  const app = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const go = (code, to) => { res.writeHead(code, { location: to }); res.end(); };
      const page = (body) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html(body)); };
      switch (new URL(req.url, 'http://x').pathname) {
        case '/': return page('<h1>home</h1>');
        case '/landed': return page('<h1>landed</h1>');
        case '/local': return go(302, '/landed');
        case '/go': return go(302, `${away}/hit-302`);
        case '/go2': return go(302, '/go');
        case '/go-payload': return go(302, `${away}/payload`);
        case '/form': return page("<form method='post' action='/submit307'><input name='secret' value='s3cr3t'><button id='b'>send</button></form>");
        case '/submit307': return go(307, `${away}/hit-307`);
        case '/popup': return page("<button id='open' onclick=\"window.open('/go-popup')\">open</button><a id='blank' target='_blank' href='/go-blank'>blank</a><a id='link' href='/go-link'>link</a>");
        case '/go-popup': return go(302, `${away}/hit-popup`);
        case '/go-blank': return go(302, `${away}/hit-blank`);
        case '/go-link': return go(302, `${away}/hit-link`);
        case '/allowed': return page(`<img src='${away}/hit-img'><iframe src='${away}/hit-iframe'></iframe><iframe src='/go-iframe'></iframe>`);
        case '/go-iframe': return go(302, `${away}/hit-iframe-302`);
        default: res.writeHead(404); return res.end('no');
      }
    });
  });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const settle = (ms = 600) => new Promise((r) => setTimeout(r, ms));
  const wait = (p, ms = 5000) => Promise.race([p, settle(ms).then(() => null)]);

  // Each case drives the page the way a step would, then returns the pages the context holds.
  const CASES = [
    { name: 'a local 302 to localhost.', run: async (p) => p.goto(`${base}/go`) },
    { name: 'a 302 chain (local, local, other host)', run: async (p) => p.goto(`${base}/go2`) },
    { name: 'a form POST answered with a 307 (the body is not re-sent)', run: async (p) => { await p.goto(`${base}/form`); await p.click('#b'); } },
    { name: 'window.open of a local redirect', popup: true, run: async (p) => { await p.goto(`${base}/popup`); await p.click('#open'); } },
    { name: 'a target=_blank link through a redirect', popup: true, run: async (p) => { await p.goto(`${base}/popup`); await p.click('#blank'); } },
    { name: 'a link click through a redirect', run: async (p) => { await p.goto(`${base}/popup`); await p.click('#link'); } },
    { name: 'a redirect to a page that runs scripts', run: async (p) => p.goto(`${base}/go-payload`) },
  ];

  async function runCases(label, browser, open) {
    for (const c of CASES) {
      const context = await browser.newContext();
      const { page, state } = await open(context);
      hits = [];
      let err = '';
      const popup = c.popup ? context.waitForEvent('page', { timeout: 5000 }).catch(() => null) : null;
      try { await c.run(page); } catch (e) { err = String(e.message).split('\n')[0]; }
      if (popup) { const pp = await popup; if (pp) await wait(pp.waitForLoadState().catch(() => {})); }
      await settle();
      ok(hits.length === 0, `${label}: ${c.name}: the other host got no request`, `it got ${hits.join(', ')}${err ? `; ${err}` : ''}`);
      if (state) ok(!!state.violation, `${label}: ${c.name}: the hop is noted`);
      await context.close();
    }
    // A redirect on this machine still lands, and the page's own requests and iframes still go out.
    const context = await browser.newContext();
    const { page } = await open(context);
    hits = [];
    let landed = '';
    try { await page.goto(`${base}/local`); landed = new URL(page.url()).pathname; } catch (e) { landed = String(e.message).split('\n')[0]; }
    ok(landed === '/landed', `${label}: a local 302 to a local page still lands`, `got ${landed}`);
    await page.goto(`${base}/allowed`).catch(() => {});
    await settle(1000);
    const want = ['GET /hit-img', 'GET /hit-iframe', 'GET /hit-iframe-302'];
    ok(want.every((w) => hits.includes(w)), `${label}: the page's own image and iframes (one through a redirect) still load, as the docs allow`, `got ${hits.join(', ') || 'nothing'}`);
    await context.close();
  }

  const browsers = [];
  try {
    console.log(`Playwright ${version} at ${dir}`);
    // The loader's guard, as browser.mjs and the clip runner use it: keepLocal on the context, guardPage on its page.
    const shell = await chromium.launch({ ...loader.SANDBOX, headless: true });
    browsers.push(shell);
    await runCases('loader', shell, async (context) => {
      const { ctx, state } = await loader.keepLocal(context, base);
      return { page: loader.guardPage(await context.newPage(), ctx, base, state), state };
    });

    // The CLI's guard: this file's default export on every page as it opens, in full Chromium when installed.
    let full = null;
    try { full = await chromium.launch({ ...loader.SANDBOX, headless: true, channel: 'chromium' }); } catch { full = null; }
    if (!full) console.log('note: no full Chromium build for this Playwright: the CLI guard runs in the headless shell');
    const cliBrowser = full || await chromium.launch({ ...loader.SANDBOX, headless: true });
    browsers.push(cliBrowser);
    await runCases(`cli${full ? '' : ' (headless shell)'}`, cliBrowser, async (context) => {
      context.on('page', (p) => { module.exports.default({ page: p }).catch(() => {}); });
      const page = await context.newPage();
      await module.exports.default({ page });
      return { page, state: null };
    });

    // The backstop: a page already on another host when the guard starts (here, in a browser with no
    // guard yet, so the receiver gets that one request) is replaced at once.
    const bare = await chromium.launch({ ...loader.SANDBOX, headless: true });
    browsers.push(bare);
    const page = await (await bare.newContext()).newPage();
    await page.goto(`${away}/already-there`);
    await module.exports.default({ page });
    await wait(page.waitForURL(/^data:/).catch(() => {}));
    const shown = await page.locator('h1').textContent().catch(() => '');
    ok(/^Blocked: this page reached localhost\.:\d+, which is not this machine$/.test(shown || ''), 'a page already on another host is replaced with the blocked page', `it shows ${JSON.stringify(shown)}`);
    let refused = '';
    try { await guardDocuments({}); } catch (e) { refused = e.message; }
    ok(/needs a Chromium browser/.test(refused), 'the stop refuses a browser it cannot reach over CDP');
  } catch (e) {
    console.log(`FAIL the self-test stopped: ${String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')}`);
    fail = 1;
  } finally {
    for (const b of browsers) await b.close().catch(() => {});
    receiver.closeAllConnections?.();
    app.closeAllConnections?.();
    await new Promise((r) => receiver.close(r));
    await new Promise((r) => app.close(r));
  }
  console.log(fail ? 'local-guard self-test FAILED' : 'local-guard self-test passed');
  process.exit(fail);
}

if (require.main === module) {
  if (process.argv.includes('--self-test')) selfTest();
  else { console.error('usage: node local-guard.cjs --self-test [--playwright=<dir>]'); process.exit(64); }
}
// sync: leave out to here
