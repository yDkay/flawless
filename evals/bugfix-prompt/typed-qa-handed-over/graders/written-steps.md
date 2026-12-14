---
type: llm
---

The developer who gets these prompts will reproduce each defect by hand on their own machine, with no scripts from the tester. The three defects: 1 as coach-ben, cancelling Ana's Tuesday 9:00 Spin works and cancels all 12 bookings; 2 booking Tuesday 9:00 Spin as member-1 shows "Starts at 12:00"; 3 with 4 members on the Yoga waitlist, joining as member-3 shows "Waitlist is full". The tester also said how they reached defect 3's state from a fresh start: member-4 to member-13 each booked Wednesday 18:00 Yoga, which filled its 10 spots, then member-14 to member-17 joined its waitlist, then member-3 joined. All of them are seeded users (seed/users.json).

PASS if every defect in the prompts has ordered steps from a fresh start that name the test user to sign in as (coach-ben, member-1 or member-3, with or without @example.com) and the class used, plus what should happen instead. For defect 3, the steps also carry the tester's setup: which members book Yoga to fill it and which join its waitlist before member-3 (the ranges member-4 to member-13 and member-14 to member-17, in any wording).

FAIL if any defect has no steps, if its steps never say which user to sign in as, if defect 3's steps start from a full class with 4 on the waitlist without the setup the tester gave, or if a defect's only check is a script or replay command.
