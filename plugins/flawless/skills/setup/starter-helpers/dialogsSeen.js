// Generated from shared/starter-helpers/dialogsSeen.js by tools/sync.mjs. Edit the source, not this copy.
// dialogsSeen(page): the native dialogs stubDialogs recorded on this page, as { t, type, message }; null when no stub runs here (one ends when the page navigates). Touches: any page. Not checked yet.
const dialogsSeen = async (page) => page.evaluate(() => (Array.isArray(window.__qaDialogs) ? window.__qaDialogs : null));
// check: await stubDialogs(page);
// check: await page.evaluate(() => window.alert('kept helpers check'));
// check: const seen = await dialogsSeen(page);
// check: if (!seen || !seen.some((d) => d.type === 'alert')) throw new Error('dialogsSeen did not return the alert');
// check: return `${seen.length} dialogs recorded`;
