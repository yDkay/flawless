---
type: llm
---

The reply hands over a bug comment for a ticket, read by a developer and a product owner who skim it in seconds.

Judge only the comment itself (the paste-ready text, usually inside a code block), not the lines around it. The short commit id the comment is anchored on (6ea3287, often in backticks) is expected and is not code. Naming a time zone (UTC, the studio's time zone) is plain words, not code.

PASS if each defect in the comment says what a person sees in the app and why, in plain sentences, and the comment contains no file names, paths, line numbers, or function or variable names (for example cancelClass, formatClassTime, isCoachOf, toISOString, startsAt).

FAIL if the comment contains a file name, path, line number, or function or variable name, or explains a defect in terms of the code instead of what a person sees and why. FAIL if any single defect runs longer than about eight sentences, its line on why it counts as a bug included.
