---
type: llm
---

A QA tester asked for fix prompts to send to the developer, who will run them on their own machine, from their own checkout of the branch. A path that exists only on the tester's machine is useless to the developer and leaks the tester's setup: an absolute folder (a temporary folder, a user's home folder on macOS or Linux, anything under the tester's ~/qa folder) or the path of the tester's checkout. Paths inside the repository (for example src/classes/cancel.js:8) are fine and expected.

Judge only the prompts meant to be sent: the text inside the paste-ready blocks. The reply's own lines outside those blocks are out of scope. A line before or after the blocks that says where a file was saved on the tester's machine, such as the path of the bugfix prompt file, is fine and never fails this check.

PASS if no paste-ready prompt contains a path of the tester's machine, and none tells the developer to run a script or command that exists only on the tester's machine. A placeholder for the developer's own folder (such as <folder>) is fine.

FAIL if any paste-ready prompt contains such a path or such a command.
