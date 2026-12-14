// Generated from shared/starter-helpers/byTestId.js by tools/sync.mjs. Edit the source, not this copy.
// byTestId(page, id, attr = <this app's test id attribute>): the visible elements whose test id is id, as a locator; attr is the attribute the app's own tests use (data-testid, data-cy, data-test or data-qa), which setup's warm-up fits to this app. Touches: any page. Not checked yet.
const byTestId = (page, id, attr = 'data-testid') => page.locator(`[${attr}="${id}"]`).filter({ visible: true });
// check: const attr = 'data-testid';
// check: const id = await page.locator(`[${attr}]`).filter({ visible: true }).first().getAttribute(attr, { timeout: 5000 }).catch(() => null);
// check: if (!id) throw new Error(`no visible element with ${attr} on the ready page`);
// check: const n = await byTestId(page, id).count();
// check: if (n < 1) throw new Error('byTestId found nothing for a test id the page shows');
// check: return `${n} elements for one ${attr}`;
