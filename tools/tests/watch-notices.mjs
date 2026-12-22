#!/usr/bin/env node
// The notifications watcher setup ships (shared/starter-helpers/watchNotices.js, read by noticesSeen.js), fitted as setup's
// warm-up fits it, in a real browser: it records what the page showed. A notice that stays on the page and takes a new
// text (a status going "Saving…" to "Saved", a text node's data) is recorded each time; one cleared and shown again is
// recorded again; hidden text (display none, visibility hidden, the hidden attribute, no height) is not, until it shows;
// a notice a modal dialog marked aria-hidden, a screen-reader-only live region, a display: contents notice, a notice
// that shows by a style alone, a new or replaced node and react-toastify's nested markup are recorded, and a re-render
// with the same text is not. A toast placed fixed, absolute or float in a live region with no height is on the screen and
// recorded; one that region clips away is not. Its own self-check, the one setup's warm-up and every run's start check run, passes on the
// page, and fails on the 1.0.0 helper (tools/tests/fixtures/watchNotices-1.0.0.js), which missed the change of text and
// recorded the hidden one.
//
//   node tools/tests/watch-notices.mjs --self-test
//
// It serves its pages on 127.0.0.1 from this process and uses the Playwright install of $QA_HOME/.runtime (else
// ~/qa/.runtime), as smoke-status.mjs does; it writes only a temporary folder it removes. tools/test.mjs runs it in the
// browser group.
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (process.argv[2] !== '--self-test') {
  console.error('usage: node tools/tests/watch-notices.mjs --self-test');
  process.exit(2);
}
const expandHome = (p) => (p === '~' ? os.homedir() : p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
const runtime = path.join(path.resolve(expandHome(process.env.QA_HOME || '~/qa')), '.runtime');
const pwDir = ['@playwright/test', 'playwright'].map((p) => path.join(runtime, 'node_modules', p)).find(existsSync);
if (!pwDir) {
  console.log(`FAIL no Playwright install at ${runtime} (/flawless:setup puts one there)`);
  process.exit(1);
}
const { chromium } = createRequire(path.join(pwDir, 'package.json'))(pwDir);
const kh = await import(pathToFileURL(path.join(root, 'shared', 'scripts', 'kept-helpers.mjs')).href);

// The starters as setup's warm-up fits them (to react-toastify here); the 1.0.0 watchNotices fitted the same way.
const starter = (file) => { const raw = readFileSync(file, 'utf8'); return { ...kh.parseKept(raw, path.basename(file)), raw }; };
const fit = (watch) => kh.fitStarters([starter(watch), starter(path.join(root, 'shared', 'starter-helpers', 'noticesSeen.js'))], { libs: [{ name: 'react-toastify', from: 'in package.json' }], testId: null });
const fitted = fit(path.join(root, 'shared', 'starter-helpers', 'watchNotices.js'));
const old = fit(path.join(root, 'tools', 'tests', 'fixtures', 'watchNotices-1.0.0.js'));
const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'watch-notices-')));
const modFile = path.join(tmp, 'helpers.mjs');
writeFileSync(modFile, `${fitted.map((k) => k.decl).join('\n')}\nexport { watchNotices, noticesSeen };\n`);
const { watchNotices, noticesSeen } = await import(pathToFileURL(modFile).href);

