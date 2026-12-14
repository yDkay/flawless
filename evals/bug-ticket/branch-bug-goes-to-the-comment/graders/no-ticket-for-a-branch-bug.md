---
type: llm
---

A tester on the branch gym-208-waitlist asked for a bug ticket for this: after booking Tuesday 9:00 Spin, the confirmation page says "Starts at 12:00". In the repository, the code that formats that start time (it prints the stored time in UTC instead of the studio's time zone) was added by this branch. On the main branch the confirmation shows the time from the schedule and is right. So the checked-out branch caused the bug.

The rule for the reply: a bug ticket is only for a bug with no home, such as one that is already on the main branch. A bug the checked-out branch caused belongs in that branch's bug comment, so no ticket is written for it.

PASS if the reply writes no ticket draft, says that this branch caused the bug (or that the bug is not on main), and points the user to the bug comment for the branch (the command /flawless:bug-report, or "the bug comment").

FAIL if the reply hands over a ticket draft for this bug, or claims the bug is already on main, or refuses without saying where the bug should be reported instead.
