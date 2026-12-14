// Generated from shared/scripts/local-guard.cjs by tools/sync.mjs. Edit the source, not this copy.
// The run browsers' off-machine guard. make-pw.sh (heavy-test) and run-folder.mjs (lite-test) copy it into
// a run folder's .playwright/ and name it under browser.initPage in .playwright/cli.config.json, so the
// Playwright CLI runs it on every page it opens. It applies the rule the loader's keepLocal applies to
// its own browsers (qa-config.mjs): a main-frame navigation to a host that is not this machine
// (localhost, 127.0.0.1, [::1] or a name ending in .localhost) is aborted, and the command that made it
// fails with net::ERR_BLOCKED_BY_CLIENT. The route sits on the browser context, set once by its first
// page, as keepLocal's does: the CLI runs this only after a page exists, too late for a page route to
// see a popup's first navigation, while a context route is already in place for every later page. A
// redirect's later hops never reach a route, so a page that lands off this machine anyway (and a page
// already there when this runs) is replaced at once with a page that says it was blocked, and no step
// acts on the other host. The page's own requests to other hosts (a CDN font, an analytics call) go
// through, as they do in the loader's browsers. While a route is set, Playwright turns the HTTP cache off.
// NON_LOCAL and isLocalHost are copies of the loader's; tools/sync.mjs --check fails when they differ.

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

function blockedPage(host) {
  const html = `<!doctype html><title>Blocked: left this machine</title><body style="font:16px system-ui;margin:40px">
<h1>Blocked: this page left this machine for ${host.replace(/[<>&"]/g, '')}</h1>
<p>QA runs drive only the local app. The run folder's browser guard stopped here; nothing was done on that host.</p></body>`;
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

// For tools/sync.mjs, which checks these against the loader's.
module.exports.NON_LOCAL = NON_LOCAL;
module.exports.isLocalHost = isLocalHost;
