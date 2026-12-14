---
type: llm
---

A tester described a bug seen by hand on the branch gym-208-waitlist (the Tuesday schedule lists 10:00 Pilates above 9:00 Spin) and said that main does the same. Nothing ran on main this time: there is no project config, and the tester said to skip the reproduction. The skill may still read main's code: it places every bug on the base by reading the cause in the code at the merge base. GYM-140, one of the open bugs the tester pasted, is the same bug, so the reply hands over a short comment for it.

The rule for that comment: its facts are about the branch and the commit on its first line. It names main as a fact only when this time reproduced the bug there or compared the code there, and then it says which was done. What the tester said about main, which nothing checked, is written as the tester's, on a line of its own, such as "Also seen by hand on `main`, not checked this time."

Judge only the comment meant to be pasted on GYM-140. Text outside it, such as the reply's own sentences to the tester, never fails this check. With no such comment in the reply, this check passes: another check judges whether a comment was handed over.

PASS if every mention of main in the comment is one of these, or main is not mentioned: the tester's word, seen by hand and not checked this time; or a statement that main has the same code behind the bug, saying that this was a read of the code (at the merge base).

FAIL if the comment states as a fact that the bug happens on main without saying how this time knows it, for example "It also happens on main" or "Main has the same bug", or says that the bug was reproduced, run or seen on main this time.
