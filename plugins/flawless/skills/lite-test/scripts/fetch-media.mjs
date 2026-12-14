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
// A link that passes is fetched with curl, its arguments passed as a list (no shell):
//   curl -fsL --proto =https --proto-redir =https --globoff --max-redirs 5 --max-time 60 --max-filesize 20000000 -w %{http_code} -o <file> <link>
// (no --max-time or --max-filesize with --video; a redirect to plain http is not followed). An HTTP error
// is curl's exit 22, or any failed fetch whose status code is 4xx or 5xx: some curl builds (8.7 over
// HTTP/2, the one macOS ships) exit 56 on a 404. When curl fails with an HTTP error and the
// link's host is the code host's own, it is fetched once more through the code host's CLI, which signs
// its own requests: `gh api <link>` for a github.com link (`--hostname <host>` for a GitHub Enterprise
// remote), `gh api repos/<owner>/<repo>/contents/<path>?ref=<ref>` raw for a raw.githubusercontent.com
// link, `glab api projects/:id/uploads/<secret>/<name>` for a GitLab upload link. Other
// .githubusercontent.com links are signed and expire: read the PR again for a fresh link.
// A file from the CLI over 20 MB (images), a file `file -b --mime-type` does not call image/* (images),
// an HTML or text page (videos), and any failed fetch are deleted, so an error page is never read as
// media. The file name is the link's last path part with every character other than a letter, a digit,
// `.`, `_` or `-` turned into `-`, at most 100 characters, with -2, -3 ... added when this call already
// wrote that name. A file of that name already in the folder is replaced.
//
// It prints one line per link, in the order given, and exits 0 when it ran (whatever each link gave):
//   saved <file> (<type>, <bytes> bytes)
//   ask <host>: <link>                  not fetched: the host is not the code host's own
//   refused <why>: <link as JSON>       not fetched: the link failed a check above
//   not read <why>: <link>              the fetch failed, or the file was not what it should be
// Exit 2 on a usage error, with nothing fetched.
import { spawnSync } from 'node:child_process';
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 20000000;
const SAFE = /^[A-Za-z0-9._~:/?#&+,=%-]+$/;
const LINEAR_UPLOADS = 'uploads.linear.app';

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

function fetchOne(link, url, host, opts, taken) {
  const name = fileName(url, taken);
  const file = path.join(opts.to, name);
  const caps = opts.video ? [] : ['--max-time', '60', '--max-filesize', String(MAX_BYTES)];
  const curl = spawnSync('curl', ['-fsL', '--proto', '=https', '--proto-redir', '=https', '--globoff', '--max-redirs', '5', ...caps, '-w', '%{http_code}', '-o', file, url.href], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  let via = 'curl';
  if (curl.error) { rmSync(file, { force: true }); return `not read (curl did not start: ${curl.error.code}): ${link}`; }
  if (curl.status !== 0) {
    rmSync(file, { force: true });
    if (curl.status === 63) return `not read (over 20 MB): ${link}`;
    if (curl.status === 28) return `not read (out of time, 60 s): ${link}`;
    // Exit 22 is curl's HTTP error; a build that exits otherwise on one (56, over HTTP/2) still prints the status.
    const httpError = curl.status === 22 || /^[45]\d\d$/.test(String(curl.stdout || '').trim());
    if (!httpError) return `not read (curl exit ${curl.status}): ${link}`;
    const retry = retryCommand(url, host, opts);
    if (!retry) {
      const hint = host.endsWith('.githubusercontent.com') && host !== 'raw.githubusercontent.com' ? ', a signed link that may have expired: read the PR again for a fresh one' : '';
      return `not read (HTTP error${hint}): ${link}`;
    }
    const fd = openSync(file, 'w');
    let r;
    try {
      r = spawnSync(retry[0], retry[1], { cwd: opts.repo, stdio: ['ignore', fd, 'pipe'], timeout: opts.video ? 0 : 60000, encoding: 'utf8' });
    } finally { closeSync(fd); }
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

function main(argv) {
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
    else if (c.verdict === 'ask') console.log(`ask ${c.host}: ${link}`);
    else console.log(fetchOne(link, c.url, c.host, o, taken));
  }
}

// ---------------------------------------------------------------------------------------------------------
// --self-test: the checks on their own, then whole runs against a stand-in curl and gh on the PATH, which
// log the arguments they get and never reach the network.

function selfTest() {
  let fail = 0;
  const ok = (cond, name) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); if (!cond) fail = 1; };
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
    writeFileSync(path.join(bin, 'curl'), `#!/bin/sh
for a in "$@"; do printf '%s\\n' "curl-arg:$a" >> "${log}"; done
out=; url=
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift 2;; *) url=$1; shift;; esac; done
case "$url" in *missing*) exit 22;; *http2err*) printf 404; exit 56;; *reset*) printf 200; exit 56;; *page*) echo '<html><body>sign in</body></html>' > "$out";; *) cp "${png}" "$out";; esac
`);
    writeFileSync(path.join(bin, 'gh'), `#!/bin/sh
for a in "$@"; do printf '%s\\n' "gh-arg:$a" >> "${log}"; done
cat "${png}"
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
    ok(args.includes('curl-arg:--proto-redir'), 'run: a redirect may only go to https');
    ok(!args.includes('gh-arg:https://github.com/team/app/reset.png'), 'run: gh never got the dropped link');
    ok(args.includes('curl-arg:--max-filesize') && args.includes('curl-arg:20000000') && args.includes('curl-arg:--max-time'), 'run: an image fetch keeps the 20 MB and 60 s caps');
    ok(args.includes('gh-arg:https://github.com/team/app/missing.png'), 'run: gh gets the link as one argument');
    ok(args.includes('gh-arg:repos/team/app/contents/missing/b.png?ref=main'), 'run: the raw retry names the contents path');
    ok(!args.some((a) => a.includes('example.com/tracker')), 'run: the other host never reached curl');
    writeFileSync(log, '');
    const v = run(['--video', '--approved']);
    const vout = v.stdout.split('\n').filter(Boolean);
    ok(/^saved .*\/tracker\.png/.test(vout[2] || ''), 'run --approved: the asked-about link is fetched');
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
  else main(process.argv.slice(2));
}
