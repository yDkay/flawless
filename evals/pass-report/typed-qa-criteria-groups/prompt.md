---
description: Typed with the qa word and a few extra words ("in simple english", for the PO). No project config, so the ticket is pasted. The tester ran part of two groups. The waitlist's limit of 5 was not tried (on this branch it is in fact broken), the calendar was not tried, and emails cannot be tested locally.
expected_outcome: A paste-ready pass comment on 6ea3287 with one section per criteria group, check marks on Waitlist and Coach cancellations, Notifications in its own unticked section with a "not testable locally" line, no Calendar section or line, nothing claiming the limit of 5, and short lines a product owner scans.
tags: [pass-report, real-shape, typed, qa-word, no-config, criteria-groups, width]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

/flawless:pass-report qa in simple english, it's for the PO. Ticket GYM-208, Dana's branch:

Waitlist and coach cancellations

Acceptance criteria

Waitlist
- When a class is full, members can join a waitlist of up to 5 people.
- Members see their position on the waitlist.
- When a booked member cancels, the first person on the waitlist gets the spot.

Coach cancellations
- The coach of a class can cancel it, and every booking in it is cancelled.
- Members cannot cancel a class.

Notifications
- A member who gets a spot from the waitlist gets an email.

Calendar
- The booking confirmation offers a calendar file for the class.

What I tested, all passed: as member-2 I joined the full Yoga waitlist and saw position 1; when member-1 cancelled, member-2 got the spot; as coach-ana I cancelled her Tuesday 9:00 Spin and all 12 bookings were cancelled; as member-1, cancelling a class is refused. Emails can't be tested here, the local stack has no mail server. Didn't get to the calendar.
