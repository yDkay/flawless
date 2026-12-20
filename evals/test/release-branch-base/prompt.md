---
description: 'Fourth input shape, no argument at all, on a common shape (hundreds of files against main, a couple dozen against its release branch): a feature branch cut from release/2.4 that merged origin/release/2.4 back in, with no PR and no config to name the real base. Against main it is 32 files and 1,183 lines; against release/2.4 it is 2 files and 13 lines. The base check must warn and name the nearer branch.'
expected_outcome: 'A card that says Not yet because the QA config is missing, and a warning that the branch merged origin/release/2.4, so main may be the wrong base and "base release/2.4" would pick the other: against release/2.4 the change is 2 files and 13 lines, while the Size row counts the whole release. No claim of tests run.'
tags: [test, typed, first-pass, base-check, no-argument]
max_turns: 40
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/flawless:test
