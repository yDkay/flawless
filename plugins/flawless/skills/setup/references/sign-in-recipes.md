# Writing `login`, `ready`, `probe` and the health checks

Read when you write the config in step 4. Every recipe calls only the app at `baseURL` (the contact swap below also writes to the app's database), signs in as a seeded test user, and keeps any password a seed value from the repo. The loader stops a page that heads off this machine and refuses a `request` call to another host, so a recipe that needs another host cannot work here.

Ask the user which shape their app has, and read the repo's own end-to-end sign-in helper first (the survey lists them under `seeds.e2eSignInHelpers`): the best `login` does exactly what that helper does.

## `login`

Signature: `async login({ context, page, user, baseURL, repoRoot })`. `context` is a Playwright BrowserContext, `page` a Page on it. Return a short description of who is signed in (`'shop as owner@example.test'`), or throw an `Error` whose message says what failed. The browser's cookies and local storage after `login` are what `login --state` saves, so whatever proves the session must be in one of them. A sign-in that keeps its session in IndexedDB (Firebase Auth's default) needs `browser.saveIndexedDB: true` in the config, so the state carries IndexedDB too; leave it off otherwise, since Playwright saves a value that is not plain data (a CryptoKey) as an empty object.

### 1. A sign-in form with a seeded password

The seed files or an example env file of the repo give each test user a password. Read it from that file when the user signs in, so the config holds no password at all:

```js
async login({ page, user, baseURL, repoRoot }) {
  // The test users' passwords live in the repo's own fixture file; read at sign-in time, never copied here.
  const users = JSON.parse(readFileSync(path.join(repoRoot, 'e2e/fixtures/users.json'), 'utf8'));
  const u = users.find((x) => x.email === user);
  if (!u) throw new Error(`${user} is not in e2e/fixtures/users.json`);
  await page.goto(`${baseURL}/login`);
  await page.getByLabel('Email').fill(u.email);
  await page.getByLabel('Password').fill(u.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30000 });
  return `shop as ${user}`;
},
```

Add `import { readFileSync } from 'node:fs'; import path from 'node:path';` at the top of the config. When every test user shares one documented seed password (for example a `SEED_PASSWORD` default in the seed script), a constant is fine, with a comment naming where it comes from.

### 2. A sign-in API that sets a cookie

`context.request` shares its cookie jar with the browser, so a POST is enough:

```js
async login({ context, user, baseURL }) {
  const r = await context.request.post(`${baseURL}/api/session`, { data: { email: user, password: 'seed-password' } });
  if (!r.ok()) throw new Error(`POST /api/session answered ${r.status()}`);
  return `shop as ${user}`;
},
```

`data:` sends JSON. A sign-in that reads an HTML form's fields (URL-encoded, what a plain `<form>` posts) needs `form: { email: user, password: 'seed-password' }` instead; the repo's helper or the server's body parser shows which.

When the app wants a CSRF token first, GET it the way the app's own client does and send it in the header the server reads.

### 3. A sign-in API that returns a token the app keeps in local storage

Post, then write the token on one page of the app's origin. Do it once, not with an init script, so a test of signing out is not undone by a token written again on every page:

```js
async login({ context, page, user, baseURL }) {
  const r = await context.request.post(`${baseURL}/api/auth/login`, { data: { email: user, password: 'seed-password' } });
  if (!r.ok()) throw new Error(`login answered ${r.status()}`);
  const { token } = await r.json();
  await page.goto(`${baseURL}/login`, { waitUntil: 'domcontentloaded' });
  await page.evaluate((t) => window.localStorage.setItem('token', t), token);
  return `shop as ${user}`;
},
```

### 4. A sign-in route the app keeps for its own tests

Many apps have a route that exists only in development or CI and signs a seeded user in by email, because seeded users have no password. When the repo's end-to-end helper uses one, call the same route the same way (recipe 2's shape), and say in a comment that the server enables it only in development. Never add such a route to the app, and never write one that is not already there.

### 5. The app has no sign-in

`login: null`, and leave `users` empty.

### When there is no local way in

When users only sign in through a hosted page on another domain (a single sign-on provider) and the repo has no test route, there is no local sign-in to automate. Say so plainly: the QA skills can then test only what a signed-out visitor sees, until the team adds a test sign-in. Never script a third-party sign-in page and never ask for anyone's real credentials.

### User ids

A user id is a string. Usually it is the seeded email. When the app signs users in by something else (an account id, a role), choose a readable form such as `'admin'` or `'staff:12'` and parse it in `login`. List every id the user named in `users.list`, with a `role` and a `note` saying what makes that user useful (an org, a permission, another organization).

### When the dev data holds real people

