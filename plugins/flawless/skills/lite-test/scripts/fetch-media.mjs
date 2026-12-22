#!/usr/bin/env node
// Generated from shared/scripts/fetch-media.mjs by tools/sync.mjs. Edit the source, not this copy.
// Fetch the image and video links a PR, a review comment or a ticket holds into the ticket's media/
// folder, without a link's text ever reaching a command line.
//
//   fetch-media.mjs --links <file> --to <media folder> --code-host <kind> [options]
//
// <file> holds the links, one per line, written with the Write tool (never with echo or a heredoc); `-`
// reads them from stdin. <kind> is the config's codeHost.kind (github, gitlab, bitbucket, none).
// Options:
//   --remote <name>     the git remote whose host is the code host's own (default origin)
//   --repo <folder>     the checkout the remote and the CLI retry are read in (default this folder)
//   --tracker <kind>    the config's tracker.kind; linear adds its upload host, uploads.linear.app
//   --video             the links are videos or recordings the user said yes to: no time or size cap
//                       (only a stall limit), and any file type but an HTML or text page is kept
//   --approved          the user said yes to this link by name in chat: the links file must hold that one
//                       link (exit 2 otherwise). The host check is skipped for it and every redirect it
//                       makes; every other check holds. Never for a link nobody asked the user about.
//
// Each link is checked before anything runs:
//   - only the characters A-Z a-z 0-9 . _ ~ : / ? # & + , = % - are allowed, at most 2048 of them; a link
//     with a quote, a backtick, $, (, ), a backslash, a space, @, brackets or anything else is refused
//     and never fetched (it is named as not read; the user can open it by hand);
//   - https only, no user name or password in it, no port;
//   - the host, read from the parsed link (never a substring match), is one of the code host's own:
//     github.com and any host ending in .githubusercontent.com when <kind> is github, and the host of
//     `git remote get-url <remote>` and its subdomains (a GitHub Enterprise server's media.<host>) for
//     any kind; plus uploads.linear.app with --tracker linear. A link on any other host is not fetched:
//     it is printed as `ask`, for the user's OK;
//   - any other host is never on this machine or a private network, approved or not: no IP address in
//     any spelling, no single-label name (localhost among them), no .local, .localdomain, .internal,
//     .intranet, .lan, .home, .home.arpa, .corp or .private name. One exception: a neighbour of the
//     remote's host under its parent domain (minio.corp.example beside gitlab.corp.example, not for a
//     two-label host like github.com or a parent like co.uk) may be private, once the user says yes;
//   - a host the user said yes to, beyond the code host's own, its neighbours and the storage below, is
//     looked up before the fetch: every address it has must be public (not loopback, RFC 1918, CGNAT,
//     link-local, unspecified, unique-local, multicast, local-use NAT64 or IPv4-mapped; a well-known NAT64
//     address is judged by the IPv4 address inside it), and curl is pinned to the checked addresses
//     with --resolve, so a second lookup cannot lead inside. Behind the user's proxy (HTTPS_PROXY or
//     ALL_PROXY, not NO_PROXY), which resolves the name itself and makes curl ignore --resolve, a name
//     that does not resolve here is fetched through the proxy; one that resolves inside is still refused.
// A link that passes is fetched with curl, its arguments passed as a list (no shell), one request at a time:
//   curl -q -fs --proto =https --globoff --connect-timeout 30 --max-time <s> --max-filesize 20000000 [--resolve <host>:443:<address>,...] -w %{http_code}\n%{redirect_url} -o <file> <url>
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
// asking, and their fixed names are never looked up. GitLab keeps none: its object storage is the
// instance's own choice, so a GitLab upload that redirects to it is asked about (a neighbour of the
// instance's host may then be on a private network). At most 5 redirects, a URL met twice is a loop, and the 60 s cap
// covers the whole chain (with --video, no --max-time or --max-filesize, and --speed-limit 1
// --speed-time 60 ends a download that stalls). An HTTP error is curl's exit
// 22, or any failed fetch whose status code is 4xx or 5xx: some curl builds (8.7 over HTTP/2, the one
// macOS ships) exit 56 on a 404. When curl fails with an HTTP error and the URL's host is the code
// host's own, it is fetched once more through the code host's CLI, which signs its own requests: `gh api
// <link>` for a github.com link (`--hostname <host>` for a GitHub Enterprise remote), `gh api
// repos/<owner>/<repo>/contents/<path>?ref=<ref>` raw for a raw.githubusercontent.com link, `glab api
// projects/:id/uploads/<secret>/<name>` for a GitLab upload link. The CLI follows redirects itself, so it
// runs with HTTPS_PROXY set to a filter in this script that opens a tunnel only to port 443 of the code
// host's own hosts (above), its API (api.github.com for gh) and its storage, or of any host with
// --approved, and refuses any other before anything is sent, naming why; NO_PROXY is unset for it. A
// host beyond those goes through the same private-network and address checks, and a direct tunnel dials
// the checked addresses. One gap: gh and glab, as Go programs, never send localhost, 127.0.0.0/8 or ::1
// through a proxy, so a redirect the code host made to one of those would reach it without the filter
// (it would also need a certificate this machine trusts for that name). The filter reaches the host
// through the user's own http or https proxy when HTTPS_PROXY names one and NO_PROXY does not name the
// host (a socks proxy is not supported: the retry then fails, saying so). The CLI is stopped after
// 60 s, 15 minutes for a video. Other .githubusercontent.com links are signed
// and expire: read the PR again for a fresh link.
// Every download goes to a temp file of its own beside it, .<name>.part-<pid>-<random>, and is renamed
// into place only once its status, the user's yes, its size and its type have all passed: until then a
// file of that name already in the folder is not touched. A file from the CLI over 20 MB (images), a file
// `file -b --mime-type` does not call image/* (images), an HTML or text page (videos), a success status
// that carries no whole file (any but 200 and 203: 206 is a part of it), a PNG, JPEG, WebP or MP4-family file
// that ends before its own format says it does (cutShort), an empty file, and any failed fetch are deleted, so
// neither an error page, nor an empty answer, nor half a file of those formats is read as media; only the temp
// file goes. A stop (SIGINT, SIGTERM or SIGHUP; exit
// 130, 143 or 129) ends curl and the run at once, also one sent to this process alone, and nothing is saved
// after it. A temp file a killed run left, whose process is gone, is removed at the next start.
// The file name is the link's last path part with every character other than a letter, a digit, `.`, `_`
// or `-` turned into `-`, a leading `.` too (so no download is ever named like .links.txt, .sources.json,
// the lock or a temp file), at most 100 characters. The folder's .sources.json records which link each
// saved name came from (by a hash of the link without its fragment and without the query keys that only
// sign it or set its expiry: jwt, token, sig, signature, Expires, X-Amz-*, X-Goog-*, and Azure's): a later
// fetch of that same link, signed again or not, replaces its file, and any other link, in this call or a
// later one, gets the next free name, -2, -3 ... So does a name whose file is there with no record (saved by
// an older version): it is never replaced. Runs into one folder at the same time take turns, under
// .fetch-media.lock, to pick a name, rename into place and write .sources.json, so two links of one name, or
// of names that differ only in letter case, fetched at once are both kept.
//
// It prints one line per link, in the order given, and exits 0 when it ran (whatever each link gave):
//   saved <file> (<type>, <bytes> bytes)
//   ask <host>: <link>                  not fetched: the host is not the code host's own (for a redirect,
//                                       <host> is where it heads; a yes to <link> covers its redirects)
// An ask or a not read line names the link without its fragment and with only the query keys that
// identify it (v, t, id, list, index, dl, page); two links that would then print alike each get the first
// 6 hex digits of their own sha256 in brackets after them.
//   refused <why>: <link as JSON>       not fetched: the link failed a check above
//   not read <why>: <link>              the fetch failed, or the file was not what it should be
// Exit 2 on a usage error, with nothing fetched.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import dns from 'node:dns';
import { chmodSync, closeSync, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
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

// The parent domain of the remote's host, whose other hosts are the code host's neighbours (a GitLab
// instance's object storage beside it, say): none for a host of two labels (github.com) or an IP
// address, nor when the parent looks like a public suffix (co.uk, com.au).
export function siblingParent(remote) {
  const r = String(remote || '').toLowerCase();
  if (!r || net.isIP(r)) return null;
  const labels = r.split('.');
  if (labels.length < 3) return null;
  const parent = labels.slice(1).join('.');
  return /^(com|net|org|gov|edu|mil|ac|co|or|ne|go|gv|nic|ltd|plc|sch|nhs|me|info|biz)\.[a-z]{2}$/.test(parent) ? null : parent;
}

// The code host's own hosts (fetched without asking, and allowed on a private network): github.com and
// *.githubusercontent.com for github, the remote's host and its subdomains (a GitHub Enterprise server's
// media.<host>), the Linear upload host with --tracker linear. sibling(h): a host beside the remote's
// under its parent domain, still asked about, but allowed on a private network once the user says yes.
export function allowedHosts({ kind, remote, tracker }) {
  const exact = new Set();
  const suffixes = [];
  if (kind === 'github') { exact.add('github.com'); suffixes.push('.githubusercontent.com'); }
  if (remote) { exact.add(remote); if (!net.isIP(remote) && remote.includes('.')) suffixes.push(`.${remote}`); }
  if (tracker === 'linear') exact.add(LINEAR_UPLOADS);
  const has = (h) => exact.has(h) || suffixes.some((x) => h.endsWith(x) && h.length > x.length);
  const parent = siblingParent(remote);
  return { exact, suffixes, has, sibling: (h) => !!parent && !has(h) && h.endsWith(`.${parent}`) };
}

// A host name that stays on this machine or a private network: an IP address in any spelling (the URL
// parser turns 2130706433, 0x7f000001 and 0177.0.0.1 into 127.0.0.1 first), a single label (localhost
// among them), or a name in a private-use domain. Returns what it is, or null.
const PRIVATE_DOMAINS = ['localhost', 'local', 'localdomain', 'internal', 'intranet', 'lan', 'home', 'home.arpa', 'corp', 'private'];
export function privateName(host) {
  let h = String(host || '').toLowerCase();
  try { h = new URL(`https://${h}/`).hostname; } catch { return 'not a host name'; }
  h = h.replace(/\.$/, '');
  if (h.startsWith('[') || h.includes(':') || /^\d+(\.\d+){3}$/.test(h)) return 'an IP address';
  if (!h.includes('.')) return 'a single-label name';
  const d = PRIVATE_DOMAINS.find((x) => h === x || h.endsWith(`.${x}`));
  return d ? `a .${d} name` : null;
}

// Addresses on this machine or a private network: unspecified, loopback, RFC 1918, CGNAT, link-local,
// the IETF and benchmark blocks, multicast and the reserved rest, IPv6 unique-local, link-local,
// multicast, local-use NAT64 and IPv4-mapped; a well-known NAT64 address is judged by its IPv4 one.
const PRIVATE_NETS = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) PRIVATE_NETS.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b:1::', 48]]) PRIVATE_NETS.addSubnet(a, n, 'ipv6');
// The eight 16-bit groups of an IPv6 address, an IPv4 tail included.
function groups6(a) {
  let s = a.toLowerCase();
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (v4) s = `${s.slice(0, v4.index)}${((+v4[1] << 8) | +v4[2]).toString(16)}:${((+v4[3] << 8) | +v4[4]).toString(16)}`;
  const [head, tail] = s.includes('::') ? s.split('::') : [s, null];
  const h = head ? head.split(':') : [];
  const t = tail === null ? [] : tail ? tail.split(':') : [];
  const g = tail === null ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return g.map((x) => parseInt(x || '0', 16));
}
export function privateAddress(ip) {
  const a = String(ip);
  const family = net.isIP(a);
  if (!family) return true;
  if (family === 6) {
    const g = groups6(a);
    // IPv4-mapped (::ffff:0:0/96) is refused as such: a BlockList rule for it would match every IPv4 address.
    if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return true;
    // NAT64 (64:ff9b::/96) carries an IPv4 address in its last 32 bits: that address decides.
    if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return privateAddress(`${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`);
  }
  return PRIVATE_NETS.check(a, family === 6 ? 'ipv6' : 'ipv4');
}

