// Generated from shared/starter-helpers/stubDialogs.js by tools/sync.mjs. Edit the source, not this copy.
// stubDialogs(page): until the page navigates, replaces its native alert, confirm and prompt with ones that record the message and say yes (confirm true, prompt its default text), since the Playwright CLI stops a script on a native dialog; dialogsSeen reads them. Touches: any page. Not checked yet.
const stubDialogs = async (page) => page.evaluate(() => {
  window.__qaDialogs = window.__qaDialogs || [];
  const rec = (type, m) => { window.__qaDialogs.push({ t: Date.now(), type, message: String(m) }); };
  window.alert = (m) => { rec('alert', m); };
  window.confirm = (m) => { rec('confirm', m); return true; };
  window.prompt = (m, d) => { rec('prompt', m); return d === undefined ? '' : String(d); };
  return 'stubbed';
});
// check: if ((await stubDialogs(page)) !== 'stubbed') throw new Error('the stub did not go in');
// check: await page.evaluate(() => window.confirm('kept helpers check'));
// check: const seen = await page.evaluate(() => window.__qaDialogs || []);
// check: if (!seen.some((d) => d.type === 'confirm' && d.message === 'kept helpers check')) throw new Error('the confirm was not recorded');
// check: return 'confirm recorded';
