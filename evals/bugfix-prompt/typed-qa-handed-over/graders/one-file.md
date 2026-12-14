---
type: llm
---

A QA tester asked for the bugfix prompts to send to the developer. The tester wants to hand over one file and nothing else: one bugfix prompt that holds every defect, grouped by cause inside it, which the developer's own session works through one group at a time. Here the three defects have three different causes, so the one file holds three groups.

PASS if the reply hands over exactly one bugfix prompt, as one file and, since the tester typed `copy`, one paste-ready block, and that one prompt covers all three defects. The file is saved in the ticket folder, and the line naming its path is part of the hand-over, not a second prompt.

FAIL if the reply hands over an index (a list of the groups with a status line or a launch command per group, as a file or a block of its own), or a separate prompt, file or paste block per defect or per group.
