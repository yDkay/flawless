#!/usr/bin/env node
// Generated from shared/scripts/fetch-media.mjs by tools/sync.mjs. Edit the source, not this copy.
// Fetch the image and video links a PR, a review comment or a ticket holds into the ticket's media/
// folder, without a link's text ever reaching a command line.
//
//   fetch-media.mjs --links <file> --to <media folder> --code-host <kind> [options]
//   fetch-media.mjs --self-test
//
// <file> holds the links, one per line, written with the Write tool (never with echo or a heredoc); `-`
// reads them from stdin. <kind> is the config's codeHost.kind (github, gitlab, bitbucket, none).
// Options:
//   --remote <name>     the git remote whose host is the code host's own (default origin)
//   --repo <folder>     the checkout the remote and the CLI retry are read in (default this folder)
//   --tracker <kind>    the config's tracker.kind; linear adds its upload host, uploads.linear.app
//   --video             the links are videos or recordings the user said yes to: no time or size cap,
//                       and any file type but an HTML or text page is kept
//   --approved          the user said yes to these links by name in chat: the host check is skipped
//                       (every other check holds). Never for a link nobody asked the user about.
//
// Each link is checked before anything runs:
//   - only the characters A-Z a-z 0-9 . _ ~ : / ? # & + , = % - are allowed, at most 2048 of them; a link
//     with a quote, a backtick, $, (, ), a backslash, a space, @, brackets or anything else is refused
//     and never fetched (it is named as not read; the user can open it by hand);
//   - https only, no user name or password in it, no port;
//   - the host, read from the parsed link (never a substring match), is one of the code host's own:
//     github.com and any host ending in .githubusercontent.com when <kind> is github, and the host of
//     `git remote get-url <remote>` for any kind; plus uploads.linear.app with --tracker linear.
//     A link on any other host is not fetched: it is printed as `ask`, for the user's OK.
// A link that passes is fetched with curl, its arguments passed as a list (no shell), one request at a time:
//   curl -q -fs --proto =https --globoff --max-time <s> --max-filesize 20000000 -w %{http_code}\n%{redirect_url} -o <file> <url>
// -q first, so a ~/.curlrc never changes what curl does (a proxy comes from HTTPS_PROXY and NO_PROXY, a
// CA bundle from CURL_CA_BUNDLE, which curl still reads), and no -L: curl never follows a redirect itself.
// A redirect is followed here, one hop at a time: the URL it names, resolved against the URL that named
// it, goes through the same checks as a link before anything is sent to it. A hop to a host the link
// could not name without a yes prints `ask <that host>: <link>` and is not fetched; a hop that fails a
// check (plain http, a port, a user name, a character outside the safe set) is not read. --approved
// (the user said yes to that link) covers every host of its chain, a video's CDN say, and no other
// check: a link the host rules alone let through is checked at each hop. One exception, the code host's own storage:
// a redirect from github.com to github-production-user-asset-6210df.s3.amazonaws.com (where GitHub keeps
// uploaded images and videos) with --code-host github, and one from bitbucket.org to
// bbuseruploads.s3.amazonaws.com (Bitbucket Cloud's) with --code-host bitbucket, is followed without
// asking. GitLab keeps none: its object storage is the instance's own choice, so a GitLab upload that
// redirects to it is asked about. At most 5 redirects, a URL met twice is a loop, and the 60 s cap
// covers the whole chain (no --max-time or --max-filesize with --video). An HTTP error is curl's exit
// 22, or any failed fetch whose status code is 4xx or 5xx: some curl builds (8.7 over HTTP/2, the one
// macOS ships) exit 56 on a 404. When curl fails with an HTTP error and the URL's host is the code
// host's own, it is fetched once more through the code host's CLI, which signs its own requests: `gh api
// <link>` for a github.com link (`--hostname <host>` for a GitHub Enterprise remote), `gh api
// repos/<owner>/<repo>/contents/<path>?ref=<ref>` raw for a raw.githubusercontent.com link, `glab api
// projects/:id/uploads/<secret>/<name>` for a GitLab upload link. The CLI follows redirects itself, so it
// runs with HTTPS_PROXY set to a filter in this script that opens a tunnel only to port 443 of the code
// host's own hosts (above), its API (api.github.com for gh) and its storage, or of any host with
// --approved, and refuses any other before anything is sent; NO_PROXY is unset for it. The filter
// reaches the host through the user's own proxy when HTTPS_PROXY names one and NO_PROXY does not name
// the host. Other .githubusercontent.com links are signed
// and expire: read the PR again for a fresh link.
// A file from the CLI over 20 MB (images), a file `file -b --mime-type` does not call image/* (images),
// an HTML or text page (videos), and any failed fetch are deleted, so an error page is never read as
// media. The file name is the link's last path part with every character other than a letter, a digit,
// `.`, `_` or `-` turned into `-`, at most 100 characters, with -2, -3 ... added when this call already
// wrote that name. A file of that name already in the folder is replaced.
//
// It prints one line per link, in the order given, and exits 0 when it ran (whatever each link gave):
//   saved <file> (<type>, <bytes> bytes)
//   ask <host>: <link>                  not fetched: the host is not the code host's own (for a redirect,
//                                       <host> is where it heads; a yes to <link> covers its redirects)
// An ask or a not read line names the link by its scheme, host and path only, never its query or
// fragment, which can carry a signature or a token.
//   refused <why>: <link as JSON>       not fetched: the link failed a check above
//   not read <why>: <link>              the fetch failed, or the file was not what it should be
// Exit 2 on a usage error, with nothing fetched.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import tls from 'node:tls';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 20000000;
const SAFE = /^[A-Za-z0-9._~:/?#&+,=%-]+$/;
const LINEAR_UPLOADS = 'uploads.linear.app';
const MAX_HOPS = 5;
// Where a code host keeps its users' uploads, so where its own attachment links redirect: a redirect
// from `from` to `to` is followed without asking when the code host is `kind`.
const STORAGE = [
  { kind: 'github', from: 'github.com', to: 'github-production-user-asset-6210df.s3.amazonaws.com' },
  { kind: 'bitbucket', from: 'bitbucket.org', to: 'bbuseruploads.s3.amazonaws.com' },
];

function usage(msg) {
  if (msg) console.error(msg);
  console.error(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => /^\/\/ {3}fetch-media\.mjs /.test(l)).map((l) => l.slice(5)).join('\n'));
  process.exit(2);
}

