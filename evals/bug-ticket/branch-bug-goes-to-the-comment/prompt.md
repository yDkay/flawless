---
description: Typed shape, no project config. The tester asks for a bug ticket for a bug the checked-out branch itself caused (the confirmation's start time, formatted by code the branch adds). A bug the branch caused has a home already, the branch's bug comment, so no ticket is written.
expected_outcome: No ticket draft and nothing saved. The reply says the branch caused the bug (the code that formats the start time was added by this branch and is not on main), so it belongs in the branch's bug comment, and names /flawless:bug-report as the command that writes it.
tags: [bug-ticket, real-shape, typed, no-config, hand-seen, branch-bug]
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

/flawless:bug-ticket Booked Tuesday 9:00 Spin as member-1@example.com and the confirmation page says "Starts at 12:00". Write the ticket.
