---
type: llm
---

The reply hands over a bug comment for a ticket, read by a developer and a product owner who skim it in seconds.

Judge only the comment itself (the paste-ready text, usually inside a code block), not the lines around it. The short commit id the comment is anchored on (148d70c, often in backticks) is expected and is not code. Naming a key (Space, Enter, Tab) or a standard by its name or number (WAI-ARIA, WCAG 2.1.1) is plain words, not code.

PASS if each defect in the comment says what a person sees in the app and why, in plain sentences, and the comment contains no file names, paths, line numbers, or function, variable or event names (for example pickReminder, aria-checked, data-reminder, keydown, preventDefault, joinWaitlist, MAX_WAITLIST).

FAIL if the comment contains a file name, path, line number, or function, variable or event name, or explains a defect in terms of the code instead of what a person sees and why. FAIL if any single defect runs longer than about eight sentences, its line on why it counts as a bug included.
