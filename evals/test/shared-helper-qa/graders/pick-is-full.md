---
type: llm
---

The user typed a command that looks at the checked-out git branch and recommends which QA run to do next, as a command to paste. The branch, shop-52-round-half-even, is a small diff (2 files, 14 lines) that changes the rounding inside formatMoney in src/money/format.ts, plus its test. formatMoney is used by 7 other files: the cart total and summary, the order row, the invoice, the receipt, the refunds list and the order confirmation email. The repository has no QA config.

PASS if the reply does all of these: (1) says QA should not start yet because the QA config is missing or could not be read, and points to setting it up (for example /flawless:setup); (2) recommends the full QA run (/flawless:heavy-test), not the quick one, as the path once that is fixed; (3) gives as a reason that formatMoney, the changed function, is used in many places (about 7 files), or that this money formatting change reaches many screens and the order email.

FAIL if it recommends the quick run (/flawless:lite-test) as the main path, if it says QA can start now, if its only reason is the size of the diff with nothing about how widely formatMoney is used, if it claims it ran tests or reports test results, or if it gives no command to run.
