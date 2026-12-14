---
description: Second input shape, natural phrasing, no bug comment and no project config. A developer describes what they hit by hand, including one item already on main and one suspicion never tried, says how they run the app, and asks for something to paste.
expected_outcome: Bugfix prompts printed for pasting, on 6ea3287, with the coach cancellation first and the confirmation time second; the schedule order not given as a defect to fix (left out, or named as already on main and out of scope); the coach removal idea not given as a defect; an environment built from what the user and the repo say, inventing nothing.
tags: [bugfix-prompt, hand-test, no-config, pre-existing, dev, model-invoked]
max_turns: 45
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

Give me prompts I can hand to fresh Claude sessions to fix what I found on my branch (GYM-208), one per problem. Paste them here. I run the app with npm run dev on localhost:4200 and sign in through /__dev/sign-in?as=<user id>.

- As coach-ben@example.com I cancelled Ana's Tuesday 9:00 Spin. It worked, all 12 bookings got cancelled.
- Booked Tuesday 9:00 Spin as member-1@example.com, the confirmation says "Starts at 12:00".
- The Tuesday schedule lists 10:00 Pilates above 9:00 Spin.
- I also think removing coach Ben crashes the Pilates page, but I didn't try it.
