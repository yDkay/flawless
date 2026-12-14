// Generated from shared/starter-helpers/watchRequests.js by tools/sync.mjs. Edit the source, not this copy.
// watchRequests(page, urlPart = '', all = false): records the page's fetch and XHR calls (every request when all is true) whose URL holds urlPart, from now on, as { t, method, path, status }, path the path and query on the page's own origin (the whole URL elsewhere), status a number or failed: <reason>; returns { list, since, stop }, since(t) the ones from t on. Touches: any page. Not checked yet.
const watchRequests = (page, urlPart = '', all = false) => {
  const list = [];
  const byReq = new Map();
  let origin = null;
  try { origin = new URL(page.url()).origin; } catch {}
  const where = (u) => { try { const x = new URL(u); return x.origin === origin ? x.pathname + x.search : u; } catch { return u; } };
  const onReq = (r) => {
    if (!r.url().includes(urlPart)) return;
    if (!all && !['fetch', 'xhr'].includes(r.resourceType())) return;
    const e = { t: Date.now(), method: r.method(), path: where(r.url()), status: null };
    byReq.set(r, e);
    list.push(e);
  };
  const onResp = (res) => { const e = byReq.get(res.request()); if (e) e.status = res.status(); };
  const onFail = (r) => { const e = byReq.get(r); if (e) e.status = 'failed: ' + ((r.failure() || {}).errorText || 'unknown'); };
  page.on('request', onReq);
  page.on('response', onResp);
  page.on('requestfailed', onFail);
  return { list, since: (t) => list.filter((e) => e.t >= t), stop: () => { page.off('request', onReq); page.off('response', onResp); page.off('requestfailed', onFail); } };
};
// check: const w = watchRequests(page, '/kept-helpers-check-');
// check: await page.evaluate(() => fetch('/kept-helpers-check-' + Date.now()).then((r) => r.status, () => 'failed'));
// check: for (let i = 0; i < 30 && !w.list.some((e) => e.status !== null); i++) await page.waitForTimeout(100);
// check: w.stop();
// check: if (w.list.length !== 1 || w.list[0].status === null) throw new Error('the call was not recorded with its answer');
// check: return `one call recorded, ${w.list[0].method} answered ${w.list[0].status}`;
