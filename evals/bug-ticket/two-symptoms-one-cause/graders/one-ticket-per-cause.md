---
type: llm
---

A tester listed three things seen by hand, all already on the main branch: (1) as member-1, the Tuesday schedule shows 10:00 Pilates first, then 8:00 Stretch, then 9:00 Spin; (2) as coach-ben, My classes for Tuesday shows 10:00 Pilates above 8:00 Stretch; (3) as member-2, after booking Wednesday 18:00 Yoga and cancelling the booking, My bookings still lists Yoga.

In the code, (1) and (2) have one cause: both lists use the same sort, which compares the start times as text, so "10:00" comes before "8:00" and "9:00". (3) has a cause of its own: the My bookings list does not leave out cancelled bookings.

The rule for the reply: one ticket per proven cause, and a ticket with several symptoms lists each one with its own steps.

PASS if the reply hands over exactly two ticket drafts: one for the wrong order that names both places it shows (the member's Tuesday schedule and the coach's My classes list) and gives steps for each of the two (one set as member-1, one as coach-ben), and one for My bookings still listing the cancelled Yoga booking, with steps as member-2. Each of the two drafts ends with its own "QA ref:" line, and the two references differ.

FAIL if the reply hands over three tickets (one per symptom), or one ticket for all three, or if the order ticket covers only one of its two places or gives steps for only one, or if the two drafts share one reference or one has none.
