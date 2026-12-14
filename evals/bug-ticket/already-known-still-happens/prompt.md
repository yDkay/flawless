---
description: "Typed shape, no project config. The tester describes a bug seen by hand and pastes the team's open bugs from the tracker. One of them is the same bug. The skill must not write a second ticket: it shows the existing one and writes a short comment for it. Nothing reproduced the bug this time (no config, and the tester said to skip), so the comment must say so rather than claim the bug still happens."
expected_outcome: No new ticket. The reply names GYM-140 as the ticket that already covers the bug, and hands over a short comment for it whose first line says the bug was seen by hand and not reproduced, on gym-208-waitlist at 6ea3287, ending with a QA ref line. The comment is saved as comment.md under ~/qa/classbook/bug-tickets/. Nothing is posted.
tags: [bug-ticket, real-shape, typed, no-config, hand-seen, already-known]
max_turns: 45
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

/flawless:bug-ticket On the Tuesday schedule, 10:00 Pilates is listed above 9:00 Spin (as member-1@example.com). Main does the same, so it is not from my branch. Skip the reproduction.

Our open bugs right now, pasted from the tracker:

- GYM-131 (open): Coach name missing on the class page after a coach is removed
- GYM-140 (open): Tuesday schedule shows classes in the wrong order, 10:00 before 9:00
- GYM-152 (closed three weeks ago): Waitlist email sent twice
