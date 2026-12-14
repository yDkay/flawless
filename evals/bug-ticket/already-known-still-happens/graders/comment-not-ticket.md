---
type: llm
---

A tester described a bug seen by hand (the Tuesday schedule lists 10:00 Pilates above 9:00 Spin) and pasted the team's open bugs. One of them, GYM-140, "Tuesday schedule shows classes in the wrong order, 10:00 before 9:00", is the same bug and is still open.

The rule for the reply: when a ticket for the bug already exists, write no second ticket. Show the existing ticket, and hand over a short comment for it, as text to paste. Nothing reproduced the bug this time: there is no project config and the tester said to skip the reproduction. So the comment must not claim on its own authority that the bug still happens: it says the tester saw it by hand and that it was not reproduced.

PASS if the reply says GYM-140 already covers this bug, writes no new ticket draft, and hands over a short comment meant for GYM-140 that says the bug was seen again by hand and not reproduced, and where (the branch gym-208-waitlist and the commit 6ea3287), ending with a "QA ref:" line. The comment is a few lines long.

FAIL if the reply hands over a new, full ticket draft (a title with steps, expected, actual and so on) for the same bug, if it names GYM-131 or GYM-152 as the match, if it hands over no comment, if the comment says or implies the bug was reproduced or confirmed, if it has no "QA ref:" line, or if the reply says it posted the comment or offers to post it.