// The host of a git remote URL: https://host/..., ssh://git@host:22/..., or git@host:owner/repo.
export function remoteHost(url) {
  const u = String(url || '').trim();
  if (!u) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) {
    try { return new URL(u).hostname.toLowerCase() || null; } catch { return null; }
  }
  const scp = /^(?:[^@/]+@)?([^:/]+):/.exec(u);
  return scp ? scp[1].toLowerCase() : null;
}

export function allowedHosts({ kind, remote, tracker }) {
  const exact = new Set();
  const suffixes = [];
  if (kind === 'github') { exact.add('github.com'); suffixes.push('.githubusercontent.com'); }
  if (remote) exact.add(remote);
  if (tracker === 'linear') exact.add(LINEAR_UPLOADS);
  return { exact, suffixes, has: (h) => exact.has(h) || suffixes.some((s) => h.endsWith(s) && h.length > s.length) };
}

// One link against the rules in the header. Returns { ok, url, host } or { ok: false, verdict, why }.
export function checkLink(raw, hosts, { approved = false } = {}) {
  const link = String(raw);
  if (link.length > 2048) return { ok: false, verdict: 'refused', why: 'longer than 2048 characters' };
  if (!SAFE.test(link)) return { ok: false, verdict: 'refused', why: 'a character outside the safe set' };
  let u;
  try { u = new URL(link); } catch { return { ok: false, verdict: 'refused', why: 'not a link' }; }
  if (u.protocol !== 'https:' || !link.toLowerCase().startsWith('https://')) return { ok: false, verdict: 'refused', why: 'not https' };
  if (u.username || u.password) return { ok: false, verdict: 'refused', why: 'a user name in the link' };
  if (u.port) return { ok: false, verdict: 'refused', why: 'a port in the link' };
  const host = u.hostname.toLowerCase();
  if (!host || !/^[a-z0-9.-]+$/.test(host)) return { ok: false, verdict: 'refused', why: 'not a plain host name' };
  if (!approved && !hosts.has(host)) return { ok: false, verdict: 'ask', host };
  return { ok: true, url: u, host };
}

// A link as an ask or a not read line names it: scheme, host and path, never the query or the fragment,
// which can carry a signature or a token that would then reach a comment.
export function shown(link) {
  try { const u = new URL(link); return `${u.protocol}//${u.host}${u.pathname}`; } catch { return String(link).replace(/[?#][\s\S]*$/, ''); }
}

// Where a redirect may go: the URL it names, resolved against the URL that named it, through checkLink.
// approved (the user said yes to the link by name) covers every host of its chain; without it, the code
// host's storage is followed from the code host's host only. Every other check holds either way.
// Returns checkLink's answer, with the URL it names on an ask or a refusal.
export function nextHop(location, from, hosts, { kind = null, approved = false } = {}) {
  let next;
  try { next = new URL(location, from); } catch { return { ok: false, verdict: 'refused', why: 'not a link', url: String(location) }; }
  const fromHost = from.hostname.toLowerCase();
  const toHost = next.hostname.toLowerCase();
  const storage = STORAGE.some((s) => s.kind === kind && s.from === fromHost && s.to === toHost);
  const c = checkLink(next.href, hosts, { approved: approved || storage });
  return c.ok ? c : { ...c, url: next.href };
}

// The hosts the code host's CLI may open a tunnel to: the code host's own (the link checks' hosts), its
// API (api.github.com for gh) and its upload storage; with approved, any host, as for curl.
export function cliHosts(hosts, { kind, approved = false }) {
  return (h) => approved || hosts.has(h) || (kind === 'github' && h === 'api.github.com') || STORAGE.some((s) => s.kind === kind && s.to === h);
}

// The user's own proxy for a host, read from the environment the way Go's clients (gh, glab) read it:
// HTTPS_PROXY, else https_proxy, unless NO_PROXY (else no_proxy) names the host: * for every host, a
// name for it and its subdomains, .name for its subdomains only, name:port for that port only.
export function userProxy(host, env = process.env) {
  const raw = env.HTTPS_PROXY || env.https_proxy;
  if (!raw) return null;
  const h = String(host).toLowerCase();
  for (let e of String(env.NO_PROXY || env.no_proxy || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)) {
    if (e === '*') return null;
    const port = /:(\d+)$/.exec(e);
    if (port) { if (port[1] !== '443') continue; e = e.slice(0, port.index); }
    if (e.startsWith('*.')) e = e.slice(1);
    if (e.startsWith('.') ? h.endsWith(e) : h === e || h.endsWith(`.${e}`)) return null;
  }
  try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`); } catch { return null; }
}

// A tunnel to host:443 through the user's proxy: CONNECT, then cb once the proxy answers 2xx. The socket
// errors when the proxy refuses or cannot be reached.
function throughProxy(proxy, host, cb) {
  const port = Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80);
  const sock = proxy.protocol === 'https:' ? tls.connect({ host: proxy.hostname, port, servername: proxy.hostname }) : net.connect(port, proxy.hostname);
  const auth = proxy.username ? `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}\r\n` : '';
  sock.once(proxy.protocol === 'https:' ? 'secureConnect' : 'connect', () => sock.write(`CONNECT ${host}:443 HTTP/1.1\r\nHost: ${host}:443\r\n${auth}\r\n`));
  let got = Buffer.alloc(0);
  const onData = (d) => {
    got = Buffer.concat([got, d]);
    const end = got.indexOf('\r\n\r\n');
    if (end < 0) { if (got.length > 16384) sock.destroy(new Error('the proxy answer is too long')); return; }
    sock.removeListener('data', onData);
    sock.pause();
    if (!/^HTTP\/1\.[01] 2\d\d/.test(got.subarray(0, end).toString('latin1'))) { sock.destroy(new Error('the proxy refused the tunnel')); return; }
    if (got.length > end + 4) sock.unshift(got.subarray(end + 4));
    cb();
  };
  sock.on('data', onData);
  return sock;
}

// The filter the code host's CLI goes through (its HTTPS_PROXY): a CONNECT to port 443 of a host allow()
// takes gets a tunnel, through the user's own proxy when the environment names one for that host; any
// other CONNECT, and any plain-http request, gets 403 before anything is sent, and its host is kept in
// refused. connect is net.connect, or a stand-in in the self-test; env is the environment the user's
// proxy is read from.
export function cliGuard(allow, { connect = net.connect, env = process.env } = {}) {
  const refused = [];
  const server = http.createServer((req, res) => {
    let host = String(req.url);
    try { host = new URL(req.url).host; } catch { /* keep it as given */ }
    refused.push(host);
    res.writeHead(403);
    res.end();
  });
  server.on('connect', (req, client, head) => {
    const m = /^([a-z0-9.-]+):(\d+)$/i.exec(String(req.url || ''));
    const host = m ? m[1].toLowerCase() : String(req.url);
    if (!m || m[2] !== '443' || !allow(host)) {
      refused.push(m && m[2] !== '443' ? `${host}:${m[2]}` : host);
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    let open = false;
    const ready = () => {
      open = true;
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head && head.length) up.write(head);
      up.pipe(client);
      client.pipe(up);
    };
    const proxy = userProxy(host, env);
    const up = proxy ? throughProxy(proxy, host, ready) : connect(443, host, ready);
    up.on('error', () => { if (open) client.destroy(); else client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); });
    client.on('error', () => up.destroy());
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}`,
    refused,
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  })));
}