const PAGE = `<!doctype html><html><head><style>.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}
.flat{height:0;overflow:hidden}.grow{transform:scale(0)}</style></head><body><main><h1>Notices</h1>
<div id="st" role="status"></div>
<div id="tn" role="status">Ready</div>
<div id="dn" role="alert" style="display:none">Saved one</div>
<div id="vh" role="alert" style="visibility:hidden">Saved two</div>
<div id="ha" role="alert" hidden>Saved three</div>
<div id="fl" role="alert" class="flat">Saved four</div>
<div id="sr" role="status" class="sr"></div>
<div id="dc" role="status" style="display:contents"></div>
<div id="behind" aria-hidden="true"></div>
<div id="slot"></div><div class="Toastify"></div>
<div id="shapes"></div>
<a id="away" href="/other">Other</a></main></body></html>`;
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(req.url.startsWith('/other') ? '<!doctype html><main><h1>Other</h1></main>' : PAGE);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let good = true;
const report = (name, ok, detail) => { if (ok) console.log(`ok ${name}`); else { good = false; console.log(`FAIL ${name}: ${detail}`); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(base);
  const texts = async () => (await noticesSeen(page)).map((n) => n.text);
  // Each step changes the page, waits longer than the watch's 250 ms read, and gives what the watch holds since `from`.
  const after = async (fn, from = 0) => { await page.evaluate(fn); await page.waitForTimeout(400); return (await texts()).slice(from); };
  report('the watch starts', (await watchNotices(page)) === 'watching', 'it did not say watching');
  report('a notice on the page when the watch starts is recorded, a hidden one is not', same(await texts(), ['Ready']), JSON.stringify(await texts()));
  await after(() => { document.getElementById('st').textContent = 'Saving…'; });
  const saved = await after(() => { document.getElementById('st').textContent = 'Saved'; });
  report('a status that stays on the page is recorded with each new text', same(saved, ['Ready', 'Saving…', 'Saved']), JSON.stringify(saved));
  report('a re-render with the same text is not recorded again', same(await after(() => { document.getElementById('st').innerHTML = '<span>Saved</span>'; }), ['Ready', 'Saving…', 'Saved']), JSON.stringify(await texts()));
  report("a text node's new data is recorded", (await after(() => { document.getElementById('tn').firstChild.data = 'Save failed'; })).at(-1) === 'Save failed', JSON.stringify(await texts()));
  await after(() => { document.getElementById('st').textContent = ''; });
  const again = await after(() => { document.getElementById('st').textContent = 'Saved'; });
  report('a notice cleared and shown again with the same text is recorded again', again.filter((t) => t === 'Saved').length === 2, JSON.stringify(again));
  const n0 = (await texts()).length;
  report('hidden text is never recorded (display none, visibility hidden, the hidden attribute, no height)', !(await texts()).some((t) => /^Saved (one|two|three|four)$/.test(t)), JSON.stringify(await texts()));
  const shown = await after(() => {
    document.getElementById('dn').style.display = 'block';
    document.getElementById('vh').style.visibility = 'visible';
    document.getElementById('ha').hidden = false;
    document.getElementById('fl').classList.remove('flat');
  }, n0);
  report('each is recorded once it shows', same([...shown].sort(), ['Saved four', 'Saved one', 'Saved three', 'Saved two']), JSON.stringify(shown));
  const n1 = (await texts()).length;
  const replaced = await after(() => { const d = document.createElement('div'); d.setAttribute('role', 'status'); d.textContent = 'Replaced'; document.getElementById('slot').replaceChildren(d); }, n1);
  report('a notice in a new node is recorded', same(replaced, ['Replaced']), JSON.stringify(replaced));
  const n2 = (await texts()).length;
  const nested = await after(() => { const d = document.createElement('div'); d.className = 'Toastify__toast'; d.innerHTML = '<div role="alert"><span>Toast saved</span></div>'; document.querySelector('.Toastify').appendChild(d); }, n2);
  report("react-toastify's toast with an inner role=alert is recorded once", same(nested, ['Toast saved']), JSON.stringify(nested));
  const n3 = (await texts()).length;
  const sr = await after(() => { document.getElementById('sr').textContent = 'Announced'; }, n3);
  report('a screen-reader-only live region is recorded', same(sr, ['Announced']), JSON.stringify(sr));
  const n3a = (await texts()).length;
  const dc = await after(() => { document.getElementById('dc').textContent = 'Contents only'; }, n3a);
  report('a display: contents notice whose only child is text is recorded', same(dc, ['Contents only']), JSON.stringify(dc));
  // Live regions with no height of their own, as toast libraries build them: what is on the screen is recorded, what the
  // region clips away is not.
  const shapes = [
    ['a fixed toast in a role=status region with no height', '<div role="status"><div style="position:fixed;bottom:8px;right:8px">Shape one</div></div>', true],
    ['an absolute toast in a role=alert region with no height', '<div style="position:relative"><div role="alert"><p style="position:absolute;top:0;right:0;margin:0">Shape two</p></div></div>', true],
    ['a fixed region of 0 x 0 whose toasts are absolute', '<div role="status" style="position:fixed;top:0;right:0;width:0;height:0"><div style="position:absolute;top:8px;right:8px;width:120px">Shape three</div></div>', true],
    ['a floated toast in a role=status region', '<div role="status"><div style="float:right">Shape four</div></div>', true],
    ['an inline role=alert span holding a fixed toast', '<span role="alert"><div style="position:fixed;top:0">Shape five</div></span>', true],
    ['a fixed toast in a region of height 0 that hides its overflow, not positioned', '<div role="status" style="height:0;overflow:hidden"><div style="position:fixed;bottom:0;left:0">Shape six</div></div>', true],
    ['not: an absolute toast that a positioned region of height 0 clips away', '<div role="status" style="position:relative;height:0;overflow:hidden"><div style="position:absolute;top:0">Shape seven</div></div>', false],
    ['not: a toast of display none in a region with no height', '<div role="status"><div style="position:fixed;display:none">Shape eight</div></div>', false],
    ['not: text that a region of height 0 clips away', '<div role="status" style="height:0;overflow:hidden"><div>Shape nine</div></div>', false],
  ];
  for (const [name, html, onScreen] of shapes) {
    const n = (await texts()).length;
    await page.evaluate((h) => { document.getElementById('shapes').innerHTML = h; }, html);
    await page.waitForTimeout(400);
    const got = (await texts()).slice(n);
    report(name, same(got, onScreen ? [/Shape \w+/.exec(html)[0]] : []), JSON.stringify(got));
  }
  await page.evaluate(() => { document.getElementById('shapes').innerHTML = ''; });
  const n4 = (await texts()).length;
  const behind = await after(() => { const d = document.createElement('div'); d.setAttribute('role', 'status'); d.textContent = 'Saved behind a dialog'; document.getElementById('behind').appendChild(d); }, n4);
  report('a notice on the screen under aria-hidden (a modal dialog hides the rest from screen readers) is recorded', same(behind, ['Saved behind a dialog']), JSON.stringify(behind));
  const n5 = (await texts()).length;
  await page.evaluate(() => { const d = document.createElement('div'); d.setAttribute('role', 'status'); d.className = 'grow'; d.id = 'grow'; d.textContent = 'Grown'; document.body.appendChild(d); });
  await page.waitForTimeout(400);
  const grown = await after(() => { const s = document.createElement('style'); s.textContent = '#grow{transform:none}'; document.head.appendChild(s); }, n5);
  report('a notice that shows by a style alone, with no change to its element, is recorded', same(grown, ['Grown']), JSON.stringify(grown));
  const rec = (await noticesSeen(page)).at(-1);
  report('each record is { t, text, bg }', same(Object.keys(rec), ['t', 'text', 'bg']) && Number.isFinite(rec.t) && /^rgba?\(/.test(rec.bg), JSON.stringify(rec));
  await watchNotices(page);
  report('a second watch starts a new list with what shows now', (await texts()).includes('Saved') && !(await texts()).includes('Saving…'), JSON.stringify(await texts()));
  await page.click('#away');
  await page.waitForURL(/\/other$/);
  report('noticesSeen is null once the page navigated', (await noticesSeen(page)) === null, 'not null');
  // The self-check, run as setup's warm-up and a run's start check send it to the Playwright CLI.
  const selfCheck = async (decls) => {
    const fn = (0, eval)(kh.checkScript(decls, [decls[0]], { baseURL: base, ready: { path: '/', waitFor: 'main', timeoutMs: 15000 } }));
    const p = await browser.newPage();
    try { const out = String(await fn(p)); return JSON.parse(out.slice(out.indexOf('[')))[0]; } finally { await p.close(); }
  };
  const mine = await selfCheck(fitted);
  report('its own self-check passes on the ready page', mine.ok === true, JSON.stringify(mine));
  const theirs = await selfCheck([{ ...old[0], check: fitted[0].check }, old[1]]);
  report('and fails on the 1.0.0 helper', theirs.ok === false && /a new text in a notice that stays on the page was not recorded/.test(theirs.why), JSON.stringify(theirs));
} catch (e) {
  good = false;
  console.log(`FAIL the self-test stopped: ${e.stack || e.message}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  rmSync(tmp, { recursive: true, force: true });
}
console.log(good ? 'all passed' : 'some failed');
process.exit(good ? 0 : 1);
