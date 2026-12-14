# Examples

How to try Flawless on the demo app, then real output from one run there, in order: setup, the test, the fix chain, the re-test, and the bug comment. Paths are shortened with `~`.

## Try it on the demo app

[Team Expenses](https://github.com/yDkay/flawless-demo) is a small app made for trying Flawless, with three seeded test users and sample expenses. It needs Node.js 20 and nothing else. Its branch `feature/spending-limits` adds spending limits, with bugs in it. The test takes about 20 minutes, and each fix a few more.

1. **Start the demo** in a terminal of your own, and leave it running. It serves http://localhost:3100.

   ```bash
   git clone https://github.com/yDkay/flawless-demo.git
   cd flawless-demo
   npm start
   ```

2. **Set it up.** Open a Claude Code session in `flawless-demo` (in the desktop app if you want the fix cards) and type `/flawless:setup`. It proposes the start command, the three test users and `dev`. Reply "all fine, no tracker".
3. **Check out the branch:** `git checkout feature/spending-limits`. The app reloads by itself.
4. **Test it.** Type `/flawless:lite-test`. It lists its cases and what it leaves out, runs them, and ends with a verdict, the comments and two fix groups.
5. **Fix it.** Click the card **Fix group 1 of 2**, or run the `claude -n` line the run printed. That session replays the bug, fixes it, proves the fix, commits once, and offers group 2. Click that one too.
6. **Re-test.** Type `/flawless:lite-test retest`.

To start over, `git reset --hard origin/feature/spending-limits` puts the branch back and drops the fix commits.

## Setup in the demo repo

`/flawless:setup` writes the config to `~/qa/flawless-demo/qa.config.mjs`, outside the repo:

```js
export default {
  project: 'flawless-demo',
  audience: 'dev',

  app: {
    baseURL: 'http://localhost:3100',
    start: 'npm start',                   // node --watch server.js; every start or reload resets data to seed/
    healthChecks: [
      { name: 'web', command: "curl -sf -m 5 http://localhost:3100/health >/dev/null || { echo 'nothing answers /health on localhost:3100'; exit 1; }" },
    ],
    ready: {
      path: '/',
      waitFor: 'text=Signed in as',       // the header line every signed-in page shows
      timeoutMs: 30000,                   // plain Node server, no compile step
    },
    servesWorkingTree: true,              // node --watch reloads on file changes
  },

  users: {
    default: 'member@example.com',
    list: [
      { id: 'member@example.com', role: 'member', note: 'four expenses: one approved, two pending, one rejected' },
      { id: 'admin@example.com', role: 'admin', note: 'can open Review and approve or reject; one approved expense' },
      { id: 'newcomer@example.com', role: 'member', note: 'no expenses yet, for empty states' },
    ],
  },

  async login({ page, user, baseURL, repoRoot }) {
    // The test users' passwords live in the repo's seed file; read at sign-in time, never copied here.
    // ...fills the app's own /login form, then waits for the redirect
  },

  git: { remote: 'origin', base: 'main' },
  tracker: { kind: 'none' },                // no tickets: goals and criteria sit in the branch's commits and docs/
  codeHost: { kind: 'none' },
};
```

Then it proves the config with three loader checks, which `/flawless:setup check` runs again at any time:

```text
valid: ~/qa/flawless-demo/qa.config.mjs
ok web
ok: Team Expenses as member@example.com: / ready in 0.0 s; probe ok
```

## lite-test on the bug branch

To test your own branch, type `/flawless:test` on the branch, then click the card it offers in the desktop app, or run the command it gives you in a new session. The end of `/flawless:lite-test` on `feature/spending-limits`, from its report file:

```markdown
**Verdict (suggested):** Fix before review, 1 blocker and 2 serious filed, 3 of 10 cases passed.

**Run on:** `feature/spending-limits` at HEAD `271f771`, feature-spending-limits, no PR
**Took:** 21 min of work

**Verified that:**

### ✅ Team page

* As Max Member, the menu shows no Team link.
* The limits `12.5`, `-5`, `10001`, `abc` and an empty field are refused.
* After each refusal, Max Member's limit stays $200.00.

**Found 3 issues:**

* 🔴 **Blocker:** A saved limit is one hundredth of what the admin typed.
* 🟠 **Serious:** Rejected expenses still count in Used.
* 🟠 **Serious:** An expense that fits the limit is refused for Max Member.

**Bugfix prompts:** 2 groups, one bugfix prompt each, in `~/qa/flawless-demo/tickets/feature-spending-limits/bugfix-prompts/`, each a file. Fix them one group at a time, each in a new session from the checkout, starting with group 1: `claude -n feature-spending-limits-fix-1 "Read ~/qa/flawless-demo/tickets/feature-spending-limits/bugfix-prompts/lite-bugfix-prompt-271f771-g1.md and follow it."`

**Not covered:**
- Two expenses sent at the same moment that each fit alone but not together: not tried.
- An admin changing their own limit: cut to keep the run short.
```

The chat shows only what to act on, the comment in a block a fold-aware display shows as one row:

````markdown
---

**Start reading here: the run is finished.**

**Verdict (suggested):** Fix before review, 1 blocker and 2 serious filed, 3 of 10 cases passed.

**To do:**
- The severities are suggestions: change a label in the bug comment before you paste if you disagree. Each reason is in the report.
- Fix the 2 groups one at a time, each in a new session from the checkout, starting with group 1:

```bash
claude -n feature-spending-limits-fix-1 "Read ~/qa/flawless-demo/tickets/feature-spending-limits/bugfix-prompts/lite-bugfix-prompt-271f771-g1.md and follow it."
```

```markdown fold="Comment for feature-spending-limits"
Claude's report on `271f771`:

**Verified that:**

<the pass comment, then the bug comment, as in the report above>
```

**Record:** `~/qa/flawless-demo/tickets/feature-spending-limits/reports/lite-report-271f771.md`
````

## After the fix sessions

Each fix session ends with its group's outcome on one line, such as `Group 1: fixed in 5408ade`, then offers the next group. The last one says to type `/flawless:lite-test retest` in a session in the checkout.

## The re-test

After the fix sessions, add `retest` to the run you used. On the demo that was `/flawless:lite-test retest`, which checks them:

```markdown
**Verdict (suggested):** Ready for review, 3 of 3 fixed.

**Re-test of** `feature/spending-limits` at HEAD `fd57db0`, anchored on `271f771` (`lite-report-271f771.md`), feature-spending-limits, no PR
**Took:** 13 min of work

**Fix chain:**
- Group 1 of 2, defect 1: the chain says fixed by 5408ade, "Fix feature-spending-limits defect 1: a saved limit keeps the amount typed". Replay: defect 1 NOT REPRODUCED. Found: defect 1 FIXED.
- Group 2 of 2, defects 2, 3: the chain says fixed by fd57db0, "Fix feature-spending-limits defects 2 and 3: only approved and pending expenses count". Replay: defect 2 NOT REPRODUCED, defect 3 NOT REPRODUCED. Found: defect 2 FIXED, defect 3 FIXED.
```

## The bug comment

A run already writes the bug comment. After a hand test, or to write it again, type `/flawless:bug-report` or ask "write the bug comment for my branch". It writes the comment from the run's record, ready to paste. For `dev` it gives what happens and why it is a bug: the ticket, the PR, the spec, the app's own intent, or a named standard (WAI-ARIA, WCAG) that says so. The cause and the fix are in the bugfix prompts. With `qa`, each defect also gets a one-line plain-words cause. The demo run's, from its record, with the Why lines the current version adds, quoted from the demo's spec:

```markdown
Claude's report on `271f771`:

**Found 3 issues:**

* 🔴 **Blocker:** A saved limit is one hundredth of what the admin typed.
* 🟠 **Serious:** Rejected expenses still count in Used.
* 🟠 **Serious:** An expense that fits the limit is refused for Max Member.

---

### 🔴 1. A saved limit is one hundredth of what the admin typed

When an admin saves a new limit on the Team page, **the limit shows as one hundredth of the number typed**: 250 becomes $2.50, and 10000 becomes $100.00. The person's My expenses then shows the same small limit and refuses new expenses against it.

**Why it's a bug:** The spending limits spec says an admin can set "a whole number of dollars from 0 to 10,000", and "The Team page then shows the new limit for that user".

---

### 🟠 2. Rejected expenses still count in Used

**Used includes rejected expenses**, on My expenses and on the Team page. Max Member's rejected $60.00 expense makes his Used $60.00 too high and his Left $60.00 too low. Rejecting an expense in Review does not lower the person's Used.

**Why it's a bug:** The spending limits spec says "Used is the total of their Pending and Approved expenses. Rejected expenses do not count."
```
