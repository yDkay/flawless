#!/usr/bin/env node
// The clip runner: records one QA clip from a clip script, for the bug-video and pass-video skills.
//
// A clip script is an ES module whose default export describes the clip (bug-video's and pass-video's
// references/clip-runner.md has the full shape). The runner reads every project fact through the config loader next to it (qa-config.mjs):
// the app's local URL, the Playwright install, and a signed-in browser state for each test user, so no
// script and no line of this file holds a project's sign-in. It records the page clean with Playwright's
// screencast (only the pointer and the click marks on it), judges the steps with the script's checks, and
// keeps a log of what happened and when. Then it draws the clip's frame from that log (clip-frame.html,
// beside this file: the address bar, the signed-in user, the steps, the timeline, the verdict), records the
// framed clip, converts it to mp4 with ffmpeg, and prints where everything landed. The clean recording and
// its log stay beside the clip, so --remake draws the same take again in the other layout without opening
// the app. With --replay it signs in, runs the same steps and checks with no screencast, frame, ffmpeg or
// pacing, and prints the verdict, usually in seconds.
//
//   node clip-runner.mjs <script.mjs> [flags]     record one clip (run it from inside the checkout under test)
//   node clip-runner.mjs <script.mjs> --replay    replay it: the verdict only, no video
//   node clip-runner.mjs --remake <clip.mp4> [--layout=side|full] [--gif]
//                                                 draw a recorded clip again from its kept recording
//   node clip-runner.mjs --check [--replay]       check that everything a clip (or a replay) needs is in place
//   node clip-runner.mjs --selftest [bug|pass] [--replay]
//                                                 record (or replay) the bundled demo page; needs no app and no
//                                                 config (only a copy that ships clip-demo/: bug-video's and pass-video's)
// sync: leave out from here
//                                                 the source also takes `guards`, and runs it with no word: the
//                                                 runner's own guards, on throwaway scripts against the demo page
// sync: leave out to here
//
// Flags: --layout=side|full, --headed, --no-trace, --gif, --keep-previous, --slow=<ms>, --size=WxH,
//        --out=<dir>, --playwright=<dir>, --replay (which ignores the video flags)
//   node clip-runner.mjs --version                print the version of the verdict logic (RUNNER: verdict logic <n>)
//   --probe-ttl=<ms> (self-tests only): how long an "app is up" answer is reused, default 30000
//
// Exit codes, in both modes: 0 a bug clip's verdict (REPRODUCED or NOT REPRODUCED) or a VERIFIED pass clip;
// 1 a FAILED pass clip; 2 SCRIPT ERROR (fix the script); 3 NOT RUN (something outside the script is missing, or
// the app failed: it was down when a page answered an error, a check passed on a page it failed on, or its
// ready page never got ready).
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { createRequire } from 'node:module';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual, types } from 'node:util';
// QA_HOME as the loader resolves it, so the two never read a different folder (a bare ~, say).
import { besideVisitor, guardRequest, homeInRepository, hrefOf, isLocalHost, keepLocal, landedOn, offRoster, PASSWORD_FIELD, QA_HOME, retiredInScript, routeOf, SANDBOX, signInAddress, withTimeout } from './qa-config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOADER = path.join(HERE, 'qa-config.mjs');
const DEMO_DIR = path.join(HERE, 'clip-demo');
// The page that draws a clip's frame. Only recording and --remake read it: a replay needs none, so the
// copy of the runner in a ticket folder works without it.
const FRAME = path.join(HERE, 'clip-frame.html');
// side: the steps in a list beside the page (the default). full: the page across the whole width.
const LAYOUTS = ['side', 'full'];
// What a script's `hide` may leave out of the frame, when it would put something private on screen: the
// page address past the host, the signed-in user's id, the texts of the console and network errors.
const HIDEABLE = ['address', 'user', 'errors'];
// The runner's own empty page, which loginAs() leaves the app for: a host of its own (blank, below), and this path on
// each origin.
const EMPTY = 'flawless-empty-page';
// The version of the rules that turn a check's outcome into a verdict. Every RESULT ends with a RUNNER line
// that names it, and replay.mjs reads it from this file, so a ticket folder's copy older than the skill's is
// installed again (replay.mjs refresh). Raise it whenever a script could get another verdict than before.
// 2: a locator that did not resolve, and a failing expect() a check caught, are a SCRIPT ERROR.
// 3: a toPass is judged by its last finished try; an error check() raised stays the result when the script
//    catches it; an expect() left running that fails, or a runner call not awaited, is a SCRIPT ERROR; a check on
//    a page that answered an error status is NOT RUN when the app's ready page fails too, or when it passed
//    on a page the app failed on (5xx, the browser's error page); the ready page never getting ready is NOT RUN.
// 4: a soft toPass is judged as a plain one and .not.toPass() is refused; an expect.poll() that never got a value
//    and a .resolves whose promise rejected are a SCRIPT ERROR; a check is judged on the pages its expects and its
//    reads (a count(), an isVisible()) came from, as they answered then, closed or left since or not; a clip
//    whose user's sign-in does not hold is NOT RUN, when it met a sign-in page or its result is good news.
// 5: loginAs() gives the next user a new document and an empty tab, whatever the start page's address, and closes the
//    other tabs, whose use after it is a SCRIPT ERROR; the start page loads anew after setup too; a tab the app opened is
//    judged on its own answer, whatever its address reads by then; a hash router's route is a page of its own beside the
//    ready page, and its sign-in route a lost sign-in; the look at the ready page waits for a page that moves on a
//    moment later, and a frame of it that fails says nothing of the app.
// 6: loginAs() lets the earlier user's pages go as that user and waits for what they send as they go, and a page that asks
//    before it is left, unanswered, is a SCRIPT ERROR; a script that names a user the config no longer lists is a SCRIPT ERROR;
//    a script whose pasted helpers hold one Flawless took back (the 1.0.0 watchNotices) is a SCRIPT ERROR until it is
//    built again; a replay that reproduces keeps the page its check judged; a ready page at an address that only reads
//    like a sign-in page is a lost sign-in when a signed-out visitor gets the same page, as smoke asks it.
const VERDICT_LOGIC = 6;

