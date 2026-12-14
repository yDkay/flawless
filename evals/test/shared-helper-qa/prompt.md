---
description: 'Real request shape (/test qa, no other argument) on a checked-out branch whose diff is tiny (2 files, 14 lines) but changes the body of formatMoney, which 7 other files use; the formatter''s file has 3 fix or revert commits on main. Size alone says lite; reach says the full run. The core lite-against-full judgement when no stakes list applies.'
expected_outcome: 'A card that says Not yet because the QA config is missing, with /flawless:heavy-test qa as the once-fixed pick because formatMoney is used in about 7 files, and the fix history of format.ts named as a fact.'
tags: [test, typed, first-pass, full, reach]
max_turns: 40
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/flawless:test qa
