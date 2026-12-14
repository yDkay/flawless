// Generated from shared/starter-helpers/listOptions.js by tools/sync.mjs. Edit the source, not this copy.
// listOptions(page): the texts of the visible options of an open list box or menu (role option or menuitem), [] when none is open. Touches: any list box. Not checked yet.
const listOptions = async (page) => page.evaluate(() => [...document.querySelectorAll('[role=option], [role=menuitem]')].filter((o) => o.getClientRects().length).map((o) => (o.innerText || o.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()));
// check: const before = await listOptions(page);
// check: if (!Array.isArray(before)) throw new Error('listOptions did not return a list');
// check: await page.evaluate(() => { const l = document.createElement('div'); l.id = '__kh-list'; l.setAttribute('role', 'listbox'); const o = document.createElement('div'); o.setAttribute('role', 'option'); o.textContent = 'kept option'; l.appendChild(o); document.body.appendChild(l); });
// check: let shown;
// check: try { shown = await listOptions(page); } finally { await page.evaluate(() => { const l = document.getElementById('__kh-list'); if (l) l.remove(); }); }
// check: if (!shown.includes('kept option')) throw new Error('listOptions did not read a list box added to the page');
// check: return `${before.length} options showing on the ready page`;
