// Generated from shared/starter-helpers/watchPageErrors.js by tools/sync.mjs. Edit the source, not this copy.
// watchPageErrors(page): collects the page's console errors and uncaught errors from now on; returns { list, stop }, list holding { t, kind, text }, each text cut to 300 characters. Touches: any page. Not checked yet.
const watchPageErrors = (page) => {
  const list = [];
  const onConsole = (m) => { if (m.type() === 'error') list.push({ t: Date.now(), kind: 'console', text: m.text().replace(/\s+/g, ' ').slice(0, 300) }); };
  const onError = (e) => list.push({ t: Date.now(), kind: 'uncaught', text: String((e && e.message) || e).replace(/\s+/g, ' ').slice(0, 300) });
  page.on('console', onConsole);
  page.on('pageerror', onError);
  return { list, stop: () => { page.off('console', onConsole); page.off('pageerror', onError); } };
};
// check: const w = watchPageErrors(page);
// check: await page.evaluate(() => console.error('kept helpers check'));
// check: for (let i = 0; i < 30 && !w.list.length; i++) await page.waitForTimeout(100);
// check: w.stop();
// check: if (!w.list.some((e) => e.text.includes('kept helpers check'))) throw new Error('the console error was not collected');
// check: return 'console error collected';
