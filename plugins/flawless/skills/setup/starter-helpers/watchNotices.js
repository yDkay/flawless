// Generated from shared/starter-helpers/watchNotices.js by tools/sync.mjs. Edit the source, not this copy.
// watchNotices(page, sel = <this app's notification selector>): starts recording every notification the page shows until it navigates, as { t, text, bg } with bg its background color; sel is the CSS selector of one notification (role alert and role status, plus the UI library's own toasts and snackbars, which setup's warm-up fits to this app); noticesSeen reads them. Touches: any page. Not checked yet.
const watchNotices = async (page, sel = '[role=alert], [role=status]') => page.evaluate((SEL) => {
  window.__qaNotices = [];
  if (window.__qaNoticeObs) window.__qaNoticeObs.disconnect();
  const seen = new WeakSet();
  const scan = () => {
    for (const el of document.querySelectorAll(SEL)) {
      if (seen.has(el) || (el.parentElement && el.parentElement.closest(SEL))) continue;
      const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      seen.add(el);
      window.__qaNotices.push({ t: Date.now(), text, bg: getComputedStyle(el).backgroundColor });
    }
  };
  window.__qaNoticeObs = new MutationObserver(scan);
  window.__qaNoticeObs.observe(document.body, { childList: true, subtree: true, characterData: true });
  scan();
  return 'watching';
}, sel);
// check: if ((await watchNotices(page)) !== 'watching') throw new Error('the watch did not start');
// check: await page.evaluate(() => { const n = document.createElement('div'); n.id = '__kh-notice'; n.setAttribute('role', 'alert'); n.textContent = 'kept helpers check'; document.body.appendChild(n); });
// check: let seen = [];
// check: try {
// check:   for (let i = 0; i < 30 && !seen.some((x) => x.text === 'kept helpers check'); i++) { await page.waitForTimeout(100); seen = await page.evaluate(() => window.__qaNotices || []); }
// check: } finally { await page.evaluate(() => { const n = document.getElementById('__kh-notice'); if (n) n.remove(); }); }
// check: if (!seen.some((x) => x.text === 'kept helpers check')) throw new Error('a role alert added to the page was not recorded');
// check: return 'a notice recorded';
