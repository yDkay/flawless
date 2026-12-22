// Generated from shared/starter-helpers/noticesSeen.js by tools/sync.mjs. Edit the source, not this copy.
// noticesSeen(page): the notifications watchNotices recorded on this page, as { t, text, bg }, one entry per text a notice showed (a countdown gives several: count notices on the page, not entries); null when no watch runs here (one ends when the page navigates). Touches: any page. Not checked yet.
const noticesSeen = async (page) => page.evaluate(() => (Array.isArray(window.__qaNotices) ? window.__qaNotices : null));
// check: await watchNotices(page);
// check: const seen = await noticesSeen(page);
// check: if (!Array.isArray(seen)) throw new Error('noticesSeen found no watch');
// check: return `${seen.length} notices so far`;