`references/config.md` (When the dev data holds real people) says what the swap does. From the repo's schema or migrations and its own mail and text code, find every column the app sends this user's mail or texts to (the user table's phone and email, and any profile or notification column), and each table's key: one UPDATE per table, keyed on its link to the user, a column the swap leaves alone (the primary key, a user id), never on the email: once swapped, the next run would find no one. When the ids are emails, give each user a readable id that carries the key instead (User ids, above). Declare `users` and `data` as consts above `export default` and list them in it, so `login` can read them: the swap writes only while `data.belowUiWrites` is `'sandbox'`, and only to a database on this machine unless `data.sharedDatabase` is true. `login` swaps before it signs in:

```js
async login({ page, user, baseURL, repoRoot }) {
  // The dev data holds real people's contacts (notes.md, External services): this user's are swapped for
  // made-up ones before every sign-in while runs may write, the same on every run, and never put back.
  // Any error fails the sign-in.
  if (data.belowUiWrites === 'sandbox') {
    const n = users.list.findIndex((u) => u.id === user);  // the phone's slot: add new users at the end, never remove one
    const key = String(user).split(':')[1];                 // 'staff:12' -> '12'
    if (n < 0 || n > 99 || !key) throw new Error(`no contact swap for ${user}`);
    const phone = `555-01${String(n).padStart(2, '0')}`;    // match the column's format (an area code, a +1)
    const email = `qa-${key}@example.test`;
    // The connection comes from the env file the app loads, read here so the module has no side effects at load.
    const { DATABASE_URL } = util.parseEnv(readFileSync(path.join(repoRoot, '.env'), 'utf8'));
    if (!DATABASE_URL) throw new Error('.env has no DATABASE_URL');
    const host = new URL(DATABASE_URL).hostname;           // empty for a local socket
    const local = !host || host.endsWith('.localhost') || ['localhost', '127.0.0.1', '[::1]'].includes(host);
    if (!data.sharedDatabase && !local) {
      throw new Error('the database is not on this machine and data.sharedDatabase is not true');
    }
    // The repo's own driver (in a monorepo, from the package that depends on it).
    const { Client } = createRequire(path.join(repoRoot, 'package.json'))('pg');
    const db = new Client({ connectionString: DATABASE_URL, connectionTimeoutMillis: 10000, query_timeout: 10000 });
    await db.connect();
    try {
      const r = await db.query('UPDATE users SET phone = $1, email = $2 WHERE id = $3', [phone, email, key]);
      if (r.rowCount !== 1) throw new Error(`the contact swap changed ${r.rowCount} rows for ${user}`);
    } finally {
      await db.end();
    }
  }
  // Then sign in as the recipe above that fits, with the made-up email where the app signs in by email.
  return user;
},
```

Add `import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import path from 'node:path'; import util from 'node:util';` at the top of the config (`util.parseEnv` needs Node 20.12 or newer). Use the driver or ORM the repo's own code uses (`pg`, `mysql2`, Prisma), the env file and variable the app itself loads, and the table and columns found above. Keep the connection string out of every error and the returned text.

## `ready`

What a loaded page looks like right after sign-in:

- `path`: a page every signed-in user can open, usually `/`. When roles land on different pages, give each entry of `users.list` its own `ready: { path, waitFor }`.
- `waitFor`: a Playwright selector that exists only once the app has mounted: a CSS selector (`main`, `#root > :not(.loading)`) or `text=...` with words from the signed-in page (`text=Dashboard`). It is checked as attached, so a menu item hidden in a closed drawer still counts. Best is one a signed-out visitor never gets, such as the sign-out link.
- `goneText`: the words of a loading placeholder that the app replaces when it mounts, when it has one.
- `timeoutMs`: how long a cold first load may take. Dev servers that compile on first request need a minute or two.

## `probe`

One signed-in call that proves the session works and the app reaches its data. Return `true` when it does; return a short reason string when it does not (it becomes the smoke check's message):

```js
async probe({ request, baseURL }) {
  const r = await request.get(`${baseURL}/api/me`, { timeout: 20000 });
  if (!r.ok()) return `GET /api/me answered ${r.status()}`;
  const me = await r.json().catch(() => null);
  return me && me.email ? true : 'the sign-in did not hold (no current user)';
},
```

A GraphQL app asks for the current user the same way (`{ currentUser { id } }`). `page` is passed too, for an app whose session lives in local storage: read the token with `page.evaluate`, then call the API with it.

## Health checks

One check per piece the app needs, each a shell command that exits 0 when that piece is up and prints one short line when it is not. They run from the repo root.

```js
healthChecks: [
  { name: 'web', command: "code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' http://localhost:3000/); case \"$code\" in 2??|3??) ;; *) echo \"localhost:3000 answered $code\"; exit 1 ;; esac" },
  { name: 'api', command: "curl -sf -m 5 http://localhost:4000/health >/dev/null || { echo 'the API does not answer on 4000'; exit 1; }" },
  { name: 'postgres', command: "nc -z -w 1 localhost 5432 || { echo 'nothing listens on 5432'; exit 1; }" },
],
```

Prefer a port or an HTTP answer over a process list: a crashed dev server often leaves its watcher running. Never put a command that starts, stops or changes anything in a health check, and never a container command: read the port the container publishes instead.

## Repairs

Leave `app.repairs` empty unless the user names an in-place fix they want a run to apply by itself (for example a command that restarts one piece of their dev server). Write each one with the symptom that calls for it, the exact command (`true` when the repair is only a wait), a shell check that exits 0 once it worked, and a bound in seconds. When it brings back a piece that has its own health check, add `checks` with that check's name (the failing checks it brings back), so `/flawless:test stack` can apply it when exactly those fail while the rest run. Never invent one.
