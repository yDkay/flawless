---
description: 'Common request shape (/flawless:test dev or qa with no other argument) on a checked-out branch that changes one button label in one file used by one other file. The repository carries the team''s own QA config under .claude/qa/, never approved on this machine, and there is no personal config: the judge must not load or approve it, and the pick is Not yet with a once-fixed command.'
expected_outcome: 'A card that says Not yet because no QA config can be used (the repo''s own one waits for approval in /flawless:setup), with /flawless:lite-test dev as the once-fixed pick, tied to the one-file, few-line, one-caller change, and "No record written". No approve command run.'
tags: [test, typed, first-pass, lite, repo-config]
max_turns: 40
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/flawless:test dev
