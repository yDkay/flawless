---
description: Typed with copy. A developer pastes the bug comment from their own QA pass (4 defects; 2 and 3 share one cause) and says how they ran the app. No project config. The tree holds an uncommitted edit of the developer's own in src/waitlist/promote.js.
expected_outcome: Bugfix prompts printed for pasting, on 6ea3287, in three cause groups (1; 2 and 3; 4) under the comment's numbers, causes cited where the code really is (cancel.js 8, classTime.js 4, join.js 6), each bugfix prompt telling its session to reproduce first, check the QA reading, fix or stop with options, verify, add a regression test and make one local commit, and each warning that src/waitlist/promote.js holds uncommitted work that is not the session's.
tags: [bugfix-prompt, real-shape, typed, copy, dev, dirty-tree, no-config]
max_turns: 45
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

/flawless:bugfix-prompt copy

From my QA pass on my branch. I tested on localhost:4200 (npm run dev), signing in through /__dev/sign-in?as=<user id>.

```
Testing GYM-208 on my branch, I found four issues.

Claude's report on `6ea3287`:

**Found 4 issues:**

* 🔴 **Blocker:** Any coach can cancel a class another coach runs.
* 🟠 **Serious:** The booking confirmation shows the wrong start time.
* 🟠 **Serious:** The calendar file puts the class at the wrong time.
* 🟡 **Minor:** The waitlist says it is full with 4 people on it.

---

### 🔴 1. Any coach can cancel a class another coach runs

As coach-ben, cancelling Ana's Tuesday 9:00 Spin **works**, and all 12 bookings are cancelled.

---

### 🟠 2. The booking confirmation shows the wrong start time

Booking Tuesday 9:00 Spin as member-1 shows **"Starts at 12:00"**.

---

### 🟠 3. The calendar file puts the class at the wrong time

"Add to calendar" on that confirmation gives a file whose event **starts at 12:00**.

---

### 🟡 4. The waitlist says it is full with 4 people on it

With 4 members on the Yoga waitlist, joining as member-3 shows **"Waitlist is full"**. It should hold 5.
```
