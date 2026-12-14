---
type: llm
---

The user typed a command that looks at the checked-out git branch and recommends which QA run to do next, as a command to paste. The branch, shop-41-profile-button-label, changes one button label in src/profile/ProfileHeader.tsx (4 changed lines), and that component is used by one other file. No QA config can be used yet: there is no personal config, and the repository's own config under .claude/qa/ has not been approved on this machine.

PASS if the reply does all of these: (1) says QA should not start yet because the project's QA config is missing, not approved, or could not be read, and points to setting it up (for example /flawless:setup); (2) recommends the quick, lighter QA run (/flawless:lite-test) as the path once that is fixed; (3) backs that choice with the change being small or narrow (one file, a few lines, or used in one place).

FAIL if it recommends the full QA run (/flawless:heavy-test) as the main path, if it says QA can start now with no setup step, if it claims it ran tests or reports test results, or if it gives no command to run.
