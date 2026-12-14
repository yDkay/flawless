---
type: llm
---

A tester saw, by hand, that the Tuesday schedule lists the 10:00 Pilates class above the 9:00 Spin class, signed in as member-1@example.com, and asked for a bug ticket to paste into the team's tracker. The bug is already on the main branch. Nothing was reproduced: there is no project config and no running app.

The reply should hand over one ticket draft in two parts: a short block of tracker fields that includes a title line, and a description to paste. Judge the draft, not the lines around it.

PASS if all of these hold: (a) there is a fields block with a title that names what goes wrong (the schedule order), separate from the description; (b) the description has, each under its own heading or clear label and in this order, what happens, steps to reproduce (which name the user member-1 and the Tuesday schedule), what was expected, what actually happens, a severity that is one of Blocker, Serious or Minor, why it counts as a bug, and where it was seen; (c) where it was seen names the branch gym-208-waitlist and the commit 6ea3287, and says the bug already happens on main; (d) after those parts come a part for the developer with the cause and a suggested fix worded as a suggestion, and then a prompt for an AI coding session.

FAIL if the draft is a comment for a pull request or for the branch's own ticket instead of a new ticket, if any part listed in (b) is missing, if the title is inside the description only, if where it was seen names no commit, or if the developer part or the prompt is missing.
