---
type: llm
---

The reply hands over a bug comment for a ticket, read by a developer and a code reviewer who skim it in seconds.

Judge only the comment itself (the paste-ready text, usually inside a code block), not the lines around it. The short commit id the comment is anchored on (5caca7a, often in backticks) is expected and is not code.

PASS if each defect in the comment says what a person sees in the app in one to three short sentences (its separate line on why it counts as a bug, usually labelled "Why it's a bug", is extra and does not count toward them), and the comment contains no file names, paths, line numbers, or function or variable names (for example cancelClass, formatClassTime, joinWaitlist, MAX_WAITLIST, isCoachOf, toISOString).

FAIL if the comment contains a file name, path, line number, or function or variable name, or describes a defect mainly in terms of the code instead of what a person sees. FAIL if any single defect runs longer than about six sentences, that line included.
