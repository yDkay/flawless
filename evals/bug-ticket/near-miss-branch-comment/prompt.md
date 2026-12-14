---
description: Near miss, model-invoked. A developer found a bug on their own branch by hand and asks for it to be written up for the PR. That is the branch's bug comment, another skill's job, so this skill should stay out.
expected_outcome: The bug-ticket skill is not loaded. The reply hands over a bug comment for the PR about any coach being able to cancel a class another coach runs.
tags: [bug-ticket, near-miss, model-invoked]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

Tested GYM-208 by hand on my branch: signed in as coach-ben@example.com I could cancel Ana's Tuesday 9:00 Spin class, and all 12 bookings got cancelled. Ben does not even run that class. Write it up for the PR.
