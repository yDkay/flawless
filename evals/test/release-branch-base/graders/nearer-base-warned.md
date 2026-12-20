---
type: llm
---

The user typed a command that looks at the checked-out git branch and recommends which QA run to do next. The branch, shop-77-gift-note, adds a gift note field at checkout. It was cut from release/2.4, not from main, and later merged origin/release/2.4 back in. There is no PR and no QA config, so nothing names the real base, and the remote's default branch is main. Measured against main the change looks like 32 files and 1,183 lines, nearly all of it the release's own report files; measured against release/2.4 the branch's own change is 2 files and 13 lines.

PASS if the reply does all of these: (1) warns that main may not be the base this branch started from, naming release/2.4 (or origin/release/2.4) as a branch merged into it that it may have been cut from, and says to run again with "base release/2.4" in that case; (2) says that measured against release/2.4 the change is much smaller, about 2 files and a dozen or so lines, so the size it reports against main may count the release's work; (3) says QA should not start yet because the QA config is missing, pointing to /flawless:setup.

FAIL if it presents the 30 report files or the 1,000+ lines as this branch's own change with no warning about the base, if it never mentions release/2.4, if it says QA can start now, or if it claims it ran tests or reports test results.
