// Generated from shared/scripts/local-guard.cjs by tools/sync.mjs. Edit the source, not this copy.
// The off-machine guard of every Flawless browser. make-pw.sh (heavy-test), run-folder.mjs (lite-test) and
// the warm-up (kept-helpers.mjs) copy it into a run folder's .playwright/ and name it under browser.initPage
// in .playwright/cli.config.json, so the Playwright CLI runs it on every page it opens. The loader
// (qa-config.mjs) imports guardDocuments from it for its own browsers (keepLocal), so both stop a page the
// same way.
//
// The stop (guardDocuments): one CDP session per browser has Chromium pause every document request at the
// Fetch domain's Request stage. Chromium pauses there before anything is sent, and again at each redirect
// hop, and a popup's first request too, since the session is browser-wide. A page's main-frame document
// headed for a host that is not this machine (localhost, 127.0.0.1, [::1] or a name ending in .localhost)
// is failed with BlockedByClient: the command that made it fails with net::ERR_BLOCKED_BY_CLIENT, and no
// request reaches that host. Full Chromium (the CLI's browser) may still open a connection to the host
// before the stop (a TCP connect, a TLS hello naming it); no request is sent on it. Chromium places the
// frame: a page target is a main frame; an iframe target, or no target at all (Chromium answers "No
// target with given id", which is an in-process iframe), is a subframe; any other answer or error counts
// as a main frame, so its request is stopped. The page's own requests to other hosts (a CDN font, an
// analytics call, a prefetch or prerender it asks for) and its iframes go through, as the docs allow.
//
// Two backstops stay. A route on the browser context aborts a main-frame navigation off this machine: it
// is set once by the context's first page, as keepLocal's is, since the CLI runs this only after a page
// exists. And a page found on another host anyway is replaced at once with a page that says so, so no
// step acts on that host. While a route is set, Playwright turns the HTTP cache off.
// NON_LOCAL and isLocalHost are copies of the loader's; tools/sync.mjs --check fails when they differ.
//

// Every http(s) or ws(s) URL whose host is not this machine (the loader's NON_LOCAL).
const NON_LOCAL = /^(?:https?|wss?):\/\/(?![^/?#]*@)(?!(?:localhost|127\.0\.0\.1|\[::1\]|[^/?#:]*\.localhost)(?::\d+)?(?:[/?#]|$))|^(?:https?|wss?):\/\/[^/?#]*@/i;

function isLocalHost(host) {
  const h = String(host || '').toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || h.endsWith('.localhost');
}

// The host of a URL off this machine, or null.
function awayHost(url) {
  try {
    const u = new URL(url);
    return /^(https?|wss?):$/.test(u.protocol) && !isLocalHost(u.hostname) ? u.host : null;
  } catch {
    return null;
  }
}

// Whether a paused document request belongs to a page's main frame. A main frame's id is its page
// target's id. An in-process subframe is no target (Chromium answers "No target with given id"), and an
// out-of-process one is a target of type iframe. Any other answer counts as a main frame.
async function isMainFrame(cdp, frameId) {
  if (!frameId) return true;
  try {
    const { targetInfo } = await cdp.send('Target.getTargetInfo', { targetId: frameId });
    return !targetInfo || targetInfo.type !== 'iframe';
  } catch (e) {
    return !/no target with given id/i.test(String((e && e.message) || e));
  }
}

// The browsers whose stop is set (or being set): the promise of its CDP session.
const stopped = new WeakMap();

// Sets the stop on a browser, once. Rejects when it cannot be set (a browser with no CDP, so not
// Chromium), and the caller then opens nothing on it.
function guardDocuments(browser) {
  if (!browser || typeof browser.newBrowserCDPSession !== 'function') {
    return Promise.reject(new Error('the off-machine guard needs a Chromium browser object it can reach over CDP, and this one has none'));
  }
  if (!stopped.has(browser)) {
    stopped.set(browser, (async () => {
      const cdp = await browser.newBrowserCDPSession();
      cdp.on('Fetch.requestPaused', async (e) => {
        const host = awayHost(e.request && e.request.url);
        let stop = false;
        try { stop = !!host && await isMainFrame(cdp, e.frameId); } catch { stop = !!host; }
        const answer = stop
          ? cdp.send('Fetch.failRequest', { requestId: e.requestId, errorReason: 'BlockedByClient' })
          : cdp.send('Fetch.continueRequest', { requestId: e.requestId });
        await answer.catch(() => {}); // the page or the browser closed meanwhile
      });
      await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }] });
      return cdp;
    })());
  }
  return stopped.get(browser);
}

function blockedPage(host) {
  const h = host.replace(/[<>&"]/g, '');
  const html = `<!doctype html><title>Blocked: left this machine</title><body style="font:16px system-ui;margin:40px">
<h1>Blocked: this page reached ${h}, which is not this machine</h1>
<p>QA runs drive only the local app. The run folder's browser guard stops such a page before its request is sent; this one got there anyway, so the guard replaced it and no step acts on that host.</p></body>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

// The contexts whose route is set (or being set), so a second page does not add a second route.
const routed = new WeakMap();

function routeContext(context) {
  if (!routed.has(context)) {
    routed.set(context, context.route(NON_LOCAL, (route) => {
      const req = route.request();
      // A popup's first navigation comes before its frame exists, and frame() throws: that is a
      // main frame too.
      let sub = false;
      try { sub = !!req.frame().parentFrame(); } catch { sub = false; }
      const host = req.isNavigationRequest() && !sub ? awayHost(req.url()) : null;
      return host ? route.abort('blockedbyclient') : route.fallback();
    }));
  }
  return routed.get(context);
}

// The CLI loads an init page with require() and calls its default export with { page }.
module.exports.default = async ({ page }) => {
  await guardDocuments(page.context().browser());
  await routeContext(page.context());
  const replace = () => {
    const host = awayHost(page.url());
    if (host) page.goto(blockedPage(host)).catch(() => {});
  };
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) replace();
  });
  replace();
};

// For the loader, which stops its own browsers' pages with it.
module.exports.guardDocuments = guardDocuments;
// For tools/sync.mjs, which checks these against the loader's.
module.exports.NON_LOCAL = NON_LOCAL;
module.exports.isLocalHost = isLocalHost;

