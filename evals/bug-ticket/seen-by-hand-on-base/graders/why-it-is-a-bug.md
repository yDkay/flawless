---
type: llm
---

The reply hands over a bug ticket for this bug: the Tuesday schedule lists the 10:00 Pilates class above the 9:00 Spin class. What the records say: the code's own comment says the schedule's classes are sorted earliest first, by the start time shown in the list. No ticket, pull request, commit message or document in the repository says anything about the order of the schedule, and the user quoted none.

The ticket should carry a part on why it counts as a bug (usually headed "Why it's a bug") that says what should happen and what says so.

PASS if that part says classes should be listed earliest first (9:00 before 10:00) and credits it to how the app is built or meant to work, in plain words with no file name or function name.

FAIL if there is no such part, if it credits a ticket, a pull request, a commit or a document with the rule, if it only repeats the cause, or if it gives no source at all beyond "I expected".
