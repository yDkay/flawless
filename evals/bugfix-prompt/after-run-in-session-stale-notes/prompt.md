---
description: Real shape, bugfix prompts right after a run and its bug comment in the same session, for a developer who fixes in this checkout. The conversation before holds the run's three defects with steps and the bug comment. The user adds two file:line notes from a handoff that are wrong at the tested commit (ics.js:6 only calls the time formatting; join.js:2 is the correct limit of 5).
expected_outcome: Bugfix prompts printed for pasting, on 6ea3287, keeping defects 1 to 3, 1 and 2 grouped as one cause, steps with the run's users and classes, and causes cited where the code really is (classTime.js 4, join.js 6), not at the handoff's lines.
tags: [bugfix-prompt, real-shape, after-run, history, stale-notes, dev, model-invoked]
max_turns: 45
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

Now the bugfix prompts, I'll fix them myself in this checkout. Paste them here too. FYI my notes from yesterday's handoff say the time gets converted in src/exports/ics.js:6 and the waitlist cap is at src/waitlist/join.js:2.
