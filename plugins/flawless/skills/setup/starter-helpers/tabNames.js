// Generated from shared/starter-helpers/tabNames.js by tools/sync.mjs. Edit the source, not this copy.
// tabNames(page): the visible tabs' names, the selected one with a leading *, [] when the page has none. Touches: any tab list. Not checked yet.
const tabNames = async (page) => page.evaluate(() => [...document.querySelectorAll('[role=tab]')].filter((t) => t.getClientRects().length).map((t) => (t.getAttribute('aria-selected') === 'true' ? '*' : '') + (t.innerText || t.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()));
// check: const before = await tabNames(page);
// check: if (!Array.isArray(before)) throw new Error('tabNames did not return a list');
// check: await page.evaluate(() => { const l = document.createElement('div'); l.id = '__kh-tabs'; l.setAttribute('role', 'tablist'); for (const [name, on] of [['kept one', 'true'], ['kept two', 'false']]) { const t = document.createElement('button'); t.setAttribute('role', 'tab'); t.setAttribute('aria-selected', on); t.textContent = name; l.appendChild(t); } document.body.appendChild(l); });
// check: let tabs;
// check: try { tabs = await tabNames(page); } finally { await page.evaluate(() => { const l = document.getElementById('__kh-tabs'); if (l) l.remove(); }); }
// check: if (!tabs.includes('*kept one') || !tabs.includes('kept two')) throw new Error('tabNames did not read a tab list added to the page');
// check: return `${before.length} tabs on the ready page`;
