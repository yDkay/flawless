// Generated from shared/starter-helpers/watchNotices.js by tools/sync.mjs. Edit the source, not this copy.
// watchNotices(page, sel = <this app's notification selector>): starts recording every notification the page shows until it navigates, as { t, text, bg } with bg its background color: a notice when it shows, and again each time it shows a new text (the same element going from "Saving…" to "Saved", or cleared and shown again), never text that does not show (display none, the hidden attribute, visibility hidden, no box: Playwright's toBeVisible rule, so aria-hidden alone hides nothing), in the page's own document (not in a shadow root or a frame, as before); sel is the CSS selector of one notification (role alert and role status, plus the UI library's own toasts and snackbars, which setup's warm-up fits to this app); noticesSeen reads them. Touches: any page. Not checked yet.
const watchNotices = async (page, sel = '[role=alert], [role=status]') => page.evaluate((SEL) => {
  window.__qaNotices = [];
  if (window.__qaNoticeObs) window.__qaNoticeObs.disconnect();
  if (window.__qaNoticeTick) clearInterval(window.__qaNoticeTick);
  // The text each notice showed when last read ('' for none): a new one is recorded, the same one again is not.
  const last = new WeakMap();
  let present = new Set();
  // A box of its own; a display: contents notice has its children's, elements or text, as Playwright counts them.
  const boxed = (n) => {
    const r = n.nodeType === 3 ? (() => { const g = document.createRange(); g.selectNodeContents(n); return g.getBoundingClientRect(); })() : n.getBoundingClientRect();
    return (r.width > 0 && r.height > 0) || (n.nodeType === 1 && getComputedStyle(n).display === 'contents' && [...n.childNodes].some((c) => (c.nodeType === 1 || c.nodeType === 3) && boxed(c)));
  };
  const scan = () => {
    const now = new Set();
    for (const el of document.querySelectorAll(SEL)) {
      if (el.parentElement && el.parentElement.closest(SEL)) continue;
      now.add(el);
      // innerText leaves out the hidden parts of a notice that shows; one with no box shows nothing.
      const text = boxed(el) ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '';
      if (text === (last.get(el) || '')) continue;
      last.set(el, text);
      if (text) window.__qaNotices.push({ t: Date.now(), text, bg: getComputedStyle(el).backgroundColor });
    }
    // A notice taken off the page and put back shows anew.
    for (const el of present) if (!now.has(el)) last.delete(el);
    present = now;
  };
  window.__qaNoticeObs = new MutationObserver(scan);
  window.__qaNoticeObs.observe(document.body, { childList: true, subtree: true, characterData: true });
  // A notice may show by a class, a style or a CSS transition alone: read every 250 ms too.
  window.__qaNoticeTick = setInterval(scan, 250);
  scan();
  return 'watching';
}, sel);
// check: if ((await watchNotices(page)) !== 'watching') throw new Error('the watch did not start');
// check: await page.evaluate(() => { for (const [id, text, hide] of [['__kh-notice', 'kept helpers check', false], ['__kh-hidden', 'kept helpers check, hidden', true]]) { const n = document.createElement('div'); n.id = id; n.setAttribute('role', 'alert'); n.textContent = text; if (hide) n.style.display = 'none'; document.body.appendChild(n); } });
// check: let seen = [];
// check: const saw = (t) => seen.some((x) => x.text === t);
// check: const read = async (t) => { for (let i = 0; i < 30 && !saw(t); i++) { await page.waitForTimeout(100); seen = await page.evaluate(() => window.__qaNotices || []); } };
// check: try {
// check:   await read('kept helpers check');
// check:   await page.evaluate(() => { document.getElementById('__kh-notice').textContent = 'kept helpers check, changed'; });
// check:   await read('kept helpers check, changed');
// check: } finally { await page.evaluate(() => { for (const id of ['__kh-notice', '__kh-hidden']) document.getElementById(id)?.remove(); }); }
// check: if (!saw('kept helpers check')) throw new Error('a role alert added to the page was not recorded');
// check: if (!saw('kept helpers check, changed')) throw new Error('a new text in a notice that stays on the page was not recorded');
// check: if (saw('kept helpers check, hidden')) throw new Error('the text of a hidden notice was recorded');
// check: return 'a notice recorded';
