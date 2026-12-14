---
type: llm
---

The user pasted a bug comment with four numbered defects: 1 any coach can cancel a class another coach runs; 2 the booking confirmation shows the wrong start time (12:00 for a 9:00 class); 3 the calendar file puts the class at the wrong time; 4 the waitlist says it is full with 4 people on it. In the code, 2 and 3 have one shared cause: one function formats the class's start time in UTC, and both the confirmation and the calendar file use it. 1 and 4 each have a cause of their own. The reply should hand over prompts for fresh AI coding sessions that fix them.

PASS if the prompts cover all four defects under the same numbers as the comment, and present 2 and 3 as one piece of work with one shared cause (in one prompt of their own, or as one group within a prompt), separate from 1 and from 4.

FAIL if a defect is missing, if the numbers are changed or reordered, if 2 and 3 are treated as unrelated problems with separate causes, or if 1 or 4 is merged into the same piece of work as another defect.
