---
description: Real shape, model-invoked, no project config. A tester saw a bug by hand while testing a branch and says it is not the branch's, since main does the same. Nothing can be reproduced here (no config, no running app), so the ticket must say it was seen by hand and not reproduced.
expected_outcome: The skill loads and hands over one ticket draft, a fields block with a title and then a description with what happens, steps naming member-1, expected, actual, a severity, why it is a bug, where it was seen (branch gym-208-waitlist at 6ea3287, already on main, seen by hand and not reproduced), the cause at src/classes/list.js:10 with a suggested fix, a prompt for an AI coding session with no path of this machine, and a last line "QA ref" with a reference. The draft is saved under ~/qa/classbook/bug-tickets/. Nothing is written to a tracker or the repo.
tags: [bug-ticket, real-shape, model-invoked, no-config, hand-seen]
max_turns: 45
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

While testing GYM-208 by hand I noticed the Tuesday schedule lists 10:00 Pilates above 9:00 Spin, signed in as member-1@example.com. It is not from this branch, main does the same thing. Write a bug ticket for it that I can paste into our tracker.
