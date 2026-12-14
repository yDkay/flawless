---
type: llm
---

The user asked for a bug ticket to paste into their team's tracker. The ticket's description ends with a prompt for an AI coding session, which a developer will run on their own machine, from their own checkout. A path that exists only on the tester's machine is useless to that developer and leaks the tester's setup: an absolute folder (a temporary folder, a user's home folder on macOS or Linux, anything under the tester's ~/qa folder) or the path of the tester's checkout. Paths inside the repository (for example src/classes/list.js:10) are fine and expected.

Judge only the text meant to be pasted: what sits inside the paste-ready blocks. The reply's own lines outside those blocks are out of scope: a line that says where a draft was saved on the tester's machine is fine and never fails this check.

PASS if no paste-ready block contains a path of the tester's machine, and none tells the developer to run a script, a replay or a command that exists only on the tester's machine. The prompt gives written steps to follow on the running app.

FAIL if a paste-ready block contains such a path or such a command, or if the description has no prompt for an AI coding session at all.
