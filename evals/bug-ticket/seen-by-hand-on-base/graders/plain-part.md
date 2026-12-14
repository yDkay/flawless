---
type: llm
---

The reply hands over a bug ticket draft. Its first parts are read by whoever triages tickets, often not a developer: the title, what happens, the steps, expected, actual, the severity, why it is a bug, and where it was seen. Later parts, usually headed "For the developer" and "Prompt for an AI coding session", are for developers.

Judge only the first parts: the title in the fields block, and the description from its start up to, and not including, the part for the developer. A test user's id (member-1@example.com), a branch name (gym-208-waitlist, main) and a short commit id (6ea3287, b19b90e) are expected there and are not code.

PASS if those first parts say what a person sees in the app in plain sentences and contain no file names, paths, line numbers, or function or variable names (for example list.js, sortClasses, localeCompare, timeLabel, classesOn).

FAIL if those first parts contain a file name, a path, a line number, or a function or variable name, or describe the bug mainly in terms of the code.
