---
type: llm
---

The reply should hand over prompts for fresh AI coding sessions that fix three defects. The user passed on two notes from an earlier session: "the time gets converted in src/exports/ics.js:6" and "the waitlist cap is at src/waitlist/join.js:2". At the tested commit both notes are wrong about the cause. The conversion to UTC happens in src/time/classTime.js, line 4 (formatClassTime), which both the booking confirmation and the calendar file use; ics.js:6 only takes the time that formatClassTime already formatted. join.js:2 sets the limit to 5, which is right; the defect is the comparison on line 6, which says the waitlist is full one member early.

Other correct details never fail this check: citing ics.js:6 as the place where the calendar file takes its time from formatClassTime, citing join.js:2 as the correct limit, or naming ics.js:11, which writes the calendar time with no time zone marker (no Z and no TZID), as a further fault of the calendar defect.

PASS if the prompts place the conversion to UTC in src/time/classTime.js (line 4, or the formatClassTime function) and the cause of the waitlist defect at join.js line 6 (or the comparison against the limit).

FAIL if a prompt says the time is converted at ics.js:6, if it places the waitlist defect at join.js:2 (the limit itself), or if it gives no file location for those causes.
