// Generated from shared/scripts/browser.mjs by tools/sync.mjs. Edit the source, not this copy.
// A signed-in headless browser for the heavy-test skill's scripts that drive Playwright
// directly (the reviewer's cold run, the premise check and the question
// gate in browser mode; the cases
// themselves run through the Playwright CLI and the run folder's `pw`).
// Localhost only: it refuses a base URL on any other host, and it keeps the
// browser on this machine the way the loader's own sign-in does: a page
// that heads to another host, directly or through a redirect, is stopped
// before its request is sent, and a context.request or page.request call
// to another host is refused. offMachine() returns the first host it stopped, or null; check
// it before trusting what a page showed.
//
// From a script in a scratch folder, with the current directory inside the
// checkout under test:
//
//   const { launch } = await import('<skill dir>/scripts/browser.mjs');
//   const { browser, context, page, baseURL, user, offMachine } = await launch({ user: 'owner@example.test' });
//   try { await page.goto('/'); /* checks */ } finally { await browser.close(); }
//
// It reads the project config through the loader next to this file
// (`qa-config.mjs where`, `get`, `login`): the Playwright package to load,
// `app.baseURL`, `users.default`, `browser.contextOptions`, and
// `browser.helpers`, the optional scripts added to every page. The sign-in is the loader's: it signs in as
// the seeded test user through the app's own local sign-in and saves the
// browser storage state to a file, which the new context loads. A second
// user is a second launch().
//
// Options: user (default: the config's users.default), headless (true),
// slowMo (0), stateDir (where the storage-state file goes; default a fresh
// temporary folder, deleted when the browser closes), cwd (the checkout to
// read the config for; default the current directory).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { keepLocal, guardPage, isLocalHost, SANDBOX } from './qa-config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const LOADER = path.join(here, 'qa-config.mjs');

function loader(args, cwd) {
  return execFileSync(process.execPath, [LOADER, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 1 << 24,
  });
}

// The loader's own error line. Its stderr can open with a warning about another project's home
// config that does not load, which says nothing about this failure.
function loaderError(e) {
  const lines = String(e.stderr || '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('skipped a home config'));
  return lines[0] || String(e.message).trim().split('\n')[0];
}

function json(args, cwd) {
  let out;
  try {
    out = loader(args, cwd).trim();
  } catch (e) {
    const msg = loaderError(e);
    const why = { 3: 'no QA config for this checkout (run /flawless:setup)', 4: 'more than one config matches this checkout', 5: 'no usable config' }[e.status];
    throw new Error(`the loader failed on "${args.join(' ')}" (exit ${e.status}): ${why || msg}`);
  }
  return out ? JSON.parse(out) : null;
}

export function assertLocal(url) {
  const { hostname } = new URL(url);
  if (!isLocalHost(hostname)) throw new Error(`the heavy-test skill drives localhost only, never ${hostname}`);
}

async function loadPlaywright(dir) {
  if (!dir) throw new Error('the loader names no Playwright package (run /flawless:setup)');
  const require = createRequire(path.join(dir, 'package.json'));
  const main = require.resolve(dir);
  const mod = await import(pathToFileURL(main).href);
  const pw = mod.chromium ? mod : mod.default;
  if (!pw?.chromium) throw new Error(`no chromium export in the Playwright package at ${dir}`);
  return pw;
}

export async function launch({ user, headless = true, slowMo = 0, stateDir, cwd = process.cwd() } = {}) {
  // Two loader calls: each one imports every home config under ~/qa and asks git, so the whole
  // resolved config comes in one get.
  const where = json(['where'], cwd);
  const cfg = json(['get'], cwd) || {};
  const baseURL = cfg.app && cfg.app.baseURL;
  if (typeof baseURL !== 'string' || !baseURL) throw new Error('the config has no app.baseURL (run /flawless:setup)');
  assertLocal(baseURL);
  const who = user || (cfg.users && cfg.users.default) || null;
  const helpers = (cfg.browser && cfg.browser.helpers) || [];
  const contextOptions = (cfg.browser && cfg.browser.contextOptions) || {};
  const configDir = path.dirname(where.config);

  // A temporary folder of our own holds a live session: it goes when the browser does.
  const dir = stateDir || mkdtempSync(path.join(os.tmpdir(), 'flawless-heavy-test-state-'));
  const dropState = () => { if (!stateDir) rmSync(dir, { recursive: true, force: true }); };
  const slug = String(who || 'default').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const stateFile = path.join(dir, `${slug || 'default'}.json`);
  try {
    loader(['login', ...(who ? [who] : []), '--state', stateFile], cwd);
  } catch (e) {
    dropState();
    throw new Error(`sign-in as ${who || 'the default user'} failed (loader exit ${e.status}): ${loaderError(e)}`);
  }

  let browser;
  try {
    const { chromium } = await loadPlaywright(where.playwright);
    browser = await chromium.launch({ ...SANDBOX, headless, slowMo });
  } catch (e) {
    dropState();
    throw e;
  }
  browser.on('disconnected', dropState);
  try {
    const raw = await browser.newContext({ ...contextOptions, baseURL, storageState: stateFile });
    for (const h of helpers) {
      await raw.addInitScript({ path: path.resolve(configDir, h) });
    }
    const { ctx: context, state } = await keepLocal(raw, baseURL);
    const page = guardPage(await raw.newPage(), context, baseURL, state);
    return { browser, context, page, baseURL, user: who, stateFile, offMachine: () => state.violation };
  } catch (e) {
    await browser.close().catch(() => {});
    throw e;
  }
}