// The addresses to fetch a host outside the code host's own from: every address the host resolves to must
// be public, so a name cannot lead inside, and the fetch is then pinned to the checked addresses, so a
// second lookup cannot either. Returns { addresses }, or { why } (with unresolved when the lookup failed).
export async function publicAddress(host, lookup = (h) => dns.promises.lookup(h, { all: true, verbatim: true })) {
  let found;
  try { found = await lookup(host); } catch { found = null; }
  if (!found || !found.length) return { why: `${host} does not resolve`, unresolved: true };
  if (found.some((a) => privateAddress(a.address))) return { why: `${host} resolves to an address on this machine or a private network` };
  return { addresses: [...new Set(found.map((a) => a.address))] };
}

// The storage hosts: fixed names on AWS, never looked up (their DNS adds failures and no safety).
const STORAGE_HOSTS = new Set(STORAGE.map((x) => x.to));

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
  if (!hosts.has(host)) {
    const inside = privateName(host);
    if (inside && !(hosts.sibling && hosts.sibling(host))) return { ok: false, verdict: 'refused', why: `a host on this machine or a private network (${inside})` };
    if (!approved) return { ok: false, verdict: 'ask', host };
  }
  return { ok: true, url: u, host };
}

// A link as an ask or a not read line names it: without its fragment, and with only the query keys that
// identify (a video's v= and t=, a file's id=, a playlist's list= and index=, dl=, page=), each value
// at most 64 characters. Every other key goes, since a signature, a token, a passcode or an unlisted
// hash could then reach a comment. lines() tells apart two links that would print alike.
const ID_KEYS = new Set(['v', 't', 'id', 'list', 'index', 'dl', 'page']);
export function shown(link) {
  try {
    const u = new URL(link);
    const kept = [...u.searchParams].filter(([k, v]) => ID_KEYS.has(k.toLowerCase()) && v.length <= 64);
    return `${u.protocol}//${u.host}${u.pathname}${kept.length ? `?${new URLSearchParams(kept)}` : ''}`;
  } catch { return String(link).replace(/[?#][\s\S]*$/, ''); }
}

// How each link is named in its lines: shown(), and when two different links would print alike, each with
// the first 6 hex digits of its own sha256 in brackets after it, so the lines still differ.
export function lines(links) {
  const by = new Map();
  for (const l of links) { const k = shown(l); if (!by.has(k)) by.set(k, new Set()); by.get(k).add(l); }
  return new Map(links.map((l) => {
    const k = shown(l);
    return [l, by.get(k).size > 1 ? `${k} [${createHash('sha256').update(l).digest('hex').slice(0, 6)}]` : k];
  }));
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

// The hosts the code host's CLI may open a tunnel to: 'own' for the code host's own (the link checks'
// hosts) and its API (api.github.com for gh), 'storage' for its upload storage, and with approved any
// host, as for curl: 'sibling' for one beside the remote's host, 'other' for the rest, which is held to
// privateName and publicAddress. false for any other host.
export function cliHosts(hosts, { kind, approved = false }) {
  return (h) => {
    if (hosts.has(h) || (kind === 'github' && h === 'api.github.com')) return 'own';
    if (STORAGE.some((s) => s.kind === kind && s.to === h)) return 'storage';
    if (!approved) return false;
    return hosts.sibling && hosts.sibling(h) ? 'sibling' : 'other';
  };
}

// The user's own proxy for a host, read from the environment the way Go's clients (gh, glab) read it:
// HTTPS_PROXY, else https_proxy, unless NO_PROXY (else no_proxy) names the host: * for every host, a
// name for it and its subdomains, .name for its subdomains only, name:port for that port only. With
// curl, ALL_PROXY too, as curl reads it.
export function userProxy(host, env = process.env, { curl = false } = {}) {
  // curl also takes ALL_PROXY for an https URL that has no proxy of its own.
  const raw = env.HTTPS_PROXY || env.https_proxy || (curl ? env.ALL_PROXY || env.all_proxy : '');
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
  const dec = (x) => { try { return decodeURIComponent(x); } catch { return x; } }; // a raw % stays as written
  const auth = proxy.username ? `Proxy-Authorization: Basic ${Buffer.from(`${dec(proxy.username)}:${dec(proxy.password)}`).toString('base64')}\r\n` : '';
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
// takes gets a tunnel, through the user's own proxy when the environment names one for that host (an
// http or https proxy; another kind is noted and the CONNECT gets 502). A host allow() calls 'other'
// must pass privateName and publicAddress, and a direct tunnel to it dials the checked address. Any other
// CONNECT, and any plain-http request, gets 403 before anything is sent, and its host is kept in refused.
// A dial that has not answered in 15 s is dropped. connect is net.connect (called with options), or a
// stand-in in the self-test; env is the environment the user's proxy is read from; lookup is publicAddress's;
// dialTimeoutMs is the 15 s, shorter in the self-test.
export function cliGuard(allow, { connect = net.connect, env = process.env, lookup, dialTimeoutMs = 15000 } = {}) {
  const refused = [];
  const notes = [];
  const server = http.createServer((req, res) => {
    let host = String(req.url);
    try { host = new URL(req.url).host; } catch { /* keep it as given */ }
    refused.push(host);
    res.writeHead(403);
    res.end();
  });
  server.on('connect', async (req, client, head) => {
    client.on('error', () => {});
    const m = /^([a-z0-9.-]+):(\d+)$/i.exec(String(req.url || ''));
    const host = m ? m[1].toLowerCase() : String(req.url);
    const refuse = (why) => { refused.push({ host: m && m[2] !== '443' ? `${host}:${m[2]}` : host, why }); client.end('HTTP/1.1 403 Forbidden\r\n\r\n'); };
    if (!m || m[2] !== '443') return refuse(m ? 'a port other than 443' : 'not a host and port');
    const verdict = allow(host);
    if (!verdict) return refuse('a host this script reaches only after the user says yes to the link');
    const proxy = userProxy(host, env);
    let addresses = null;
    if (verdict === 'other') {
      const inside = privateName(host);
      if (inside) return refuse(`a host on this machine or a private network (${inside}), which a yes cannot open`);
      const pin = await publicAddress(host, lookup);
      // Behind the user's proxy, a name the proxy resolves need not resolve here; an address inside still refuses.
      if (pin.why && !(pin.unresolved && proxy)) return refuse(pin.unresolved ? `${host} does not resolve` : `${pin.why}, which a yes cannot open`);
      addresses = pin.addresses || null;
    }
    if (proxy && !/^https?:$/.test(proxy.protocol)) {
      notes.push(`the user's proxy is ${proxy.protocol.slice(0, -1)}, which this filter cannot go through`);
      return client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    }
    let open = false;
    const ready = () => {
      open = true;
      up.setTimeout(0);
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head && head.length) up.write(head);
      up.pipe(client);
      client.pipe(up);
    };
    // Through a proxy the host goes by name (the proxy resolves it); a direct dial goes to the checked
    // addresses, each tried in turn.
    const pinned = addresses && ((h, o, cb) => {
      const list = addresses.map((address) => ({ address, family: net.isIP(address) }));
      if (o && o.all) cb(null, list); else cb(null, list[0].address, list[0].family);
    });
    const up = proxy ? throughProxy(proxy, host, ready) : connect({ host, port: 443, ...(pinned ? { lookup: pinned, autoSelectFamily: true } : {}) }, ready);
    up.setTimeout(dialTimeoutMs, () => up.destroy(new Error('no answer in time')));
    up.on('error', () => { if (open) client.destroy(); else client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); });
    client.on('error', () => up.destroy());
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}`,
    refused,
    notes,
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  })));
}

// The name a link's file is saved under: the first of <name>, <name>-2, <name>-3 ... that this call has
// not used yet and that `free` allows (the media folder's own rule, below). A leading dot becomes -.
export function fileName(url, taken, free = () => true) {
  const parts = url.pathname.split('/').filter(Boolean);
  let last = parts.length ? parts[parts.length - 1] : '';
  try { last = decodeURIComponent(last); } catch { /* keep it encoded */ }
  let name = last.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 100);
  if (!name || /^\.+$/.test(name)) name = 'media';
  name = name.replace(/^\./, '-');
  let out = name;
  for (let n = 2; taken.has(out) || !free(out); n++) {
    const dot = name.lastIndexOf('.');
    out = dot > 0 ? `${name.slice(0, dot)}-${n}${name.slice(dot)}` : `${name}-${n}`;
  }
  taken.add(out);
  return out;
}

// The media folder's record of where each saved file came from: .sources.json, { "<file name>": "<hash of
// the link>" }. The link is hashed without its fragment and without the query keys that only sign it or set
// when it expires, so a link signed again for the same file is the same link, and links that differ in any
// other key are not. A name is free for a link when it is that link's own, or when nothing of that name is
// in the folder and no other link holds it.
const SOURCES = '.sources.json';
const SIGNING = /^(?:jwt|token|access_token|sig|signature|hmac|expires|expiry|policy|key-pair-id|x-amz-.+|x-goog-.+|se|sp|sv|sr|st|si|ss|srt|spr|sip|skoid|sktid|skt|ske|sks|skv|sdd)$/i;
export function sourceKey(link) {
  let k = String(link);
  try {
    const u = new URL(k);
    u.hash = '';
    for (const name of new Set(u.searchParams.keys())) if (SIGNING.test(name)) u.searchParams.delete(name);
    k = u.href;
  } catch { /* not a URL: the text itself */ }
  return createHash('sha256').update(k).digest('hex').slice(0, 16);
}
const lexists = (p) => { try { lstatSync(p); return true; } catch { return false; } };

// A record that is not a plain readable file (a folder, a link, no read access) would stop every fetch, since
// a name is claimed in it: it is moved aside to .sources.json.moved-<pid>-<random>, said on stderr, and a new
// one begun. When it cannot be moved, the run goes on with no record: every name is then a new one.
let noRecord = false;
function recordUsable(dir) {
  const f = path.join(dir, SOURCES);
  let st;
  try { st = lstatSync(f); } catch { return; }
  if (st.isFile()) { try { readFileSync(f); return; } catch { /* unreadable: moved aside below */ } }
  const aside = `${f}.moved-${process.pid}-${randomBytes(4).toString('hex')}`;
  try { renameSync(f, aside); console.error(`note: ${f} was not a readable file; moved aside to ${aside}`); } catch (e) {
    noRecord = true;
    console.error(`note: ${f} is not a readable file and could not be moved (${e.code || e.message}); this run keeps no record`);
  }
}

function readSources(dir) {
  if (noRecord) return {};
  try {
    const j = JSON.parse(readFileSync(path.join(dir, SOURCES), 'utf8'));
    if (j && typeof j === 'object' && !Array.isArray(j)) return Object.fromEntries(Object.entries(j).filter(([, v]) => typeof v === 'string'));
  } catch { /* none yet, or not JSON: every file there is then one of unknown origin */ }
  return {};
}

// Shot.png and shot.png are one file on most Macs' disks, and a name another run claimed may have no file yet:
// a name another link holds in other letter case is not free. A link's own name stays its own on a disk that
// tells the two apart.
export function freeFor(dir, sources, key) {
  const inode = (name) => { try { const s = lstatSync(path.join(dir, name)); return `${s.dev} ${s.ino}`; } catch { return null; } };
  return (name) => {
    const others = Object.keys(sources).filter((n) => n !== name && n.toLowerCase() === name.toLowerCase() && sources[n] !== key);
    if (sources[name] !== undefined) return sources[name] === key && !others.some((n) => inode(n) !== null && inode(n) === inode(name));
    return !others.length && !lexists(path.join(dir, name));
  };
}

// Written whole to a temp file, then renamed, so a stop never leaves half a record.
function writeSources(dir, sources) {
  if (noRecord) return;
  const tmp = path.join(dir, `${SOURCES}.part-${process.pid}-${randomBytes(4).toString('hex')}`);
  try {
    writeFileSync(tmp, `${JSON.stringify(sources, null, 2)}\n`);
    renameSync(tmp, path.join(dir, SOURCES));
  } finally { rmSync(tmp, { force: true }); }
}

// Runs that share a media folder (the lead's and the media reader's, approved links sent one call each, in
// parallel) take turns for the short steps that read or write what the folder holds: picking a name, the
// rename into place, and .sources.json. .fetch-media.lock, created with O_EXCL, holds the owner's pid, host
// and start; one whose pid is gone on this host, one that is empty or unreadable and more than 5 s old (a
// kill between the open and the write), or one more than 2 minutes from now either way (by the file's time:
// a clock ahead on another machine of a synced folder) is stale and taken over. A run waits up to 45 s for
// it, then that link is not read (could not save it: another run holds .fetch-media.lock ...). Only a lock
// really taken away goes on at once: anything else in its place (a folder, a link to nowhere, a file it cannot
// read or remove) is waited for like a held one, named in the line with why, and never deleted. The download
// itself runs outside it, into its own temp file.
const MEDIA_LOCK = '.fetch-media.lock';
let lockHeld = null;
const pidAlive = (pid) => { if (pid === process.pid) return true; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
async function withMediaLock(dir, fn, waitMs = 45000) {
  const file = path.join(dir, MEDIA_LOCK);
  const me = `${process.pid} ${os.hostname()} ${Date.now()}`;
  const deadline = Date.now() + waitMs;
  for (;;) {
    try { writeFileSync(file, me, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    let owner = null;
    let why = '';
    try {
      owner = readFileSync(file, 'utf8');
      const age = Math.abs(Date.now() - statSync(file).mtimeMs);
      const m = /^(\d+) (\S+) \d+$/.exec(owner.trim());
      const stale = m ? (m[2] === os.hostname() && !pidAlive(Number(m[1]))) || age > 120000 : age > 5000;
      if (stale && readFileSync(file, 'utf8') === owner) { rmSync(file); continue; }
    } catch (e) { if (lexists(file)) why = e.code || e.message; } // nothing there: released or taken meanwhile
    if (Date.now() > deadline) throw new Error(why ? `the lock ${file} cannot be ${owner === null ? 'read' : 'removed'} (${why}); when no other fetch runs, remove it` : `another run holds ${MEDIA_LOCK} (${owner ?? 'just released'})`);
    await new Promise((done) => setTimeout(done, 50));
  }
  lockHeld = { file, me };
  try { return fn(); } finally { dropLock(); }
}
function dropLock() {
  if (!lockHeld) return;
  try { if (readFileSync(lockHeld.file, 'utf8') === lockHeld.me) rmSync(lockHeld.file, { force: true }); } catch { /* gone */ }
  lockHeld = null;
}

// What a stop must undo: the temp file of the download in progress, the curl or gh that writes it, and the
// name claimed for it (a function that gives it back). And the signal that stopped curl, when Ctrl-C reached
// it first (the run then ends there, as stopNow would end it).
let partInFlight = null;
let childInFlight = null;
let claimInFlight = null;
let stoppedBy = null;
const SIGNAL_EXIT = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
// A stop ends the run at once, whatever curl still has to fetch, and nothing is saved after it. The claim goes
// back only when the folder lock is free right now; one that stays is this link's name at its next fetch.
function stopNow(code) {
  if (childInFlight) childInFlight.kill('SIGKILL');
  if (partInFlight) rmSync(partInFlight, { force: true });
  try { if (claimInFlight) claimInFlight(); } catch { /* it stays */ }
  dropLock();
  process.exit(code);
}
// A signal that came during a synchronous step waits for the event loop: this lets its handler run. A short
// timer, not an immediate: Node 20 and 22 run an immediate before the signal's callback.
const letSignalsRun = () => new Promise((done) => setTimeout(done, 20));
const PART = /^\..+\.part-(\d+)-[0-9a-f]+$/;

// Temp files a run that was killed (SIGKILL) left behind: their process is gone.
function dropStaleParts(dir) {
  let names = [];
  try { names = readdirSync(dir); } catch { return; }
  for (const n of names) {
    const m = PART.exec(n);
    if (!m) continue;
    const pid = Number(m[1]);
    let alive = pid === process.pid;
    if (!alive) { try { process.kill(pid, 0); alive = true; } catch (e) { alive = e.code === 'EPERM'; } }
    if (!alive) rmSync(path.join(dir, n), { force: true });
  }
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

// curl beside the event loop, so a signal sent to this process alone is handled while it runs. Resolves
// { error, status, signal, stdout }.
function runCurl(args) {
  return new Promise((done) => {
    let stdout = '';
    const child = spawn('curl', args, { stdio: ['ignore', 'pipe', 'ignore'] });
    childInFlight = child;
    const end = (r) => { if (childInFlight === child) childInFlight = null; done({ error: null, status: null, signal: null, ...r, stdout }); };
    child.stdout?.on('data', (d) => { stdout += d; }); // none when the spawn itself failed (no file descriptor left)
    child.on('error', (error) => end({ error }));
    child.on('close', (status, signal) => end({ status, signal }));
  });
}

// One request: curl with no -L, so a redirect comes back as its status and the URL it names, and nothing
// is sent to that URL. Resolves { curl, code, location }.
async function hop(href, file, opts, secondsLeft, pin = []) {
  // A video has no time or size cap, only a stall limit: under 1 byte a second for 60 s ends it.
  const caps = opts.video ? ['--speed-limit', '1', '--speed-time', '60'] : ['--max-time', String(secondsLeft), '--max-filesize', String(MAX_BYTES)];
  const curl = await runCurl(['-q', '-fs', '--proto', '=https', '--globoff', '--connect-timeout', '30', ...caps, ...pin, '-w', '%{http_code}\\n%{redirect_url}', '-o', file, href]);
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
      childInFlight = child;
      const timer = setTimeout(() => child.kill('SIGKILL'), opts.video ? 15 * 60000 : 60000); // 60 s, 15 minutes for a video
      child.on('error', (e) => { if (childInFlight === child) childInFlight = null; clearTimeout(timer); done({ status: null, error: e }); });
      child.on('close', (status) => { if (childInFlight === child) childInFlight = null; clearTimeout(timer); done({ status, error: null }); });
    });
    return { ...r, refused: [...guard.refused], notes: [...guard.notes] };
  } finally {
    closeSync(fd);
    await guard.close();
  }
}

// One link, downloaded to its own temp file (part) beside the file it becomes; whatever happens, the part
// is gone when this returns, and the file of that name is replaced only by a download that passed. The name
// is claimed in .sources.json under the folder lock before the download, so a run beside it picks another;
// a claim whose download stops is given back.
async function fetchOne(given, url, host, opts, taken, hosts, named = shown(given)) {
  const key = sourceKey(given);
  let name;
  let claimed = false;
  try {
    await withMediaLock(opts.to, () => {
      const sources = readSources(opts.to);
      name = fileName(url, taken, freeFor(opts.to, sources, key));
      if (sources[name] !== key) { sources[name] = key; writeSources(opts.to, sources); claimed = true; }
    });
  } catch (e) {
    return `not read (could not save it: ${e.code || e.message}): ${named}`;
  }
  let file = path.join(opts.to, name);
  const giveBack = () => {
    const sources = readSources(opts.to);
    if (sources[name] === key && !lexists(file)) { delete sources[name]; writeSources(opts.to, sources); }
  };
  // For a stop, which cannot wait for the lock: only when nobody holds it.
  if (claimed) claimInFlight = () => { const l = path.join(opts.to, MEDIA_LOCK); const me = `${process.pid} ${os.hostname()} ${Date.now()}`; writeFileSync(l, me, { flag: 'wx' }); lockHeld = { file: l, me }; giveBack(); };
  const part = path.join(opts.to, `.${name}.part-${process.pid}-${randomBytes(4).toString('hex')}`);
  partInFlight = part;
  let type;
  let saved = false;
  try {
    const got = await download(url, part, opts, hosts, named);
    if (typeof got === 'string') return got;
    type = got.type;
    await letSignalsRun();
    await withMediaLock(opts.to, () => {
      // The name may have gone to another link meanwhile (a run of this link that stopped gave it back, and
      // another link claimed it): then the next free one.
      const sources = readSources(opts.to);
      if (!freeFor(opts.to, sources, key)(name)) {
        claimed = false;
        name = fileName(url, taken, freeFor(opts.to, sources, key));
        file = path.join(opts.to, name);
      }
      renameSync(part, file);
      saved = true;
      if (sources[name] !== key) { sources[name] = key; writeSources(opts.to, sources); }
    });
  } catch (e) {
    return `not read (could not save it: ${e.code || e.message}): ${named}`;
  } finally {
    rmSync(part, { force: true });
    partInFlight = null;
    if (saved) claimInFlight = null;
    if (claimed && !saved) {
      try { await withMediaLock(opts.to, giveBack); } catch { /* the claim stays: a later fetch of this link takes the name back */ }
    }
    claimInFlight = null;
  }
  return `saved ${file} (${type}, ${statSync(file).size} bytes)`;
}

// The requests for one link, into part. Returns the line that says why it stopped, or { type } when part
// holds a file that passed every check.
async function download(url, part, opts, hosts, link) {
  const file = part;
  const deadline = Date.now() + 60000;
  const seen = new Set([url.href]);
  let current = url;
  let h;
  for (let hops = 0; ; hops++) {
    const left = Math.ceil((deadline - Date.now()) / 1000);
    if (!opts.video && left <= 0) { rmSync(file, { force: true }); return `not read (out of time, 60 s): ${link}`; }
    // A host the user said yes to, beyond the code host's own, its neighbours and its storage, is looked up
    // first, and curl is pinned to the addresses checked. Behind the user's proxy, which resolves the name
    // itself (curl then ignores --resolve), a lookup that fails here is no refusal; an address inside is.
    let pin = [];
    const at = current.hostname.toLowerCase();
    if (!hosts.has(at) && !hosts.sibling(at) && !STORAGE_HOSTS.has(at)) {
      const p = await publicAddress(at);
      if (p.why && !(p.unresolved && userProxy(at, process.env, { curl: true }))) { rmSync(file, { force: true }); return `not read (${p.why}): ${link}`; }
      if (p.addresses) pin = ['--resolve', `${at}:443:${p.addresses.map((a) => (a.includes(':') ? `[${a}]` : a)).join(',')}`];
    }
    h = await hop(current.href, file, opts, left, pin);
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
    if (curl.signal) { stoppedBy = curl.signal; return `not read (curl was stopped: ${curl.signal}): ${link}`; }
    if (curl.status === 63) return `not read (over 20 MB): ${link}`;
    if (curl.status === 28) return `not read (${opts.video ? 'stalled for 60 s' : 'out of time, 60 s'}): ${link}`;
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
      return `not read (${retry[0]} was sent on to ${r.refused[0].host}: ${r.refused[0].why}): ${link}`;
    }
    if (r.error || r.status !== 0) {
      rmSync(file, { force: true });
      return `not read (HTTP error, and ${retry[0]} could not get it either${r.notes.length ? `: ${r.notes[0]}` : ''}): ${link}`;
    }
    via = retry[0];
    if (!opts.video && statSync(file).size > MAX_BYTES) { rmSync(file, { force: true }); return `not read (over 20 MB): ${link}`; }
  }
  // 206 (a part, though none was asked for), 202, 204 and the like carry no whole file.
  if (via === 'curl' && h.code && h.code !== '200' && h.code !== '203') return `not read (HTTP ${h.code}, not a whole file): ${link}`;
  // An empty body, or none at all, whoever gave it: `file` has no word for it that the type check would refuse.
  if (!statSync(file, { throwIfNoEntry: false })?.size) return `not read (${via} got an empty file): ${link}`;
  const type = mimeOf(file);
  const bad = opts.video ? /^text\//.test(type) : !/^image\//.test(type);
  if (bad) { rmSync(file, { force: true }); return `not read (${via} got ${type}, not ${opts.video ? 'a video' : 'an image'}): ${link}`; }
  if (cutShort(file)) return `not read (${via} got ${type}, cut short: the file ends before its own format says it does): ${link}`;
  return { type };
}

// Whether a PNG, a JPEG, a WebP or a file of the MP4 family (MP4, MOV, HEIC, AVIF) ends before its own format
// says it does: some servers send half a body with nothing that says so, and gh keeps its status to itself.
// Only what the format makes certain counts: any other type, and any file that does not read as its format
// all the way, is taken as whole. Never a GIF, since real ones often lack their last byte. It reads the headers
// it walks, so the size of a video does not matter.
const MP4_BOXES = new Set(['ftyp', 'moov', 'mdat', 'meta', 'free', 'skip', 'wide', 'uuid', 'udta', 'pnot', 'styp', 'sidx', 'ssix', 'moof', 'mfra', 'emsg', 'prft', 'pdin']);
export function cutShort(file) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const at = (p, n) => { const b = Buffer.alloc(n); return b.subarray(0, readSync(fd, b, 0, n, p)); };
    const head = at(0, 12);
    const text = head.toString('latin1');
    const MAX_STEPS = 200000;
    if (text.startsWith('\x89PNG\r\n\x1a\n')) {
      let p = 8;
      for (let i = 0; i < MAX_STEPS; i++) {
        if (p + 8 > size) return true; // no room for another chunk, and IEND has not come
        const c = at(p, 8);
        const type = c.toString('latin1', 4);
        if (type === 'IEND') return false;
        if (!/^[A-Za-z]{4}$/.test(type)) return false;
        p += 12 + c.readUInt32BE(0);
      }
      return false;
    }
    if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff && size <= MAX_BYTES) {
      // Its segments up to the first scan (a thumbnail inside one is skipped with it), then an end marker.
      const b = readFileSync(file);
      let p = 2;
      while (p + 4 <= size) {
        if (b[p] !== 0xff) return false;
        const m = b[p + 1];
        if (m === 0xff) { p += 1; continue; }
        if (m === 0xda) return b.indexOf(Buffer.from([0xff, 0xd9]), p) < 0;
        if (m === 0xd9 || m === 0x00) return false;
        if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
        const n = b.readUInt16BE(p + 2);
        if (n < 2) return false;
        p += 2 + n;
      }
      return true;
    }
    // Its last byte may be padding some writers count and leave out.
    if (text.startsWith('RIFF') && text.endsWith('WEBP')) return head.readUInt32LE(4) + 8 > size + 1;
    if (text.slice(4, 8) === 'ftyp') {
      let p = 0;
      for (let i = 0; i < MAX_STEPS && p + 8 <= size; i++) {
        const c = at(p, 16);
        if (!MP4_BOXES.has(c.toString('latin1', 4, 8))) return false;
        let n = c.readUInt32BE(0);
        if (n === 0) return false; // to the end of the file
        if (n === 1) { if (c.length < 16) return true; n = Number(c.readBigUInt64BE(8)); }
        if (n < 8) return false;
        p += n;
      }
      return p > size;
    }
    return false;
  } finally { closeSync(fd); }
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
  if (o.approved && links.length !== 1) usage(`--approved covers one link, the one the user said yes to by name: give it a links file that holds that link alone (this one holds ${links.length})`);
  const got = spawnSync('git', ['-C', o.repo, 'remote', 'get-url', o.remote], { encoding: 'utf8' });
  o.remote = got.status === 0 ? remoteHost(got.stdout) : null;
  const hosts = allowedHosts(o);
  mkdirSync(o.to, { recursive: true });
  // A stop part way through a download ends curl, removes its temp file and nothing else; the file of that
  // name, if any, stays as it was.
  for (const [sig, code] of Object.entries(SIGNAL_EXIT)) process.on(sig, () => stopNow(code));
  dropStaleParts(o.to);
  recordUsable(o.to);
  const taken = new Set();
  const named = lines(links);
  for (const link of links) {
    const c = checkLink(link, hosts, o);
    if (c.verdict === 'refused') console.log(`refused (${c.why}): ${JSON.stringify(link)}`);
    else if (c.verdict === 'ask') console.log(`ask ${c.host}: ${named.get(link)}`);
    else console.log(await fetchOne(link, c.url, c.host, o, taken, hosts, named.get(link)));
    if (stoppedBy && SIGNAL_EXIT[stoppedBy]) process.exit(SIGNAL_EXIT[stoppedBy]);
    // Before the next link, or the end, rather than end the run as if it had finished.
    await letSignalsRun();
  }
}


if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => { console.error(e && e.stack ? e.stack : String(e)); process.exit(1); });
}
