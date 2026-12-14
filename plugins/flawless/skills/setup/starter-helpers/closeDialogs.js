// Generated from shared/starter-helpers/closeDialogs.js by tools/sync.mjs. Edit the source, not this copy.
// closeDialogs(page, ms = 10000): presses Escape until no dialog shows, at most five times; returns how many presses it took, and throws when one still shows. Touches: any dialog. Not checked yet.
const closeDialogs = async (page, ms = 10000) => {
  const open = page.locator('[role=dialog], [role=alertdialog], dialog[open]').filter({ visible: true });
  let n = 0;
  while ((await open.count()) && n < 5) {
    await page.keyboard.press('Escape');
    n++;
    await open.first().waitFor({ state: 'hidden', timeout: ms / 5 }).catch(() => {});
  }
  if (await open.count()) throw new Error('a dialog still shows after five Escape presses');
  return n;
};
// check: const n = await closeDialogs(page);
// check: return `${n} Escape presses`;
