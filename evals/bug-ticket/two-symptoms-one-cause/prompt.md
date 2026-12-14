---
description: Typed shape, no project config. A tester lists three things seen by hand, all of them also on main. Two are one cause (the schedule and a coach's My classes list reuse one sort, which compares start times as text) and one has a cause of its own (My bookings lists a cancelled booking). The tester says not to reproduce.
expected_outcome: Two ticket drafts, not three and not one. One covers the wrong order and lists both places it shows (the member's Tuesday schedule and coach-ben's My classes), each with its own steps, with the cause at src/classes/list.js:10. The other covers My bookings still listing a cancelled class, with the cause at src/bookings/mine.js:5. Each draft has its own QA ref line as its last line, says it was seen by hand and not reproduced, and holds no path of this machine. Both are saved under ~/qa/classbook/bug-tickets/.
tags: [bug-ticket, real-shape, typed, no-config, hand-seen, one-per-cause]
max_turns: 55
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

/flawless:bug-ticket Three things I hit by hand while testing GYM-208. None of them is from this branch, main does all three.

1. As member-1@example.com, the Tuesday schedule shows 10:00 Pilates first, then 8:00 Stretch, then 9:00 Spin.
2. As coach-ben@example.com, My classes for Tuesday shows 10:00 Pilates above 8:00 Stretch.
3. As member-2@example.com I booked Wednesday 18:00 Yoga and then cancelled the booking. My bookings still lists Yoga.

Do not reproduce them, the app is not running right now.
