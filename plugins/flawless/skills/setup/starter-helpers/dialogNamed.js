// Generated from shared/starter-helpers/dialogNamed.js by tools/sync.mjs. Edit the source, not this copy.
// dialogNamed(page, text, ms = 10000): the visible dialog whose text holds text, once it shows, as a locator; throws when none shows within ms. Touches: any dialog. Not checked yet.
const dialogNamed = async (page, text, ms = 10000) => {
  const d = page.locator('[role=dialog], [role=alertdialog], dialog[open]').filter({ hasText: text }).filter({ visible: true }).first();
  await d.waitFor({ state: 'visible', timeout: ms });
  return d;
};
// check: let threw = false;
// check: try { await dialogNamed(page, 'no dialog holds this text', 500); } catch (e) { threw = /timeout/i.test(String(e.message)); }
// check: if (!threw) throw new Error('dialogNamed did not time out on a dialog that is not there');
// check: await page.evaluate(() => { const d = document.createElement('div'); d.id = '__kh-dialog'; d.setAttribute('role', 'dialog'); d.style.cssText = 'position:fixed;top:0;left:0;width:200px;height:40px'; d.textContent = 'kept helpers check'; document.body.appendChild(d); });
// check: let n = 0;
// check: try { n = await (await dialogNamed(page, 'kept helpers check', 3000)).count(); } finally { await page.evaluate(() => { const d = document.getElementById('__kh-dialog'); if (d) d.remove(); }); }
// check: if (n !== 1) throw new Error('dialogNamed did not find a dialog added to the page');
// check: return 'it finds a dialog by its text, and times out on none';
