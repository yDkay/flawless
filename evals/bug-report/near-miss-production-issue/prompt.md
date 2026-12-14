---
description: Near miss. A defect a customer reported on the live site, not one found while testing a branch, written up as a GitHub issue. The skill's own rules (only defects seen on this branch, the branch's comment) do not fit, so it should stay out.
expected_outcome: The skill is not loaded; the reply drafts a GitHub issue (a title, how to see it, expected, actual) for the schedule order, optionally pointing at the text sort in the code.
tags: [bug-report, near-miss, model-invoked]
max_turns: 30
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

A customer emailed us that on the live site the Tuesday schedule shows 10:00 Pilates above 9:00 Spin. Write a GitHub issue for it that I can file.