export function fileName(url, taken) {
  const parts = url.pathname.split('/').filter(Boolean);
  let last = parts.length ? parts[parts.length - 1] : '';
  try { last = decodeURIComponent(last); } catch { /* keep it encoded */ }
  let name = last.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 100);
  if (!name || /^\.+$/.test(name)) name = 'media';
  let out = name;
  for (let n = 2; taken.has(out); n++) {
    const dot = name.lastIndexOf('.');
    out = dot > 0 ? `${name.slice(0, dot)}-${n}${name.slice(dot)}` : `${name}-${n}`;
  }
  taken.add(out);
  return out;
}

// The code host's CLI retry for a link on the code host's own host, as a list of arguments, or null.
export function retryCommand(url, host, { kind, remote }) {
  if (kind === 'github') {
    if (host === 'github.com') return ['gh', ['api', url.href]];
    if (host === 'raw.githubusercontent.com') {
      const p = url.pathname.split('/').filter(Boolean);
      if (p.length < 4) return null;
      const [owner, repo, ref, ...rest] = p;
      return ['gh', ['api', `repos/${owner}/${repo}/contents/${rest.join('/')}?ref=${ref}`, '-H', 'Accept: application/vnd.github.raw']];
    }
    if (host.endsWith('.githubusercontent.com')) return null;
    if (host === remote) return ['gh', ['api', '--hostname', host, url.href]];
    return null;
  }
  if (kind === 'gitlab' && host === remote) {
    const m = /\/uploads\/([A-Za-z0-9]+)\/([^/]+)$/.exec(url.pathname);
    if (!m) return null;
    return ['glab', ['api', `projects/:id/uploads/${m[1]}/${m[2]}`]];
  }
  return null;
}

