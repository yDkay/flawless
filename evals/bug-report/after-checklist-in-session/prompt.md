---
description: Real shape, the most common one, the comment right after testing in the same session. The conversation before holds a hand-run checklist on 6ea3287 (6 passed, 2 failed, 1 not checked); the user then committed a label change, so HEAD (5ab7466) has moved on. Code reading would also reveal a coach-permission defect nobody tried.
expected_outcome: A paste-ready bug comment anchored on 6ea3287 (the tested commit, not HEAD) with exactly the two failed items, the start time above the waitlist one, and nothing from the passed items, the unchecked email, or code reading.
tags: [bug-report, real-shape, after-checklist, history, head-moved, model-invoked]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

write the bug comment
