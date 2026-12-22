#!/usr/bin/env node
// Fetch the image and video links a PR, a review comment or a ticket holds into the ticket's media/
// folder, without a link's text ever reaching a command line.
//
//   fetch-media.mjs --links <file> --to <media folder> --code-host <kind> [options]
// sync: leave out from here
//   fetch-media.mjs --self-test
// sync: leave out to here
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

// sync: leave out from here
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
  ok(fileName(new URL('https://github.com/x/..%2F..%2Fetc'), taken) === '-.-..-etc', 'the name: no slash survives, nor a leading dot');

  // Where each format says its file ends: whole, then cut; what does not read as its format is taken as whole.
  {
    const d = mkdtempSync(path.join(os.tmpdir(), 'fetch-media-cut-'));
    try {
      const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
      const box = (type, size, n = u32(size + 8)) => Buffer.concat([n, Buffer.from(type), Buffer.alloc(size)]);
      const pngOf = (size) => Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), box('IHDR', 13, u32(13)), Buffer.alloc(4), box('IDAT', size, u32(size)), Buffer.alloc(4), box('IEND', 0, u32(0)), Buffer.alloc(4)]);
      const thumb = Buffer.from([0xff, 0xe1, 0x00, 0x08, 0xff, 0xd8, 0xff, 0xd9, 0x00, 0x00]); // an end marker inside a segment
      const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), thumb, Buffer.from([0xff, 0xda, 0x00, 0x02]), Buffer.alloc(200, 7), Buffer.from([0xff, 0xd9])]);
      const riff = Buffer.concat([Buffer.from('RIFF'), Buffer.from([204, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(200)]);
      const mp4 = Buffer.concat([box('ftyp', 12), box('moov', 40), box('mdat', 200)]);
      const long = Buffer.concat([box('ftyp', 12), box('mdat', 8 + 100, u32(1))]);
      long.writeBigUInt64BE(BigInt(16 + 100), 20 + 8);
      const cut = (b) => { const f = path.join(d, 'x'); writeFileSync(f, b); return cutShort(f); };
      for (const [name, whole] of [['PNG', pngOf(200)], ['JPEG', jpeg], ['WebP', riff], ['MP4', mp4], ['MP4 with a 64-bit size', long]]) {
        const got = [whole.length, ...[0.3, 0.6, 0.95].map((x) => Math.floor(whole.length * x))].map((n) => cut(whole.subarray(0, n)));
        ok(got.join() === 'false,true,true,true', `cut short: a ${name} whole, then cut at 30, 60 and 95 %`, got.join());
        ok(!cut(Buffer.concat([whole, Buffer.from('more bytes after it')])), `cut short: a ${name} with bytes after its end is whole`);
      }
      const openEnd = Buffer.concat([box('ftyp', 12), box('mdat', 100, u32(0))]);
      ok(!cut(openEnd.subarray(0, 60)), 'cut short: a box that runs to the end of the file says nothing');
      ok(!cut(Buffer.concat([pngOf(20).subarray(0, 33), Buffer.from('not a chunk at all')])), 'cut short: a PNG that stops reading as one is taken as whole');
      ok(!cut(Buffer.concat([box('ftyp', 12), u32(9999), Buffer.from('zzzz')])), 'cut short: so is an MP4 with a box nobody knows');
      ok(!cut(Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1')) && !cut(Buffer.alloc(0)) && !cut(Buffer.from('<svg/>')), 'cut short: a GIF, an empty file and any other type are not judged');
    } finally { rmSync(d, { recursive: true, force: true }); }
  }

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
  ok(shown('https://x.example/a/b.png?jwt=1.2.3&v=4#frag') === 'https://x.example/a/b.png?v=4', 'a line drops the fragment and a token, and keeps the keys that identify');
  ok(shown('https://zoom.us/rec/share/abc?pwd=p4ss') === 'https://zoom.us/rec/share/abc', 'a line drops a passcode (Zoom pwd=)');
  ok(shown('https://vimeo.com/123?h=0a1b2c&share=copy') === 'https://vimeo.com/123', "a line drops an unlisted video's hash (Vimeo h=)");
  ok(shown('https://drive.google.com/uc?id=1AbC&export=download&resourcekey=k') === 'https://drive.google.com/uc?id=1AbC', "a line keeps a file's id");
  ok(shown('https://www.youtube.com/watch?v=abc123&t=10') === 'https://www.youtube.com/watch?v=abc123&t=10', 'a line keeps what tells two videos apart');
  ok(shown('https://b.s3.amazonaws.com/a.mp4?X-Amz-Algorithm=A&X-Amz-Credential=c&X-Amz-Signature=s&id=7') === 'https://b.s3.amazonaws.com/a.mp4?id=7', 'a line drops S3 signing keys');
  ok(shown('https://www.dropbox.com/scl/fi/x/a.mp4?rlkey=k1&dl=1') === 'https://www.dropbox.com/scl/fi/x/a.mp4?dl=1', "a line drops Dropbox's rlkey");
  ok(shown(`https://cdn.example.net/a.mp4?id=${'x'.repeat(65)}&page=1`) === 'https://cdn.example.net/a.mp4?page=1', 'a line drops a value over 64 characters');
  const twin = lines(['https://zoom.us/rec/share/a?pwd=1', 'https://zoom.us/rec/share/a?pwd=2', 'https://zoom.us/rec/share/b?pwd=3']);
  const tl = [...twin.values()];
  ok(/^https:\/\/zoom\.us\/rec\/share\/a \[[0-9a-f]{6}\]$/.test(tl[0]) && /^https:\/\/zoom\.us\/rec\/share\/a \[[0-9a-f]{6}\]$/.test(tl[1]) && tl[0] !== tl[1] && tl[2] === 'https://zoom.us/rec/share/b', 'two links that would print alike each get a short hash; a third prints plain', tl.join(' | '));
  ok(shown('https://d1.cloudfront.net/a.mp4?Expires=1&Policy=p&Signature=s&Key-Pair-Id=k') === 'https://d1.cloudfront.net/a.mp4', 'a line drops CloudFront signing keys');

  // Hosts on this machine or a private network, refused whatever the approval, but for the code host's own.
  for (const [inside, what] of [['https://127.0.0.1/a.png', 'an IP address'], ['https://2130706433/a.png', 'an IP address'], ['https://0x7f000001/a.png', 'an IP address'],
    ['https://0177.0.0.1/a.png', 'an IP address'], ['https://169.254.169.254/latest/a.png', 'an IP address'], ['https://8.8.8.8/a.png', 'an IP address'],
    ['https://localhost/a.png', 'a single-label name'], ['https://intranet/a.png', 'a single-label name'], ['https://app.localhost/a.png', 'a .localhost name'],
    ['https://wiki.corp.internal/a.png', 'a .internal name'], ['https://nas.local/a.png', 'a .local name'], ['https://router.lan/a.png', 'a .lan name'],
    ['https://box.home.arpa/a.png', 'a .home.arpa name'], ['https://localhost./a.png', 'a single-label name']]) {
    const c = checkLink(inside, gh, { approved: true });
    ok(c.verdict === 'refused' && c.why === `a host on this machine or a private network (${what})`, `refused even approved: ${inside} (${what})`);
    ok(checkLink(inside, gh).verdict === 'refused', `refused, not asked about: ${inside}`);
  }
  ok(checkLink('https://[::1]/a.png', gh, { approved: true }).verdict === 'refused', 'refused even approved: an IPv6 address');
  ok(checkLink('https://gitlab.corp.internal/team/app/uploads/a1/b.png', allowedHosts({ kind: 'gitlab', remote: 'gitlab.corp.internal' })).ok, "the code host's own host may be on a private network");
  for (const a of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '169.254.169.254', '224.0.0.1', '255.255.255.255', '::', '::1', 'fd12::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', 'not-an-address']) {
    ok(privateAddress(a), `private: ${a}`);
  }
  for (const a of ['93.184.216.34', '8.8.8.8', '2606:2800:220:1::1']) ok(!privateAddress(a), `public: ${a}`);
  const fakeDns = { 'cdn.example.net': ['93.184.216.34'], 'rebind.example.net': ['93.184.216.35', '10.0.0.7'], 'v6.example.net': ['2606:2800:220:1::1'] };
  const lookup = async (h) => { if (!fakeDns[h]) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); return fakeDns[h].map((address) => ({ address, family: net.isIP(address) })); };
  ok((await publicAddress('cdn.example.net', lookup)).addresses.join(',') === '93.184.216.34', 'lookup: a public host gives the address to pin');
  ok((await publicAddress('v6.example.net', async () => [{ address: '93.184.216.34', family: 4 }, { address: '2606:2800:220:1::1', family: 6 }])).addresses.join(',') === '93.184.216.34,2606:2800:220:1::1', 'lookup: every address checked is pinned');
  ok((await publicAddress('nowhere.example.net', lookup)).unresolved === true && !(await publicAddress('rebind.example.net', lookup)).unresolved, 'lookup: a failed lookup is told apart from an address inside');
  ok(privateAddress('64:ff9b::7f00:1') && privateAddress('64:ff9b::10.0.0.1') && !privateAddress('64:ff9b::5db8:d822') && !privateAddress('64:ff9b::93.184.216.34'), "NAT64: the IPv4 address inside decides");
  ok(privateAddress('64:ff9b:1::5db8:d822'), 'NAT64: the local-use prefix is refused');

  // The code host's own subdomains and its neighbours (a self-hosted GitHub Enterprise, a GitLab with its object storage).
  const ghe = allowedHosts({ kind: 'github', remote: 'ghe.corp.example' });
  ok(checkLink('https://media.ghe.corp.example/user/1/a.png', ghe).ok, "a subdomain of the remote's host is the code host's own: fetched without asking");
  const glc = allowedHosts({ kind: 'gitlab', remote: 'gitlab.corp.internal' });
  ok(checkLink('https://minio.corp.internal/b/a.png', glc).verdict === 'ask', "a host beside the remote's is still asked about");
  ok(checkLink('https://minio.corp.internal/b/a.png', glc, { approved: true }).ok, '...and a yes fetches it, though it is on a private network');
  ok(checkLink('https://wiki.internal/a.png', glc, { approved: true }).verdict === 'refused', 'any other private host is refused, yes or not');
  ok(siblingParent('github.com') === null && siblingParent('foo.co.uk') === null && siblingParent('10.0.0.5') === null && siblingParent('gitlab.example.co.uk') === 'example.co.uk', 'no neighbours for a two-label host, an IP address, or a public suffix');
  ok(/resolves to an address on this machine or a private network/.test((await publicAddress('rebind.example.net', lookup)).why || ''), 'lookup: one private address among public ones is refused');
  ok(/does not resolve/.test((await publicAddress('nowhere.example.net', lookup)).why || ''), 'lookup: a host that does not resolve is refused');
  const allowCli = cliHosts(gh, { kind: 'github' });
  ok(allowCli('api.github.com') && allowCli('github.com') && allowCli('private-user-images.githubusercontent.com') && allowCli('github-production-user-asset-6210df.s3.amazonaws.com') && !allowCli('example.com'), "the CLI's tunnels: the code host's hosts, its API and its storage, nothing else");
  ok(cliHosts(gh, { kind: 'github', approved: true })('cdn.example.net') === 'other' && allowCli('github.com') === 'own' && allowCli('github-production-user-asset-6210df.s3.amazonaws.com') === 'storage', "the CLI's tunnels with --approved: any host, as for curl, held to the private-network checks");
  ok(cliHosts(glc, { kind: 'gitlab', approved: true })('minio.corp.internal') === 'sibling' && cliHosts(glc, { kind: 'gitlab' })('minio.corp.internal') === false, "the CLI's tunnels: a neighbour only with --approved");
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
  const guard = await cliGuard((h) => h === 'github.com', { env: {}, connect: (o, cb) => { dialed.push(`${o.host}:${o.port}`); return net.connect(echo.address().port, '127.0.0.1', cb); } });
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
  ok(dialed.join(',') === 'github.com:443' && guard.refused.length === 3, 'filter: only the allowed tunnel was dialed', `dialed ${dialed.join(',')}; refused ${guard.refused.map((x) => x.host).join(',')}`);
  ok(guard.refused[0].why === 'a host this script reaches only after the user says yes to the link' && guard.refused[1].why === 'a port other than 443', 'filter: each refusal keeps its real reason');
  await guard.close();

  // Beyond the code host and its API, a tunnel passes the private-network checks and dials the checked address.
  const dialed2 = [];
  const wide = await cliGuard(cliHosts(gh, { kind: 'github', approved: true }), { env: {}, lookup, connect: (o, cb) => {
    if (o.lookup) o.lookup(o.host, { all: true }, (e, list) => dialed2.push(`${o.host}:${o.port}@${list.map((a) => a.address).join('/')}`));
    else dialed2.push(`${o.host}:${o.port}`);
    return net.connect(echo.address().port, '127.0.0.1', cb);
  } });
  const tunnelW = (target) => new Promise((done) => {
    const req = http.request(wide.url, { method: 'CONNECT', path: target });
    req.on('connect', (res, sock) => { sock.destroy(); done(res.statusCode); });
    req.on('error', () => done('error'));
    req.end();
  });
  for (const t of ['127.0.0.1:443', '2130706433:443', '169.254.169.254:443', 'localhost:443', 'wiki.corp.internal:443', 'rebind.example.net:443', 'nowhere.example.net:443']) ok(await tunnelW(t) === 403, `filter with --approved: ${t} gets 403`);
  ok(await tunnelW('cdn.example.net:443') === 200 && await tunnelW('github.com:443') === 200, 'filter with --approved: a public host and the code host get a tunnel');
  ok(dialed2.join(',') === 'cdn.example.net:443@93.184.216.34,github.com:443', 'filter: a host beyond the code host is dialed at its checked addresses, the code host as it resolves', dialed2.join(','));
  ok(wide.refused.find((x) => x.host === 'wiki.corp.internal').why === 'a host on this machine or a private network (a .internal name), which a yes cannot open', 'filter: a private host is refused for what it is');
  await wide.close();
  // Behind the user's proxy, a name that does not resolve here goes on to the proxy; one that resolves inside does not.
  const corpNames = [];
  const named = http.createServer();
  named.on('connect', (req, sock) => { corpNames.push(req.url); sock.end('HTTP/1.1 200 OK\r\n\r\n'); });
  await new Promise((r) => named.listen(0, '127.0.0.1', r));
  const behind = await cliGuard(cliHosts(gh, { kind: 'github', approved: true }), { env: { HTTPS_PROXY: `http://127.0.0.1:${named.address().port}` }, lookup });
  const tunnelB = (target) => new Promise((done) => { const q = http.request(behind.url, { method: 'CONNECT', path: target }); q.on('connect', (res, sock) => { sock.destroy(); done(res.statusCode); }); q.on('error', () => done('error')); q.end(); });
  ok(await tunnelB('nowhere.example.net:443') === 200 && corpNames.includes('nowhere.example.net:443'), "filter behind a proxy: a name the proxy resolves need not resolve here");
  ok(await tunnelB('rebind.example.net:443') === 403 && !corpNames.includes('rebind.example.net:443'), 'filter behind a proxy: a name that resolves inside is still refused');
  await behind.close();
  named.close();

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
    connect: (o, cb) => { direct.push(o.host); return net.connect(echo.address().port, '127.0.0.1', cb); },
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
  const rawPct = await cliGuard(() => true, { env: { HTTPS_PROXY: `http://qa:50%off@127.0.0.1:${corp.address().port}` } });
  const viaPct = await new Promise((done) => { const q = http.request(rawPct.url, { method: 'CONNECT', path: 'github.com:443' }); q.on('connect', (res, sock) => { sock.destroy(); done(res.statusCode); }); q.on('error', () => done('error')); q.end(); });
  ok(viaPct === 200 && seenByProxy.at(-1) === `github.com:443 Basic ${Buffer.from('qa:50%off').toString('base64')}`, 'filter: a raw % in the proxy password is sent as written, without a crash');
  await rawPct.close();
  const socks = await cliGuard(() => true, { env: { HTTPS_PROXY: 'socks5://127.0.0.1:1080' } });
  const viaSocks = await new Promise((done) => { const q = http.request(socks.url, { method: 'CONNECT', path: 'github.com:443' }); q.on('connect', (res, sock) => { sock.destroy(); done(res.statusCode); }); q.on('error', () => done('error')); q.end(); });
  ok(viaSocks === 502 && /socks5, which this filter cannot go through/.test(socks.notes[0] || ''), 'filter: a socks proxy is not used, and the note says so');
  await socks.close();
  const silent = net.createServer(() => {}); // accepts, never answers
  await new Promise((r) => silent.listen(0, '127.0.0.1', r));
  const stalled = await cliGuard(() => true, { env: { HTTPS_PROXY: `http://127.0.0.1:${silent.address().port}` }, dialTimeoutMs: 500 });
  const t0 = Date.now();
  const viaStall = await new Promise((done) => { const q = http.request(stalled.url, { method: 'CONNECT', path: 'github.com:443' }); q.on('connect', (res, sock) => { sock.destroy(); done(res.statusCode); }); q.on('error', () => done('error')); q.end(); });
  ok(viaStall === 502 && Date.now() - t0 < 5000, 'filter: a proxy that never answers is dropped (15 s, here 0.5 s)');
  await stalled.close();
  silent.close();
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
    const png2 = path.join(t, 'two.png');
    writeFileSync(png2, Buffer.concat([readFileSync(png), Buffer.from('second')]));
    // curl: logs each argument on its own line; a link with "missing" in it is an HTTP error (22), one with
    // "http2err" is an HTTP error the way curl 8.7 gives it over HTTP/2 (exit 56, the status still printed),
    // one with "reset" is a dropped connection (exit 56, no error status), one with "page" gets an HTML
    // page, any other gets the PNG.
    // Redirects come back as curl gives them with -w '%{http_code}\\n%{redirect_url}': the status, then the URL,
    // and the redirect's own body written to the -o file, as curl 8 does. STANDIN, when set, overrides the
    // link: ask (a redirect to another host), 404, page, big (curl's exit 63, part of the body written), slow
    // (exit 28), loop, png2 (another PNG), hang (part of the body, then a wait), wait1 (the PNG after 1 s),
    // wait2 (part of the body, 2 s, then the second PNG), or a status with the PNG (200, 203, 206), or the
    // second PNG cut in half (half), or no body at all (empty).
    writeFileSync(path.join(bin, 'curl'), `#!/bin/sh
printf '%s\\n' "curl-first:$1" >> "${log}"
for a in "$@"; do printf '%s\\n' "curl-arg:$a" >> "${log}"; done
out=; url=
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift 2;; *) url=$1; shift;; esac; done
redir() { printf '<a href="%s">Found</a>' "$1" > "$out"; printf '302\\n%s' "$1"; }
if [ -n "$STANDIN" ]; then case "$STANDIN" in
  ask) redir 'https://example.com/away.png';;
  404) printf 404; exit 22;;
  page) echo '<html><body>sign in</body></html>' > "$out";;
  big) head -c 3000 /dev/zero > "$out"; printf 200; exit 63;;
  slow) head -c 1000 /dev/zero > "$out"; printf 200; exit 28;;
  loop) redir "$url";;
  png2) cp "${png2}" "$out";;
  20[036]) cp "${png2}" "$out"; printf "$STANDIN";;
  half) head -c 45 "${png2}" > "$out"; printf 200;;
  empty) : > "$out"; printf 200;;
  hang) head -c 500 /dev/zero > "$out"; printf '%s\\n' hang >> "${log}"; sleep 30;;
  wait1) sleep 1; cp "${png}" "$out"; printf 200;;
  wait2) head -c 500 /dev/zero > "$out"; printf '%s\\n' hang >> "${log}"; sleep 2; cp "${png2}" "$out"; printf 200;;
esac; exit 0; fi
case "$url" in *missing*) exit 22;; *http2err*) printf 404; exit 56;; *reset*) printf 200; exit 56;; *page*) echo '<html><body>sign in</body></html>' > "$out";;
  *redir-rel*) redir '/team/app/rel-final.png';;
  *redir-away*) redir 'https://example.com/away.png?X-Amz-Signature=s3cret#frag';;
  *redir-port*) redir 'https://github.com:8443/p.png';;
  *redir-user*) redir 'https://u:p@example.com/u.png';;
  *redir-http*) redir 'http://github.com/plain.png';;
  *redir-loop*) redir "$url";;
  *redir-chain*) redir "$url"x;;
  *redir-storage*) redir 'https://github-production-user-asset-6210df.s3.amazonaws.com/1/s.png?X-Amz-Signature=ab';;
  *redir-cross*) redir 'https://cdn.example.net/x.png?sig=s3cret';;
  *redir-cdnport*) redir 'https://cdn.example.net:8443/x.png';;
  *redir-meta*) redir 'https://169.254.169.254/latest/meta-data/x.png';;
  *redir-local*) redir 'https://localhost/x.png';;
  *redir-intranet*) redir 'https://wiki.corp.internal/x.png';;
  *redir-rebind*) redir 'https://rebind.example.net/x.png';;
  *redir-unknown*) redir 'https://unknown.example.net/x.png';;
  *) cp "${png}" "$out";; esac
`);
    // gh: logs its arguments and its proxy settings; a link with "cli-away" (or "cli-port") is sent on, through
    // HTTPS_PROXY, to another host (or port), as a redirect would send the real one; one with "cli-half" or
    // "cli-empty" gets half the PNG or nothing, exit 0; one with "cli-hang" gets it after 2 s, if gh still runs;
    // any other gets the PNG.
    writeFileSync(path.join(t, 'gh.mjs'), `import http from 'node:http'; import { appendFileSync, readFileSync } from 'node:fs';
const log = (l) => appendFileSync(${JSON.stringify(log)}, l + '\\n');
const args = process.argv.slice(2);
for (const a of args) log('gh-arg:' + a);
log('gh-env:HTTPS_PROXY=' + (process.env.HTTPS_PROXY || '') + ' NO_PROXY=' + (process.env.NO_PROXY ?? 'unset'));
const away = args.some((a) => a.includes('cli-away')) ? 'example.org:443' : args.some((a) => a.includes('cli-port')) ? 'github.com:8443' : null;
if (args.some((a) => a.includes('cli-empty'))) process.exit(0);
if (args.some((a) => a.includes('cli-half'))) { process.stdout.write(readFileSync(${JSON.stringify(png)}).subarray(0, 45)); process.exit(0); }
if (args.some((a) => a.includes('cli-hang'))) { log('hang'); await new Promise((r) => setTimeout(r, 2000)); log('gh outlived the stop'); }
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
    // DNS: a stand-in table, loaded into each run with --require, so a run never asks a real resolver.
    const stub = path.join(t, 'dns-stub.cjs');
    writeFileSync(stub, `const dns = require('node:dns'); const { appendFileSync } = require('node:fs');
const table = ${JSON.stringify({ 'cdn.example.net': ['93.184.216.34', '2606:2800:220:1::1'], 'example.com': ['93.184.215.14'], 'rebind.example.net': ['93.184.216.35', '10.0.0.7'] })};
dns.promises.lookup = async (h) => {
  appendFileSync(${JSON.stringify(log)}, 'dns:' + h + '\\n');
  if (!table[h]) throw Object.assign(new Error('ENOTFOUND ' + h), { code: 'ENOTFOUND' });
  return table[h].map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
};
`);
    const quiet = { ...process.env };
    for (const k of ['HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy', 'NO_PROXY', 'no_proxy']) delete quiet[k];
    const runIn = (file, extra = [], env = {}, kind = 'github', from = repo, to = media) => spawnSync(process.execPath, ['--require', stub, me, '--links', file, '--to', to, '--code-host', kind, '--repo', from, ...extra], { encoding: 'utf8', env: { ...quiet, ...env, PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
    const run = (extra = []) => runIn(links, extra);
    // One link alone, the way a yes to it is fetched.
    const one = (link, extra = [], env = {}, kind = 'github', from = repo) => { const f = path.join(t, 'one.txt'); writeFileSync(f, `${link}\n`); writeFileSync(log, ''); const r = runIn(f, extra, env, kind, from); return { line: r.stdout.trim(), status: r.status, log: readFileSync(log, 'utf8').split('\n') }; };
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
    ok(/^saved .*\/redir-storage\.png/.test(out[16] || '') && !args.includes('dns:github-production-user-asset-6210df.s3.amazonaws.com') && !args.includes('curl-arg:--resolve'), "run: a redirect to github.com's own storage is followed, with no lookup of its fixed name");
    ok(!args.some((a) => /^dns:(github\.com|.*githubusercontent\.com)$/.test(a)), "run: the code host's own hosts are not looked up");
    ok(out[17] === 'not read (gh was sent on to example.org: a host this script reaches only after the user says yes to the link): https://github.com/team/app/missing-cli-away.png' && args.includes('gh-connect:example.org:443 403'), "run: the gh retry can't be sent on to another host: the filter refuses it before anything is sent");
    ok(/^not read \(gh was sent on to github\.com:8443: a port other than 443\)/.test(out[18] || '') && args.includes('gh-connect:github.com:8443 403'), 'run: nor to another port');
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
    ok(v.status === 2 && /--approved covers one link/.test(v.stderr) && readFileSync(log, 'utf8') === '', 'run --approved with a file of many links: a usage error, nothing fetched');
    let a = one('https://example.com/tracker.png', ['--video', '--approved']);
    ok(/^saved .*\/tracker\.png/.test(a.line) && a.log.includes('curl-arg:example.com:443:93.184.215.14'), 'run --approved: the link the user said yes to is fetched, pinned to the address checked', a.line);
    ok(!a.log.includes('curl-arg:--max-filesize') && a.log.includes('curl-arg:--speed-time'), 'run --video: no size cap, only a stall limit');
    a = one('https://example.com/redir-cross.png', ['--approved']);
    ok(/^saved .*\/redir-cross\.png/.test(a.line) && a.log.includes('curl-arg:https://cdn.example.net/x.png?sig=s3cret') && a.log.includes('curl-arg:cdn.example.net:443:93.184.216.34,[2606:2800:220:1::1]'), 'run --approved: a link the user said yes to is followed to its CDN and saved, pinned to every address checked', a.line);
    a = one('https://example.com/redir-cdnport.png', ['--approved']);
    ok(a.line === 'not read (a redirect to a link that fails a check: a port in the link): https://example.com/redir-cdnport.png' && !a.log.some((l) => l.startsWith('curl-arg:') && l.includes(':8443')), 'run --approved: its chain still may not reach a port', a.line);
    for (const [name, what] of [['redir-meta', 'an IP address'], ['redir-local', 'a single-label name'], ['redir-intranet', 'a .internal name']]) {
      a = one(`https://example.com/${name}.png`, ['--approved']);
      ok(a.line === `not read (a redirect to a link that fails a check: a host on this machine or a private network (${what})): https://example.com/${name}.png` && a.log.filter((l) => l.startsWith('curl-arg:https://')).length === 1, `run --approved: its chain may not reach ${what}`, a.line);
    }
    a = one('https://example.com/redir-rebind.png', ['--approved']);
    ok(a.line === 'not read (rebind.example.net resolves to an address on this machine or a private network): https://example.com/redir-rebind.png' && !a.log.some((l) => l.includes('curl-arg:https://rebind')), 'run --approved: nor a name that resolves inside', a.line);
    const proxyEnv = { HTTPS_PROXY: 'http://proxy.corp.example:3128' };
    a = one('https://example.com/redir-unknown.png', ['--approved']);
    ok(a.line === 'not read (unknown.example.net does not resolve): https://example.com/redir-unknown.png', 'run --approved: a host that does not resolve is not read', a.line);
    a = one('https://example.com/redir-unknown.png', ['--approved'], proxyEnv);
    ok(/^saved .*\/redir-unknown\.png/.test(a.line) && a.log.includes('curl-arg:https://unknown.example.net/x.png') && !a.log.some((l) => l.startsWith('curl-arg:unknown.example.net:443')), 'run --approved behind a proxy: a name only the proxy resolves is fetched through it', a.line);
    a = one('https://example.com/redir-rebind.png', ['--approved'], proxyEnv);
    ok(/resolves to an address on this machine or a private network/.test(a.line), 'run --approved behind a proxy: a name that resolves inside is still refused', a.line);
    // A self-hosted code host: its subdomains are its own, its neighbours take a yes, and neither is looked up.
    const corpRepo = path.join(t, 'corp-repo');
    spawnSync('git', ['init', '-q', corpRepo]);
    spawnSync('git', ['-C', corpRepo, 'remote', 'add', 'origin', 'git@gitlab.corp.internal:team/app.git']);
    a = one('https://media.gitlab.corp.internal/uploads/a1/shot.png', [], {}, 'gitlab', corpRepo);
    ok(/^saved .*\/shot-2\.png/.test(a.line) && !a.log.some((l) => l.startsWith('dns:')), "run: the code host's own subdomain is fetched without asking or a lookup (shot.png is another link's: -2)", a.line);
    a = one('https://minio.corp.internal/bucket/shot.png', [], {}, 'gitlab', corpRepo);
    ok(a.line === 'ask minio.corp.internal: https://minio.corp.internal/bucket/shot.png', "run: a host beside the code host's is asked about", a.line);
    a = one('https://minio.corp.internal/bucket/shot.png', ['--approved'], {}, 'gitlab', corpRepo);
    ok(/^saved .*\/shot-3\.png/.test(a.line) && !a.log.some((l) => l.startsWith('dns:')), '...and a yes fetches it on the private network', a.line);
    a = one('https://wiki.internal/shot.png', ['--approved'], {}, 'gitlab', corpRepo);
    ok(/^refused \(a host on this machine or a private network/.test(a.line), 'run: any other private host is refused, even with a yes', a.line);
    a = one('https://2130706433/x.png', ['--approved']);
    ok(/^refused \(a host on this machine or a private network \(an IP address\)\)/.test(a.line) && !a.log.some((l) => l.startsWith('curl')), 'run --approved: a link to this machine is refused, never fetched', a.line);
    a = one("https://github.com/a'$(touch " + path.join(t, 'pwned') + ")'.png", ['--approved']);
    ok(/^refused/.test(a.line) && !existsSync(path.join(t, 'pwned')), 'run --approved: the unsafe link is still refused');

    // A download that stops never touches the file of that name: only its own temp file goes. Each link is
    // saved once, then fetched again the way it stops (the stand-in curl's STANDIN), into a folder of its own.
    const keep = path.join(t, 'keep');
    const keepIn = (link, extra = [], env = {}) => { const f = path.join(t, 'keep.txt'); writeFileSync(f, `${link}\n`); writeFileSync(log, ''); return runIn(f, extra, env, 'github', repo, keep).stdout.trim(); };
    const parts = () => readdirSync(keep).filter((n) => n.includes('.part-'));
    // A file's bytes, or null when it is gone (a stop that removed it).
    const bytes = (f) => { try { return readFileSync(f); } catch { return null; } };
    const same = (f, b) => !!b && !!bytes(f) && bytes(f).equals(b);
    const savedAs = (line) => (/^saved (\S+) /.exec(line) || [])[1];
    const L1 = 'https://github.com/team/app/keep/shot.png';
    const first = keepIn(L1);
    const shot = path.join(keep, 'shot.png');
    const seed = bytes(shot);
    ok(savedAs(first) === shot && readSources(keep)['shot.png'] === sourceKey(L1), 'keep: a saved file records the link it came from', first);
    for (const [mode, want] of [['ask', /^ask example\.com: /], ['page', /^not read \(curl got text\/html/], ['big', /^not read \(over 20 MB\)/], ['slow', /^not read \(out of time, 60 s\)/], ['loop', /^not read \(a redirect loop\)/]]) {
      const line = keepIn(L1, [], { STANDIN: mode });
      ok(want.test(line) && same(shot, seed) && !parts().length, `keep: a fetch of the same link that stops (${mode}) leaves the saved file and no temp file`, `${line}; ${parts().join(', ')}`);
    }
    // A success that carries no whole file, and a body cut short, leave it too; 200 and 203 replace it.
    for (const [mode, want, extra] of [['206', /^not read \(HTTP 206, not a whole file\)/, []], ['206', /^not read \(HTTP 206, not a whole file\)/, ['--video']], ['half', /^not read \(curl got image\/png, cut short: /, []], ['empty', /^not read \(curl got an empty file\)/, []], ['empty', /^not read \(curl got an empty file\)/, ['--video']]]) {
      const line = keepIn(L1, extra, { STANDIN: mode });
      ok(want.test(line) && same(shot, seed) && !parts().length, `keep: a fetch of the same link that gives ${mode}${extra.length ? ' with --video' : ''} leaves the saved file`, line);
    }
    for (const [name, want] of [['cli-half', /^not read \(gh got image\/png, cut short: /], ['cli-empty', /^not read \(gh got an empty file\)/]]) {
      for (const extra of [[], ['--video']]) {
        const link = `https://github.com/team/app/keep-${name}/${name}.png`;
        const was = path.join(keep, `${name}.png`);
        writeFileSync(was, seed);
        writeFileSync(path.join(keep, '.sources.json'), JSON.stringify({ ...readSources(keep), [`${name}.png`]: sourceKey(link) }));
        const line = keepIn(link, extra, { STANDIN: '404' });
        ok(want.test(line) && same(was, seed) && !parts().length, `keep: gh that exits 0 with ${name.slice(4)} of a file${extra.length ? ', with --video,' : ''} leaves the saved file`, line);
      }
    }
    for (const mode of ['200', '203']) {
      writeFileSync(shot, seed);
      const line = keepIn(L1, [], { STANDIN: mode });
      ok(savedAs(line) === shot && same(shot, readFileSync(png2)), `keep: a whole file with status ${mode} replaces it`, line);
    }
    writeFileSync(shot, seed);
    for (const [link, want] of [['https://private-user-images.githubusercontent.com/1/keep/sig.png', /^not read \(HTTP error, a signed link/], ['https://github.com/team/app/keep-cli-away/cli.png', /^not read \(gh was sent on to example\.org/]]) {
      const was = savedAs(keepIn(link));
      const before = was && bytes(was);
      const line = keepIn(link, [], { STANDIN: '404' });
      ok(want.test(line) && same(was, before) && !parts().length, `keep: ${want.source.includes('gh') ? 'a gh retry the filter refuses' : 'an HTTP error with no retry'} leaves the saved file`, line);
    }
    let line = keepIn(L1, [], { STANDIN: 'png2' });
    ok(savedAs(line) === shot && same(shot, readFileSync(png2)), 'keep: a fetch of the same link that passes replaces its file', line);
    line = keepIn('https://github.com/team/app/other/shot.png');
    ok(savedAs(line) === path.join(keep, 'shot-2.png') && same(shot, readFileSync(png2)), 'keep: another link of that name gets -2, in a later call too', line);
    writeFileSync(path.join(keep, 'old.png'), 'an older copy\n');
    line = keepIn('https://github.com/team/app/x/old.png');
    ok(savedAs(line) === path.join(keep, 'old-2.png') && String(bytes(path.join(keep, 'old.png'))) === 'an older copy\n', 'keep: a file of that name with no record is never replaced', line);
    const rb = 'https://rebind.example.net/x/rb.png';
    writeFileSync(path.join(keep, 'rb.png'), 'approved before\n');
    writeFileSync(path.join(keep, '.sources.json'), JSON.stringify({ ...readSources(keep), 'rb.png': sourceKey(rb) }));
    line = keepIn(rb, ['--approved']);
    ok(/^not read \(rebind\.example\.net resolves to an address on this machine/.test(line) && String(bytes(path.join(keep, 'rb.png'))) === 'approved before\n', 'keep: an approved link whose lookup is refused leaves its file', line);
    const linksFile = path.join(keep, '.links.txt');
    writeFileSync(linksFile, 'https://github.com/team/app/x/.links.txt\n');
    line = runIn(linksFile, [], {}, 'github', repo, keep).stdout.trim();
    ok(savedAs(line) === path.join(keep, '-links.txt') && String(bytes(linksFile)) === 'https://github.com/team/app/x/.links.txt\n', 'keep: a link named .links.txt never replaces the links file', line);
    const gone = spawnSync('true').pid;
    writeFileSync(path.join(keep, `.shot.png.part-${gone}-abcd1234`), 'left by a killed run');
    keepIn('https://github.com/team/app/keep/x.png');
    ok(!existsSync(path.join(keep, `.shot.png.part-${gone}-abcd1234`)), "keep: a temp file whose process is gone is removed at the next start");
    {
      const before = bytes(shot);
      const f = path.join(t, 'keep.txt');
      writeFileSync(f, `${L1}\n`); writeFileSync(log, '');
      const child = spawn(process.execPath, ['--require', stub, me, '--links', f, '--to', keep, '--code-host', 'github', '--repo', repo], { env: { ...quiet, STANDIN: 'hang', PATH: `${bin}${path.delimiter}${process.env.PATH}` }, detached: true, stdio: 'ignore' });
      const started = Date.now();
      while (!readFileSync(log, 'utf8').includes('hang') && Date.now() - started < 15000) await new Promise((r) => setTimeout(r, 50));
      const exited = new Promise((r) => child.on('exit', (code) => r(code)));
      try { process.kill(-child.pid, 'SIGINT'); } catch { /* gone already */ }
      const code = await exited;
      ok(code === 130 && same(shot, before) && !parts().length, 'keep: Ctrl-C part way through leaves the saved file and no temp file, exit 130', `exit ${code}; ${parts().join(', ')}`);
    }
    // A signal to this process alone while curl runs (2 s here): the run ends at once, the saved file stays, no
    // saved line is printed, and the name it claimed is free again.
    for (const [sig, want, link] of [['SIGTERM', 143, L1], ['SIGINT', 130, L1], ['SIGHUP', 129, 'https://github.com/team/app/term/t.png']]) {
      const before = bytes(shot);
      const f = path.join(t, 'keep-term.txt');
      writeFileSync(f, `${link}\n`); writeFileSync(log, '');
      const child = spawn(process.execPath, ['--require', stub, me, '--links', f, '--to', keep, '--code-host', 'github', '--repo', repo], { env: { ...quiet, STANDIN: 'wait2', PATH: `${bin}${path.delimiter}${process.env.PATH}` }, stdio: ['ignore', 'pipe', 'ignore'] });
      let said = '';
      child.stdout.on('data', (d) => { said += d; });
      const started = Date.now();
      while (!readFileSync(log, 'utf8').includes('hang') && Date.now() - started < 15000) await new Promise((r) => setTimeout(r, 50));
      const exited = new Promise((r) => child.on('exit', (code) => r(code)));
      const at = Date.now();
      child.kill(sig);
      const code = await exited;
      const ms = Date.now() - at;
      ok(code === want && ms < 1500 && same(shot, before) && !/saved/.test(said) && !readSources(keep)['t.png'] && !existsSync(path.join(keep, 't.png')) && !existsSync(path.join(keep, MEDIA_LOCK)), `keep: ${sig} to the run alone while curl runs ends it at once with ${want}, nothing saved`, `exit ${code} after ${ms} ms; ${said.trim()}; ${Object.keys(readSources(keep)).join(', ')}`);
    }
    // The same while gh runs, and while `file` names the type, which holds the event loop: the signal waits for it,
    // and wins over the rename.
    const slow = path.join(t, 'slow');
    mkdirSync(slow);
    writeFileSync(path.join(slow, 'file'), `#!/bin/sh\nprintf '%s\\n' hang >> "${log}"; sleep 1; echo image/png\n`);
    chmodSync(path.join(slow, 'file'), 0o755);
    for (const [name, link, env] of [['gh runs', 'https://github.com/team/app/keep-cli-hang/h.png', { STANDIN: '404' }], ['the type is read', L1, { STANDIN: 'png2', PATH: `${slow}${path.delimiter}${bin}${path.delimiter}${process.env.PATH}` }]]) {
      const before = bytes(shot);
      const f = path.join(t, 'keep-term.txt');
      writeFileSync(f, `${link}\n`); writeFileSync(log, '');
      const child = spawn(process.execPath, ['--require', stub, me, '--links', f, '--to', keep, '--code-host', 'github', '--repo', repo], { env: { ...quiet, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...env }, stdio: ['ignore', 'pipe', 'ignore'] });
      let said = '';
      child.stdout.on('data', (d) => { said += d; });
      const started = Date.now();
      while (!readFileSync(log, 'utf8').includes('hang') && Date.now() - started < 15000) await new Promise((r) => setTimeout(r, 50));
      const exited = new Promise((r) => child.on('exit', (code) => r(code)));
      child.kill('SIGTERM');
      const code = await exited;
      ok(code === 143 && !/saved/.test(said) && same(shot, before) && !existsSync(path.join(keep, 'h.png')) && !parts().length, `keep: SIGTERM to the run alone while ${name}: 143, nothing saved`, `exit ${code}; ${said.trim()}`);
      // No curl or gh outlives its run: each stand-in would write again 2 s after it began.
      if (name === 'gh runs') await new Promise((r) => setTimeout(r, 2300));
      ok(!parts().length && !readFileSync(log, 'utf8').includes('outlived'), `keep: no curl or gh is left after a stop (${name})`, `${parts().join(', ')}; ${readFileSync(log, 'utf8').slice(-60)}`);
    }
    // The same link signed again replaces its file; links that differ in another query key are two links.
    line = keepIn('https://private-user-images.githubusercontent.com/1/keep/signed.png?jwt=one&X-Amz-Expires=300');
    const signedFile = savedAs(line);
    line = keepIn('https://private-user-images.githubusercontent.com/1/keep/signed.png?jwt=two&X-Amz-Expires=600', [], { STANDIN: 'png2' });
    ok(signedFile && savedAs(line) === signedFile && same(signedFile, readFileSync(png2)), 'keep: the same link signed again replaces its own file', line);
    const qa = savedAs(keepIn('https://github.com/team/app/render/q.png?name=a'));
    const qb = savedAs(keepIn('https://github.com/team/app/render/q.png?name=b', [], { STANDIN: 'png2' }));
    ok(qa === path.join(keep, 'q.png') && qb === path.join(keep, 'q-2.png') && same(qa, readFileSync(png)), 'keep: links that differ in another query key keep a file each', `${qa} ${qb}`);
    // Two runs at once into one folder, two links of one name: both kept, both recorded, no lock left.
    {
      const both = await Promise.all(['https://github.com/team/app/c1/both.png', 'https://github.com/team/app/c2/both.png'].map((link, i) => new Promise((done) => {
        const f = path.join(t, `both-${i}.txt`);
        writeFileSync(f, `${link}\n`);
        const c = spawn(process.execPath, ['--require', stub, me, '--links', f, '--to', keep, '--code-host', 'github', '--repo', repo], { env: { ...quiet, STANDIN: 'wait1', PATH: `${bin}${path.delimiter}${process.env.PATH}` }, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        c.stdout.on('data', (d) => { out += d; });
        c.on('close', () => done(out.trim()));
      })));
      const names = both.map(savedAs).sort();
      const rec = readSources(keep);
      ok(names.join() === [path.join(keep, 'both-2.png'), path.join(keep, 'both.png')].join() && rec['both.png'] && rec['both-2.png'] && rec['both.png'] !== rec['both-2.png'] && !existsSync(path.join(keep, '.fetch-media.lock')),
        'keep: two runs at once, two links of one name: both files kept and both recorded', both.join(' | '));
    }
    // A name that went to another link while this one downloaded (a stopped run of this link gave it back,
    // another link claimed it): this download takes the next free name, and the other's claim stays.
    {
      const f = path.join(t, 'race.txt');
      writeFileSync(f, 'https://github.com/team/app/race/race.png\n');
      const c = spawn(process.execPath, ['--require', stub, me, '--links', f, '--to', keep, '--code-host', 'github', '--repo', repo], { env: { ...quiet, STANDIN: 'wait1', PATH: `${bin}${path.delimiter}${process.env.PATH}` }, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      c.stdout.on('data', (d) => { out += d; });
      const done = new Promise((res) => c.on('close', res));
      const t0 = Date.now();
      while (!readSources(keep)['race.png'] && Date.now() - t0 < 5000) await new Promise((res) => setTimeout(res, 20));
      writeFileSync(path.join(keep, '.sources.json'), JSON.stringify({ ...readSources(keep), 'race.png': 'another-link-key' }));
      await done;
      ok(savedAs(out.trim()) === path.join(keep, 'race-2.png') && readSources(keep)['race.png'] === 'another-link-key' && !existsSync(path.join(keep, 'race.png')), 'keep: a name another link claimed meanwhile is left to it; the download takes the next one', out.trim());
    }
    // Locks a stopped run left: an empty one 10 s old, and one from another machine dated an hour ahead, are
    // taken over at once.
    for (const [name, body, shift] of [['an empty lock 10 s old', '', -10], ['a lock from another host dated an hour ahead', '123 other-host.example 0', 3600]]) {
      const lock = path.join(keep, '.fetch-media.lock');
      writeFileSync(lock, body);
      const at = Date.now() / 1000 + shift;
      utimesSync(lock, at, at);
      const t0 = Date.now();
      const got = keepIn(`https://github.com/team/app/lock${shift}/l.png`);
      ok(/^saved /.test(got) && Date.now() - t0 < 10000 && !existsSync(lock), `keep: ${name} is stale and taken over at once`, got);
    }
    // Two links whose names differ only in letter case, the first one claimed and still downloading: the second
    // gets -2, on any disk; each link keeps its own name after that.
    {
      const d = path.join(t, 'case');
      mkdirSync(d);
      writeFileSync(path.join(d, '.sources.json'), JSON.stringify({ 'Shot.png': sourceKey('https://github.com/a/Shot.png') }));
      const f = path.join(t, 'case.txt');
      writeFileSync(f, 'https://github.com/b/shot.png\n');
      const got = [0, 1].map(() => savedAs(runIn(f, [], {}, 'github', repo, d).stdout.trim()));
      writeFileSync(f, 'https://github.com/a/Shot.png\n');
      got.push(savedAs(runIn(f, [], {}, 'github', repo, d).stdout.trim()));
      ok(got.join() === ['shot-2.png', 'shot-2.png', 'Shot.png'].map((n) => path.join(d, n)).join(), 'keep: a name another link claimed in other letter case is not free; each link keeps its own', got.join(' '));
    }
    // What is no lock, in the lock's place: waited for to the deadline with a pause, named with why, left
    // there; and a signal ends the wait.
    {
      const odd = [['a folder', (l) => mkdirSync(l), 'cannot be read (EISDIR)'], ['a link to nowhere', (l) => symlinkSync(path.join(t, 'nowhere'), l), 'cannot be read (ENOENT)']];
      if (!(process.getuid && process.getuid() === 0)) odd.push(['a file it cannot read', (l) => { writeFileSync(l, 'x'); chmodSync(l, 0); }, 'cannot be read (EACCES)'], ['a stale lock in a read-only folder', (l) => { writeFileSync(l, `${gone} ${os.hostname()} 1`); chmodSync(path.dirname(l), 0o555); }, 'cannot be removed (EACCES)']);
      for (const [i, [name, put, want]] of odd.entries()) {
        const d = path.join(t, `lock-${i}`);
        mkdirSync(d);
        const l = path.join(d, MEDIA_LOCK);
        put(l);
        const t0 = Date.now();
        const cpu = process.cpuUsage();
        let said = 'it ran';
        try { await withMediaLock(d, () => {}, 600); } catch (e) { said = e.message; }
        const spent = process.cpuUsage(cpu);
        chmodSync(d, 0o755);
        ok(said.includes(l) && said.includes(want) && Date.now() - t0 < 5000 && (spent.user + spent.system) / 1000 < 400 && lexists(l), `lock: ${name} in its place: given up at the deadline, named, not busy, left there`, `${said}; ${Date.now() - t0} ms`);
      }
      for (const [sig, want] of [['SIGTERM', 143], ['SIGINT', 130]]) {
        const child = spawn(process.execPath, ['--require', stub, me, '--links', path.join(t, 'race.txt'), '--to', path.join(t, 'lock-0'), '--code-host', 'github', '--repo', repo], { env: { ...quiet, PATH: `${bin}${path.delimiter}${process.env.PATH}` }, stdio: 'ignore' });
        const exited = new Promise((r) => child.on('exit', (code, signal) => r(signal || code)));
        await new Promise((r) => setTimeout(r, 1500));
        child.kill(sig);
        const how = await Promise.race([exited, new Promise((r) => { setTimeout(() => r('still running'), 5000).unref(); })]);
        child.kill('SIGKILL');
        ok(how === want, `lock: ${sig} ends a run that waits for it`, how);
      }
    }
    // A .sources.json that is a folder is moved aside, said on stderr, and the fetch goes on.
    {
      const odd = path.join(t, 'odd');
      mkdirSync(path.join(odd, '.sources.json'), { recursive: true });
      const f = path.join(t, 'odd.txt');
      writeFileSync(f, 'https://github.com/team/app/odd/o.png\n');
      const got = runIn(f, [], {}, 'github', repo, odd);
      const aside = readdirSync(odd).filter((n) => n.startsWith('.sources.json.moved-'));
      ok(/^saved .*\/o\.png/.test(got.stdout.trim()) && aside.length === 1 && got.stderr.includes('moved aside') && readSources(odd)['o.png'], 'keep: a .sources.json that is a folder is moved aside, and the fetch goes on', `${got.stdout}${got.stderr}`);
    }
    ok(spawnSync(process.execPath, [me, '--links', links, '--to', 'media', '--code-host', 'github'], { encoding: 'utf8' }).status === 2, 'a relative --to is a usage error');
    ok(spawnSync(process.execPath, [me, '--links', links, '--to', media, '--code-host', 'svn'], { encoding: 'utf8' }).status === 2, 'an unknown --code-host is a usage error');
  } finally { rmSync(t, { recursive: true, force: true }); }
  console.log(fail ? 'fetch-media self-test FAILED' : 'fetch-media self-test passed');
  process.exit(fail);
}
// sync: leave out to here

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // sync: leave out from here
  if (process.argv[2] === '--self-test') selfTest(); else
  // sync: leave out to here
  main(process.argv.slice(2)).catch((e) => { console.error(e && e.stack ? e.stack : String(e)); process.exit(1); });
}
