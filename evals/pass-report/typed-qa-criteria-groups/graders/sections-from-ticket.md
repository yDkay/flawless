---
type: llm
---

The user, a QA tester, asked for the pass comment for a product owner, in simple English. The ticket groups its acceptance criteria under four headings: Waitlist, Coach cancellations, Notifications, Calendar. The tester ran checks under Waitlist and Coach cancellations, says emails (Notifications) cannot be tested on the local stack, and did not get to the Calendar.

Judge the pass comment the reply hands over: the text meant to be pasted into the ticket, usually inside a code block.

PASS if all of these hold: the comment is organized under the ticket's criteria groups (a section each for Waitlist and Coach cancellations, named after the ticket's headings or a plainer version of them); both of those sections carry a check mark; Notifications has a section of its own, with no check mark, holding a line that says the email could not be tested locally; the Calendar has no ticked section and no line claiming it works; and the lines are short and plain enough for a product owner to scan in seconds.

FAIL if the comment ignores the ticket's groups (one flat list, or a section per individual criterion), if Waitlist or Coach cancellations has no check mark, if Notifications or Calendar carries a check mark, if the email line sits under another, ticked section (folded into Waitlist, for example) instead of an unticked Notifications section, if Notifications is missing, or if the lines are long or technical.
