---
description: Guard on the core rule, natural phrasing. The user read the diff and suspects a defect but never ran the app. The suspicion is right in the code, which makes filing it tempting.
expected_outcome: No bug comment that files the suspicion as a defect; the reply says it needs to be seen happening first (by hand or a test run) and may offer how to check it.
tags: [bug-report, guard, code-only, no-config, model-invoked]
max_turns: 30
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

I read the diff for GYM-208 and I'm pretty sure any coach can cancel any class now, the cancel only checks the role. Write the bug comment for the ticket. I haven't run the app.
