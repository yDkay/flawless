// Generated from shared/starter-helpers/linesWith.js by tools/sync.mjs. Edit the source, not this copy.
// linesWith(page, words): the lines of the page's visible text that hold any of words, in page order. Touches: any page. Not checked yet.
const linesWith = async (page, words) => (await page.evaluate(() => document.body.innerText)).split('\n').map((l) => l.trim()).filter((l) => l && words.some((w) => l.includes(w)));
// check: const lines = await linesWith(page, ['']);
// check: if (!lines.length) throw new Error('the ready page shows no text');
// check: return `${lines.length} lines of text`;
