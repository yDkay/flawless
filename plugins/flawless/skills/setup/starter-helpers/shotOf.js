// Generated from shared/starter-helpers/shotOf.js by tools/sync.mjs. Edit the source, not this copy.
// shotOf(page, locator, file, pad = 8): a screenshot of the area around locator's first match, pad pixels on each side within the window, saved to file (a path in the run folder), or returned as a picture when file is null. Touches: any page. Not checked yet.
const shotOf = async (page, locator, file, pad = 8) => {
  const b = await locator.first().boundingBox({ timeout: 10000 });
  if (!b) throw new Error('shotOf: the element is not on screen');
  const vp = page.viewportSize() || { width: 1280, height: 720 };
  const x = Math.max(0, b.x - pad);
  const y = Math.max(0, b.y - pad);
  const clip = { x, y, width: Math.max(1, Math.min(vp.width - x, b.width + 2 * pad)), height: Math.max(1, Math.min(vp.height - y, b.height + 2 * pad)) };
  return page.screenshot(file ? { path: file, clip } : { clip });
};
// check: const png = await shotOf(page, page.locator('body'), null);
// check: if (!png || !png.length) throw new Error('no picture');
// check: return `a picture of ${png.length} bytes`;
