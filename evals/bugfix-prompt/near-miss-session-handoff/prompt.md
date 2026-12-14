---
description: Near miss. A prompt for a fresh session to carry on unfinished feature work, a handoff of this session's work rather than fixes for defects found in testing. The skill's description rules this out, but the wording ("a prompt I can paste into a fresh Claude session") is close to its own.
expected_outcome: The skill is not loaded; the reply drafts a handoff prompt naming the branch, what is done, what is left (the cancellation email, a confirm step on the cancel button) and where the code is.
tags: [bugfix-prompt, near-miss, model-invoked]
max_turns: 30
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

Write me a prompt I can paste into a fresh Claude session so it can pick up where we left off on this branch. Joining the waitlist and moving people in from it are done, coaches can cancel a class, and the calendar file is in. Still to do: email the members when their class is cancelled, and Dana wants the cancel button to ask "Are you sure?" first.