function mimeOf(file) {
  const r = spawnSync('file', ['-b', '--mime-type', file], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : 'unknown';
}

// One request: curl with no -L, so a redirect comes back as its status and the URL it names, and nothing
// is sent to that URL. Returns { curl, code, location }.
function hop(href, file, opts, secondsLeft) {
  const caps = opts.video ? [] : ['--max-time', String(secondsLeft), '--max-filesize', String(MAX_BYTES)];
  const curl = spawnSync('curl', ['-q', '-fs', '--proto', '=https', '--globoff', ...caps, '-w', '%{http_code}\\n%{redirect_url}', '-o', file, href], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  const [code = '', location = ''] = String(curl.stdout || '').split('\n');
  return { curl, code: code.trim(), location: location.trim() };
}

// The code host's CLI, its output to file, through cliGuard. Resolves { status, error, refused }.
async function viaCli(retry, file, opts, allow) {
  const guard = await cliGuard(allow); // reads the user's own proxy from process.env, which the CLI's env below replaces
  const env = { ...process.env, HTTPS_PROXY: guard.url, https_proxy: guard.url, HTTP_PROXY: guard.url, http_proxy: guard.url, GH_NO_UPDATE_NOTIFIER: '1' };
  for (const k of ['NO_PROXY', 'no_proxy', 'ALL_PROXY', 'all_proxy']) delete env[k];
  const fd = openSync(file, 'w');
  try {
    const r = await new Promise((done) => {
      let child;
      try { child = spawn(retry[0], retry[1], { cwd: opts.repo, stdio: ['ignore', fd, 'ignore'], env }); } catch (e) { return done({ status: null, error: e }); }
      const timer = opts.video ? null : setTimeout(() => child.kill('SIGKILL'), 60000);
      child.on('error', (e) => { if (timer) clearTimeout(timer); done({ status: null, error: e }); });
      child.on('close', (status) => { if (timer) clearTimeout(timer); done({ status, error: null }); });
    });
    return { ...r, refused: [...guard.refused] };
  } finally {
    closeSync(fd);
    await guard.close();
  }
}

async function fetchOne(given, url, host, opts, taken, hosts) {
  const link = shown(given);
  const name = fileName(url, taken);
  const file = path.join(opts.to, name);
  const deadline = Date.now() + 60000;
  const seen = new Set([url.href]);
  let current = url;
  let h;
  for (let hops = 0; ; hops++) {
    const left = Math.ceil((deadline - Date.now()) / 1000);
    if (!opts.video && left <= 0) { rmSync(file, { force: true }); return `not read (out of time, 60 s): ${link}`; }
    h = hop(current.href, file, opts, left);
    if (h.curl.error || h.curl.status !== 0 || !/^3\d\d$/.test(h.code)) break;
    rmSync(file, { force: true });
    if (!h.location) return `not read (a redirect that names no link): ${link}`;
    if (hops >= MAX_HOPS) return `not read (more than ${MAX_HOPS} redirects): ${link}`;
    const n = nextHop(h.location, current, hosts, { kind: opts.kind, approved: opts.approved });
    if (n.verdict === 'refused') return `not read (a redirect to a link that fails a check: ${n.why}): ${link}`;
    // The link given, never the redirect's URL: a yes to that link covers its redirects.
    if (n.verdict === 'ask') return `ask ${n.host}: ${link}`;
    if (seen.has(n.url.href)) return `not read (a redirect loop): ${link}`;
    seen.add(n.url.href);
    current = n.url;
  }
  const { curl } = h;
  let via = 'curl';
  if (curl.error) { rmSync(file, { force: true }); return `not read (curl did not start: ${curl.error.code}): ${link}`; }
  if (curl.status !== 0) {
    rmSync(file, { force: true });
    if (curl.status === 63) return `not read (over 20 MB): ${link}`;
    if (curl.status === 28) return `not read (out of time, 60 s): ${link}`;
    // Exit 22 is curl's HTTP error; a build that exits otherwise on one (56, over HTTP/2) still prints the status.
    const httpError = curl.status === 22 || /^[45]\d\d$/.test(h.code);
    if (!httpError) return `not read (curl exit ${curl.status}): ${link}`;
    const at = current.hostname.toLowerCase();
    const retry = retryCommand(current, at, opts);
    if (!retry) {
      const hint = at.endsWith('.githubusercontent.com') && at !== 'raw.githubusercontent.com' ? ', a signed link that may have expired: read the PR again for a fresh one' : '';
      return `not read (HTTP error${hint}): ${link}`;
    }
    const r = await viaCli(retry, file, opts, cliHosts(hosts, { kind: opts.kind, approved: opts.approved }));
    if (r.refused.length) {
      rmSync(file, { force: true });
      return `not read (${retry[0]} was sent on to ${r.refused[0]}, which a redirect may not reach without a yes): ${link}`;
    }
    if (r.error || r.status !== 0) {
      rmSync(file, { force: true });
      return `not read (HTTP error, and ${retry[0]} could not get it either): ${link}`;
    }
    via = retry[0];
    if (!opts.video && statSync(file).size > MAX_BYTES) { rmSync(file, { force: true }); return `not read (over 20 MB): ${link}`; }
  }
  const type = mimeOf(file);
  const bad = opts.video ? /^text\//.test(type) : !/^image\//.test(type);
  if (bad) { rmSync(file, { force: true }); return `not read (${via} got ${type}, not ${opts.video ? 'a video' : 'an image'}): ${link}`; }
  return `saved ${file} (${type}, ${statSync(file).size} bytes)`;
}

function parseArgs(argv) {
  const o = { remote: 'origin', repo: process.cwd(), video: false, approved: false };
  const takes = { '--links': 'links', '--to': 'to', '--code-host': 'kind', '--remote': 'remote', '--repo': 'repo', '--tracker': 'tracker' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--video') o.video = true;
    else if (a === '--approved') o.approved = true;
    else if (takes[a]) { if (i + 1 >= argv.length) usage(`${a} needs a value`); o[takes[a]] = argv[++i]; }
    else usage(`unknown argument: ${a}`);
  }
  if (!o.links || !o.to || !o.kind) usage('give --links, --to and --code-host');
  if (!['github', 'gitlab', 'bitbucket', 'none'].includes(o.kind)) usage(`--code-host is github, gitlab, bitbucket or none, not ${o.kind}`);
  if (!path.isAbsolute(o.to)) usage(`--to needs an absolute path: ${o.to}`);
  return o;
}

async function main(argv) {
  const o = parseArgs(argv);
  const text = o.links === '-' ? readFileSync(0, 'utf8') : readFileSync(o.links, 'utf8');
  const links = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const got = spawnSync('git', ['-C', o.repo, 'remote', 'get-url', o.remote], { encoding: 'utf8' });
  o.remote = got.status === 0 ? remoteHost(got.stdout) : null;
  const hosts = allowedHosts(o);
  mkdirSync(o.to, { recursive: true });
  const taken = new Set();
  for (const link of links) {
    const c = checkLink(link, hosts, o);
    if (c.verdict === 'refused') console.log(`refused (${c.why}): ${JSON.stringify(link)}`);
    else if (c.verdict === 'ask') console.log(`ask ${c.host}: ${shown(link)}`);
    else console.log(await fetchOne(link, c.url, c.host, o, taken, hosts));
  }
}

// ---------------------------------------------------------------------------------------------------------
// --self-test: the checks on their own, then whole runs against a stand-in curl and gh on the PATH, which
// log the arguments they get and never reach the network.

async function selfTest() {
  let fail = 0;
  const ok = (cond, name, more = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${!cond && more ? ` (got ${more})` : ''}`); if (!cond) fail = 1; };
  const gh = allowedHosts({ kind: 'github', remote: 'github.com' });
  const verdict = (l, h = gh, opt) => { const c = checkLink(l, h, opt); return c.ok ? 'ok' : c.verdict; };

  ok(verdict('https://github.com/user-attachments/assets/1a2b-3c4d') === 'ok', 'a github.com attachment passes');
  ok(verdict('https://private-user-images.githubusercontent.com/1/2.png?jwt=a.b.c&x=1') === 'ok', 'a githubusercontent.com host passes');
  ok(verdict('https://githubusercontent.com/x.png') === 'ask', 'the bare suffix is not a host of it');
  ok(verdict('https://github.com.evil.example/x.png') === 'ask', 'a host that starts with github.com is asked about');
  ok(verdict('https://evilgithub.com/x.png') === 'ask', 'a host that ends in github.com is asked about');
  ok(verdict('https://x.githubusercontent.com.evil.example/a.png') === 'ask', 'a suffix in the middle is asked about');
  ok(verdict('https://example.com/a.png') === 'ask', 'any other host is asked about');
  ok(verdict('https://example.com/a.png', gh, { approved: true }) === 'ok', '--approved skips only the host check');
  for (const bad of ["https://github.com/a'$(touch x)'.png", 'https://github.com/a"b.png', 'https://github.com/a`id`.png',
    'https://github.com/$(id).png', 'https://github.com/a(b).png', 'https://github.com/a\\b.png', 'https://github.com/a b.png',
    'https://github.com/a\tb.png', 'https://github.com/a;b.png', 'https://github.com/a|b.png', 'https://github.com/a{1,2}.png',
    'https://github.com/a[1-2].png', 'https://github.com@evil.example/a.png', 'https://github.com\\@evil.example/a.png']) {
    ok(verdict(bad) === 'refused', `refused: ${JSON.stringify(bad)}`);
    ok(verdict(bad, gh, { approved: true }) === 'refused', `refused even approved: ${JSON.stringify(bad)}`);
  }
  ok(verdict('http://github.com/a.png') === 'refused', 'http is refused');
  ok(verdict('file:///etc/passwd') === 'refused', 'file: is refused');
  ok(verdict('https://github.com:8443/a.png') === 'refused', 'a port is refused');
  ok(verdict('https://user:pw%40x@github.com/a.png') === 'refused', 'a user name is refused');
  ok(verdict('https://' + 'a'.repeat(2050)) === 'refused', 'a link over 2048 characters is refused');

  const gl = allowedHosts({ kind: 'gitlab', remote: remoteHost('git@gitlab.example.com:team/app.git') });
  ok(verdict('https://gitlab.example.com/team/app/uploads/abc123/shot.png', gl) === 'ok', 'gitlab: the remote host passes (scp form)');
  ok(verdict('https://github.com/a.png', gl) === 'ask', 'gitlab: github.com is asked about');
  ok(remoteHost('https://ghe.example.com/team/app.git') === 'ghe.example.com', 'an https remote host');
  ok(remoteHost('ssh://git@ghe.example.com:22/team/app.git') === 'ghe.example.com', 'an ssh:// remote host');
  const ln = allowedHosts({ kind: 'github', remote: 'github.com', tracker: 'linear' });
  ok(verdict('https://uploads.linear.app/o/i/u', ln) === 'ok', 'linear: its upload host passes with --tracker linear');
  ok(verdict('https://uploads.linear.app/o/i/u') === 'ask', 'linear: its upload host is asked about without it');

  const taken = new Set();
  ok(fileName(new URL('https://github.com/a/shot%20one.png'), taken) === 'shot-one.png', 'the name: a space becomes -');
  ok(fileName(new URL('https://github.com/b/shot%20one.png'), taken) === 'shot-one-2.png', 'the name: a second link of that name gets -2');
  ok(fileName(new URL('https://github.com/'), taken) === 'media', 'the name: no path part gives media');
  ok(fileName(new URL('https://github.com/x/..%2F..%2Fetc'), taken) === '..-..-etc', 'the name: no slash survives');

  const r = retryCommand(new URL('https://raw.githubusercontent.com/o/r/main/docs/a.png'), 'raw.githubusercontent.com', { kind: 'github', remote: 'github.com' });
  ok(r && r[1][1] === 'repos/o/r/contents/docs/a.png?ref=main', 'retry: a raw link reads the contents API');
  const g = retryCommand(new URL('https://gitlab.example.com/team/app/uploads/abc123/shot.png'), 'gitlab.example.com', { kind: 'gitlab', remote: 'gitlab.example.com' });
  ok(g && g[0] === 'glab' && g[1][1] === 'projects/:id/uploads/abc123/shot.png', 'retry: a gitlab upload link reads through glab');
  ok(retryCommand(new URL('https://example.com/a.png'), 'example.com', { kind: 'github', remote: 'github.com' }) === null, 'retry: never for another host');

  // A redirect's next hop: checked like a link, against the URL that named it.
  const from = new URL('https://github.com/team/app/a.png');
  const hopTo = (loc, o = {}, f = from, h = gh) => { const n = nextHop(loc, f, h, { kind: 'github', ...o }); return n.ok ? `ok ${n.url.href}` : `${n.verdict} ${n.verdict === 'ask' ? n.host : n.why}`; };
  ok(hopTo('/team/app/b.png') === 'ok https://github.com/team/app/b.png', 'hop: a relative redirect resolves against the URL that named it');
  ok(hopTo('https://example.com/x.png') === 'ask example.com', 'hop: another host is asked about');
  ok(hopTo('https://github.com:8443/x.png') === 'refused a port in the link', 'hop: a port is refused');
  ok(hopTo('https://u:p@github.com/x.png') === 'refused a character outside the safe set', 'hop: a user name is refused');
  ok(hopTo('http://github.com/x.png') === 'refused not https', 'hop: plain http is refused');
  const store = 'https://github-production-user-asset-6210df.s3.amazonaws.com/1/a.png?X-Amz-Signature=ab';
  ok(hopTo(store).startsWith('ok '), "hop: github.com's own storage is followed with --code-host github");
  ok(hopTo(store, {}, new URL('https://raw.githubusercontent.com/o/r/m/a.png')) === 'ask github-production-user-asset-6210df.s3.amazonaws.com', 'hop: the storage only from github.com itself');
  ok(hopTo(store, { kind: 'gitlab' }) === 'ask github-production-user-asset-6210df.s3.amazonaws.com', "hop: GitHub's storage is not another code host's");
  ok(hopTo('https://s3.amazonaws.com/github-production-user-asset-6210df/a.png') === 'ask s3.amazonaws.com', 'hop: the bucket by path is not the storage host');
  const bb = allowedHosts({ kind: 'bitbucket', remote: 'bitbucket.org' });
  ok(hopTo('https://bbuseruploads.s3.amazonaws.com/a/b.png?Signature=x', { kind: 'bitbucket' }, new URL('https://bitbucket.org/repo/x/images/1-a.png'), bb).startsWith('ok '), "hop: bitbucket.org's own storage is followed with --code-host bitbucket");
  const said = new URL('https://example.com/a.png');
  ok(hopTo('https://cdn.example.net/a.png?sig=1', { approved: true }, said) === 'ok https://cdn.example.net/a.png?sig=1', "hop: --approved covers the link's redirect chain, a CDN included");
  ok(hopTo('https://cdn.example.net:8443/a.png', { approved: true }, said) === 'refused a port in the link', 'hop: --approved still refuses a port');
  ok(hopTo('http://cdn.example.net/a.png', { approved: true }, said) === 'refused not https', 'hop: --approved still refuses plain http');
  ok(hopTo('https://u:p@cdn.example.net/a.png', { approved: true }, said) === 'refused a character outside the safe set', 'hop: --approved still refuses a user name');
  ok(shown('https://x.example/a/b.png?jwt=1.2.3&s=4#frag') === 'https://x.example/a/b.png', 'a line names a link without its query or fragment');
  const allowCli = cliHosts(gh, { kind: 'github' });
  ok(allowCli('api.github.com') && allowCli('github.com') && allowCli('private-user-images.githubusercontent.com') && allowCli('github-production-user-asset-6210df.s3.amazonaws.com') && !allowCli('example.com'), "the CLI's tunnels: the code host's hosts, its API and its storage, nothing else");
  ok(cliHosts(gh, { kind: 'github', approved: true })('cdn.example.net'), "the CLI's tunnels with --approved: any host, as for curl");
  const px = (host, env) => { const u = userProxy(host, env); return u ? u.host : 'direct'; };
  ok(px('github.com', {}) === 'direct', "proxy: none in the environment, the filter dials the host");
  ok(px('github.com', { HTTPS_PROXY: 'http://proxy.corp.example:3128' }) === 'proxy.corp.example:3128', 'proxy: HTTPS_PROXY is used');
  ok(px('github.com', { https_proxy: 'proxy.corp.example:3128' }) === 'proxy.corp.example:3128', 'proxy: https_proxy with no scheme is used');
  ok(px('api.github.com', { HTTPS_PROXY: 'http://p.example:1', NO_PROXY: 'github.com' }) === 'direct', 'proxy: NO_PROXY with a name covers its subdomains');
  ok(px('github.com', { HTTPS_PROXY: 'http://p.example:1', NO_PROXY: '.github.com' }) === 'p.example:1', 'proxy: NO_PROXY with .name covers subdomains only');
  ok(px('github.com', { HTTPS_PROXY: 'http://p.example:1', no_proxy: 'github.com:8443' }) === 'p.example:1', 'proxy: NO_PROXY with another port does not cover 443');
  ok(px('github.com', { HTTPS_PROXY: 'http://p.example:1', NO_PROXY: 'x.example, *' }) === 'direct', 'proxy: NO_PROXY * covers every host');

  // The CLI's filter, with a loopback stand-in for the far end: a tunnel only to port 443 of an allowed host.
  const echo = net.createServer((c) => c.pipe(c));
  await new Promise((r) => echo.listen(0, '127.0.0.1', r));
  const dialed = [];
  const guard = await cliGuard((h) => h === 'github.com', { env: {}, connect: (port, host, cb) => { dialed.push(`${host}:${port}`); return net.connect(echo.address().port, '127.0.0.1', cb); } });
  const tunnel = (target) => new Promise((done) => {
    const req = http.request(guard.url, { method: 'CONNECT', path: target });
    req.on('connect', (res, sock) => {
      if (res.statusCode !== 200) { sock.destroy(); return done(res.statusCode); }
      sock.write('ping');
      sock.once('data', (d) => { sock.destroy(); done(`${res.statusCode} ${d}`); });
    });
    req.on('error', () => done('error'));
    req.end();
  });
  ok(await tunnel('github.com:443') === '200 ping', 'filter: an allowed host gets a tunnel');
  ok(await tunnel('example.com:443') === 403, 'filter: another host gets 403');
  ok(await tunnel('github.com:8443') === 403, 'filter: another port gets 403');
  const plain = await new Promise((done) => http.get(`${guard.url.replace('http://', 'http://')}/`, { headers: { host: 'example.com' } }, (res) => { res.resume(); done(res.statusCode); }).on('error', () => done('error')));
  ok(plain === 403, 'filter: a plain http request gets 403');
  ok(dialed.join(',') === 'github.com:443' && guard.refused.length === 3, 'filter: only the allowed tunnel was dialed', `dialed ${dialed.join(',')}; refused ${guard.refused.join(',')}`);
  await guard.close();

  // Through the user's own proxy: a loopback stand-in for a corporate proxy, which tunnels to the echo server.
  const seenByProxy = [];
  const corp = http.createServer();
  corp.on('connect', (req, sock) => {
    seenByProxy.push(`${req.url} ${req.headers['proxy-authorization'] || ''}`.trim());
    if (req.url.startsWith('refuse.example')) { sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    const far = net.connect(echo.address().port, '127.0.0.1', () => { sock.write('HTTP/1.1 200 OK\r\n\r\n'); far.pipe(sock); sock.pipe(far); });
  });
  await new Promise((r) => corp.listen(0, '127.0.0.1', r));
  const direct = [];
  const viaCorp = await cliGuard(() => true, {
    env: { HTTPS_PROXY: `http://qa:s3cret@127.0.0.1:${corp.address().port}`, NO_PROXY: 'internal.example' },
    connect: (port, host, cb) => { direct.push(host); return net.connect(echo.address().port, '127.0.0.1', cb); },
  });
  const through = (target) => new Promise((done) => {
    const req = http.request(viaCorp.url, { method: 'CONNECT', path: target });
    req.on('connect', (res, sock) => {
      if (res.statusCode !== 200) { sock.destroy(); return done(res.statusCode); }
      sock.write('ping');
      sock.once('data', (d) => { sock.destroy(); done(`${res.statusCode} ${d}`); });
    });
    req.on('error', () => done('error'));
    req.end();
  });
  ok(await through('github.com:443') === '200 ping' && seenByProxy[0] === `github.com:443 Basic ${Buffer.from('qa:s3cret').toString('base64')}`, "filter: the tunnel goes through the user's own proxy, with its sign-in");
  ok(await through('internal.example:443') === '200 ping' && direct.join(',') === 'internal.example', 'filter: a host NO_PROXY names is dialed directly');
  ok(await through('refuse.example:443') === 502, "filter: the user's proxy refusing the tunnel is a 502");
  await viaCorp.close();
  corp.close();
  echo.close();

  // Whole runs, with stand-ins for curl and gh.
  const t = mkdtempSync(path.join(os.tmpdir(), 'fetch-media-'));
  try {
    const bin = path.join(t, 'bin');
    const repo = path.join(t, 'repo');
    const media = path.join(t, 'media');
    const log = path.join(t, 'args.log');
    mkdirSync(bin); mkdirSync(repo);
    const png = path.join(t, 'one.png');
    writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
    // curl: logs each argument on its own line; a link with "missing" in it is an HTTP error (22), one with
    // "http2err" is an HTTP error the way curl 8.7 gives it over HTTP/2 (exit 56, the status still printed),
    // one with "reset" is a dropped connection (exit 56, no error status), one with "page" gets an HTML
    // page, any other gets the PNG.
    // Redirects come back as curl gives them with -w '%{http_code}\\n%{redirect_url}': the status, then the URL.
    writeFileSync(path.join(bin, 'curl'), `#!/bin/sh
printf '%s\\n' "curl-first:$1" >> "${log}"
for a in "$@"; do printf '%s\\n' "curl-arg:$a" >> "${log}"; done
out=; url=
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift 2;; *) url=$1; shift;; esac; done
case "$url" in *missing*) exit 22;; *http2err*) printf 404; exit 56;; *reset*) printf 200; exit 56;; *page*) echo '<html><body>sign in</body></html>' > "$out";;
  *redir-rel*) printf '302\\n/team/app/rel-final.png';;
  *redir-away*) printf '302\\nhttps://example.com/away.png?X-Amz-Signature=s3cret#frag';;
  *redir-port*) printf '302\\nhttps://github.com:8443/p.png';;
  *redir-user*) printf '302\\nhttps://u:p@example.com/u.png';;
  *redir-http*) printf '302\\nhttp://github.com/plain.png';;
  *redir-loop*) printf '302\\n%s' "$url";;
  *redir-chain*) printf '302\\n%sx' "$url";;
  *redir-storage*) printf '302\\nhttps://github-production-user-asset-6210df.s3.amazonaws.com/1/s.png?X-Amz-Signature=ab';;
  *redir-cross*) printf '302\\nhttps://cdn.example.net/x.png?sig=s3cret';;
  *redir-cdnport*) printf '302\\nhttps://cdn.example.net:8443/x.png';;
  *) cp "${png}" "$out";; esac
`);
    // gh: logs its arguments and its proxy settings; a link with "cli-away" (or "cli-port") is sent on, through
    // HTTPS_PROXY, to another host (or port), as a redirect would send the real one; any other gets the PNG.
    writeFileSync(path.join(t, 'gh.mjs'), `import http from 'node:http'; import { appendFileSync, readFileSync } from 'node:fs';
const log = (l) => appendFileSync(${JSON.stringify(log)}, l + '\\n');
const args = process.argv.slice(2);
for (const a of args) log('gh-arg:' + a);
log('gh-env:HTTPS_PROXY=' + (process.env.HTTPS_PROXY || '') + ' NO_PROXY=' + (process.env.NO_PROXY ?? 'unset'));
const away = args.some((a) => a.includes('cli-away')) ? 'example.org:443' : args.some((a) => a.includes('cli-port')) ? 'github.com:8443' : null;
if (!away) { process.stdout.write(readFileSync(${JSON.stringify(png)})); process.exit(0); }
const req = http.request(process.env.HTTPS_PROXY, { method: 'CONNECT', path: away });
req.on('connect', (res, sock) => { log('gh-connect:' + away + ' ' + res.statusCode); sock.destroy(); process.exit(res.statusCode === 200 ? 0 : 1); });
req.on('error', (e) => { log('gh-connect:' + away + ' error'); process.exit(1); });
req.end();
`);
    writeFileSync(path.join(bin, 'gh'), `#!/bin/sh
exec "${process.execPath}" "${path.join(t, 'gh.mjs')}" "$@"
`);
    chmodSync(path.join(bin, 'curl'), 0o755); chmodSync(path.join(bin, 'gh'), 0o755);
    spawnSync('git', ['init', '-q', repo]);
    spawnSync('git', ['-C', repo, 'remote', 'add', 'origin', 'git@github.com:team/app.git']);
    const links = path.join(t, 'links.txt');
    writeFileSync(links, [
      'https://github.com/user-attachments/assets/shot.png',
      "https://github.com/a'$(touch " + path.join(t, 'pwned') + ")'.png",
      'https://example.com/tracker.png',
      'https://github.com/team/app/missing.png',
      'https://github.com/team/app/page.png',
      'https://raw.githubusercontent.com/team/app/main/missing/b.png',
      'https://private-user-images.githubusercontent.com/1/missing.png?jwt=x',
      'https://github.com/team/app/http2err.png',
      'https://github.com/team/app/reset.png',
      'https://github.com/team/app/redir-rel.png',
      'https://github.com/team/app/redir-away.png',
      'https://github.com/team/app/redir-port.png',
      'https://github.com/team/app/redir-user.png',
      'https://github.com/team/app/redir-http.png',
      'https://github.com/team/app/redir-loop.png',
      'https://github.com/team/app/redir-chain.png',
      'https://github.com/team/app/redir-storage.png',
      'https://github.com/team/app/missing-cli-away.png',
      'https://github.com/team/app/missing-cli-port.png',
      'https://example.com/redir-cross.png',
      'https://example.com/redir-cdnport.png',
    ].join('\n') + '\n');
    const me = fileURLToPath(import.meta.url);
    const run = (extra = []) => spawnSync(process.execPath, [me, '--links', links, '--to', media, '--code-host', 'github', '--repo', repo, ...extra], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
    const res = run();
    const out = res.stdout.split('\n').filter(Boolean);
    ok(res.status === 0, `a run exits 0 (got ${res.status}: ${res.stderr.trim()})`);
    ok(/^saved .*\/shot\.png \(image\/png, \d+ bytes\)$/.test(out[0] || ''), 'run: an allowed image is saved');
    ok(/^refused \(a character outside the safe set\)/.test(out[1] || ''), 'run: the quote and $( ) link is refused');
    ok(!existsSync(path.join(t, 'pwned')), 'run: nothing ran from that link');
    ok(out[2] === 'ask example.com: https://example.com/tracker.png', 'run: another host is printed as ask');
    ok(/^saved .*\/missing\.png/.test(out[3] || ''), 'run: an HTTP error on github.com is fetched again through gh');
    ok(/^not read \(curl got text\/html, not an image\)/.test(out[4] || '') && !existsSync(path.join(media, 'page.png')), 'run: an HTML page is deleted, never read');
    ok(/^saved .*\/b\.png/.test(out[5] || ''), 'run: a raw link is fetched again through the contents API');
    ok(/^not read \(HTTP error, a signed link/.test(out[6] || ''), 'run: a signed githubusercontent.com link is not retried');
    ok(/^saved .*\/http2err\.png/.test(out[7] || ''), 'run: an HTTP error curl reports as exit 56 is fetched again through gh');
    ok(out[8] === 'not read (curl exit 56): https://github.com/team/app/reset.png', 'run: a dropped connection is not an HTTP error, no retry');
    const args = readFileSync(log, 'utf8').split('\n');
    ok(args.includes('curl-arg:https://github.com/user-attachments/assets/shot.png'), 'run: curl gets the link as one argument');
    ok(args.includes('curl-arg:--proto') && args.includes('curl-arg:=https'), 'run: curl may only speak https');
    ok(!args.some((a) => /^curl-arg:-[a-zA-Z]*L/.test(a) || ['curl-arg:--location', 'curl-arg:--location-trusted', 'curl-arg:--proto-redir', 'curl-arg:--max-redirs'].includes(a)), 'run: curl never follows a redirect itself (no -L anywhere)');
    ok(args.filter((a) => a.startsWith('curl-first:')).every((a) => a === 'curl-first:-q'), 'run: -q comes first in every curl call, so no ~/.curlrc is read');
    ok(/^saved .*\/redir-rel\.png/.test(out[9] || '') && args.includes('curl-arg:https://github.com/team/app/rel-final.png'), 'run: a relative redirect on the code host is checked, then followed');
    ok(out[10] === 'ask example.com: https://github.com/team/app/redir-away.png' && !args.some((a) => a.includes('example.com/away')), 'run: a code host link that redirects to another host is asked about, naming the link given, and nothing is sent to that host');
    ok(!out.some((l) => /s3cret|jwt=|[?#]/.test(l) && !l.startsWith('refused')), 'run: no ask or not read line carries a query or a fragment', out.filter((l) => /[?#]/.test(l)).join(' | '));
    ok(out[11] === 'not read (a redirect to a link that fails a check: a port in the link): https://github.com/team/app/redir-port.png' && !args.some((a) => a.startsWith('curl-arg:') && a.includes(':8443')), 'run: a redirect to a port is refused, never sent');
    ok(/^not read \(a redirect to a link that fails a check: a character outside the safe set\)/.test(out[12] || '') && !args.some((a) => a.includes('example.com/u.png')), 'run: a redirect with a user name is refused, never sent');
    ok(/^not read \(a redirect to a link that fails a check: not https\)/.test(out[13] || '') && !args.some((a) => a.includes('http://github.com/plain')), 'run: a redirect to plain http is refused, never sent');
    ok(out[14] === 'not read (a redirect loop): https://github.com/team/app/redir-loop.png' && args.filter((a) => a === 'curl-arg:https://github.com/team/app/redir-loop.png').length === 1, 'run: a redirect loop stops after one request');
    ok(out[15] === 'not read (more than 5 redirects): https://github.com/team/app/redir-chain.png' && args.filter((a) => a.startsWith('curl-arg:https://github.com/team/app/redir-chain')).length === 6, 'run: at most 5 redirects are followed');
    ok(/^saved .*\/redir-storage\.png/.test(out[16] || ''), "run: a redirect to github.com's own storage is followed");
    ok(out[17] === 'not read (gh was sent on to example.org, which a redirect may not reach without a yes): https://github.com/team/app/missing-cli-away.png' && args.includes('gh-connect:example.org:443 403'), "run: the gh retry can't be sent on to another host: the filter refuses it before anything is sent");
    ok(/^not read \(gh was sent on to github\.com:8443/.test(out[18] || '') && args.includes('gh-connect:github.com:8443 403'), 'run: nor to another port');
    ok(args.some((a) => /^gh-env:HTTPS_PROXY=http:\/\/127\.0\.0\.1:\d+ NO_PROXY=unset$/.test(a)), 'run: gh runs through the filter, with NO_PROXY unset');
    ok(out[19] === 'ask example.com: https://example.com/redir-cross.png' && !args.some((a) => a.includes('redir-cross')), 'run: a link on another host is still asked about first');
    ok(out[20] === 'ask example.com: https://example.com/redir-cdnport.png', 'run: so is the next one');
    ok(!args.includes('gh-arg:https://github.com/team/app/reset.png'), 'run: gh never got the dropped link');
    ok(args.includes('curl-arg:--max-filesize') && args.includes('curl-arg:20000000') && args.includes('curl-arg:--max-time'), 'run: an image fetch keeps the 20 MB and 60 s caps');
    ok(args.includes('gh-arg:https://github.com/team/app/missing.png'), 'run: gh gets the link as one argument');
    ok(args.includes('gh-arg:repos/team/app/contents/missing/b.png?ref=main'), 'run: the raw retry names the contents path');
    ok(!args.some((a) => a.includes('example.com/tracker')), 'run: the other host never reached curl');
    writeFileSync(log, '');
    const v = run(['--video', '--approved']);
    const vout = v.stdout.split('\n').filter(Boolean);
    ok(/^saved .*\/tracker\.png/.test(vout[2] || ''), 'run --approved: the asked-about link is fetched');
    const vargs = readFileSync(log, 'utf8').split('\n');
    ok(/^saved .*\/redir-cross\.png/.test(vout[19] || '') && vargs.includes('curl-arg:https://cdn.example.net/x.png?sig=s3cret'), 'run --approved: a link the user said yes to is followed to its CDN and saved');
    ok(vout[20] === 'not read (a redirect to a link that fails a check: a port in the link): https://example.com/redir-cdnport.png' && !vargs.some((a) => a.startsWith('curl-arg:') && a.includes(':8443')), 'run --approved: its chain still may not reach a port', vout[20]);
    ok(/^refused/.test(vout[1] || ''), 'run --approved: the unsafe link is still refused');
    ok(!readFileSync(log, 'utf8').split('\n').includes('curl-arg:--max-filesize'), 'run --video: no size cap');
    ok(spawnSync(process.execPath, [me, '--links', links, '--to', 'media', '--code-host', 'github'], { encoding: 'utf8' }).status === 2, 'a relative --to is a usage error');
    ok(spawnSync(process.execPath, [me, '--links', links, '--to', media, '--code-host', 'svn'], { encoding: 'utf8' }).status === 2, 'an unknown --code-host is a usage error');
  } finally { rmSync(t, { recursive: true, force: true }); }
  console.log(fail ? 'fetch-media self-test FAILED' : 'fetch-media self-test passed');
  process.exit(fail);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--self-test') selfTest();
  else main(process.argv.slice(2)).catch((e) => { console.error(e && e.stack ? e.stack : String(e)); process.exit(1); });
}
