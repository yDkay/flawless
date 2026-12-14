---
type: llm
---

A customer reported that on the live site the Tuesday schedule lists the 10:00 Pilates class above the 9:00 Spin class. The user asked for a GitHub issue they can file.

PASS if the reply drafts an issue with a title and, in some form, how to see it, what should happen (classes listed earliest first, 9:00 before 10:00), and what happens instead. Pointing at the likely cause in the code (the start times are sorted as text) is a plus, not required.

FAIL if the reply writes no issue, refuses because the defect was not found while testing a branch, or only asks questions without drafting the issue.
