// Generated from shared/starter-helpers/tableRows.js by tools/sync.mjs. Edit the source, not this copy.
// tableRows(page, column): the visible table or grid that has a column header named column, as { headers, rows } with each row a list of cell texts; null when no such table shows within 5 s. Touches: any table. Not checked yet.
const tableRows = async (page, column) => {
  const t = page.locator('table, [role=grid], [role=table]').filter({ has: page.getByRole('columnheader', { name: column }) }).filter({ visible: true }).first();
  const there = await t.waitFor({ timeout: 5000 }).then(() => true, () => false);
  if (!there) return null;
  return t.evaluate((el) => {
    const txt = (c) => (c.innerText || '').replace(/\s+/g, ' ').trim();
    const headers = [...el.querySelectorAll('th, [role=columnheader]')].map(txt);
    const rows = [...el.querySelectorAll('tbody tr, [role=row]')].filter((r) => !r.querySelector('th, [role=columnheader]')).map((r) => [...r.querySelectorAll('td, [role=cell], [role=gridcell]')].map(txt));
    return { headers, rows };
  });
};
// check: await page.evaluate(() => { const t = document.createElement('table'); t.id = '__kh-table'; const head = t.createTHead().insertRow(); for (const h of ['Kept check', 'Second']) { const th = document.createElement('th'); th.textContent = h; head.appendChild(th); } const row = t.createTBody().insertRow(); for (const c of ['one', 'two']) row.insertCell().textContent = c; document.body.appendChild(t); });
// check: let got;
// check: try { got = await tableRows(page, 'Kept check'); } finally { await page.evaluate(() => { const t = document.getElementById('__kh-table'); if (t) t.remove(); }); }
// check: if (!got || got.headers.join('|') !== 'Kept check|Second' || got.rows.length !== 1 || got.rows[0].join('|') !== 'one|two') throw new Error('tableRows did not read a table added to the page: ' + JSON.stringify(got));
// check: return 'read a table of 2 columns and 1 row';
