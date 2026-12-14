// Generated from shared/starter-helpers/openDialogs.js by tools/sync.mjs. Edit the source, not this copy.
// openDialogs(page): the visible dialogs' texts (the first 300 characters of each, spaces folded), [] when none is open. Touches: any dialog. Not checked yet.
const openDialogs = async (page) => page.evaluate(() => [...document.querySelectorAll('[role=dialog], [role=alertdialog], dialog[open]')].filter((d) => d.getClientRects().length && d.getBoundingClientRect().height > 0).map((d) => (d.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300)));
// check: const before = await openDialogs(page);
// check: if (!Array.isArray(before)) throw new Error('openDialogs did not return a list');
// check: await page.evaluate(() => { const d = document.createElement('div'); d.id = '__kh-dialog'; d.setAttribute('role', 'dialog'); d.style.cssText = 'position:fixed;top:0;left:0;width:200px;height:40px'; d.textContent = 'kept helpers check'; document.body.appendChild(d); });
// check: let found;
// check: try { found = await openDialogs(page); } finally { await page.evaluate(() => { const d = document.getElementById('__kh-dialog'); if (d) d.remove(); }); }
// check: if (!found.includes('kept helpers check')) throw new Error('openDialogs did not read a dialog added to the page');
// check: return `${before.length} dialogs open on the ready page`;
