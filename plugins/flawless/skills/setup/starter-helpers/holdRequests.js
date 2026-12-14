// Generated from shared/starter-helpers/holdRequests.js by tools/sync.mjs. Edit the source, not this copy.
// holdRequests(page, urlPart): holds every request whose URL holds urlPart until release() lets them go on, so a check can act while one is pending; returns { count, release, stop }, count() the requests held so far. Touches: any page. Not checked yet.
const holdRequests = async (page, urlPart) => {
  const held = [];
  let seen = 0;
  let open = true;
  const match = (url) => url.href.includes(urlPart);
  const handler = (route) => { if (!open) return route.fallback(); seen++; held.push(route); };
  await page.route(match, handler);
  const release = async () => { open = false; for (const r of held.splice(0)) await r.fallback().catch(() => {}); };
  return { count: () => seen, release, stop: async () => { await release(); await page.unroute(match, handler); } };
};
// check: const h = await holdRequests(page, '/kept-helpers-check-');
// check: const p = page.evaluate(() => fetch('/kept-helpers-check-' + Date.now()).then((r) => r.status, () => 'failed'));
// check: for (let i = 0; i < 30 && h.count() < 1; i++) await page.waitForTimeout(100);
// check: const held = h.count();
// check: await h.stop();
// check: const status = await p;
// check: if (held !== 1) throw new Error('the request was not held');
// check: return `held one request, then it answered ${status}`;