const argv = process.argv.slice(2);
const flags = argv.filter((a) => a.startsWith('--'));
const positional = argv.filter((a) => !a.startsWith('--'));
const has = (name) => flags.includes(`--${name}`);
const flagValue = (name, dflt) => {
  const hit = flags.find((f) => f.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : dflt;
};
const expandHome = (p) => (p && p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
const log = (m) => console.log(`[clip] ${m}`);

// Something outside the script is missing (config, Playwright, browser, ffmpeg, sign-in): no clip, and
// nothing in the script to fix.
class NotRun extends Error {}
// The script broke a rule of the runner, or a step or a wait failed: fix the script.
class ScriptError extends Error {}
// A pass check did not hold.
class CheckFailed extends Error {}
// The last finished try of a failed toPass, set on toPass's error: { error } or null (no try finished).
const LAST_TRY = Symbol('toPass last try');

// An error an expect() raised, so a late one can be told from the script's own promises.
const FROM_EXPECT = Symbol('from expect');
// An error a runner call (step, check, chapter, loginAs) threw: one that reaches onLate was not awaited.
const RUNNER_CALL = Symbol('runner call');
// An error a runner call still running when the script returned threw after the run ended: the run already
// ended as a SCRIPT ERROR for it.
const AFTER_END = Symbol('after the run ended');
const tag = (e, sym) => { if (e && typeof e === 'object') { try { Object.defineProperty(e, sym, { value: true, configurable: true }); } catch { /* a frozen error */ } } return e; };
// Which runner calls a call runs inside of (a loginAs() inside a step(), say): those are not left running.
const callChain = new AsyncLocalStorage();
// In a check's subjects: an expect.poll(), whose value is its callback's.
const POLLED = Symbol('expect.poll');
const tagExpect = (e) => { if (e && typeof e === 'object') { try { Object.defineProperty(e, FROM_EXPECT, { value: true, configurable: true }); } catch { /* a frozen error */ } } return e; };

// replay.mjs reads the result on a channel of its own (the open file descriptor this variable names), never from
// the printed lines, which a script's own output can imitate or run into.
// Beside it, "holds <user>" for each user whose sign-in it asked about and found to hold, never for one it could not
// tell: the group's later replays get those in FLAWLESS_HOLDS (a JSON list) and do not ask again.
const RESULT_FD = Number(process.env.FLAWLESS_RESULT_FD || 0);
const HOLDS = (() => { try { return new Set(JSON.parse(process.env.FLAWLESS_HOLDS || '[]')); } catch { return new Set(); } })();
delete process.env.FLAWLESS_RESULT_FD;
delete process.env.FLAWLESS_HOLDS;
const tellResult = (result) => { if (RESULT_FD > 2) { try { writeSync(RESULT_FD, `${result}\n`); } catch { /* nobody listens there */ } } };

// A promise the script left running that rejected (an expect() or an action it did not await), or a throw
// from a callback of its own, while a clip runs: kept for the run (lateErrors), so the process never dies
// with no RESULT line. An expect() left running, or any error that comes before a check reached a verdict,
// makes the run a SCRIPT ERROR; any other (the script's own waitForEvent skipped by a failed check, say) is
// a NOTE. Outside a run it is the runner's own failure.
let running = false;
let lateErrors = [];
let verdictsSoFar = 0;
let printed = false;
const onLate = (e) => {
  if (e && typeof e === 'object' && e[AFTER_END]) return;
  if (running) { lateErrors.push({ e, beforeVerdict: verdictsSoFar === 0 }); return; }
  // Between the self-test's runs: a failure of the self-test, not a result.
  if (process.argv.includes('--selftest')) { console.log(`FAIL an error between the self-test's runs: ${firstLine(e?.stack || e?.message || e)}`); process.exitCode = 1; return; }
  if (printed) { console.error(`[clip] an error after the result: ${firstLine(e?.stack || e?.message || e)}`); return; }
  printed = true;
  tellResult('SCRIPT ERROR');
  console.log('RESULT: SCRIPT ERROR');
  console.log(`DETAIL: the runner stopped on an error outside a check: ${firstLine(e?.message || e) || 'no message'}`);
  console.log(`RUNNER: verdict logic ${VERDICT_LOGIC}`);
  process.exit(2);
};
process.on('unhandledRejection', onLate);
process.on('uncaughtException', onLate);

// Which page a plain value came from. A count(), an isVisible(), an evaluate() and the like leave no trace in the
// expect() that compares their value, so each one the script makes is noted with its page as the page was then.
// readsTo says where to, for the code that runs inside during(): a readList(), or null for the runner's own code.
const READ = /^(\$|\$\$|\$eval|\$\$eval|all|all(Inner|Text)\w*|ariaSnapshot\w*|boundingBox|content|count|elementHandles?|evaluate\w*|getAttribute|inner(HTML|Text)|inputValue|is(Checked|Disabled|Editable|Enabled|Hidden|Visible)|screenshot|textContent|title|url|waitFor|waitForFunction|waitForSelector)$/;
const readsTo = new AsyncLocalStorage();
const during = (to, fn) => readsTo.run(to, async () => fn());
const sameValue = (a, b) => { try { return isDeepStrictEqual(a, b); } catch { return false; /* a getter that throws */ } };
// see(page, locator) gives what was wrong with a page at that moment, and whether it asked for a sign-in (a promise at
// first). A plain read (one with a key) replaces the same read of the same page, address and user when it gave the same
// value, so a loop fills no memory. keep says what stays in the list.
const readList = (see, keep = () => true) => {
  const list = [];
  const drop = (r) => { const i = list.indexOf(r); if (i >= 0) list.splice(i, 1); };
  const add = (r) => {
    if (r.key !== undefined) drop(list.find((o) => o.key === r.key && o.page === r.page && o.url === r.url && o.user === r.user && sameValue(o.value, r.value)));
    if (!keep(r)) return;
    list.push(r);
    if (types.isPromise(r.asks)) r.asks.then((asks) => { r.asks = asks; if (!keep(r)) drop(r); });
  };
  return { see, list, add };
};
const isLocator = (x) => !!x && typeof x.boundingBox === 'function' && typeof x.page === 'function';
const pageOfSubject = (x) => { try { return isLocator(x) ? x.page() : x && typeof x.mainFrame === 'function' ? x : null; } catch { return null; } };
// Nothing here may reach the script: an error while noting is dropped.
const noteRead = (to, on, more = {}) => {
  if (!to) return;
  try { readsTo.run(null, () => { const page = pageOfSubject(on); if (page) to.add({ ...more, ...to.see(page, isLocator(on) ? on : null) }); }); } catch { /* the read counts for nothing */ }
};
const WATCHED = Symbol('reads noted');
// Wraps the read methods of Playwright's public Locator and Page classes, once: same arguments, this, results and
// errors. Not the Frame class, which both call: a wrapper between the two would change the name an error gives
// ("locator.textContent: Timeout ..."). So a value read through page.frame(...) or an element handle is not noted.
// False when this Playwright's classes are not built so; nothing is wrapped then.
function watchReads(page) {
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // The wrapper's own line leaves the stack a script may print.
  const clean = (e) => { try { if (typeof e?.stack === 'string' && e.stack.includes('notedRead')) e.stack = e.stack.split('\n').filter((l) => !/^\s*at .*\bnotedRead\b/.test(l)).join('\n'); } catch { /* a frozen error */ } return e; };
  const wrap = (proto) => {
    if (own(proto, WATCHED)) return;
    const { count } = proto;
    for (const name of Object.getOwnPropertyNames(proto).filter((n) => READ.test(n))) {
      const was = proto[name];
      if (typeof was !== 'function') continue;
      proto[name] = function notedRead(...a) {
        const to = readsTo.getStore();
        const note = (got) => {
          let key;
          try { key = [name, isLocator(this) ? this : '', ...a].map(String).join('\n'); } catch { /* an argument with no text: this read replaces none */ }
          noteRead(to, this, { key, raw: true, ...got });
        };
        // all() calls count() itself: the bare one, so its error keeps the name locator.all.
        const held = name === 'all' && Reflect.defineProperty(this, 'count', { value: count, configurable: true });
        let r;
        try { r = was.apply(this, a); } catch (e) { note(); throw clean(e); } finally { if (held) delete this.count; }
        if (types.isPromise(r)) return r.then((value) => { note({ value }); return value; }, (e) => { note(); throw clean(e); });
        note({ value: r });
        return r;
      };
    }
    Object.defineProperty(proto, WATCHED, { value: true });
  };
  try {
    const protos = [[Object.getPrototypeOf(page.locator('html')), ['count', 'isVisible', 'textContent']], [Object.getPrototypeOf(page), ['evaluate', 'content', 'title']]];
    if (!protos.every(([proto, names]) => names.every((n) => own(proto, n) && Object.getOwnPropertyDescriptor(proto, n).writable))) return false;
    for (const [proto] of protos) wrap(proto);
    return true;
  } catch { return false; }
}

// Playwright's expect, counting each assertion when it settles, passed or failed. A check() is judged
// only on assertions that ran to the end inside it: a callback that ran none (an empty one, or one whose
// every expect sits in a branch not taken, or was never awaited) proves nothing, so it is a SCRIPT ERROR.
// The failed ones are counted apart too: a check that caught a failing expect() and went on is a SCRIPT
// ERROR, never a verdict. `.not`, `.resolves`, `.rejects`, `expect.soft` and `expect.poll` count the same
// way. The callback of `expect(fn).toPass()` counts in a scope of its own per try, since its failed tries
// are retried: the toPass counts for the check only as what its last finished try proved (see toPass).
// tally.scope is the count in force when an assertion starts; check() gives each callback its own, so an
// assertion left running by an earlier step never counts for it.
function countingExpect(base, tally) {
  // subject: what the expect() is about, whose page is noted as read when the assertion settles. src: where a value
  // that comes later comes from, an expect.poll()'s calls or a .resolves promise. When that gave no value (no call of
  // the poll returned, the promise rejected), nothing was compared: the error is marked as no verdict (LAST_TRY), and
  // an expect that held all the same (.resolves.not) throws what the promise or the call threw.
  const settle = (r, subject, src) => {
    const s = tally.scope;
    const to = readsTo.getStore();
    const seen = () => { noteRead(to, subject); if (to && src?.reads) src.reads.list.forEach(to.add); };
    s.started += 1;
    if (r && typeof r.then === 'function') return r.then((x) => {
      s.done += 1;
      seen();
      if (src && !src.got) { s.failed = (s.failed || 0) + 1; throw tagExpect(src.broke?.error); }
      return x;
    }, (e) => {
      s.done += 1;
      s.failed = (s.failed || 0) + 1;
      seen();
      if (src && !src.got && e !== src.broke?.error) lastTryIs(e, src.broke);
      throw tagExpect(e);
    });
    s.done += 1;
    seen();
    return r;
  };
  const matchers = (m, subject, src) => new Proxy(m, {
    get(t, p) {
      const v = Reflect.get(t, p, t);
      if (p === 'resolves' && types.isPromise(subject) && !src) {
        const from = { got: false, broke: null };
        subject.then(() => { from.got = true; }, (error) => { from.broke = { error }; });
        return matchers(v, subject, from);
      }
      if (p === 'not' || p === 'resolves' || p === 'rejects') return v && typeof v === 'object' ? matchers(v, subject, src) : v;
      // expect(fn).toPass() and expect.soft(fn).toPass() never get here (retried, below). Any other form, such as
      // .not.toPass(), holds as soon as its callback throws, whatever it threw.
      if (p === 'toPass') return () => {
        const s = tally.scope;
        s.refused = 'use expect(fn).toPass() only: .not.toPass() holds as soon as its callback throws, on a typo or a click that timed out too. Put the negative inside the callback (await expect(x).not.toHaveText(...))';
        throw new ScriptError(s.refused);
      };
      if (typeof v !== 'function' || typeof p !== 'string' || !p.startsWith('to')) return v;
      return (...a) => {
        let r;
        try { r = v.apply(t, a); } catch (e) { const s = tally.scope; s.started += 1; s.done += 1; s.failed = (s.failed || 0) + 1; throw tagExpect(e); }
        return settle(r, subject, src);
      };
    },
  });
  const lastTryIs = (e, value) => { if (e && typeof e === 'object') { try { Object.defineProperty(e, LAST_TRY, { value, configurable: true }); } catch { /* a frozen error */ } } };
  // What a check asserted on is noted too (tally.scope.subjects, when the scope keeps one), so the clip
  // can point at the place the check looked.
  const note = (a) => { if (tally.scope.subjects) tally.scope.subjects.push(a[0]); };
  // toPass: each try counts in a scope of its own, and the last try that finished (returned or threw) is
  // kept. A toPass that passed must have a passing try that finished an expect(), awaited every one it
  // started and caught none that failed, else the check's scope is marked hollow (it proves nothing). A
  // toPass that failed carries its last finished try on its error (LAST_TRY), so check() judges that
  // try's own error, not the toPass wrapper: null when no try finished before the toPass timed out.
  // Only the last finished try's reads count for the check too: a try on a page the app had not warmed up for yet
  // is what a toPass retries.
  const toPass = (a) => (...o) => {
    const s = tally.scope;
    const to = readsTo.getStore();
    let last = null;
    const call = async (...x) => {
      const saved = tally.scope;
      const t = { scope: { started: 0, done: 0, failed: 0, subjects: saved.subjects }, reads: to && readList(to.see), error: undefined };
      tally.scope = t.scope;
      try {
        const r = await during(t.reads, () => a[0](...x));
        last = t;
        return r;
      } catch (e) {
        t.error = e;
        last = t;
        throw e;
      } finally {
        // A try still running after its toPass timed out must not reset the scope of what runs by then.
        if (tally.scope === t.scope) tally.scope = saved;
        if (t.scope.refused) saved.refused = t.scope.refused;
      }
    };
    s.started += 1;
    let r;
    try { r = base(call, ...a.slice(1)).toPass(...o); } catch (e) { s.done += 1; s.failed = (s.failed || 0) + 1; throw e; }
    const seen = () => { if (to && last) last.reads.list.forEach(to.add); };
    return Promise.resolve(r).then((x) => {
      s.done += 1;
      seen();
      const t = last;
      if (!t || t.error !== undefined || t.scope.done === 0 || t.scope.started > t.scope.done || t.scope.failed || t.scope.hollow) s.hollow = (s.hollow || 0) + 1;
      return x;
    }, (e) => {
      s.done += 1;
      s.failed = (s.failed || 0) + 1;
      seen();
      lastTryIs(e, last ? { error: last.error } : null);
      throw tagExpect(e);
    });
  };
  // expect() and expect.soft(), which is the same outside Playwright's test runner.
  const retried = (make) => (...a) => {
    note(a);
    const m = matchers(make(...a), a[0]);
    if (typeof a[0] !== 'function') return m;
    return new Proxy(m, { get(t, p) { return p === 'toPass' ? toPass(a) : Reflect.get(t, p, t); } });
  };
  // expect.poll(): the value compared is its last call's, so only that call's reads count for the check.
  const polled = (make) => (...a) => {
    if (typeof a[0] !== 'function') return matchers(make(...a));
    note([POLLED]);
    const src = { reads: null, got: false, broke: null };
    const to = readsTo.getStore();
    const call = async (...x) => {
      const mine = to && readList(to.see);
      try { const v = await during(mine, () => a[0](...x)); src.got = true; return v; } catch (error) { src.broke = { error }; throw error; } finally { src.reads = mine; }
    };
    return matchers(make(call, ...a.slice(1)), undefined, src);
  };
  const wrapped = retried(base);
  return new Proxy(wrapped, {
    get(_, p) {
      const v = Reflect.get(base, p, base);
      if (p === 'soft' && typeof v === 'function') return retried(v);
      if (p === 'poll' && typeof v === 'function') return polled(v);
      if (p === 'configure' && typeof v === 'function') return (...a) => countingExpect(v.apply(base, a), tally);
      return typeof v === 'function' ? v.bind(base) : v;
    },
  });
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const firstLine = (s) => String(s ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 3).join(' ').slice(0, 300);
const tail = (s) => String(s ?? '').trim().split('\n').slice(-4).join(' ').slice(-400);
// An expect() message above its call log, without colors.
const headOf = (e) => String(e?.message ?? '').replace(/\x1b\[[0-9;]*m/g, '').split(/\n\s*Call log:/i)[0];
// What stopped a locator assertion before it compared anything: the Error line of its message, when it is not
// "element(s) not found" (a strict mode violation, a selector that does not parse, an unknown engine, an
// element the matcher cannot read, such as toBeChecked on a button). Only a locator matcher (a Locator line)
// that received no value counts, so a plain matcher on a text that holds an "Error:" line stays a verdict.
// Playwright prints its own Error line last, just above the call log: an expected text or a custom message
// above it may hold "Error:" lines of its own. Playwright 1.63, 1.64 and 1.66 word it the same way.
function locatorProblem(e) {
  if (!e || e.matcherResult === undefined || e.matcherResult.actual !== undefined) return null;
  const head = headOf(e);
  if (!/^\s*Locator:/m.test(head)) return null;
  const m = [...head.matchAll(/^\s*Error: (.+)$/gm)].at(-1);
  if (!m || /^element\(s\) not found/.test(m[1].trim())) return null;
  return m[1].trim();
}
// The lines of an expect() message that say what the page had, when firstLine left them out: its Received
// lines and Playwright's own Error line (the last one).
const keyLines = (e) => {
  const lines = headOf(e).split('\n').map((l) => l.trim());
  const shown = firstLine(e?.message);
  const k = [...lines.filter((l) => /^Received\b/.test(l)), ...lines.filter((l) => /^Error\b/.test(l)).slice(-1)].filter((l) => !shown.includes(l));
  return k.length ? ` | ${k.join(' ').slice(0, 200)}` : '';
};

// ---------------------------------------------------------------------------------------------------------
// This machine only.

// The loader's rule (qa-config.mjs, next to this file): localhost, 127.0.0.1, [::1] or *.localhost.
function isLocalHttp(u) {
  let url;
  try { url = new URL(u); } catch { return false; }
  return (url.protocol === 'http:' || url.protocol === 'https:') && isLocalHost(url.hostname);
}

const isInside = (child, parent) => {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

const joinURL = (base, p) => {
  const s = String(p ?? '/');
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return s;
  return `${base.replace(/\/+$/, '')}/${s.replace(/^\/+/, '')}`;
};

// ---------------------------------------------------------------------------------------------------------
// The config loader: the only source of project facts.

function loader(args) {
  const r = spawnSync(process.execPath, [LOADER, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return { code: r.status ?? 1, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

// The loader, without blocking the browser's connection while it runs (the health checks, say).
function loaderAsync(args, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [LOADER, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const t = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('error', (e) => { clearTimeout(t); resolve({ code: 1, out: '', err: e.message }); });
    child.on('close', (code) => { clearTimeout(t); resolve({ code: code ?? 1, out: out.trim(), err: err.trim() }); });
  });
}

function loaderJson(args) {
  const r = loader(args);
  if (r.code === 3) throw new NotRun('no project config for this checkout. Run from inside the checkout under test, or set the project up with /flawless:setup first.');
  if (r.code === 4) throw new NotRun(`more than one home config matches this checkout: ${tail(r.err || r.out)}`);
  if (r.code !== 0) throw new NotRun(`the config loader failed on "${args.join(' ')}" (exit ${r.code}): ${tail(r.err || r.out)}`);
  try { return JSON.parse(r.out); } catch { throw new NotRun(`the config loader printed something that is not JSON for "${args.join(' ')}"`); }
}

function readProject() {
  const where = loaderJson(['where']);
  const valid = loader(['check']);
  if (valid.code === 1) throw new NotRun(`the project config is not valid: ${tail(valid.out || valid.err)}. The user fixes a personal config with /flawless:setup; a repo config is the team's.`);
  const config = loaderJson(['get']);
  const baseURL = config?.app?.baseURL;
  if (!isLocalHttp(baseURL)) {
    throw new NotRun(`refusing a non-local app URL (${baseURL}). Clips run only against this machine: localhost, 127.0.0.1, [::1] or *.localhost.`);
  }
  const helpers = (config?.browser?.helpers || []).filter((h) => typeof h === 'string').map((h) => path.resolve(path.dirname(where.config || '.'), h));
  const contextOptions = config?.browser?.contextOptions && typeof config.browser.contextOptions === 'object' ? config.browser.contextOptions : {};
  return {
    where,
    baseURL: baseURL.replace(/\/+$/, ''),
    hasLogin: config.login !== null,
    defaultUser: typeof config?.users?.default === 'string' ? config.users.default : null,
    users: Array.isArray(config?.users?.list) ? config.users.list : [],
    ready: config?.app?.ready || null,
    // The sign-in keeps IndexedDB too (browser.saveIndexedDB): the ready-page probe copies it the same way.
    saveIndexedDB: config?.browser?.saveIndexedDB === true,
    helpers,
    contextOptions,
    layout: LAYOUTS.includes(config?.options?.clipLayout) ? config.options.clipLayout : null,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Playwright: the install the loader names, else ~/qa/.runtime. Clips need the screencast API.

function candidates(where) {
  const list = [];
  const flag = flagValue('playwright');
  if (flag) list.push({ dir: expandHome(flag), from: '--playwright' });
  if (where?.playwright) list.push({ dir: where.playwright, from: 'the config loader' });
  // A QA_HOME inside the repository is the repo's own folder, so its .runtime is the repo's code (the loader refuses it).
  if (!homeInRepository()) list.push({ dir: path.join(QA_HOME, '.runtime'), from: `${QA_HOME}/.runtime` });
  return list;
}

const versionAtLeast = (v, min) => {
  const a = String(v).split('.').map(Number);
  const b = min.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i];
  return true;
};

function hasScreencast(pkgFile, version) {
  try {
    const core = createRequire(pkgFile).resolve('playwright-core/package.json');
    const types = readFileSync(path.join(path.dirname(core), 'types', 'types.d.ts'), 'utf8');
    return types.includes('showOverlay(') && types.includes('showActions(');
  } catch {
    return versionAtLeast(version, '1.63.0');
  }
}

function loadPlaywright(list) {
  if (Number(process.versions.node.split('.')[0]) < 20) throw new NotRun(`Node ${process.version} is too old: Playwright 1.63 needs Node 20 or newer. The user switches Node (their version manager).`);
  const tried = [];
  for (const c of list) {
    if (!c.dir || !existsSync(c.dir)) { tried.push(`${c.from}: ${c.dir || '(none)'} does not exist`); continue; }
    // The real path, so a symlinked install (pnpm) resolves its own dependencies.
    const dir = realpathSync(c.dir);
    const pkg = path.join(dir, 'package.json');
    const req = createRequire(existsSync(pkg) ? pkg : path.join(dir, 'index.js'));
    let entry;
    let pkgFile;
    try {
      entry = req.resolve('playwright/test');
      pkgFile = req.resolve('playwright/package.json');
    } catch {
      tried.push(`${c.from}: no Playwright found from ${dir}`);
      continue;
    }
    const version = JSON.parse(readFileSync(pkgFile, 'utf8')).version;
    if (!hasScreencast(pkgFile, version)) {
      tried.push(`${c.from}: Playwright ${version} has no screencast overlays (1.63 or newer is known to work)`);
      continue;
    }
    const pw = req(entry);
    return { chromium: pw.chromium, expect: pw.expect, version, dir: path.dirname(pkgFile), from: c.from };
  }
  throw new NotRun(`no Playwright that can record clips. Tried:\n  ${tried.join('\n  ')}\n`
    + (homeInRepository()
      // The loader refuses this QA_HOME and reads no config, so neither browser.playwright nor its .runtime can help.
      ? `QA_HOME is ${QA_HOME}, inside this checkout's repository, so the loader refuses it: unset QA_HOME or point it outside the repository.`
      : `Set browser.playwright in the project config to a newer install, or let /flawless:setup install one in ${QA_HOME}/.runtime.`));
}

function browserHint(e, pw) {
  const msg = firstLine(e.message);
  if (/Executable doesn't exist|playwright install/i.test(e.message)) {
    return `Chromium for Playwright ${pw.version} is not installed. Install it with: node "${path.join(pw.dir, 'cli.js')}" install chromium (${msg})`;
  }
  return msg;
}

// ---------------------------------------------------------------------------------------------------------
// ffmpeg: webm (what Playwright writes) to H.264 mp4, which trackers and chat apps play inline.

const FFMPEG_CANDIDATES = ['ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'];
let ffmpegBin = null;

function findFfmpeg() {
  if (ffmpegBin) return ffmpegBin;
  for (const bin of FFMPEG_CANDIDATES) {
    const r = spawnSync(bin, ['-hide_banner', '-encoders'], { encoding: 'utf8', maxBuffer: 1 << 24 });
    if (r.status === 0 && /libx264/.test(r.stdout)) return (ffmpegBin = bin);
  }
  throw new NotRun('ffmpeg with the libx264 encoder was not found. Install it (macOS: brew install ffmpeg; Linux: the distribution\'s ffmpeg package). Playwright\'s own ffmpeg only writes webm.');
}

function ffmpeg(args) {
  const r = spawnSync(findFfmpeg(), args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`ffmpeg failed (${r.status}): ${String(r.stderr).slice(-800)}`);
}

// webm to mp4 (H.264, yuv420p, faststart, no audio).
function toMp4(webm, mp4, { crf = 20 } = {}) {
  ffmpeg(['-v', 'error', '-y', '-i', webm, '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf),
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4]);
}

// A short gif teaser (palette-based, 800 px wide, 10 fps).
function toGif(mp4, gif, { width = 800, fps = 10, maxSeconds = 20 } = {}) {
  const vf = `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`;
  ffmpeg(['-v', 'error', '-y', '-i', mp4, '-t', String(maxSeconds), '-vf', vf, '-loop', '0', gif]);
}

function probe(file) {
  const bin = findFfmpeg();
  const ffprobe = path.isAbsolute(bin) ? path.join(path.dirname(bin), 'ffprobe') : 'ffprobe';
  const r = spawnSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  let info = {};
  try { info = r.status === 0 ? JSON.parse(r.stdout) : {}; } catch { info = {}; }
  const seconds = Number(info.format?.duration ?? NaN);
  const { width = 0, height = 0 } = info.streams?.[0] || {};
  return { seconds, width, height, bytes: existsSync(file) ? statSync(file).size : 0 };
}

const removeIfExists = (f) => { if (existsSync(f)) unlinkSync(f); };

// ---------------------------------------------------------------------------------------------------------
// What the viewer sees. The page is recorded clean; the frame is drawn afterwards from the run's log, by
// clip-frame.html, and never covers the app: the title card comes before the recording, the steps and the
// verdict sit beside or above the page, and a box marks the place the check looked.

// The layout of a clip: --layout, else the project's options.clipLayout, else the steps beside the page.
function pickLayout(fromConfig) {
  const flag = flagValue('layout', null);
  if (flag !== null && !LAYOUTS.includes(flag)) throw new NotRun(`--layout=${flag}: use ${LAYOUTS.join(' or ')}`);
  return flag || fromConfig || 'side';
}

// The clip's size for a page size. side: the page takes about three quarters of the width, beside a
// 398 px list (1728x972 for a 1280x720 page). full: the page's own width (1280x920). Even numbers, as
// H.264 needs.
function frameSize(layout, size) {
  const even = (n) => n + (n % 2);
  return layout === 'full'
    ? { width: even(Math.max(size.width, 960)), height: even(size.height + 200) }
    : { width: even(size.width + 448), height: even(size.height + 252) };
}

// A page address as the clip's address bar shows it: the host and path as they are, and no secret a
// query string or a fragment carries (a token, a key, a code, or any long value).
function maskUrl(u, hostOnly = false) {
  let url;
  try { url = new URL(u); } catch { return hostOnly ? '•••' : String(u).slice(0, 200); }
  if (hostOnly) return url.protocol === 'file:' ? 'file:///•••' : `${url.protocol}//${url.host}/•••`;
  if (url.username || url.password) { url.username = ''; url.password = ''; }
  const secret = (name, value) => /token|secret|key|code|pass|auth|session|sig|jwt|otp|state|nonce/i.test(name) || String(value).length > 32;
  const mask = (text) => text.split('&').map((pair) => {
    const i = pair.indexOf('=');
    if (i < 0) return pair.length > 40 ? '•••' : pair;
    return secret(pair.slice(0, i), pair.slice(i + 1)) ? `${pair.slice(0, i)}=•••` : pair;
  }).join('&');
  const search = url.search.length > 1 ? `?${mask(url.search.slice(1))}` : '';
  const frag = url.hash.slice(1);
  const hash = !frag ? '' : frag.includes('=') ? `#${mask(frag)}` : frag.length > 80 ? '#•••' : `#${frag}`;
  return `${url.protocol}//${url.host}${url.pathname}${search}${hash}`.slice(0, 300);
}

// The branch and commit the clip was recorded on, for the title card. Nothing when git cannot say.
function gitInfo(root) {
  const git = (...a) => {
    const r = spawnSync('git', ['-C', root, ...a], { encoding: 'utf8' });
    return r.status === 0 ? r.stdout.trim() : '';
  };
  if (!root) return { branch: null, sha: null };
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  return { branch: branch && branch !== 'HEAD' ? branch : null, sha: git('rev-parse', '--short', 'HEAD') || null };
}

// JSON that is safe inside a script tag.
const scriptJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// Draws the frame around a clean recording and writes the clip: the frame page plays the recording from
// its log in a browser of its own (the recording browser ran with slowMo), that page is recorded in turn,
// and ffmpeg turns the result into the mp4. Takes about as long as the clip runs.
async function renderClip({ pw, raw, data, layout, mp4 }) {
  if (!existsSync(FRAME)) throw new NotRun("this copy of the runner ships no clip-frame.html; record from bug-video's or pass-video's copy");
  const frame = frameSize(layout, data.size);
  const rows = data.rows || [];
  const count = (type) => rows.filter((r) => r.type === type).length;
  const listed = count('chapter') || count('step');
  const facts = {
    layout, ...frame, raw: pathToFileURL(raw).href,
    // The log's clock starts once the recorder has started, a moment after the first frame.
    offsetMs: 200,
    // The title card: short beside the list of steps, longer in the full layout, where it lists them.
    introMs: layout === 'full' ? Math.min(8000, 3000 + 450 * listed) : 2600,
    // The last frame held under the verdict.
    holdMs: data.kind === 'pass' ? Math.min(8000, 4500 + 350 * count('check')) : 4500,
  };
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qa-clip-frame-'));
  let browser;
  try {
    const page = path.join(dir, 'frame.html');
    const html = readFileSync(FRAME, 'utf8');
    if (!html.includes('/*__CLIP_DATA__*/')) throw new Error('clip-frame.html has no place for the clip log');
    writeFileSync(page, html.replace('/*__CLIP_DATA__*/', () => `window.__CLIP = ${scriptJson(data)}; window.__FRAME = ${scriptJson(facts)};`));
    browser = await pw.chromium.launch({ ...SANDBOX, args: ['--autoplay-policy=no-user-gesture-required'] });
    const tab = await browser.newPage({ viewport: frame });
    const state = async (what, timeout) => {
      await tab.waitForFunction(`window.${what} === true || !!window.__error`, null, { timeout, polling: 200 });
      const error = await tab.evaluate(() => window.__error || null);
      if (error) throw new Error(`the frame page stopped: ${error}`);
    };
    await tab.goto(pathToFileURL(page).href);
    await state('__ready', 30000);
    const webm = path.join(dir, 'frame.webm');
    await tab.screencast.start({ path: webm, size: frame, fps: 25 });
    await tab.evaluate(() => window.__start());
    await state('__done', facts.introMs + data.ms + facts.holdMs + 60000);
    await tab.screencast.stop();
    await browser.close();
    browser = null;
    toMp4(webm, mp4);
  } finally {
    if (browser) await browser.close().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
  return frame;
}

// ---------------------------------------------------------------------------------------------------------
// The script.

function validateSpec(spec, demo) {
  if (!spec || typeof spec !== 'object') throw new ScriptError('the script has no default export: export default { kind, title, ..., run }');
  if (spec.kind !== 'bug' && spec.kind !== 'pass') throw new ScriptError("set kind: 'bug' (a defect clip) or kind: 'pass' (a clip of something that works)");
  if (typeof spec.title !== 'string' || !spec.title.trim()) throw new ScriptError('the clip needs a title');
  if (typeof spec.run !== 'function') throw new ScriptError('the clip needs run: async ({ page, step, check, ... }) => {}');
  if (spec.kind === 'bug' && (typeof spec.expected !== 'string' || typeof spec.actual !== 'string')) {
    throw new ScriptError('a bug clip needs expected and actual, one plain sentence each, for the closing card');
  }
  if (spec.user !== undefined && spec.user !== false && typeof spec.user !== 'string') {
    throw new ScriptError('user is a test user id from the project config (a string), or false to start signed out');
  }
  if (spec.users !== undefined && !(Array.isArray(spec.users) && spec.users.every((u) => typeof u === 'string'))) {
    throw new ScriptError('users lists the other test user ids the clip switches to with loginAs(), as strings');
  }
  if (demo && (typeof spec.user === 'string' || (spec.users || []).length)) throw new ScriptError('the demo page has no sign-in');
  if (spec.allowStatus !== undefined && !(Array.isArray(spec.allowStatus) && spec.allowStatus.every((n) => Number.isInteger(n) && n >= 400 && n <= 599))) {
    throw new ScriptError('allowStatus lists the error statuses (400 to 599) a page of the clip may answer because that answer is the claim, such as [500] for a defect that is the error page');
  }
  if (spec.hide !== undefined && !(Array.isArray(spec.hide) && spec.hide.every((h) => HIDEABLE.includes(h)))) {
    throw new ScriptError(`hide lists what the clip's frame leaves out, from: ${HIDEABLE.join(', ')}`);
  }
}

const ticketFromPath = (scriptPath) => {
  const dir = path.dirname(scriptPath);
  return path.basename(dir) === 'repros' ? path.basename(path.dirname(dir)) : path.basename(dir);
};

function localStamp(d = new Date()) {
  const p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

const fileStamp = (d) => {
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
};

// ---------------------------------------------------------------------------------------------------------
// One clip, or one replay (replay: true): the same script, sign-in, guards and checks, with nothing the
// viewer sees. A replay never writes or removes a clip's files; its own evidence is tagged replay-.

// demoReady: the self-test's stand-in for a config's ready signal on the demo page.
async function record(scriptArg, opts = {}) {
  // A moment for a late error of an earlier run in this process to surface before this one starts.
  await new Promise((r) => setTimeout(r, 0));
  running = true;
  lateErrors = [];
  verdictsSoFar = 0;
  try {
    return await recordRun(scriptArg, opts);
  } finally {
    running = false;
  }
}

async function recordRun(scriptArg, { demo = false, outDir: outOverride = null, replay = false, demoReady = null, watch = true } = {}) {
  const startedAt = Date.now();
  const scriptPath = path.resolve(expandHome(scriptArg));
  if (!existsSync(scriptPath)) throw new NotRun(`no such script: ${scriptPath}`);

  let spec;
  try {
    spec = (await import(pathToFileURL(scriptPath).href)).default;
  } catch (e) {
    throw new ScriptError(`the script does not load: ${firstLine(e.message)}`);
  }
  validateSpec(spec, demo);
  // A helper Flawless took back, pasted by an older build, would judge with its fault (refresh never touches a script).
  const taken = retiredInScript(readFileSync(scriptPath, 'utf8'));
  if (taken.length) throw new ScriptError(`its pasted ${taken[0].name} is a helper Flawless took back, ${taken[0].why}: once the user has run /flawless:setup and said yes to Warm up again, build the script again with page-script.mjs module, then run it again`);
  const passMode = spec.kind === 'pass';
  const base = path.basename(scriptPath).replace(/\.[cm]?js$/, '');
  const ticket = spec.ticket || ticketFromPath(scriptPath);
  const outDir = outOverride || path.join(path.dirname(scriptPath), 'out');

  // Project facts come from the loader; the demo page needs none.
  let project;
  if (demo) {
    // The demo needs no config, but uses the Playwright the loader names when the current folder has one.
    let where = null;
    try { where = loaderJson(['where']); } catch { where = null; }
    project = { where, baseURL: pathToFileURL(DEMO_DIR).href, hasLogin: false, defaultUser: null, users: [], ready: demoReady, helpers: [], contextOptions: {}, layout: null };
  } else {
    project = readProject();
    const root = project.where.repoRoot;
    if (root && (isInside(scriptPath, root) || isInside(outDir, root))) {
      throw new NotRun(`clip scripts and clips never go inside the repo (${root}). Keep them in ${project.where.home}/tickets/<TICKET>/repros/.`);
    }
  }
  const { baseURL } = project;
  const pw = loadPlaywright(candidates(project.where));
  const layout = replay ? null : pickLayout(project.layout);
  if (!replay) {
    findFfmpeg();
    if (!existsSync(FRAME)) throw new NotRun("this copy of the runner ships no clip-frame.html; record from bug-video's or pass-video's copy");
  }

  // On-screen words: plain English, no dashes. A nudge, never a stop. A replay shows nothing on screen.
  const warned = new Set();
  const lint = (s) => {
    if (replay) return;
    if (typeof s === 'string' && /[\u2012-\u2015\u2212\u2E3A\u2E3B]|\s--\s/.test(s) && !warned.has(s)) { warned.add(s); console.log(`WARN: on-screen text has a dash, use a comma or a period: "${s}"`); }
  };
  [spec.title, spec.expected, spec.actual, ...(spec.steps || []), ...(spec.chapters || [])].forEach(lint);

  mkdirSync(outDir, { recursive: true });
  const mp4 = path.join(outDir, `${base}.mp4`);
  const trace = path.join(outDir, `${base}.trace.zip`);
  const gif = path.join(outDir, `${base}.gif`);
  // The clean recording and its log stay beside the clip, so --remake can draw the take again.
  const raw = path.join(outDir, `${base}.raw.webm`);
  const events = path.join(outDir, `${base}.events.json`);
  // A clip of this take that --remake drew in the other layout.
  const variants = LAYOUTS.map((l) => path.join(outDir, `${base}.${l}.mp4`));
  const evidence = (tag) => [path.join(outDir, `${base}.${tag}.png`), path.join(outDir, `${base}.${tag}.aria.txt`)];
  const errorTag = replay ? 'replay-error' : 'error';
  const failedTag = replay ? 'replay-failed' : 'failed';
  // A replay that reproduces keeps the page its check judged, so a re-test can see what the check read.
  const reproducedTag = 'replay-reproduced';
  // This run's clip, trace, gif, recording and log are made under hidden names first, and take the clip's
  // names only once the mp4 is made: a run that stops before then (the recorder or the trace does not
  // start, the script breaks before recording, the frame or ffmpeg fails, or the run is cut short) leaves
  // the earlier clip and everything beside it as they were, with or without --keep-previous.
  const partial = {
    mp4: path.join(outDir, `.${base}.partial.mp4`),
    trace: path.join(outDir, `.${base}.partial.trace.zip`),
    gif: path.join(outDir, `.${base}.partial.gif`),
    raw: path.join(outDir, `.${base}.partial.raw.webm`),
    events: path.join(outDir, `.${base}.partial.events.json`),
  };
  // Where an earlier run stopped is stale now.
  for (const f of [...(replay ? evidence(reproducedTag) : Object.values(partial)), ...evidence(errorTag), ...evidence(failedTag)]) removeIfExists(f);
  // Puts this run's finished files in place of the earlier ones. --keep-previous: the earlier clip, its
  // trace, its recording and log, and a clip re-made from it are renamed with the time the clip was made,
  // never deleted, so a re-run on the fix keeps the first take next to the new one, and --remake still
  // works on it. Returns whether this run's trace took the trace's name.
  const replaceEarlierClip = () => {
    const earlier = [[mp4, '.mp4'], [trace, '.trace.zip'], [raw, '.raw.webm'], [events, '.events.json'], ...variants.map((f, i) => [f, `.${LAYOUTS[i]}.mp4`])];
    if (has('keep-previous') && (existsSync(mp4) || existsSync(trace))) {
      const stamp = fileStamp(statSync(existsSync(mp4) ? mp4 : trace).mtime);
      for (const [f, ext] of earlier) {
        if (!existsSync(f)) continue;
        const kept = `${f.slice(0, -ext.length)}.${stamp}${ext}`;
        renameSync(f, kept);
        console.log(`KEPT: ${kept}`);
      }
    }
    for (const f of [...earlier.map(([f]) => f), gif]) removeIfExists(f);
    renameSync(partial.mp4, mp4);
    renameSync(partial.raw, raw);
    renameSync(partial.events, events);
    if (existsSync(partial.gif)) renameSync(partial.gif, gif);
    if (!existsSync(partial.trace)) return false;
    renameSync(partial.trace, trace);
    return true;
  };

  const size = (() => {
    const v = flagValue('size', null);
    if (v) { const [width, height] = v.split('x').map(Number); return { width, height }; }
    return spec.viewport || { width: 1280, height: 720 };
  })();
  // A replay has no pacing: no slowMo unless --slow asks for it, and no pause before or after a step.
  const slowMo = Number(flagValue('slow', replay ? 0 : (spec.slowMo ?? 300)));
  const wantTrace = !replay && !has('no-trace');
  const stepPause = spec.stepPause ?? 900;
  const settle = spec.settle ?? 1200;
  const tickHold = spec.tickHold ?? 1800;

  log(`${ticket} · ${spec.title}`);

  // Sign every user in before recording, through the loader: each gets a storage-state file (cookies and
  // local storage) in a private temp folder, deleted after the run. A mid-clip loginAs() then only swaps
  // the state, so the clip carries no sign-in wait.
  // A user is keyed by its id; no id means the config's default user.
  const keyOf = (u) => (u === undefined || u === null ? project.defaultUser || '(default)' : u);
  const stateDir = mkdtempSync(path.join(os.tmpdir(), 'qa-clip-'));
  const states = new Map();
  let browser;
  try {
    const wanted = [];
    if (spec.user !== false) wanted.push(spec.user);
    for (const u of spec.users || []) wanted.push(u);
    if (!project.hasLogin && (typeof spec.user === 'string' || (spec.users || []).length)) {
      throw new ScriptError('this project has no sign-in (login: null in the config), so the clip cannot name users');
    }
    // A script saved before the config dropped a user (a replay kit, a clip made again) never signs in as that user, nor as any.
    const dropped = project.hasLogin && [...new Set(wanted)].map((u) => offRoster({ default: project.defaultUser, list: project.users }, u)).find(Boolean);
    if (dropped) throw new ScriptError(`${dropped}, and nothing was signed in: write the script again for a listed user, or ask the user to list that one again`);
    if (project.hasLogin) {
      for (const u of wanted) {
        const key = keyOf(u);
        if (states.has(key)) continue;
        const file = path.join(stateDir, `state-${states.size}.json`);
        const id = u || project.defaultUser;
        const r = loader(['login', ...(id ? [id] : []), '--state', file]);
        if (r.code !== 0 || !existsSync(file)) {
          throw new NotRun(`sign-in failed for ${u || 'the default user'} (loader exit ${r.code}): ${tail(r.err || r.out)}. Check the app with the loader's health and smoke commands.`);
        }
        states.set(key, file);
        log(`signed in: ${id || 'the default user'}`);
      }
    }

    try {
      browser = await pw.chromium.launch({ ...SANDBOX, headless: !has('headed'), slowMo });
    } catch (e) {
      throw new NotRun(browserHint(e, pw));
    }
    const first = spec.user === false ? null : states.get(keyOf(spec.user)) || null;
    const context = await browser.newContext({
      ...project.contextOptions,
      viewport: size,
      ...(demo ? {} : { baseURL }),
      ...(first ? { storageState: first } : {}),
    });
    if (spec.helpers !== false) {
      for (const h of project.helpers) {
        if (existsSync(h)) await context.addInitScript({ path: h });
        else log(`helper not found, skipped: ${h}`);
      }
    }
    // The run's log, in ms since the recorder started: what the frame is drawn from after the run. Rows
    // are the list beside the page (the parts, the steps, the checks, as they ran); the rest are the
    // address bar, the signed-in user, the dots and marks of the timeline, and the cards over the page.
    const clip = { rows: [], users: [], navs: [], actions: [], problems: [], overlays: [], end: 0 };
    // What the script hides never reaches the log, so no re-made clip shows it either.
    const hidden = (what) => (spec.hide || []).includes(what);
    const address = (u) => {
      const url = maskUrl(u, hidden('address'));
      if (clip.navs.at(-1)?.url !== url) clip.navs.push({ t: recordStart ? at() : 0, url });
    };
    const signedIn = (user) => { if (project.hasLogin && !hidden('user')) clip.users.push({ t: recordStart ? at() : 0, user }); };
    let recordStart = 0;
    let recordMs = 0;
    const at = () => Date.now() - recordStart;
    // While loginAs() empties the browser: the pages it opens for that are not the clip's.
    let switching = false;
    const noting = () => recordStart > 0 && recordMs === 0 && !switching;
    let page = null;
    if (!replay) {
      // Clicks and typing are read from the page's own events, so a script needs no call for them. Only
      // the kind and the time are kept, never what was typed.
      await context.exposeBinding('__qaClipEvent', (source, kind) => {
        if (!noting() || source.page !== page || source.frame !== page.mainFrame()) return;
        if (kind !== 'click' && kind !== 'type') return;
        const last = clip.actions.at(-1);
        // A word typed key by key is one action, not one per key.
        if (kind === 'type' && last && last.kind === 'type' && at() - last.t < 1500) return;
        clip.actions.push({ t: at(), kind });
      });
      await context.addInitScript(() => {
        const tell = (kind) => { try { window.__qaClipEvent(kind); } catch { /* the page is going away */ } };
        addEventListener('pointerdown', () => tell('click'), true);
        addEventListener('input', () => tell('type'), true);
      });
    }
    page = await context.newPage();
    if (!replay) {
      // The console and network errors of the page while the clip records: an uncaught error, a console
      // error, and a request the app made that failed or came back 400 or higher. A dev build's framework
      // warnings and the browser's own echo of a failed request are left out, and a repeat is listed once.
      const problem = (text) => {
        const line = firstLine(text).slice(0, 140);
        if (!noting() || hidden('errors') || !line || clip.problems.some((x) => x.text === line)) return;
        clip.problems.push({ t: at(), text: line });
      };
      const own = (req) => ['fetch', 'xhr', 'document'].includes(req.resourceType()) && req.frame() === page.mainFrame();
      const pathOf = (u) => { try { return new URL(u).pathname; } catch { return ''; } };
      page.on('framenavigated', (f) => { if (noting() && f === page.mainFrame()) address(f.url()); });
      page.on('pageerror', (e) => problem(`Page error: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const text = m.text();
        if (/^Warning: |Failed to load resource|Download the React DevTools/i.test(text)) return;
        problem(`Console: ${text}`);
      });
      page.on('response', (r) => {
        try { if (r.status() >= 400 && own(r.request())) problem(`${r.request().method()} ${pathOf(r.url())} ${r.status()}`); } catch { /* a request with no frame */ }
      });
      page.on('requestfailed', (req) => {
        try {
          const why = req.failure()?.errorText || 'failed';
          if (own(req) && !/ERR_ABORTED/.test(why)) problem(`${req.method()} ${pathOf(req.url())} ${why.replace(/^net::/, '')}`);
        } catch { /* a request with no frame */ }
      });
    }

    // Never leave this machine: a goto to another host is refused before it happens, a page that heads
    // off this machine (each redirect hop included) is stopped before its request is sent and noted by the
    // loader's guard (keepLocal), and every step ends with a look at both.
    const allowed = (u) => isLocalHttp(u) || /^(about|data|blob|chrome-error):/i.test(u) || (demo && u.startsWith(baseURL));
    const { state: away } = await keepLocal(context, baseURL);
    const assertAllowed = (u) => {
      if (away.violation) throw new ScriptError(`refusing to leave this machine: the page headed to ${away.violation}`);
      if (!allowed(u)) throw new ScriptError(`refusing to leave this machine: ${u}`);
    };
    // The page's own calls to other hosts (an upload, a hosted API, analytics) are not stopped. A write among
    // them (a fetch, xhr or ping, or a form post inside a frame, with a method other than GET, HEAD or OPTIONS)
    // and a live connection (a WebSocket) to another host each name the host once after the run.
    const offMachineWrites = new Set();
    context.on('request', (req) => {
      try {
        const t = req.resourceType();
        const kind = ['fetch', 'xhr', 'ping'].includes(t) || (t === 'document' && req.frame().parentFrame());
        if (!kind || ['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return;
        const u = new URL(req.url());
        if (/^https?:$/.test(u.protocol) && !isLocalHttp(u.href)) offMachineWrites.add(u.host);
      } catch { /* not a URL, or a request with no frame */ }
    });
    page.on('websocket', (ws) => {
      try {
        const u = new URL(ws.url());
        if (!isLocalHost(u.hostname)) offMachineWrites.add(`${u.host} (live connection)`);
      } catch { /* not a URL */ }
    });
    // The request helper a script gets: the loader's guard, which refuses any URL off this machine, with a
    // relative path joined to the app's URL as written, as page.goto joins it. A state of its own, so a
    // refused request is not reported as the page leaving.
    const request = guardRequest(context.request, baseURL, { violation: null }, (u) => joinURL(baseURL, u));
    // The first error the runner raised to the script (a broken rule, a check that is no verdict, a page the
    // app failed on), kept even when the script catches it: the run ends with it, never with the default
    // result or the verdict the script went on to. The script's own errors (an isVisible() or a waitFor it
    // catches) are not kept.
    let fault = null;
    const raise = (e) => { if (!fault) fault = e; return e; };
    // The runner calls the script gets. Each one must be awaited: one that starts while another is still
    // running (outside it: a loginAs() inside a step() is fine) is a SCRIPT ERROR, and so is one still running
    // when the script returns (after the run). An error a runner call throws is tagged, so one the script did
    // not await is a SCRIPT ERROR whenever it comes.
    const inFlight = new Map();
    let callNo = 0;
    // The page-navigation count when the last two top-level runner calls started.
    const callMarks = { previous: 0, current: 0 };
    const awaitAll = 'await every step(), check(), chapter() and loginAs()';
    const guarded = (name, fn) => async (...a) => {
      const chain = callChain.getStore() || [];
      const open = [...inFlight.entries()].find(([id]) => !chain.includes(id));
      if (open) throw tag(raise(new ScriptError(`${name}() started while a ${open[1]}() the script did not await was still running: ${awaitAll}`)), RUNNER_CALL);
      const id = ++callNo;
      inFlight.set(id, name);
      if (!chain.length) { callMarks.previous = callMarks.current; callMarks.current = navCount; }
      try {
        // The runner's own reads (a page's address, a box for the frame) are not the script's.
        return await callChain.run([...chain, id], () => during(null, () => fn(...a)));
      } catch (e) {
        tag(e, RUNNER_CALL);
        if (ended) tag(e, AFTER_END);
        else if (e instanceof ScriptError || e instanceof NotRun) raise(e);
        throw e;
      } finally {
        inFlight.delete(id);
      }
    };
    const rawGoto = page.goto.bind(page);
    // Relative paths join the app's URL as written (http://localhost:3000/app + /tasks = /app/tasks).
    page.goto = (url, options) => {
      const target = joinURL(baseURL, String(url));
      try { assertAllowed(target); } catch (e) { throw raise(e); }
      return rawGoto(target, options);
    };

    // The app's ready signal and the error statuses a page may answer: the config's app.ready, merged with
    // the user's own ready when the users list gives one (as smoke reads it), and the script's allowStatus.
    const readyOf = (user) => {
      const entry = project.users.find((u) => u && u.id === (user || project.defaultUser));
      return { ...(project.ready || {}), ...(entry && entry.ready && typeof entry.ready === 'object' ? entry.ready : {}) };
    };
    const ready = readyOf(spec.user === false ? null : spec.user);
    let currentUser = spec.user === false ? null : spec.user;
    const configAllowed = (user, st) => { const list = readyOf(user).allowStatus; return Array.isArray(list) && list.includes(st); };
    const pathOfURL = (u) => { try { const x = new URL(u); const { route } = routeOf(x.href); return `${x.pathname}${x.search}${route && `#${route}`}`; } catch { return String(u); } };
    // smoke's test for the config's loading text being gone.
    const gone = (t) => document.readyState !== 'loading' && !!document.body && !document.body.innerText.includes(t);
    // Every page of the context (the first, a popup, one the script opened): its last main-frame document
    // answer (the page, a goto, a link, a redirect, a page that moved on by itself, loginAs()'s page), or the
    // navigation that failed, which leaves the browser's own error page. A page with no HTTP answer (the
    // demo's file:// page) has no status to read.
    // A popup's first answers (each redirect's, the document's, a failure) come before its page: they are kept with
    // their requests (early), and each request names its page once the page is there. Never by address: an address
    // drops the fragment, a page rewrites its own, and two tabs can have the same one.
    const docs = new WeakMap();
    let early = [];
    const mainNav = (req) => {
      try { if (!req.isNavigationRequest()) return null; } catch { return null; }
      try { const f = req.frame(); return f === f.page().mainFrame() ? f.page() : null; } catch { return 'early'; }
    };
    // When each page last opened or navigated (a counter), for a check on a plain value when the runner cannot
    // watch what the script reads (watchReads): it is judged on the pages opened or navigated since the runner call
    // before it too.
    let navCount = 0;
    const navAt = new WeakMap();
    // The pages the check that runs now opened or navigated.
    let opened = null;
    const keep = (req, d) => {
      const p = mainNav(req);
      navCount += 1;
      if (p === 'early') early.push({ req, d });
      else if (p) { docs.set(p, d); navAt.set(p, navCount); opened?.add(p); }
    };
    context.on('page', (p) => {
      navCount += 1;
      navAt.set(p, navCount);
      opened?.add(p);
      early = early.filter(({ req, d }) => { if (mainNav(req) !== p) return true; docs.set(p, d); return false; });
    });
    // The page leaves the app for an empty one, served here, on a host of its own. Not about:blank: there, an init script
    // that uses the storage throws, and a script that listens for page errors would count it. Dark, so a recording of a dark
    // app does not flash white.
    const blank = 'http://flawless-empty-page.localhost/';
    const empty = (route) => route.fulfill({ contentType: 'text/html', body: '<html style="background:#202020"></html>' });
    const onEmpty = (u) => u === blank || u.endsWith(`/${EMPTY}`);
    // Why loginAs() did not get its start page, when it did not.
    let noStart = '';
    const leave = async (go) => { await page.route(blank, empty); try { await go(blank); } finally { await page.unroute(blank, empty); } };
    // The origins on this machine whose documents a tab or a frame loaded: loginAs() empties each.
    const origins = new Set();
    context.on('response', (r) => {
      if (r.request().isNavigationRequest() && isLocalHttp(r.url()) && r.url() !== blank) origins.add(new URL(r.url()).origin);
      keep(r.request(), { status: r.status(), url: r.url() });
    });
    // A frame's own document, when it answered an error or did not load: a page's status says nothing of what its frames show.
    const frameDocs = new WeakMap();
    // Its host when it is not the app's own, its path, and no query, which may hold a token.
    const frameAt = (u) => { const x = new URL(u); return `${x.origin === new URL(baseURL).origin ? '' : x.host}${x.pathname}`; };
    context.on('response', (r) => {
      try {
        const f = r.request().isNavigationRequest() && r.frame();
        if (!f || !f.parentFrame()) return;
        if (r.status() >= 400 && !configAllowed(currentUser, r.status()) && !(spec.allowStatus || []).includes(r.status())) frameDocs.set(f, `${frameAt(r.url())} answered ${r.status()}`); else frameDocs.delete(f);
      } catch { /* a frame that is gone */ }
    });
    context.on('requestfailed', (req) => {
      const why = (() => { try { return req.failure()?.errorText || 'failed'; } catch { return 'failed'; } })();
      if (/ERR_ABORTED/.test(why)) return;
      keep(req, { failed: why.replace(/^net::/, ''), url: req.url() });
      try { if (req.isNavigationRequest() && req.frame().parentFrame()) frameDocs.set(req.frame(), `${frameAt(req.url())} did not load (${why.replace(/^net::/, '')})`); } catch { /* a frame that is gone */ }
    });
    const whyOf = (st) => (st === 401 || st === 403 ? 'the sign-in did not hold, or this user may not open it'
      : st === 404 || st === 410 ? 'no page there' : st >= 500 ? 'the app failed' : 'the app refused the request');
    // The document a page shows: its address without query and hash, since an answer's address has no hash. All routes of a
    // hash router (/#/home, /#/settings) are one document, and an error it answers is every route's.
    const placeOf = (u) => { try { const x = new URL(u); return `${x.origin}${x.pathname.replace(/\/+$/, '') || '/'}`; } catch { return String(u); } };
    const readyPlace = (user) => { const r = readyOf(user); return typeof r.path === 'string' ? placeOf(joinURL(baseURL, r.path)) : null; };
    // What is wrong with a page now, or null: the browser's own error page, or an error status. A status the
    // config's ready.allowStatus lists (a 404 fallback that serves the app) is the working app's own; one the
    // script's allowStatus lists is the claim: neither is a problem, and neither excuses another page's.
    const problemOf = (p) => {
      // A tab loginAs() closed left for the empty page first: it is judged as closed, never by that page.
      if (closedTabs.has(p)) return null;
      const d = docs.get(p) || {};
      // The start page of a loginAs() never opened (a download, no answer), and the script went on.
      if (onEmpty(p.url())) return { kind: 'browser', empty: true };
      if (d.failed || p.url().startsWith('chrome-error:')) return { kind: 'browser', path: pathOfURL(d.url || p.url()), why: d.failed || 'no answer' };
      if (!(d.status >= 400) || configAllowed(currentUser, d.status) || (spec.allowStatus || []).includes(d.status)) return null;
      return { kind: d.status >= 500 ? '5xx' : '4xx', status: d.status, path: pathOfURL(d.url), place: placeOf(d.url), signIn: d.status === 401 && project.hasLogin && currentUser !== null };
    };
    // The worst of some pages' problems, or null: the browser's own error page, then a page that asks a
    // signed-in clip to sign in, then a 5xx, then a 4xx.
    const worst = (problems) => {
      const rank = (x) => (x.kind === 'browser' ? 4 : x.signIn ? 3 : x.kind === '5xx' ? 2 : 1);
      return problems.filter(Boolean).reduce((w, x) => (!w || rank(x) > rank(w) ? x : w), null);
    };
    // Whether a page asks a signed-in clip to sign in, by its address or by a password field that shows: the session may
    // be lost, or the page may send a signed-in user there (a sign-out clip, the defect itself). The field is looked for
    // beside the script, which never waits for it.
    const looking = new WeakMap();
    const asksNow = (p) => {
      if (!project.hasLogin || currentUser === null) return false;
      if (signInAddress(p.url(), baseURL)) return true;
      if (!looking.has(p)) looking.set(p, withTimeout(p.locator(PASSWORD_FIELD).count(), 2000, 'the look').then((n) => n > 0, () => false).finally(() => looking.delete(p)));
      return looking.get(p);
    };
    // What the script reads, as it is at that moment: the page, its address, the user, what is wrong with it, whether it
    // asks for a sign-in, and, for a locator that looks inside a frame, the error a frame of that page answered. loose:
    // the plain reads outside a check (in setup, in a step, between the calls) on a page that was in error or asked for
    // a sign-in, whose values a later check may compare.
    const inFrame = (l) => /\b(frameLocator|contentFrame)\(/.test(String(l));
    // The tabs loginAs() closed. An expect() on one compares nothing, and fails like a real mismatch.
    const closedTabs = new Set();
    const tabClosed = 'loginAs() closes every tab opened before it: open the tab again after the switch';
    const see = (p, l) => ({ page: p, gone: closedTabs.has(p), url: p.url(), user: currentUser === null ? null : keyOf(currentUser), x: problemOf(p), asks: asksNow(p), frame: l && inFrame(l) ? p.frames().map((f) => frameDocs.get(f)).find(Boolean) : undefined });
    const loose = readList(see, (r) => r.raw && (r.x || r.asks) && watched);
    // The users the clip was signed in as, and of those the ones it met a sign-in page as, with where. Whether their
    // sign-in holds is asked once the script has ended (signInHolds), so an app that allows one session per user never
    // loses the clip's.
    const signedInAs = new Set(project.hasLogin && currentUser !== null ? [keyOf(currentUser)] : []);
    const doubted = new Map();
    const doubt = async (...reads) => { for (const r of reads) if ((await r.asks) && !doubted.has(r.user)) doubted.set(r.user, pathOfURL(r.url)); };
    const told = (x) => (x.empty ? `loginAs() never got its start page${noStart && ` (${noStart})`}` : x.kind === 'browser' ? `the app stopped answering at ${x.path} (${x.why}: the browser showed its own error page)` : `${x.path} answered ${x.status} (${whyOf(x.status)})`);
    // Whether the app is up, asked at most once per kind in a run:
    // - on a page that is not the ready page: the user's ready page, in a browser context of its own loaded
    //   with the same sign-in (the clip's pages see none of its writes), checked as smoke checks it: it stays
    //   on the ready path (no move to a sign-in page, when the project signs in), its answer, then the ready
    //   signal within the config's timeoutMs;
    // - signed out by the clip (user: false, loginAs(false)), with no account to open the ready page, or on
    //   the ready page itself (whose own error the ready page cannot tell from the app being down): the
    //   config's health checks, as the loader's health runs them.
    // null when it is up, else what failed.
    const probed = new Map();
    const probeReady = async () => {
      const r = readyOf(currentUser);
      const target = joinURL(baseURL, typeof r.path === 'string' ? r.path : '/');
      const where = `the ready page ${pathOfURL(target)}`;
      const timeout = Number(r.timeoutMs) > 0 ? Number(r.timeoutMs) : 20000;
      log(`opening ${where} in a browser of its own to see whether the app is up`);
      let ctx = null;
      try {
        ctx = await browser.newContext({ ...project.contextOptions, viewport: size, ...(demo ? {} : { baseURL }), storageState: await context.storageState(project.saveIndexedDB ? { indexedDB: true } : {}) });
        await keepLocal(ctx, baseURL);
        if (spec.helpers !== false) for (const h of project.helpers) if (existsSync(h)) await ctx.addInitScript({ path: h });
        const p = await ctx.newPage();
        let last = null;
        let failed = null;
        p.on('response', (x) => { try { if (x.request().isNavigationRequest() && x.frame() === p.mainFrame()) last = x; } catch { /* a frame that is gone */ } });
        // The page itself, as above: a frame in it that fails (a widget's service that is not started) says nothing of the app.
        p.on('requestfailed', (x) => { try { if (mainNav(x) === p && !/ERR_ABORTED/.test(x.failure()?.errorText || '')) failed = x.failure()?.errorText; } catch { /* a frame that is gone */ } });
        const t0 = Date.now();
        const left = () => Math.max(1000, timeout - (Date.now() - t0));
        try { await p.goto(target, { waitUntil: 'domcontentloaded', timeout }); } catch (e) { return `${where} did not open (${firstLine(e.message)})`; }
        const place = () => (demo || !project.hasLogin ? 'on' : landedOn(p.url(), target, baseURL));
        // An address that only reads like a sign-in page (a home route named session) is one when a signed-out visitor
        // gets the same page, as smoke asks it; else it is judged as any other route. A look that fails leaves it one.
        const signInSeen = new Map();
        const placed = async () => {
          const there = place();
          if (there !== 'signin') return there;
          const u = p.url();
          if (!signInSeen.has(u)) {
            const look = besideVisitor(browser, async () => p, { baseURL, ready: { ...r, path: typeof r.path === 'string' ? r.path : '/', timeoutMs: timeout }, contextOptions: project.contextOptions, helpers: spec.helpers === false ? [] : project.helpers.filter((h) => existsSync(h)) });
            signInSeen.set(u, await withTimeout(look, 45000, 'the look at the ready page').then((said) => said === 'lost', () => true));
          }
          return signInSeen.get(u) ? 'signin' : landedOn(u, target, baseURL, false);
        };
        const quiet = (ms = 1500) => p.waitForLoadState('networkidle', { timeout: Math.min(left(), ms) }).catch(() => {});
        const bad = async () => {
          // An app may show its sign-in page, or a loading one, while it restores the session: where it is counts once the
          // network is quiet. A cold dev server may take seconds; a lost session's page is quiet after half of one.
          if (!failed && place() !== 'on') await quiet(10000);
          if (failed) return `${where} did not answer (${String(failed).replace(/^net::/, '')})`;
          const st = last ? last.status() : null;
          if (st >= 400 && !configAllowed(currentUser, st)) return `${where} answered ${st} too`;
          const there = await placed();
          if (there === 'signin') return `${where} sent this user to the sign-in page ${pathOfURL(p.url())} (the sign-in did not hold)`;
          return there === 'away' && !settled ? `${where} sent this user to ${pathOfURL(p.url())} (set ready.path to the signed-in page)` : null;
        };
        // A page the app moves on a moment after it got ready: only a sign-in page or an error counts then.
        let settled = false;
        let why = await bad();
        if (why) return why;
        if (r.waitFor && !(await p.locator(r.waitFor).first().waitFor({ state: 'attached', timeout: left() }).then(() => true, () => false))) return `${where} never showed "${r.waitFor}"`;
        if (r.goneText && !(await p.waitForFunction(gone, r.goneText, { timeout: left() }).then(() => true, () => false))) return `${where} still showed "${r.goneText}"`;
        why = await bad();
        if (why) return why;
        settled = true;
        await quiet();
        return await bad();
      } catch (e) {
        return `${where} could not be opened (${firstLine(e.message)})`;
      } finally {
        if (ctx) await ctx.close().catch(() => {});
      }
    };
    // What a failed probe means: the app or the account is down, or (a ready page that sends a signed-in user
    // elsewhere) the runner could not tell.
    const downWhy = (down) => (/set ready\.path/.test(down) ? 'so the runner could not tell whether the app is up' : 'the app or this account is down');
    // Any HTTP answer from the server (a connection that did not fail): the app is up, whatever the page says.
    const serverAnswers = (u) => new Promise((resolve) => {
      let url;
      try { url = new URL(u); } catch { resolve(false); return; }
      const lib = url.protocol === 'https:' ? https : http;
      const req = lib.request(url, { method: 'GET', timeout: 10000, rejectUnauthorized: false }, (res) => { res.resume(); resolve(true); });
      req.on('timeout', () => { req.destroy(); resolve(false); });
      req.on('error', () => resolve(false));
      req.end();
    });
    const probeHealth = async () => {
      if (demo) return null;
      log('a page answered an error: running the config\'s health checks to see whether the app is up');
      const r = await loaderAsync(['health'], 120000);
      if (r.code === 0) return null;
      const fails = `${r.out}\n${r.err}`.split('\n').filter((l) => /^FAIL /.test(l)).map((l) => l.slice(5)).join('; ');
      return `the app's health check failed (${fails || tail(r.err || r.out) || `exit ${r.code}`})`;
    };
    // An answer is reused: "down" for the run (it ends the run anyway), "up" for --probe-ttl ms (30 s), so an
    // app that dies later in a long clip is asked again.
    const upTtl = Number(flagValue('probe-ttl', 30000));
    const probe = async (x) => {
      const signedOut = currentUser === null;
      const onReady = x.place && x.place === readyPlace(currentUser);
      const kind = signedOut || onReady ? `health${onReady ? ' ready' : ''}` : `ready ${currentUser || ''}`;
      const hit = probed.get(kind);
      if (!hit || (hit.down === null && Date.now() - hit.at > upTtl)) {
        const ask = async () => {
          if (!kind.startsWith('health')) return probeReady();
          const down = await probeHealth();
          // On the ready page itself the health check may read that same failing page: any HTTP answer from the
          // server says the app is up (only a connection that fails, or the browser's error page, is down).
          if (down && onReady && (await serverAnswers(joinURL(baseURL, typeof readyOf(currentUser).path === 'string' ? readyOf(currentUser).path : '/')))) {
            log(`${down}, but the server answers the ready page, which is the page under test: the app is up`);
            return null;
          }
          return down;
        };
        probed.set(kind, { at: Date.now(), down: await ask() });
      }
      return { down: probed.get(kind).down, onReady, kind };
    };
    // Whether a user's sign-in holds at all: a fresh one through the loader, never the clip's, opened on the user's ready
    // page beside a signed-out visitor. null when it holds (the page the clip met sends a signed-in user to sign in),
    // { lost } when both get the same sign-in page, { why } when it cannot be told (same: the ready page shows nothing).
    const nameOf = (key) => (key === '(default)' ? 'the default user' : key);
    const signInHolds = async (key) => {
      const id = key === '(default)' ? null : key;
      const r = readyOf(id);
      const timeoutMs = Number(r.timeoutMs) > 0 ? Number(r.timeoutMs) : 20000;
      const helpers = project.helpers.filter((h) => existsSync(h));
      let ctx = null;
      let p;
      let res;
      let ready;
      const open = async () => {
        const file = path.join(stateDir, `again-${randomUUID()}.json`);
        // A sign-in that ends after the run (the visitor's page failed first) leaves no session behind.
        const got = await loaderAsync(['login', ...(id ? [id] : []), '--state', file], 45000).finally(() => { if (!browser) rmSync(stateDir, { recursive: true, force: true }); });
        if (got.code !== 0 || !existsSync(file)) throw new Error(`a second sign-in failed: ${tail(got.err || got.out)}`);
        ctx = await browser.newContext({ ...project.contextOptions, baseURL, storageState: file });
        await keepLocal(ctx, baseURL);
        for (const h of helpers) await ctx.addInitScript({ path: h });
        p = await ctx.newPage();
        res = await p.goto(joinURL(baseURL, r.path), { waitUntil: 'domcontentloaded', timeout: Math.min(timeoutMs, 20000) });
        ready = !r.waitFor || await p.locator(r.waitFor).first().waitFor({ state: 'attached', timeout: Math.min(timeoutMs, 5000) }).then(() => true, () => false);
        return p;
      };
      const ask = async () => {
        if (typeof r.path !== 'string') throw new Error('the config names no ready path');
        const said = await besideVisitor(browser, open, { baseURL, ready: { ...r, timeoutMs }, contextOptions: project.contextOptions, helpers });
        if (said === 'lost') return { lost: `a fresh sign-in gets, at ${r.path}, the same sign-in page as a signed-out visitor (${pathOfURL(p.url())})` };
        if (res && res.status() >= 400 && !configAllowed(id, res.status())) throw new Error(`the ready page ${r.path} answered ${res.status()}`);
        if (said === 'same') return { same: true, why: `the ready page ${r.path} is the same for a signed-out visitor` };
        if (!ready) throw new Error(`the ready page ${r.path} never showed "${r.waitFor}"`);
        return null;
      };
      try { return await withTimeout(ask(), 60000, 'the look at the ready page'); } catch (e) { return { why: firstLine(e.message) }; } finally { if (ctx) await ctx.close().catch(() => {}); }
    };
    // What the pages a check read mean for its outcome: 'passed', 'failed' (a real comparison failed) or
    // 'broken' (no verdict). An error the script's allowStatus lists is the claim: judged as any page.
    // - The browser's own error page: nothing answered it, NOT RUN whatever the outcome.
    // - A 401 in a signed-in clip: the sign-in did not hold, NOT RUN.
    // - Any other error: when the app is down (probe), NOT RUN. When it is up, the page answered the error on
    //   its own: a failed check keeps its verdict, with the status in DETAIL (a page's own 500 can be the
    //   defect); a check that passed on a 4xx keeps its verdict with a NOTE (a refused or missing page is an
    //   answer the app chose); one that passed on a 5xx is NOT RUN, since a failed page proves nothing a
    //   check could pass on; a broken one on a 5xx is NOT RUN, on a 4xx the script's.
    // Returns DETAIL's addition.
    const pageRule = async (label, outcome, problems) => {
      const x = worst(problems);
      if (!x) return '';
      if (x.kind === 'browser') throw new NotRun(`check "${label}": ${told(x)}, so nothing was judged. ${x.empty ? 'Give loginAs() a page that opens' : 'Start the app again if it stopped, and replay'}`);
      if (x.signIn) throw new NotRun(`check "${label}": ${told(x)}, so nothing was judged: a signed-in clip never judges a page that asks it to sign in. When that answer is the claim, list 401 in the script's allowStatus`);
      const { down, onReady } = await probe(x);
      const readyNote = onReady ? `${x.path} is the config's ready page, so the runner asked the health check whether the app is up` : '';
      if (down) throw new NotRun(`check "${label}": ${told(x)}, and ${down}: ${downWhy(down)}, so nothing was judged. Start the app again, or check it with the loader's smoke, and replay`);
      if (outcome === 'failed') return ` | ${told(x)}`;
      if (x.kind === '4xx' && outcome === 'passed') {
        console.log(`NOTE: check "${label}" passed on a page that ${told(x)}; the app is up, so that answer is the app's own: the verdict stands, judged on a page that answered ${x.status}`);
        return '';
      }
      if (x.kind === '4xx') return '';
      throw new NotRun(`check "${label}": ${told(x)}, so nothing was judged: a page the app failed on proves nothing${outcome === 'passed' ? ' a check could pass on' : ''}${readyNote ? ` (${readyNote}, and it passed)` : ''}. When that error page is the claim, list ${x.status} in the script's allowStatus`);
    };

    let status = passMode ? 'VERIFIED' : 'REPRODUCED';
    let detail = '';
    // Every check() entered must reach a verdict (passed, failed, reproduced or not): the run is judged on
    // those that did, and one that threw (and that the script caught) did not.
    let judged = 0;
    // Set once spec.run has settled: a check() still running then (one the script did not await) may no
    // longer change the result.
    let ended = false;
    const tally = { scope: { started: 0, done: 0 } };
    const expect = countingExpect(pw.expect, tally);
    const checks = [];
    let checkCount = 0;
    let checksInChapter = 0;
    let stepNo = 0;
    let chapterNo = 0;
    const declaredChapters = spec.chapters && spec.chapters.length ? spec.chapters.length : 0;
    const pause = (ms) => page.waitForTimeout(ms);

    const step = async (label, fn) => {
      lint(label);
      if (!passMode && checkCount > 0) throw new ScriptError('a bug clip ends with its check(): no step() after it');
      stepNo += 1;
      const no = chapterNo ? `${chapterNo}.${stepNo}` : String(stepNo);
      log(`Step ${no}: ${label}`);
      if (noting()) clip.rows.push({ type: 'step', t: at(), no, label });
      if (!replay) await pause(stepPause);
      if (fn) {
        try {
          await during(loose, fn);
        } catch (e) {
          // A step that broke on a page the app failed on (5xx, the browser's own error page), or while the app
          // or the account was down: the app's failure, not the script's. A 4xx the app chose leaves the
          // step's error the script's.
          if (!(e instanceof ScriptError || e instanceof NotRun)) {
            const x = worst(context.pages().map(problemOf));
            if (x && !x.empty) {
              const down = x.kind === 'browser' ? null : (await probe(x)).down;
              if (down || x.signIn || x.kind !== '4xx') throw new NotRun(`step "${label}" stopped: ${told(x)}${down ? `, and ${down}: ${downWhy(down)}` : ''}, so nothing was judged`);
            } else if (/net::ERR_(?!ABORTED)/.test(String(e?.message))) {
              throw new NotRun(`step "${label}" stopped: the app did not answer (${firstLine(e.message)}), so nothing was judged`);
            }
          }
          throw e;
        }
      }
      if (!replay) await pause(settle);
      assertAllowed(page.url());
    };

    // A title card between parts of a longer clip: one per bullet in a pass clip of several bullets.
    // Step numbers restart under it (Step 2.1, 2.2, ...).
    const chapter = async (title) => {
      lint(title);
      if (passMode && chapterNo > 0 && checksInChapter === 0) throw new ScriptError(`chapter ${chapterNo} ended without a check: every chapter of a pass clip needs at least one check()`);
      chapterNo += 1;
      stepNo = 0;
      checksInChapter = 0;
      log(`Chapter ${chapterNo}: ${title}`);
      if (replay) return;
      // The frame shows the part's title card over the page for this long; the page only waits.
      const ms = Math.min(4500, 2400 + 25 * String(title).length);
      if (noting()) {
        clip.rows.push({ type: 'chapter', t: at(), no: chapterNo, total: declaredChapters || null, title });
        clip.overlays.push({ type: 'chapter', t: at(), ms, no: chapterNo, total: declaredChapters || null, title });
      }
      await pause(ms);
    };

    // Where on the page a check looked, for the box the frame draws there: the place the script names
    // (check's `at`), else what the check's last expect() was about, when that is on the page. Nothing
    // when it is not there, off the screen, or as large as the page.
    const boxOf = async (target) => {
      if (!isLocator(target)) return null;
      try {
        const b = await (typeof target.first === 'function' ? target.first() : target).boundingBox({ timeout: 400 });
        if (!b) return null;
        const x = Math.max(0, b.x);
        const y = Math.max(0, b.y);
        const w = Math.min(size.width, b.x + b.width) - x;
        const h = Math.min(size.height, b.y + b.height) - y;
        if (w < 2 || h < 0 || w * h > 0.8 * size.width * size.height) return null;
        return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      } catch {
        return null;
      }
    };

    const check = async (label, fn, { at: place } = {}) => {
      lint(label);
      if (typeof fn !== 'function') throw new ScriptError(`check("${label}") needs a function that asserts the claim`);
      if (place !== undefined && !isLocator(place)) throw new ScriptError(`check("${label}"): at is a locator for the place on the page the check is about, such as page.getByRole('list')`);
      if (!passMode && checkCount >= 1) throw new ScriptError('a bug clip has exactly one check(), at the end');
      checkCount += 1;
      log(`Check: ${label}`);
      const row = { type: 'check', t: at(), done: null, label, ok: null, box: null, hold: tickHold };
      if (noting()) clip.rows.push(row);
      // A replay waits the step's settle once, here, so the check judges the page as long after the last
      // action as the clip's check does. A "should not show" check would otherwise pass before it shows.
      if (replay) await pause(settle);
      // Only an expect() that compared the page and failed is a verdict. Any other error (a typo, a refused
      // URL, an action that timed out, a locator that matched two elements or does not parse) is the
      // script's, never a reproduction or a failed claim. A callback that returns with no expect() finished
      // inside it asserted nothing, and one that caught a failing expect() hid it: both are the script's
      // too, never VERIFIED, never NOT REPRODUCED.
      // A failed toPass is judged by its last finished try (LAST_TRY): only a real mismatch there is a
      // verdict; an action's error, a TypeError, or no try finished before the toPass timed out is not.
      const lastTryOf = (e) => (e && typeof e === 'object' && Object.prototype.hasOwnProperty.call(e, LAST_TRY) ? e[LAST_TRY] : undefined);
      const isVerdict = (e) => {
        const t = lastTryOf(e);
        if (t === null) return false;
        if (t !== undefined) return isVerdict(t.error);
        return !!e && e.matcherResult !== undefined && locatorProblem(e) === null;
      };
      const notVerdict = (e) => {
        const t = lastTryOf(e);
        if (t === null) return new ScriptError(`check "${label}": no try of expect(...).toPass() (or call of expect.poll()) finished before its timeout, so nothing was compared: give what runs inside a shorter timeout`);
        if (t !== undefined) return notVerdict(t.error);
        const why = locatorProblem(e);
        if (!why) return new ScriptError(`check "${label}" broke without an expect() failing: ${firstLine(e?.message ?? e) || 'an error with no message'}`);
        const reason = why.replace(/[\s:.]+$/, '').slice(0, 200);
        return new ScriptError(/strict mode violation|selector|unknown engine/i.test(why)
          ? `check "${label}": the locator did not resolve: ${reason}; this is no verdict: make the locator find the one element the check is about`
          : `check "${label}": the check could not run: ${reason}; this is no verdict: fix the matcher or the element it reads`);
      };
      const own = { started: 0, done: 0, failed: 0, subjects: [] };
      const reads = readList(see, (r) => watched || !r.raw);
      const outer = tally.scope;
      const asserted = async () => {
        tally.scope = own;
        try { await during(reads, fn); } finally { tally.scope = outer; }
        if (own.started > own.done) throw new ScriptError(`check "${label}" returned before an expect() inside it finished: await every expect() in a check`);
        if (own.done === 0) throw new ScriptError(`check "${label}" ran no expect(), so it proves nothing: assert the claim with expect() on a path the check always takes`);
        if (own.failed) throw new ScriptError(`check "${label}" caught ${own.failed} failing expect() and went on: let a failing expect() throw (for a thing that may or may not show, read it with isVisible() or count())`);
        if (own.hollow) throw new ScriptError(`check "${label}": the try that passed expect(...).toPass() finished no expect() (or did not await one, or caught a failing one), so it proves nothing: assert the claim with an awaited expect() on a path every try takes`);
      };
      // A check() the script did not await may not change the result once the run has ended.
      const live = () => { if (ended) throw new ScriptError(`check "${label}" was still running when the script returned: await every check()`); };
      // The outcome, before any page rule: 'passed', 'failed' (a real comparison failed: a verdict) or
      // 'broken' (no verdict), with the error.
      const outcomeOf = async () => {
        let r = { outcome: 'passed' };
        try { await asserted(); } catch (e) { r = { outcome: e instanceof ScriptError || e instanceof NotRun || !isVerdict(e) ? 'broken' : 'failed', e }; }
        if (reads.list.some((x) => x.gone)) return { outcome: 'broken', e: new ScriptError(`check "${label}" read a closed tab: ${tabClosed}`) };
        // A refused form stays refused when the check catches the refusal.
        return own.refused ? { outcome: 'broken', e: new ScriptError(`check "${label}": ${own.refused}`) } : r;
      };
      const counted = () => { judged += 1; verdictsSoFar = judged; };
      // The check is judged: the log gets the result, when it came, and where the check looked.
      const judge = async (ok) => {
        if (replay) return;
        row.done = at();
        row.ok = ok;
        row.box = await boxOf(place) || await boxOf(own.subjects.filter(isLocator).at(-1));
        // The clip stops on the picture a bug clip's check, or a failed check, judged: the page stays as it
        // is for a moment, before the script goes on to put its records back. (A passed check of a pass
        // clip holds for tickHold.)
        if (!passMode || !ok) await pause(500);
      };
      const went = new Set();
      opened = went;
      const { outcome, e } = await outcomeOf();
      opened = null;
      live();
      await Promise.all([...reads.list, ...loose.list].map((r) => r.asks));
      // The check is judged on the pages it read, through an expect() or a plain read, each as it was then, closed or left
      // since or not, and on its `at`. The values it compared say more:
      const compared = own.subjects.filter((v) => !pageOfSubject(v) && typeof v !== 'function');
      const gave = (v, r) => r.value !== undefined && (sameValue(r.value, v) || (Array.isArray(r.value) && r.value.length === v));
      // - a plain read of a page in error does not count when the check read that address again, well, and never compared
      //   what the first read gave: a page it waited for by hand;
      const waitedFor = (r, i) => r.raw && r.x && !compared.some((v) => typeof v !== 'boolean' && gave(v, r)) && reads.list.slice(i + 1).some((o) => o.page === r.page && o.url === r.url && o.user === r.user && !o.x);
      const list = reads.list.filter((r, i) => !waitedFor(r, i));
      if (place && !list.some((r) => r.page === place.page())) list.push(see(place.page(), place));
      const readHere = list.filter((r) => r.raw);
      // - a value none of its reads gave counts for the page a step read that very value on (a true or false only when the
      //   check made no plain read it could come from), and else for the pages the check opened (a goto()'s status).
      const others = compared.filter((v) => !readHere.some((r) => gave(v, r)));
      const traced = (v) => (typeof v === 'boolean' && readHere.length ? [] : loose.list.filter((r) => gave(v, r)));
      const earlier = others.flatMap(traced);
      list.push(...earlier);
      if (others.some((v) => !traced(v).length)) for (const p of went) if (!list.some((r) => r.page === p)) list.push(see(p));
      // Where such a value may come from all the same: the runner cannot tell, and says so.
      const maybe = readHere.length
        ? [...loose.list, ...reads.list.filter(waitedFor)].filter((r) => others.some((v) => typeof v === 'boolean' && gave(v, r)))
        : others.length && !earlier.length ? [...loose.list] : [];
      // One that read nothing is judged on the first page (a broken one on every open page, as a step is).
      if (!list.length) list.push(...(outcome === 'broken' ? context.pages() : watched ? [page] : [...new Set([page, ...context.pages().filter((p) => (navAt.get(p) || 0) > callMarks.previous)])]).map((p) => see(p)));
      await doubt(...list, ...maybe, ...(outcome === 'broken' ? context.pages().map((p) => see(p)) : []));
      const extra = await pageRule(label, outcome, list.map((r) => r.x));
      if (outcome !== 'broken') {
        const unsure = worst(maybe.map((r) => r.x));
        if (unsure) console.log(`NOTE: check "${label}" compares a value the script may have read on a page in error (${told(unsure)}): the runner cannot tell whether it came from there. Read the value under test inside the check, through a locator`);
        for (const f of new Set(list.map((r) => r.frame).filter(Boolean))) console.log(`NOTE: check "${label}" looked inside a frame, and a frame of that page ${f}: the runner judges pages, not their frames, so see that the check proves its claim on a frame that loaded`);
      }
      if (outcome === 'broken') throw e instanceof ScriptError || e instanceof NotRun ? e : notVerdict(e);
      live();
      if (!passMode) {
        counted();
        if (outcome === 'passed') {
          status = 'NOT_REPRODUCED';
          detail = `${label}: passed${extra}`;
        } else {
          status = 'REPRODUCED';
          detail = `${label}: ${firstLine(e.message)}${keyLines(e)}${extra}`;
          if (replay) await leaveEvidence(reproducedTag);
        }
        await judge(status === 'NOT_REPRODUCED');
        return;
      }
      if (outcome === 'failed') {
        counted();
        checks.push({ label, ok: false });
        // The first failed check stays the result's DETAIL, whatever the script goes on to.
        if (status !== 'FAILED') detail = `${label}: ${firstLine(e.message)}${keyLines(e)}${extra}`;
        status = 'FAILED';
        await judge(false);
        throw new CheckFailed(`${label}: ${firstLine(e.message)}`);
      }
      counted();
      checks.push({ label, ok: true });
      checksInChapter += 1;
      // A failed check before this one (caught by the script) keeps the result and its DETAIL.
      if (status !== 'FAILED') { const n = checks.filter((c) => c.ok).length; detail = `${n} check${n > 1 ? 's' : ''} passed`; }
      await judge(true);
      // The frame shows the tick, and a green box where the check looked, for this long.
      if (!replay) await pause(tickHold);
    };

    // What the earlier user's pages send as they go: an autosave from pagehide, visibilitychange or beforeunload, a
    // sendBeacon, a keepalive fetch. Neither Playwright's request events nor the Network domain show those requests; the Fetch
    // domain of a session of the runner's own on the page (and on each frame drawn by a process of its own) does, and
    // Playwright shows what a service worker sends for them. Only requests to this machine count: only they carry the app's
    // cookies. watch() starts on a page before it leaves; settle() waits until every request seen has its answer (its
    // Set-Cookie is in the jar by then) or is gone, and none came for EXIT_QUIET ms, at most EXIT_LIMIT ms in all. A request
    // ends only by its own id: another one at the same address (an autosave, any call of a GraphQL app) says nothing of it. No
    // Network domain on those sessions: with it, a page that shows an unanswered alert never leaves.
    const EXIT_QUIET = 300;
    const EXIT_LIMIT = 10000;
    const watchExits = () => {
      const sessions = new Map();
      const waiting = new Map();
      let last = Date.now();
      let end = 0;
      const done = (id) => { if (waiting.delete(id)) last = Date.now(); };
      const seen = (id, url, s) => { waiting.set(id, { url, s }); last = Date.now(); };
      // What a service worker sends for a page (its fetch handler passes the save on) no session of the page sees: it is kept
      // by its Playwright request, which Playwright sees end.
      const sent = (req) => { if (req.serviceWorker() && isLocalHttp(req.url()) && !onEmpty(req.url())) seen(req, req.url()); };
      const ended = (req) => done(req);
      // A request its page's going cancelled gets no answer and no event, but the browser no longer knows its id. Only the
      // words of that error count: if a Chrome words it otherwise, such a request costs the whole wait and a NOTE, never a
      // request let go before its answer, since a request still under way gets another error.
      const dropCancelled = () => { for (const [id, { s }] of waiting) s?.send('Fetch.getResponseBody', { requestId: id }).catch((e) => { if (/Invalid InterceptionId/.test(e.message)) done(id); }); };
      context.on('request', sent);
      context.on('requestfinished', ended);
      context.on('requestfailed', ended);
      const attach = async (target) => {
        if (sessions.has(target)) return sessions.get(target);
        let s;
        // A frame its page's process draws has no session of its own: its page's covers it.
        try { s = await context.newCDPSession(target); } catch { return null; }
        sessions.set(target, s);
        s.on('Fetch.requestPaused', (x) => {
          if (x.responseStatusCode !== undefined || x.responseErrorReason !== undefined) done(x.requestId);
          // A preflight carries no cookie, and one a page sends as it goes may never be answered.
          else if (x.request.method !== 'OPTIONS' && isLocalHttp(x.request.url) && !onEmpty(x.request.url)) seen(x.requestId, x.request.url, s);
          s.send('Fetch.continueRequest', { requestId: x.requestId }).catch(() => done(x.requestId));
        });
        await s.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }, { urlPattern: '*', requestStage: 'Response' }] }).catch(() => {});
        return s;
      };
      return {
        watch: async (p) => { const s = await attach(p); for (const f of p.frames()) if (f !== p.mainFrame()) await attach(f); return s; },
        settle: async () => {
          last = Date.now();
          end ||= last + EXIT_LIMIT;
          while (Date.now() < end && (waiting.size || Date.now() - last < EXIT_QUIET)) { dropCancelled(); await new Promise((r) => setTimeout(r, 25)); }
          // Its path only: a query may hold a token.
          return [...new Set([...waiting.values()].map((w) => { try { return new URL(w.url).pathname; } catch { return '(an address)'; } }))];
        },
        stop: async () => {
          context.off('request', sent);
          context.off('requestfinished', ended);
          context.off('requestfailed', ended);
          for (const s of sessions.values()) { await s.send('Fetch.disable').catch(() => {}); await s.detach().catch(() => {}); }
        },
      };
    };

    // Switch the signed-in user mid-clip: the next user gets the browser as a clip that starts with them would, in the same
    // `page`. The order matters:
    // - the earlier user's tabs go first, while that user's cookies are still in the jar: each leaves for an empty page, so
    //   what it sends as it goes is sent as that user, as from that user's own browser, never as the next one;
    // - the switch waits for those requests' answers (watchExits), so one that renews the earlier session lands before the
    //   jar is replaced;
    // - the old documents are gone (the other tabs close), since they write their stores back, and one that holds its
    //   IndexedDB open makes the restore wait for ever;
    // - the saved state replaces the rest, once, so a token that keeps coming back never masks a sign-out; it reaches
    //   neither this tab's session storage nor the caches, so an empty page of each origin clears those;
    // - `start` opens (default: the script's). false signs out: nothing is written.
    const loginAs = async (user, start) => {
      if (!project.hasLogin && user !== false) throw new ScriptError('this project has no sign-in, so loginAs() has nothing to switch to');
      const key = user === false ? null : keyOf(user);
      if (key !== null && !states.has(key)) {
        throw new ScriptError(`loginAs(${JSON.stringify(user)}): list every user the clip switches to in users: [...], so the sign-in happens before recording`);
      }
      if (typeof context.setStorageState !== 'function') throw new NotRun(`Playwright ${pw.version} has no context.setStorageState, which loginAs() needs; use 1.63 or newer`);
      const state = key === null ? { cookies: [], origins: [] } : JSON.parse(readFileSync(states.get(key), 'utf8'));
      const cdp = await context.newCDPSession(page);
      const named = `loginAs(${JSON.stringify(user)})`;
      // Through the DevTools protocol: page.goto would hold each empty page on screen for slowMo. A page busy as it goes gets
      // 30 s. One that asks before it is left waits for the script's dialog handler (with none, Playwright accepts): a question
      // still open after 10 s gets "stay", through a handler of the runner's own beside the script's.
      let stayed = false;
      let asking;
      const ask = (d) => { if (d.type() === 'beforeunload') asking = setTimeout(() => { stayed = true; d.dismiss().catch(() => { stayed = false; }); }, 10000); };
      if (page.listenerCount('dialog') || context.listenerCount('dialog')) page.on('dialog', ask);
      const to = async (url) => {
        const { errorText } = await withTimeout(cdp.send('Page.navigate', { url }), 30000, 'leaving the page').catch((e) => ({ errorText: e.message }));
        if (errorText) throw new ScriptError(`${named}: the page could not be left (${stayed ? "it asked before it was left, and the script's dialog handler did not answer in 10 s" : errorText}): when the script handles dialogs, accept the one that asks before the page is left`);
        await page.waitForURL(url);
      };
      const exits = watchExits();
      switching = true;
      try {
        const { targetInfo: own } = await cdp.send('Target.getTargetInfo');
        const others = context.pages().filter((p) => p !== page);
        if (others.length) log(`closing ${others.length} other tab${others.length > 1 ? 's' : ''} of the earlier user`);
        // Each other tab leaves as `page` does, watched. One that will not go (its question unanswered) closes now, as it is.
        const kept = new Set([own.targetId]);
        let unwatched = false;
        await context.route(blank, empty);
        for (const p of others) {
          const s = await exits.watch(p);
          try {
            kept.add((await s.send('Target.getTargetInfo')).targetInfo.targetId);
            const { errorText } = await withTimeout(s.send('Page.navigate', { url: blank }), 5000, 'leaving the tab');
            if (errorText) throw new Error(errorText);
            await p.waitForURL(blank, { timeout: 5000 });
          } catch { unwatched = true; closedTabs.add(p); await p.close(); }
        }
        // A tab that still waits for its first answer is not in pages() yet, and holds no page of the app: it closes now, and so
        // does one opened since.
        const closeRest = async () => {
          const { targetInfos } = await cdp.send('Target.getTargets');
          for (const t of targetInfos) if (t.type === 'page' && t.browserContextId === own.browserContextId && !kept.has(t.targetId)) { unwatched = true; await cdp.send('Target.closeTarget', { targetId: t.targetId }).catch(() => {}); }
        };
        await closeRest();
        // As the page goes blank, since the frame draws the log a moment late.
        if (recordStart) signedIn(user === false ? false : user || project.defaultUser || null);
        await exits.watch(page);
        await leave(to);
        let open = await exits.settle();
        for (const p of context.pages()) if (p !== page) { unwatched ||= !others.includes(p); closedTabs.add(p); await p.close(); }
        await closeRest();
        // A tab closed with a page of the app in it sends its last requests where no session sees them: they get the same
        // quiet moment, still as the earlier user.
        if (unwatched) open = await exits.settle();
        if (open.length) console.log(`NOTE: ${named}: what the earlier user's page sent as it left (${open.join(', ')}) had no answer in ${EXIT_LIMIT / 1000} s; a late answer may still renew that user's session`);
        await cdp.send('Runtime.evaluate', { expression: "window.name = ''" });
        await context.setStorageState(state);
        await page.route('**', empty);
        for (const origin of origins) {
          // At an address no app has: from `/`, a start such as /#/list would load nothing.
          await to(`${origin}/${EMPTY}`);
          await page.evaluate(async () => { sessionStorage.clear(); for (const k of await caches.keys()) await caches.delete(k); });
        }
      } finally {
        switching = false;
        page.off('dialog', ask);
        clearTimeout(asking);
        await exits.stop();
        await context.unroute(blank, empty);
        await page.unroute('**', empty);
      }
      currentUser = user === false ? null : user;
      if (key !== null) signedInAs.add(key);
      try { await page.goto(start || spec.start || '/'); } catch (e) { noStart = firstLine(e.message); throw e; }
      await page.waitForLoadState('domcontentloaded');
      // A new tab has nothing to go back to.
      await cdp.send('Page.resetNavigationHistory').catch(() => { /* a page that moves on at that moment */ });
      await cdp.detach();
      await doubt(see(page));
      log(`now signed in as ${user === false ? 'nobody (signed out)' : user || 'the default user'}`);
    };

    // Shows what the app itself answered, labelled as such, for a claim whose proof is not on the page.
    const readout = async (title, value, { hold = 3500, kicker = "The app's own answer" } = {}) => {
      lint(title);
      const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
      const lines = String(text).split('\n');
      const shown = lines.slice(0, 18).join('\n') + (lines.length > 18 ? '\n...' : '');
      if (replay) { log(`${kicker}: ${title}: ${firstLine(shown)}`); return; }
      if (noting()) clip.overlays.push({ type: 'readout', t: at(), ms: hold, kicker, title, text: shown });
      await pause(hold);
    };

    // Where the page stood when the run stopped: a screenshot and an accessibility snapshot, to fix a
    // script (error) or to judge a failed pass check (failed).
    const leaveEvidence = async (tag) => {
      const [png, aria] = evidence(tag);
      try { await page.screenshot({ path: png }); log(`${tag} screenshot: ${png}`); } catch { /* page gone */ }
      try {
        const snap = await page.locator('body').ariaSnapshot();
        writeFileSync(aria, `URL: ${page.url()}\n\n${snap.slice(0, 20000)}`);
        log(`${tag} aria snapshot: ${aria}`);
      } catch { /* page gone */ }
    };

    context.request = request;
    page.request = request;
    const watched = watch && watchReads(page);
    if (!watched) console.log(`NOTE: the runner cannot watch what a script reads with Playwright ${pw.version}, so a check on a plain value (a count(), an isVisible()) is judged on the first page and the pages opened since the step before it. Read the value under test through a locator in an expect()`);
    const args = { page, context, request, baseURL, expect, step: guarded('step', step), check: guarded('check', check), chapter: guarded('chapter', chapter), loginAs: guarded('loginAs', loginAs), pause, readout, stamp: localStamp() };
    let recording = false;
    let ruleBroken = false;
    try {
      if (spec.setup) { log('setup (not recorded)'); await during(loose, () => spec.setup({ page, context, request, baseURL, expect, stamp: args.stamp })); }
      if (wantTrace) await context.tracing.start({ screenshots: false, snapshots: true });
      try {
        // setup may have left the page on the app: from there, a start such as /#/list would load nothing.
        if (spec.setup && (spec.start || '').includes('#')) await leave((url) => page.goto(url));
        await page.goto(spec.start || '/');
      } catch (e) {
        if (/net::ERR_/.test(e.message)) throw new NotRun(`the app is not answering at ${baseURL} (${firstLine(e.message)}). Ask the user to start it.`);
        throw e;
      }
      await page.waitForLoadState('domcontentloaded');
      // The start page's own answer first: an error page can carry the ready signal. An error the config does
      // not allow makes the runner look at the ready page: when that fails too, the app or the account is
      // down (NOT RUN); else the start page answered it on its own, and the checks are judged by pageRule.
      let startSeen = null;
      // The start page answered an error of its own while the app is up: its ready signal may never show.
      let startOwnError = false;
      const startAnswer = async () => {
        const x = problemOf(page);
        if (!x) return;
        const key = `${x.kind} ${x.status} ${x.path}`;
        if (key === startSeen) return;
        startSeen = key;
        if (x.kind === 'browser') throw new NotRun(`the start page: ${told(x)}, so nothing was judged. Ask the user to start the app`);
        if (x.signIn) throw new NotRun(`the start page: ${told(x)}, so nothing was judged: the sign-in did not hold (check it with the loader's smoke). When that answer is the claim, list 401 in the script's allowStatus`);
        const { down, kind } = await probe(x);
        if (down) throw new NotRun(`the start page: ${told(x)}, and ${down}: ${downWhy(down)}, so nothing was judged. Start the app again, or check it with the loader's smoke, and replay`);
        startOwnError = true;
        log(`the start page ${told(x)}; the app is up (${kind === 'health' ? 'its health check passed' : 'its ready page works'}), so the checks judge it as the app's own answer`);
      };
      await startAnswer();
      // Wait for the app's ready signal from the config (a user's own one when the users list gives it), so
      // the clip does not open on a loading screen. On the config's ready page (asked for or landed on) a miss
      // is NOT RUN after the config's timeoutMs, as smoke waits; on another start page, which may never show
      // the signal or may keep a loading text by design, it is a NOTE after at most 20 s.
      if (spec.user !== false && spec.ready !== false && (ready.waitFor || ready.goneText)) {
        // The same screen: the route of a hash router counts, and so does a query, which may filter the signal away.
        const key = (u) => { const a = routeOf(hrefOf(u)); return [a.origin, a.path, a.route, ...(hrefOf(u).match(/\?[^#]*/g) || [])].join(' '); };
        const readyPage = typeof ready.path === 'string' ? key(joinURL(baseURL, ready.path)) : null;
        const onReadyPage = readyPage !== null && (key(joinURL(baseURL, spec.start || '/')) === readyPage || key(page.url()) === readyPage);
        const configured = Number(ready.timeoutMs) > 0 ? Number(ready.timeoutMs) : 20000;
        const timeout = onReadyPage ? configured : Math.min(configured, 20000);
        const t0 = Date.now();
        const left = () => Math.max(1000, timeout - (Date.now() - t0));
        let missed = null;
        if (ready.waitFor) await page.locator(ready.waitFor).first().waitFor({ state: 'attached', timeout: left() }).catch(() => { missed = `"${ready.waitFor}" never appeared`; });
        if (!missed && ready.goneText) await page.waitForFunction(gone, ready.goneText, { timeout: left() }).catch(() => { missed = `"${ready.goneText}" was still on the page`; });
        // The page may have moved on by itself since: the answer of the page it is on now counts too.
        await startAnswer();
        // Another route of the ready page's own document may never show the signal, and neither does a shell whose API is down:
        // the ready page itself tells the two apart.
        if (missed && !onReadyPage && !startOwnError && placeOf(page.url()) === readyPlace(currentUser)) {
          const { down } = await probe({});
          if (down) throw new NotRun(`the start page ${pathOfURL(page.url())} was not ready (${missed}), and ${down}: ${downWhy(down)}, so nothing was judged. Start the app again, or check it with the loader's smoke, and replay`);
        }
        if (missed && onReadyPage && !startOwnError) {
          throw new NotRun(`the start page ${pathOfURL(page.url())} is the config's ready page and was not ready after ${Math.round(timeout / 1000)} s (${missed}), so nothing was judged: the app did not finish loading (check it with the loader's smoke). When the claim is this page never getting ready, set ready: false in the script`);
        }
        if (missed) console.log(`NOTE: the ready signal did not show on the start page (${missed}); ${replay ? 'replaying' : 'recording'} anyway`);
      }
      await doubt(see(page));

      if (!replay) {
        await page.screencast.start({ path: partial.raw, size, fps: 25 });
        recording = true;
        recordStart = Date.now();
        address(page.url());
        signedIn(spec.user === false ? false : spec.user || project.defaultUser || null);
        // Playwright's pointer, a ring where it clicks and an outline on what it touches, with no text
        // label: the frame says what each step is. A Playwright without those styles (1.63) keeps its
        // plain pointer and label.
        try {
          await page.screencast.showActions({
            cursor: 'pointer',
            duration: 900,
            style: {
              point: 'width: 34px; height: 34px; border-radius: 50%; border: 3px solid #f97316; background: rgba(249,115,22,.25)',
              highlight: 'outline: 2px solid #f97316; outline-offset: 2px; border-radius: 6px; background: rgba(249,115,22,.08)',
              title: 'display: none',
            },
          });
        } catch {
          await page.screencast.showActions({ cursor: 'pointer', position: 'bottom', duration: 1200, fontSize: 17 });
        }
        await pause(600);
      }

      try { await during(loose, () => spec.run(args)); } finally { ended = true; }
      // What the runner raised and the script caught ends the run, not the verdict the script went on to.
      if (fault) throw fault;
      if (inFlight.size) throw new ScriptError(`a ${[...inFlight.values()][0]}() the script did not await was still running when the script returned: ${awaitAll}`);
      assertAllowed(page.url());
      if (judged < checkCount) throw new ScriptError(`${checkCount - judged} check() of ${checkCount} reached no verdict: a check() the script did not await, or one whose error it caught; await every check() and let it throw`);

      if (checkCount === 0) {
        throw new ScriptError(passMode
          ? 'no check() in the script: a pass clip must assert what it shows'
          : 'no check() in the script: a bug clip ends with one check() that asserts the expected behaviour');
      }
      if (passMode && chapterNo > 0 && checksInChapter === 0) throw new ScriptError(`chapter ${chapterNo} ended without a check: every chapter of a pass clip needs at least one check()`);
      if (declaredChapters && chapterNo !== declaredChapters) throw new ScriptError(`chapters lists ${declaredChapters} but the clip showed ${chapterNo}`);
    } catch (caught) {
      // An error the runner raised first, and the script caught, is the run's result, not what came after.
      const e = fault || caught;
      if (e instanceof NotRun) {
        status = 'NOT_RUN';
        detail = e.message;
        log(`not run: ${firstLine(detail)}`);
      } else if (e instanceof CheckFailed) {
        log(`check failed: ${detail}`);
        await leaveEvidence(failedTag);
      } else {
        status = 'SCRIPT_ERROR';
        detail = firstLine(e?.message ?? e) || 'the script threw an error with no message';
        if (closedTabs.size && /page, context or browser has been closed/.test(detail)) detail += ` (${tabClosed})`;
        log(`script error: ${detail}`);
        ruleBroken = e instanceof ScriptError;
        await leaveEvidence(errorTag);
      }
    }

    if (recording) {
      // The page as the run left it stays on screen for a second. The frame holds the picture the last
      // check judged under the verdict (after an error, this last one), so nothing is drawn over the page.
      clip.end = at();
      await pause(1000).catch(() => {});
      await page.screencast.stop().catch(() => {});
      recordMs = Math.max(1, Date.now() - recordStart);
    }
    // The pages still open count too: one that moved on to the sign-in page after it was read, or where a step found no
    // button. A rule the script broke stays its own error.
    if (status !== 'NOT_RUN' && !ruleBroken) await doubt(...context.pages().map((p) => see(p)));
    // A run that never started recording saves no trace. One that did saves it under its hidden name, which
    // becomes the trace's name only with this run's mp4.
    if (wantTrace) await context.tracing.stop(recording ? { path: partial.trace } : {}).catch(() => {});
    await context.close().catch(() => {});
    // Good news (a defect that does not show, a pass) is asked about too when no sign-in page was met: a lost session
    // also leaves the button off a public page, and the row out of an API's answer. What cannot be told is a NOTE only
    // where a sign-in page was met; elsewhere a ready page that is the same for everyone gets a plain line.
    const good = status === 'VERIFIED' || status === 'NOT_REPRODUCED';
    const inDoubt = status === 'NOT_RUN' ? [] : [...new Set([...doubted.keys(), ...(good ? [...signedInAs].filter((u) => !HOLDS.has(u)) : [])])];
    if (inDoubt.length) log(`signing in once more, apart from the clip, to see whether the sign-in holds: ${inDoubt.map(nameOf).join(', ')}`);
    const said = await Promise.all(inDoubt.map(signInHolds));
    inDoubt.forEach((user, i) => {
      const at = doubted.get(user);
      if (said[i]?.lost) {
        if (status === 'NOT_RUN') return;
        status = 'NOT_RUN';
        detail = `the sign-in of ${nameOf(user)} did not hold: ${said[i].lost}, so nothing the clip read as this user was judged. Fix the sign-in (the loader's smoke shows it), then run this again`;
        log(`not run: ${detail}`);
        return;
      }
      if (!said[i]) tellResult(`holds ${user}`);
      if (said[i] && at) console.log(`NOTE: the clip met a sign-in page (${at}) as ${nameOf(user)}, and the runner cannot tell whether the sign-in holds (${said[i].why}): the result stands. See that this user's ready page opens signed in`);
      else if (said[i]?.same) log(`could not tell whether the sign-in of ${nameOf(user)} held: ${said[i].why}. Set ready.path to a page only a signed-in user gets, or ready.waitFor to something only a signed-in user sees`);
    });
    await browser.close().catch(() => {});
    browser = null;
    // An expect() or an action the script did not await, which failed during the run or as the browser
    // closed, makes any verdict unsound: the script's to fix. A moment for such a failure to surface.
    await new Promise((r) => setTimeout(r, 50));
    // Fatal: an expect() left running, a runner call not awaited, or anything before a verdict.
    const fatal = lateErrors.find((l) => l.beforeVerdict || l.e?.[FROM_EXPECT] || l.e?.[RUNNER_CALL]);
    const msgOf = (e) => firstLine(e?.message ?? e) || 'no message';
    if (fatal && status !== 'NOT_RUN' && status !== 'SCRIPT_ERROR') {
      status = 'SCRIPT_ERROR';
      detail = fatal.e?.[FROM_EXPECT]
        ? `an expect() the script did not await failed: ${msgOf(fatal.e)}; await every expect()`
        : fatal.e?.[RUNNER_CALL]
        ? `a runner call the script did not await failed: ${msgOf(fatal.e)}; await every step(), check(), chapter() and loginAs()`
        : `an error the script left running came before any check reached a verdict: ${msgOf(fatal.e)}; await every action and wait`;
      log(`script error: ${detail}`);
    } else if (lateErrors.length && !fatal) {
      console.log(`NOTE: a promise the script left running failed after a check reached its verdict, and is not the result: ${msgOf(lateErrors[0].e)}`);
    }
    if (!detail) detail = `${LABEL[status]} with no detail`;
    if (replay && status !== 'REPRODUCED') for (const f of evidence(reproducedTag)) removeIfExists(f);

    let video = null;
    let newTrace = false;
    // A replay never makes an mp4. Neither does a run that ended NOT RUN after recording started (the app
    // failed mid-run): its clip is never one to deliver, so the earlier clip keeps its name.
    if (!replay && existsSync(partial.raw) && status === 'NOT_RUN') {
      detail = `${detail}. No clip was made; the clean recording is kept: ${partial.raw}. An earlier clip of this script is left as it was`;
      removeIfExists(partial.mp4);
    } else if (!replay && existsSync(partial.raw)) {
      try {
        const data = {
          v: 1, kind: spec.kind, ticket, file: base, title: spec.title,
          expected: spec.expected ?? null, actual: spec.actual ?? null,
          status, detail, ...(demo ? { branch: null, sha: null } : gitInfo(project.where.repoRoot)),
          recordedAt: new Date(startedAt).toISOString(), size, ms: recordMs, layout, ...clip,
        };
        writeFileSync(partial.events, `${JSON.stringify(data, null, 1)}\n`);
        log(`drawing the frame (${layout}): ${clip.rows.length} rows, ${clip.actions.length} actions, ${clip.problems.length} problems over ${(recordMs / 1000).toFixed(1)} s`);
        await renderClip({ pw, raw: partial.raw, data, layout, mp4: partial.mp4 });
        if (has('gif')) toGif(partial.mp4, partial.gif);
        newTrace = replaceEarlierClip();
        video = mp4;
      } catch (e) {
        // The run judged, but the clip could not be made (or could not take its name): keep the verdict in
        // the detail, the clean recording and its trace, and the earlier clip as it was.
        const keptTrace = existsSync(partial.trace) ? `, and its trace: ${partial.trace}` : '';
        detail = `recorded with the result ${LABEL[status]} (${detail}), but the clip could not be made: ${firstLine(e.message)}. The clean recording is kept: ${partial.raw}${keptTrace}. An earlier clip of this script is left as it was`;
        status = 'NOT_RUN';
        removeIfExists(partial.mp4);
        removeIfExists(partial.gif);
      }
    }
    return {
      status, detail, checks, passMode, video, layout, declaredChapters, offMachineWrites: [...offMachineWrites],
      trace: newTrace && existsSync(trace) ? trace : null,
      gif: video && has('gif') && existsSync(gif) ? gif : null,
      replay, elapsed: (Date.now() - startedAt) / 1000,
    };
  } finally {
    if (browser) await browser.close().catch(() => {});
    rmSync(stateDir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------------------------------------
// Output.

const LABEL = { REPRODUCED: 'REPRODUCED', NOT_REPRODUCED: 'NOT REPRODUCED', VERIFIED: 'VERIFIED', FAILED: 'FAILED', SCRIPT_ERROR: 'SCRIPT ERROR', NOT_RUN: 'NOT RUN' };
const EXIT = { REPRODUCED: 0, NOT_REPRODUCED: 0, VERIFIED: 0, FAILED: 1, SCRIPT_ERROR: 2, NOT_RUN: 3 };

function printResult(r) {
  printed = true;
  tellResult(LABEL[r.status]);
  console.log(`RESULT: ${LABEL[r.status]}`);
  console.log(`DETAIL: ${r.detail}`);
  if (r.passMode) for (const c of r.checks || []) console.log(`CHECK: ${c.ok ? 'passed' : 'FAILED'} · ${c.label}`);
  if (r.replay) {
    if (Number.isFinite(r.elapsed)) console.log(`TIME: ${r.elapsed.toFixed(1)} s (a replay, no video)`);
  } else if (r.video) {
    const { seconds, bytes } = probe(r.video);
    const len = Number.isFinite(seconds) ? `${seconds.toFixed(1)} s` : 'length unknown';
    const note = r.status === 'FAILED' ? ', a check failed: not for delivery' : r.status === 'SCRIPT_ERROR' ? ', not for delivery' : '';
    console.log(`VIDEO: ${r.video} (${len}, ${(bytes / 1048576).toFixed(2)} MB${note})`);
    if (r.layout) console.log(`LAYOUT: ${r.layout}`);
    if (r.gif) console.log(`GIF: ${r.gif}`);
    if (!r.passMode && r.status === 'REPRODUCED' && seconds < 20) console.log(`NOTE: ${seconds.toFixed(1)} s is short for a bug clip; show the state before, the consequence held on screen, and a second angle`);
    if (r.passMode && r.declaredChapters > 1 && seconds > 125) console.log(`NOTE: ${seconds.toFixed(0)} s is past about 2 minutes; check that bullets sharing a setup are proven from it, not set up again`);
  } else if (r.status !== 'NOT_RUN') {
    console.log('VIDEO: none (the run stopped before recording started)');
  }
  if (r.offMachineWrites && r.offMachineWrites.length) console.log(`NOTE: the page sent writes to hosts off this machine: ${r.offMachineWrites.join(', ')}`);
  if (r.trace) console.log(`TRACE: ${r.trace}`);
  console.log(`RUNNER: verdict logic ${VERDICT_LOGIC}`);
  return EXIT[r.status];
}

async function runOne(script, opts) {
  try {
    return printResult(await record(script, opts));
  } catch (e) {
    const status = e instanceof NotRun ? 'NOT_RUN' : 'SCRIPT_ERROR';
    return printResult({ status, detail: e instanceof NotRun || e instanceof ScriptError ? e.message : firstLine(e.stack || e.message), replay: opts.replay });
  }
}

// --remake: draws a recorded clip again from the clean recording and the log kept beside it, with no
// script, no app and no sign-in. In the clip's own layout it replaces the clip (after an update of the
// frame, say); in the other layout it writes the clip beside it, as <name>.<layout>.mp4.
async function remake(arg) {
  const given = path.resolve(expandHome(arg));
  const stem = given.replace(/\.(?:(?:side|full)\.)?mp4$|\.raw\.webm$|\.events\.json$/, '');
  if (stem === given) throw new NotRun(`--remake takes a clip's mp4 (or its .raw.webm or .events.json): ${given}`);
  const raw = `${stem}.raw.webm`;
  const events = `${stem}.events.json`;
  if (!existsSync(raw) || !existsSync(events)) {
    throw new NotRun(`no kept recording beside ${path.basename(stem)}.mp4 (${path.basename(raw)} and ${path.basename(events)}): the clip was recorded before recordings were kept, or they were removed. Record the clip again.`);
  }
  let data;
  try { data = JSON.parse(readFileSync(events, 'utf8')); } catch (e) { throw new NotRun(`${events} does not read as a clip log: ${firstLine(e.message)}`); }
  if (!data || data.v !== 1 || !data.size || !Array.isArray(data.rows) || !Number.isFinite(data.ms)) throw new NotRun(`${events} is not a clip log this runner can draw`);
  let where = null;
  try { where = loaderJson(['where']); } catch { where = null; }
  if (where?.repoRoot && isInside(stem, where.repoRoot)) throw new NotRun(`clips never go inside the repo (${where.repoRoot})`);
  const flag = flagValue('layout', null);
  if (flag !== null && !LAYOUTS.includes(flag)) throw new NotRun(`--layout=${flag}: use ${LAYOUTS.join(' or ')}`);
  const own = LAYOUTS.includes(data.layout) ? data.layout : 'side';
  const layout = flag || own;
  const pw = loadPlaywright(candidates(where));
  findFfmpeg();
  const mp4 = layout === own ? `${stem}.mp4` : `${stem}.${layout}.mp4`;
  const partial = path.join(path.dirname(mp4), `.${path.basename(mp4, '.mp4')}.partial.mp4`);
  const gif = mp4.replace(/\.mp4$/, '.gif');
  log(`${data.ticket} · ${data.title}`);
  log(`drawing the frame (${layout}) from the recording of ${String(data.recordedAt).slice(0, 10)}`);
  try {
    await renderClip({ pw, raw, data, layout, mp4: partial });
    if (has('gif')) toGif(partial, gif);
    renameSync(partial, mp4);
  } finally {
    removeIfExists(partial);
  }
  return { status: data.status, detail: data.detail, video: mp4, layout, gif: has('gif') && existsSync(gif) ? gif : null };
}

async function remakeOne(arg) {
  printed = true;
  try {
    const r = await remake(arg);
    const { seconds, bytes } = probe(r.video);
    console.log(`REMADE: the ${LABEL[r.status] || r.status} clip, in the ${r.layout} layout`);
    console.log(`VIDEO: ${r.video} (${Number.isFinite(seconds) ? `${seconds.toFixed(1)} s` : 'length unknown'}, ${(bytes / 1048576).toFixed(2)} MB)`);
    console.log(`LAYOUT: ${r.layout}`);
    if (r.gif) console.log(`GIF: ${r.gif}`);
    return 0;
  } catch (e) {
    console.log('RESULT: NOT RUN');
    console.log(`DETAIL: ${e instanceof NotRun ? e.message : `the clip could not be re-made: ${firstLine(e.message)}`}`);
    return 3;
  }
}

async function preflight() {
  let bad = false;
  const ok = (m) => console.log(`ok ${m}`);
  const fail = (m) => { bad = true; console.log(`FAIL ${m}`); };
  let where = null;
  try {
    const project = readProject();
    where = project.where;
    ok(`config: project ${where.project} (${where.config})`);
    ok(`app: ${project.baseURL} is on this machine`);
    ok(`sign-in: ${project.hasLogin ? 'the config signs in test users' : 'none (login: null)'}`);
    ok(`clips go to: ${where.home}/tickets/<TICKET>/repros/`);
  } catch (e) {
    fail(`config: ${e.message}`);
  }
  let pw = null;
  try {
    pw = loadPlaywright(candidates(where));
    ok(`playwright: ${pw.version} (${pw.from}: ${pw.dir})`);
  } catch (e) {
    fail(`playwright: ${e.message}`);
  }
  if (pw) {
    try { const b = await pw.chromium.launch(SANDBOX); await b.close(); ok('browser: Chromium starts'); } catch (e) { fail(`browser: ${browserHint(e, pw)}`); }
  }
  // A replay makes no video, so it needs no ffmpeg and no frame page.
  if (!has('replay')) {
    try { ok(`ffmpeg: ${findFfmpeg()} (libx264)`); } catch (e) { fail(`ffmpeg: ${e.message}`); }
    if (existsSync(FRAME)) ok('frame: clip-frame.html is beside the runner');
    else fail("frame: this copy of the runner ships no clip-frame.html; record from bug-video's or pass-video's copy");
  }
  return bad ? 3 : 0;
}

// sync: leave out from here
// The runner's own guards, on throwaway scripts against the demo page: a check that asserts nothing, a
// locator that does not resolve, and a failing expect() a check caught are never a verdict, a run that stops before its mp4 is made never costs the earlier clip, and a finished
// clip keeps its recording, from which --remake draws it in the other layout. Replays only, unless
// recording is asked for (the clip cases, which need ffmpeg).
async function selftestGuards({ replay }) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qa-clip-guards-'));
  let good = true;
  const say = (ok, name, why = '') => { if (!ok) good = false; console.log(`${ok ? 'ok  ' : 'FAIL'} guard: ${name}${ok ? '' : `: ${why}`}`); };
  const script = (name, kind, body, extra = '') => {
    const file = path.join(dir, `${name}.mjs`);
    writeFileSync(file, `export default { kind: '${kind}', title: 'Guard ${name}', expected: 'The page shows its heading', actual: 'It does not', start: '/app.html', slowMo: 0, stepPause: 0, settle: 0, tickHold: 0, ${extra} async run({ page, step, check, chapter, expect }) { ${body} } };\n`);
    return file;
  };
  const run = async (file, opts) => {
    try { return await record(file, { demo: true, ...opts }); } catch (e) { return { status: e instanceof NotRun ? 'NOT_RUN' : 'SCRIPT_ERROR', detail: e.message }; }
  };
  const heading = "page.getByRole('heading').first()";
  // A port on this machine that nothing answers on, as an app that stopped mid-run.
  const net = await import('node:net');
  const closedPort = await new Promise((resolve) => { const srv = net.createServer().listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); }); });
  try {
    const cases = [
      ['empty-pass', 'pass', "await check('Nothing asserted', async () => {});", 'SCRIPT_ERROR', 'an empty pass check is a script error'],
      ['empty-bug', 'bug', "await check('Nothing asserted', async () => {});", 'SCRIPT_ERROR', 'an empty bug check is a script error, never NOT REPRODUCED'],
      ['branch', 'pass', `await check('Branch not taken', async () => { if (page.url() === 'never') await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'a check whose expect sits in a branch not taken is a script error'],
      ['unawaited', 'bug', `await check('Not awaited', async () => { expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'a check that does not await its expect is a script error'],
      ['real-pass', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); await expect(${heading}).not.toHaveText('nothing like this'); await expect.poll(async () => 1).toBe(1); });`, 'VERIFIED', 'a check with awaited assertions (not, poll) is verified'],
      ['real-bug', 'bug', `await check('Heading hidden', async () => { await expect(${heading}).toBeHidden({ timeout: 500 }); });`, 'REPRODUCED', 'a failing expect is still a reproduction'],
      ['broken', 'pass', "await check('Broken', async () => { throw new Error('not an assertion'); });", 'SCRIPT_ERROR', 'any other error in a check is still a script error'],
      // A locator that does not resolve compares nothing (the demo page has two headings, h2 and h3).
      ['malformed-bug', 'bug', "await check('Bad selector', async () => { await expect(page.locator('h2[')).toHaveText('New task', { timeout: 500 }); });", 'SCRIPT_ERROR', 'a selector that does not parse is a script error, never REPRODUCED', 'the locator did not resolve: Unexpected token'],
      ['malformed-pass', 'pass', "await check('Bad selector', async () => { await expect(page.locator('h2[')).toBeVisible({ timeout: 500 }); });", 'SCRIPT_ERROR', 'a selector that does not parse is a script error, never FAILED', 'the locator did not resolve'],
      ['malformed-not', 'bug', "await check('Bad selector', async () => { await expect(page.locator('h2[')).not.toBeVisible({ timeout: 500 }); });", 'SCRIPT_ERROR', 'a selector that does not parse under .not is a script error', 'the locator did not resolve'],
      ['engine-bug', 'bug', "await check('Unknown engine', async () => { await expect(page.locator('foo=bar')).toBeVisible({ timeout: 500 }); });", 'SCRIPT_ERROR', 'an unknown selector engine is a script error', 'Unknown engine'],
      ['ambiguous-bug', 'bug', "await check('Two headings', async () => { await expect(page.getByRole('heading')).toBeVisible({ timeout: 500 }); });", 'SCRIPT_ERROR', 'a one-element matcher on two elements is a script error, never REPRODUCED', 'strict mode violation'],
      ['ambiguous-text', 'bug', "await check('Two headings', async () => { await expect(page.getByRole('heading')).toHaveText('New task', { timeout: 500 }); });", 'SCRIPT_ERROR', 'a strict mode violation is a script error even when the first match has the text', 'strict mode violation'],
      ['ambiguous-not', 'pass', "await check('Two headings', async () => { await expect(page.getByRole('heading')).not.toBeVisible({ timeout: 500 }); });", 'SCRIPT_ERROR', 'a strict mode violation under .not is a script error, never FAILED', 'strict mode violation'],
      // A real comparison stays a verdict, and its DETAIL says what the page had.
      ['absent', 'bug', "await check('Banner shows', async () => { await expect(page.locator('#never')).toBeVisible({ timeout: 500 }); });", 'REPRODUCED', 'an element that is not there is still a reproduction', 'Error: element(s) not found'],
      ['mismatch', 'bug', "await check('Heading reads', async () => { await expect(page.getByRole('heading', { level: 2 })).toHaveText('Nothing like this', { timeout: 500 }); });", 'REPRODUCED', 'a mismatch is still a reproduction, and DETAIL keeps the Received line', 'Received: "New task"'],
      ['error-text', 'bug', "await check('Text reads', async () => { await expect('Saving\\nError: could not save').toContain('Saved'); });", 'REPRODUCED', 'a plain matcher on a text with an Error line is still a reproduction'],
      ['plain-detail', 'bug', "await check('Count reads', async () => { await expect(1).toBe(2); });", 'REPRODUCED', 'a plain matcher\'s DETAIL names its Received line once', (d) => d.split('Received').length === 2],
      // Playwright's own Error line is the last one: an expected text or a custom message may hold another.
      ['absent-error-expected', 'bug', "await check('Banner reads', async () => { await expect(page.locator('#never')).toHaveText('Saving\\nError: could not save', { timeout: 500 }); });", 'REPRODUCED', 'an absent element is a reproduction even when the expected text has an Error line', 'Error: element(s) not found'],
      ['absent-custom-message', 'bug', "await check('Banner shows', async () => { await expect(page.locator('#never'), 'Error: banner missing').toBeVisible({ timeout: 500 }); });", 'REPRODUCED', 'an absent element is a reproduction even when the custom message starts with Error:', 'element(s) not found'],
      ['absent-custom-pass', 'pass', "await check('Banner shows', async () => { await expect(page.locator('#never'), 'Error: banner missing').toBeVisible({ timeout: 500 }); });", 'FAILED', 'an absent element in a pass check with such a message is FAILED', 'element(s) not found'],
      // A matcher that cannot read the element it found compared nothing either, and says so in its own words.
      ['not-a-checkbox', 'bug', "await check('Heading checked', async () => { await expect(page.getByRole('heading', { level: 2 })).toBeChecked({ timeout: 500 }); });", 'SCRIPT_ERROR', 'a matcher that cannot read its element is a script error', 'the check could not run'],
      ['mismatch-pass', 'pass', "await check('Heading reads', async () => { await expect(page.getByRole('heading', { level: 2 })).toHaveText('Nothing like this', { timeout: 500 }); });", 'FAILED', 'a mismatch in a pass check is FAILED, and DETAIL keeps the Received line', 'Received: "New task"'],
      // A failing expect() the check caught is hidden, so it is the script's.
      ['caught-bug', 'bug', `await check('Caught', async () => { try { await expect(${heading}).toHaveText('Nothing like this', { timeout: 300 }); } catch {} });`, 'SCRIPT_ERROR', 'a bug check that caught its failing expect is a script error, never NOT REPRODUCED', 'caught 1 failing expect()'],
      ['caught-pass', 'pass', `await check('Caught', async () => { try { await expect(${heading}).toHaveText('Nothing like this', { timeout: 300 }); } catch {} await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'a pass check that caught a failing expect is a script error, never VERIFIED', 'caught 1 failing expect()'],
      // toPass retries its callback: its failed tries are not the check's.
      ['topass-ok', 'pass', `await check('Recovers', async () => { let n = 0; await expect(async () => { n += 1; await expect(${heading}).toHaveText(n < 2 ? 'Nothing like this' : 'New task', { timeout: 300 }); }).toPass({ timeout: 4000 }); });`, 'VERIFIED', 'a toPass whose first try fails and a later one passes is verified'],
      ['topass-fail', 'pass', `await check('Never', async () => { await expect(async () => { await expect(${heading}).toHaveText('Nothing like this', { timeout: 200 }); }).toPass({ timeout: 1200 }); });`, 'FAILED', 'a toPass that never passes is FAILED'],
      // A toPass counts only as what its last finished try proved.
      ['topass-empty', 'pass', "await check('Nothing', async () => { await expect(async () => {}).toPass({ timeout: 1000 }); });", 'SCRIPT_ERROR', 'a toPass whose passing try asserted nothing is a script error, never VERIFIED', 'proves nothing'],
      ['topass-empty-bug', 'bug', "await check('Nothing', async () => { await expect(async () => {}).toPass({ timeout: 1000 }); });", 'SCRIPT_ERROR', 'a toPass whose passing try asserted nothing is a script error, never NOT REPRODUCED', 'proves nothing'],
      ['topass-branch', 'bug', `await check('Branch', async () => { await expect(async () => { if (await page.locator('#never').isVisible()) await expect(${heading}).toBeVisible(); }).toPass({ timeout: 1000 }); });`, 'SCRIPT_ERROR', 'a toPass whose expect sits in a branch not taken is a script error', 'proves nothing'],
      ['topass-unawaited', 'bug', `await check('Not awaited', async () => { await expect(async () => { expect(${heading}).toBeVisible(); }).toPass({ timeout: 1000 }); });`, 'SCRIPT_ERROR', 'a toPass whose try does not await its expect is a script error', 'proves nothing'],
      ['topass-caught', 'pass', `await check('Caught', async () => { await expect(async () => { try { await expect(${heading}).toHaveText('Nothing like this', { timeout: 200 }); } catch {} }).toPass({ timeout: 1000 }); });`, 'SCRIPT_ERROR', 'a toPass whose try caught its failing expect is a script error, never VERIFIED', 'proves nothing'],
      ['topass-strict-action', 'bug', "await check('Two headings', async () => { await expect(async () => { expect(await page.getByRole('heading').textContent({ timeout: 200 })).toBe('New task'); }).toPass({ timeout: 1000 }); });", 'SCRIPT_ERROR', 'a strict mode violation from an action inside toPass is a script error, never REPRODUCED', 'strict mode violation'],
      ['topass-strict-action-pass', 'pass', "await check('Two headings', async () => { await expect(async () => { expect(await page.getByRole('heading').textContent({ timeout: 200 })).toBe('New task'); }).toPass({ timeout: 1000 }); });", 'SCRIPT_ERROR', 'a strict mode violation from an action inside toPass is a script error, never FAILED', 'strict mode violation'],
      ['topass-typo', 'bug', "await check('Typo', async () => { await expect(async () => { await page.getByRole('heading').first().textContnt(); }).toPass({ timeout: 1000 }); });", 'SCRIPT_ERROR', 'a TypeError inside toPass is a script error, never REPRODUCED', 'is not a function'],
      ['topass-click', 'bug', `await check('After a click', async () => { await expect(async () => { await page.getByRole('button', { name: 'No such button' }).click({ timeout: 200 }); await expect(${heading}).toBeVisible(); }).toPass({ timeout: 1000 }); });`, 'SCRIPT_ERROR', 'a click that times out inside toPass is a script error, never REPRODUCED', 'locator.click'],
      ['topass-slow', 'bug', "await check('Slow', async () => { await expect(async () => { await expect(page.locator('#never')).toBeVisible({ timeout: 3000 }); }).toPass({ timeout: 500 }); });", 'SCRIPT_ERROR', 'a toPass no try of which finished is a script error', 'no try of expect'],
      ['topass-mismatch-bug', 'bug', "await check('Heading reads', async () => { await expect(async () => { await expect(page.getByRole('heading', { level: 2 })).toHaveText('Nothing like this', { timeout: 200 }); }).toPass({ timeout: 1000 }); });", 'REPRODUCED', 'a real mismatch in a toPass\'s last try is still a reproduction', 'Received: "New task"'],
      ['topass-ok-bug', 'bug', `await check('Heading shows', async () => { await expect(async () => { await expect(${heading}).toBeVisible({ timeout: 200 }); }).toPass({ timeout: 1000 }); });`, 'NOT_REPRODUCED', 'a toPass whose try asserted and passed is NOT REPRODUCED'],
      // Every retry form is judged by its last finished try; .not.toPass(), which any throw makes hold, is refused.
      ['soft-topass-empty', 'pass', "await check('Nothing', async () => { await expect.soft(async () => {}).toPass({ timeout: 500 }); });", 'SCRIPT_ERROR', 'a soft toPass whose passing try asserted nothing is a script error', 'proves nothing'],
      ['soft-topass-strict', 'bug', "await check('Two headings', async () => { await expect.soft(async () => { expect(await page.getByRole('heading').textContent({ timeout: 200 })).toBe('New task'); }).toPass({ timeout: 800 }); });", 'SCRIPT_ERROR', 'a strict mode violation inside a soft toPass is a script error, never REPRODUCED', 'locator.textContent'],
      ['soft-topass-ok', 'pass', `await check('Heading shows', async () => { await expect.soft(async () => { await expect(${heading}).toBeVisible({ timeout: 200 }); }).toPass({ timeout: 1000 }); });`, 'VERIFIED', 'a soft toPass whose try asserted and passed is VERIFIED'],
      ['not-topass', 'pass', "await check('Never', async () => { await expect(async () => { throw new TypeError('fixture'); }).not.toPass({ timeout: 300 }); });", 'SCRIPT_ERROR', '.not.toPass() is refused, never VERIFIED on a callback that threw', '.not.toPass()'],
      ['not-topass-caught', 'pass', `await check('Never', async () => { try { await expect(async () => {}).not.toPass({ timeout: 300 }); } catch {} await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'a refused .not.toPass() stays refused when the check catches it', '.not.toPass()'],
      ['poll-no-value', 'bug', "await check('Two', async () => { await expect.poll(async () => { await page.waitForTimeout(1500); return 2; }, { timeout: 300 }).toBe(2); });", 'SCRIPT_ERROR', 'an expect.poll no call of which returned in time is a script error, never REPRODUCED', 'nothing was compared'],
      ['not-topass-nested', 'pass', "await check('Never', async () => { await expect(async () => { try { await expect(async () => {}).not.toPass({ timeout: 100 }); } catch {} expect(1).toBe(1); }).toPass({ timeout: 800 }); });", 'SCRIPT_ERROR', 'a refused .not.toPass() inside a toPass stays refused', '.not.toPass()'],
      ['not-topass-then-failing', 'bug', `await check('Never', async () => { try { await expect(async () => {}).not.toPass({ timeout: 100 }); } catch {} await expect(${heading}).toBeHidden({ timeout: 200 }); });`, 'SCRIPT_ERROR', 'a refused .not.toPass() is no reproduction when a later expect() fails', '.not.toPass()'],
      ['poll-inner-expect', 'bug', `await check('Two', async () => { await expect.poll(async () => { await expect(${heading}).toBeHidden({ timeout: 200 }); return 2; }, { timeout: 600 }).toBe(2); });`, 'REPRODUCED', 'an expect() that failed inside an expect.poll is still a reproduction'],
      ['poll-throws', 'bug', "await check('Two', async () => { await expect.poll(async () => { throw new TypeError('fixture'); }, { timeout: 300 }).toBe(2); });", 'SCRIPT_ERROR', 'an expect.poll whose callback throws is a script error', 'fixture'],
      ['poll-mismatch', 'bug', "await check('Two', async () => { await expect.poll(() => page.getByRole('heading').count(), { timeout: 400 }).toBe(99); });", 'REPRODUCED', 'an expect.poll that compared a value is still a reproduction', 'Received'],
      ['resolves-rejected', 'bug', "await check('Two headings', async () => { await expect(page.getByRole('heading').textContent({ timeout: 200 })).resolves.toBe('New task'); });", 'SCRIPT_ERROR', 'a resolves on a call that failed is a script error, never REPRODUCED', 'strict mode violation'],
      ['resolves-not-rejected', 'pass', "await check('Not it', async () => { await expect(page.getByRole('heading').textContent({ timeout: 200 })).resolves.not.toBe('Nothing like this'); });", 'SCRIPT_ERROR', 'a .resolves.not on a call that failed is a script error, never VERIFIED', 'strict mode violation'],
      // What the runner raised stays raised when the script catches it.
      ['caught-check-pass', 'pass', "try { await check('Nothing asserted', async () => {}); } catch {}", 'SCRIPT_ERROR', 'a check error the script caught is still a script error, never VERIFIED', 'ran no expect()'],
      ['caught-check-bug', 'bug', "try { await check('Two headings', async () => { await expect(page.getByRole('heading')).toHaveText('New task', { timeout: 500 }); }); } catch {}", 'SCRIPT_ERROR', 'a check error the script caught is still a script error, never REPRODUCED', 'strict mode violation'],
      ['caught-check-then-real', 'pass', `try { await check('Broken', async () => { throw new Error('not an assertion'); }); } catch {} await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'a later passing check does not cover a check error the script caught', 'not an assertion'],
      ['caught-failed-pass', 'pass', `try { await check('Heading reads', async () => { await expect(page.getByRole('heading', { level: 2 })).toHaveText('Nothing like this', { timeout: 300 }); }); } catch {} await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'FAILED', 'a failed pass check the script caught stays FAILED, with its own DETAIL', (d) => d.startsWith('Heading reads:') && d.includes('Received: "New task"')],
      ['caught-step-after-check', 'bug', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); }); try { await step('Too late'); } catch {}`, 'SCRIPT_ERROR', 'a step after a bug check is a script error even when the script catches it', 'no step() after it'],
      ['caught-second-check', 'bug', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); }); try { await check('Again', async () => { await expect(${heading}).toBeVisible(); }); } catch {}`, 'SCRIPT_ERROR', 'a second bug check is a script error even when the script catches it', 'exactly one check()'],
      ['caught-chapter', 'pass', `await chapter('One'); try { await chapter('Two'); } catch {} await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'a chapter with no check is a script error even when the script catches it', 'ended without a check'],
      ['caught-goto', 'pass', `try { await page.goto('https://example.com/'); } catch {} await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'a refused address is a script error even when the script catches it', 'refusing to leave this machine'],
      // An expect() left running outside a check, that fails: the run is no verdict, and it still prints one result.
      ['unawaited-outside', 'pass', `expect(page.locator('#never')).toBeVisible({ timeout: 200 }); await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); }); await page.waitForTimeout(600);`, 'SCRIPT_ERROR', 'an expect() the script did not await, failing during the run, is a script error, never VERIFIED', 'did not await'],
      ['allow-status-word', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'allowStatus takes status numbers', 'allowStatus lists', null, "allowStatus: ['500'],"],
      // The config's ready signal: on its ready page a miss is NOT RUN, elsewhere a NOTE; its loading text left on
      // any start page is NOT RUN; ready: false skips the wait.
      ['ready-miss', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'NOT_RUN', 'the ready page that never shows the ready signal is NOT RUN', 'was not ready', { path: '/app.html', waitFor: '#never', goneText: null, timeoutMs: 500 }],
      ['ready-miss-elsewhere', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'VERIFIED', 'a start page other than the ready page that never shows the ready signal is still judged', null, { path: '/home.html', waitFor: '#never', goneText: null, timeoutMs: 500 }],
      ['ready-loading', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'NOT_RUN', 'the ready page that still shows the loading text is NOT RUN', 'was still on the page', { path: '/app.html', waitFor: null, goneText: 'Saved tasks', timeoutMs: 500 }],
      ['ready-loading-elsewhere', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'VERIFIED', 'another start page that keeps a loading text is still judged', null, { path: '/home.html', waitFor: null, goneText: 'Saved tasks', timeoutMs: 500 }],
      // Round 2: a nested toPass, a check() not awaited, the script's own promise after a verdict, an error before one.
      ['nested-hollow-topass', 'pass', "await check('Nested', async () => { await expect(async () => { await expect(async () => {}).toPass({ timeout: 500 }); }).toPass({ timeout: 1000 }); });", 'SCRIPT_ERROR', 'a toPass around a toPass that asserted nothing is a script error', 'proves nothing'],
      ['unawaited-check-bug', 'bug', `check('Heading hidden', async () => { await expect(${heading}).toBeHidden({ timeout: 1500 }); }); await page.waitForTimeout(0);`, 'SCRIPT_ERROR', 'a bug check() the script did not await is a script error, never a verdict it reaches later', 'did not await'],
      ['unawaited-check-pass', 'pass', `check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'a pass check() the script did not await is a script error', (d) => d.includes('did not await') && !d.includes('passed')],
      ['failed-then-own-promise', 'pass', "const popup = page.waitForEvent('popup', { timeout: 30000 }); await check('Heading reads', async () => { await expect(page.getByRole('heading', { level: 2 })).toHaveText('Nothing like this', { timeout: 300 }); }); await popup;", 'FAILED', 'a failed check stays FAILED when a wait of the script it skipped fails as the browser closes', 'Received: "New task"'],
      ['timer-before-verdict', 'pass', `setTimeout(() => { throw new Error('timer boom'); }, 50); await page.waitForTimeout(300); await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'an error of the script that comes before any verdict is a script error', 'timer boom'],
      // The app stops answering mid-run (a refused connection): the browser's own error page is never judged.
      // Round 3: every runner call awaited (one inside another is fine); the browser's own error page is never judged.
      ['unawaited-step', 'bug', `step('Look at the list'); await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'SCRIPT_ERROR', 'a check() that starts while a step() the script did not await runs is a script error', 'started while a step()'],
      ['check-inside-step', 'pass', `await step('Look at the form', async () => { await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); }); });`, 'VERIFIED', 'a check() inside a step() is not left running'],
      ['failed-on-browser-error', 'bug', `await step('Open the report', async () => { try { await page.goto('http://127.0.0.1:${closedPort}/report'); } catch {} }); await check('Heading shows', async () => { await expect(${heading}).toBeVisible({ timeout: 500 }); });`, 'NOT_RUN', 'a check that fails on the browser\'s error page is NOT RUN, never REPRODUCED', 'the browser showed its own error page'],
      ['refused-midrun', 'bug', `await step('Open the report', async () => { await page.goto('http://127.0.0.1:${closedPort}/report'); }); await check('Heading hidden', async () => { await expect(${heading}).toBeHidden({ timeout: 500 }); });`, 'NOT_RUN', 'a step that lands on the browser\'s error page is NOT RUN, never a verdict', 'stopped'],
      ['ready-off', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'VERIFIED', 'ready: false skips the ready signal', null, { path: '/app.html', waitFor: '#never', goneText: null, timeoutMs: 500 }, 'ready: false,'],
      ['ready-shows', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`, 'VERIFIED', 'a start page that shows the ready signal is judged', null, { path: '/app.html', waitFor: 'h2', goneText: 'Nothing like this', timeoutMs: 2000 }],
    ];
    for (const [name, kind, body, want, label, inDetail, demoReady = null, extra = ''] of cases) {
      const r = await run(script(name, kind, body, extra), { outDir: path.join(dir, 'out'), replay: true, demoReady });
      const detailOk = !inDetail || (typeof inDetail === 'function' ? inDetail(String(r.detail)) : String(r.detail).includes(inDetail));
      say(r.status === want && detailOk, label, `${LABEL[r.status]}: ${r.detail}`);
    }
    // A Playwright whose classes the runner cannot wrap: a plain value is judged on the pages opened since the last
    // step, and the runner says so; nothing of a class built another way is touched.
    const broken = (await import('node:http')).createServer((_, res) => { res.writeHead(500, { 'content-type': 'text/html' }); res.end('<h1>Failed</h1>'); });
    await new Promise((resolve) => broken.listen(0, '127.0.0.1', resolve));
    const beside = script('reads-unwatched', 'pass', `await step('Open the report', async () => { const other = await page.context().newPage(); await other.goto('http://127.0.0.1:${broken.address().port}/'); }); await check('One form', async () => { expect(await page.getByRole('heading', { level: 2 }).count()).toBe(1); });`);
    const on = await run(beside, { outDir: path.join(dir, 'out'), replay: true });
    const off = await run(beside, { outDir: path.join(dir, 'out'), replay: true, watch: false });
    broken.close();
    say(on.status === 'VERIFIED' && off.status === 'NOT_RUN' && /answered 500/.test(off.detail), 'a check on a plain value falls back to the pages opened since the last step when reads cannot be watched', `${LABEL[on.status]}: ${on.detail}; unwatched ${LABEL[off.status]}: ${off.detail}`);
    class Odd { locator() { return new Odd(); } }
    say(!watchReads(new Odd()) && !watchReads({ locator: () => ({}) }) && !watchReads({}) && !('count' in {}), 'a Playwright built another way is left as it is', 'it was wrapped');
    if (replay) return good;
    // Clip cases: the earlier clip, trace and gif stay until this run's mp4 is made.
    const out = path.join(dir, 'clips');
    mkdirSync(out, { recursive: true });
    const earlier = (base) => ['mp4', 'trace.zip', 'gif', 'raw.webm', 'events.json'].map((ext) => path.join(out, `${base}.${ext}`));
    const plant = (base) => earlier(base).forEach((f) => writeFileSync(f, 'earlier clip'));
    const intact = (base) => earlier(base).every((f) => existsSync(f) && readFileSync(f, 'utf8') === 'earlier clip');
    const noPartials = () => !readdirSync(out).some((f) => f.includes('.partial.'));
    const startFails = script('start-fails', 'bug', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`,
      "async setup({ page }) { page.screencast.start = async () => { throw new Error('the recorder did not start (planted)'); }; },");
    plant('start-fails');
    let r = await run(startFails, { outDir: out });
    say(r.status === 'SCRIPT_ERROR' && intact('start-fails'), 'a recorder that does not start leaves the earlier clip and everything beside it', `${LABEL[r.status]}; intact ${intact('start-fails')}`);
    const good1 = script('replaced', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`);
    plant('replaced');
    r = await run(good1, { outDir: out });
    const replaced = existsSync(path.join(out, 'replaced.mp4')) && readFileSync(path.join(out, 'replaced.mp4')).length > 1000;
    say(r.status === 'VERIFIED' && replaced && r.trace && !existsSync(path.join(out, 'replaced.gif')) && noPartials(), 'a finished clip replaces the earlier clip, trace and gif', `${LABEL[r.status]}; replaced ${replaced}; trace ${r.trace}; partials left ${!noPartials()}`);
    // The clip is drawn in the layout asked for, and its recording and log stay beside it.
    const page = { width: 1280, height: 720 };
    const own = pickLayout(null);
    const other = LAYOUTS.find((l) => l !== own);
    const sized = (file, layout) => { const got = probe(file); const want = frameSize(layout, page); return got.width === want.width && got.height === want.height; };
    const rawKept = existsSync(path.join(out, 'replaced.raw.webm')) && readFileSync(path.join(out, 'replaced.raw.webm')).length > 1000;
    let logKept = false;
    try { const d = JSON.parse(readFileSync(path.join(out, 'replaced.events.json'), 'utf8')); logKept = d.v === 1 && d.layout === own && d.status === 'VERIFIED' && d.rows.some((x) => x.type === 'check' && x.ok === true); } catch { logKept = false; }
    say(replaced && sized(path.join(out, 'replaced.mp4'), own) && rawKept && logKept, `a finished clip is drawn in the ${own} layout and keeps its recording and log`, `sized ${replaced && sized(path.join(out, 'replaced.mp4'), own)}; recording ${rawKept}; log ${logKept}`);
    // --remake draws the same take in the other layout, beside the clip, and leaves the clip alone.
    const before = replaced ? readFileSync(path.join(out, 'replaced.mp4')) : Buffer.alloc(0);
    const variant = path.join(out, `replaced.${other}.mp4`);
    let remade = null;
    flags.push(`--layout=${other}`);
    try { remade = await remake(path.join(out, 'replaced.mp4')); } catch (e) { remade = { status: 'NOT_RUN', detail: e.message }; } finally { flags.splice(flags.indexOf(`--layout=${other}`), 1); }
    const untouched = replaced && before.equals(readFileSync(path.join(out, 'replaced.mp4')));
    say(remade.video === variant && existsSync(variant) && sized(variant, other) && untouched && noPartials(), `--remake draws the kept recording in the ${other} layout, beside the clip`, `${remade.video || remade.detail}; sized ${existsSync(variant) && sized(variant, other)}; clip untouched ${untouched}`);
    let refused = null;
    try { await remake(path.join(out, 'start-fails.mp4')); } catch (e) { refused = e; }
    say(refused instanceof NotRun && intact('start-fails'), '--remake refuses a clip that is not a recording of this runner, and leaves it', refused ? firstLine(refused.message) : 'it was re-made');
    const kept = script('kept', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); });`);
    plant('kept');
    flags.push('--keep-previous');
    try { r = await run(kept, { outDir: out }); } finally { flags.splice(flags.indexOf('--keep-previous'), 1); }
    const keptFiles = readdirSync(out).filter((f) => /^kept\.\d{8}-\d{6}\.(mp4|trace\.zip|raw\.webm|events\.json)$/.test(f));
    const keptOk = keptFiles.length === 4 && keptFiles.every((f) => readFileSync(path.join(out, f), 'utf8') === 'earlier clip');
    say(r.status === 'VERIFIED' && keptOk && readFileSync(path.join(out, 'kept.mp4')).length > 1000, 'with --keep-previous the earlier clip, trace, recording and log are kept under their time', `${LABEL[r.status]}; kept ${keptFiles.join(', ')}`);
    // A run that ends NOT RUN after recording started makes no clip, and the earlier clip keeps its name.
    const midrun = script('midrun-notrun', 'pass', `await check('Heading shows', async () => { await expect(${heading}).toBeVisible(); }); await step('Open the report', async () => { await page.goto('http://127.0.0.1:${closedPort}/report'); });`);
    plant('midrun-notrun');
    r = await run(midrun, { outDir: out });
    say(r.status === 'NOT_RUN' && !r.video && intact('midrun-notrun') && /No clip was made/.test(r.detail), 'a run that ends NOT RUN mid-recording makes no clip and leaves the earlier one', `${LABEL[r.status]}; video ${r.video}; intact ${intact('midrun-notrun')}; ${r.detail}`);
    return good;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
// sync: leave out to here

async function selftest(which) {
  const replay = has('replay');
  const kinds = which ? [which] : ['bug', 'pass'];
  // sync: leave out from here
  if (!which) kinds.push('guards');
  // sync: leave out to here
  const want = { bug: 'REPRODUCED', pass: 'VERIFIED' };
  const outDir = expandHome(flagValue('out')) || path.join(os.tmpdir(), 'qa-clip-selftest');
  if (!existsSync(DEMO_DIR)) {
    printResult({ status: 'NOT_RUN', detail: "this copy of the runner ships no clip-demo/ folder; run the self-test from bug-video's or pass-video's copy", replay });
    return 3;
  }
  let good = true;
  for (const kind of kinds) {
    // sync: leave out from here
    if (kind === 'guards') {
      console.log(`--- selftest guards${replay ? ' replay' : ''}`);
      if (!(await selftestGuards({ replay }))) good = false;
      continue;
    }
    // sync: leave out to here
    if (!want[kind]) { console.log(`unknown selftest "${kind}": use bug or pass`); return 2; }
    console.log(`--- selftest ${kind}${replay ? ' replay' : ''} (expected RESULT: ${LABEL[want[kind]]})`);
    let r;
    try {
      r = await record(path.join(DEMO_DIR, `${kind}-demo.mjs`), { demo: true, outDir, replay });
    } catch (e) {
      r = { status: e instanceof NotRun ? 'NOT_RUN' : 'SCRIPT_ERROR', detail: e.message, replay };
    }
    printResult(r);
    if (r.status !== want[kind]) good = false;
  }
  console.log(`SELFTEST: ${good ? 'ok' : 'FAILED'}`);
  return good ? 0 : 1;
}

const HELP = `usage:
  node clip-runner.mjs <script.mjs> [--layout=side|full] [--headed] [--no-trace] [--gif] [--keep-previous]
                                    [--slow=<ms>] [--size=WxH] [--out=<dir>] [--playwright=<dir>]
  node clip-runner.mjs <script.mjs> --replay [--headed] [--slow=<ms>] [--size=WxH] [--out=<dir>] [--playwright=<dir>]
  node clip-runner.mjs --remake <clip.mp4> [--layout=side|full] [--gif] [--playwright=<dir>]
  node clip-runner.mjs --check [--replay]
  node clip-runner.mjs --version
  node clip-runner.mjs --selftest [bug|pass] [--replay] [--layout=side|full] [--out=<dir>]
Run it from inside the checkout under test: the config loader finds the project from the current folder.
--layout: side puts the steps in a list beside the page (the default, or the project's options.clipLayout);
full gives the page the whole width. --remake draws a recorded clip again from the recording kept beside it.`;

let code;
if (has('help')) { console.log(HELP); code = 0; }
else if (has('version')) { console.log(`RUNNER: verdict logic ${VERDICT_LOGIC}`); code = 0; }
else if (flagValue('layout', null) !== null && !LAYOUTS.includes(flagValue('layout'))) { console.log(`--layout takes ${LAYOUTS.join(' or ')}\n${HELP}`); code = 64; }
else if (has('check')) code = await preflight();
else if (has('selftest')) code = await selftest(positional[0]);
else if (has('remake')) { if (positional.length === 1) code = await remakeOne(positional[0]); else { console.log(HELP); code = 64; } }
else if (positional.length === 1) code = await runOne(positional[0], { outDir: expandHome(flagValue('out')) || null, replay: has('replay') });
else { console.log(HELP); code = 64; }
process.exitCode = code;
