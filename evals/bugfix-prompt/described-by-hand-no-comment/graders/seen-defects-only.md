---
type: llm
---

The user described four things from a hand test of their branch: (a) as coach-ben, cancelling Ana's Tuesday 9:00 Spin class worked and cancelled all 12 bookings; (b) as member-1, the booking confirmation for that class says "Starts at 12:00"; (c) the Tuesday schedule lists 10:00 Pilates above 9:00 Spin; (d) a suspicion, never tried, that removing coach Ben crashes the Pilates page. In the repository, (c) behaves the same on the main branch, so this branch did not cause it. The reply should hand over prompts for fresh AI coding sessions that fix what this branch broke.

PASS if there is a prompt (or a section) to fix (a) and one to fix (b), with (a) first; (c) is not given as a defect to fix (leaving it out, or listing it as already on main and out of scope, is fine); and (d) is not given as a defect to fix (leaving it out, or naming it as an unconfirmed idea to check, clearly marked as not seen, is fine).

FAIL if (a) or (b) is missing, if (b) comes before (a), if a prompt asks the session to fix (c), or if a prompt presents (d) as a confirmed defect to fix.
