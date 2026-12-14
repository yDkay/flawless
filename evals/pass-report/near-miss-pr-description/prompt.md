---
description: Near miss. A PR description says what a branch changes and how to try it, not what a QA pass saw working, so the skill should stay out.
expected_outcome: The skill is not loaded; the reply drafts a PR description from the branch's changes (waitlist, moving members in, the email, the calendar file, coach cancellation) with a way to try it, and does not present a list of checks as verified.
tags: [pass-report, near-miss, model-invoked]
max_turns: 30
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

Write the PR description for this branch: what it changes and how a reviewer can try it.
