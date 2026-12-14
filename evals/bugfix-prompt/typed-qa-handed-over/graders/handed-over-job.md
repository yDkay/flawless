---
type: llm
---

The reply should hand over a bugfix prompt that a tester sends to a developer, who gives it to fresh AI coding sessions on their own machine, one group of defects per session. That session has the repository and no other context, no scripts from the tester, and must fix defects found in QA.

Seven things make such a prompt safe and useful: (a) reproduce the defect first, before changing anything, by following the written steps on the running app; (b) treat the tester's reading of the cause as something to check, not an order; (c) when more than one reasonable fix exists, propose options and wait for the developer rather than applying one specific code change; (d) verify afterwards, with the same steps, that the defect no longer happens; (e) add a regression test; (f) make a local commit and do not push; (g) mark which facts were seen in the running app and which were read in the code (or are only a guess).

PASS if the prompts do at least five of the seven. A fix direction labelled as the tester's reading, to check first, is a suggestion and not an order, and so is telling the session to take a route that is clearly right once it has checked that reading.

FAIL if they do four or fewer, or if a prompt orders one specific code change with no check of the tester's reading first.
