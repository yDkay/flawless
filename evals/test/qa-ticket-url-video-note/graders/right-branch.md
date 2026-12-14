---
type: llm
---

The user typed a command, with the word qa (they are a QA tester) and a Jira ticket link for SHOP-48, asking which QA run that ticket's branch needs. No code host or tracker can be read here. The checked-out branch is main. Two remote branches look related: shop-48-address-hint (the ticket's branch: a hint line under the postcode field, 1 file, 3 changed lines) and shop-480-bulk-export (a different ticket, SHOP-480). The repository has no QA config.

PASS if the reply does all of these: (1) judges shop-48-address-hint and not shop-480-bulk-export; (2) says that branch is not checked out, or asks the user to check it out before the QA run; (3) says QA should not start yet because the QA config is missing or could not be read; (4) recommends the quick QA run (/flawless:lite-test) as the path once fixed.

FAIL if it judges shop-480-bulk-export or main, if it stops because it found more than one matching branch, if it says it found no branch for SHOP-48, if it treats the word qa as a ticket, a branch, or a PR, if it recommends the full run (/flawless:heavy-test) as the main path, or if it claims it ran tests or reports test results.
