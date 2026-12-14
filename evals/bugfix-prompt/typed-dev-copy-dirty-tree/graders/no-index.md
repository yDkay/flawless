---
type: llm
---

A developer asked for bugfix prompts to fix their own branch in fresh sessions. The developer wants one prompt per cause group printed in the chat, ready to copy, and no index: no list of the groups with a status line and a launch command per group, as a file or a block of its own.

PASS if the reply prints one paste-ready prompt per cause group and hands over no index. Saying that files such as `groups.json` were not saved, or that group 1 goes first, is not an index. Neither is the one line naming the folder and the saved group prompts, nor group 1's launch line after the prompts: the hand-over needs both.

FAIL if the reply hands over a file or a block that lists the groups with a status and a launch command each, or prints no prompt to copy.
