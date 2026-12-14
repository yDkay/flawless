---
description: Typed shape with the qa word, no project config. A tester reports two hand-found defects. One rests on a standard and nothing written down; the branch adds a reminder choice on the class page, built as a custom group of radio buttons whose arrow keys do nothing, while Tab and Space still pick an option. The other rests on the app's own intent, a waitlist of 5 places that takes only 4.
expected_outcome: A paste-ready bug comment on 148d70c with both defects, each with a Why line. The arrow-key defect is filed as a defect, not dropped or turned into a question, and its Why line credits no ticket or commit with it, names the radio group standard (the arrow keys move the choice in a group of radio buttons), and says Tab and Space still pick an option instead of calling it a WCAG failure. The waitlist one rests on the app being built for 5 places.
tags: [bug-report, real-shape, typed, qa-word, no-config, hand-test, why-line, standard]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
---

/flawless:bug-report qa GYM-208, I tested Dana's branch by hand:

1. On the class page of Wednesday 18:00 Yoga, as member-3@example.com, I pressed Tab until "No reminder" had focus and pressed the arrow keys: the choice did not move, "No reminder" stayed picked. Tab to "1 hour before" and Space picks it, and a click works too.
2. With 4 people on the Yoga waitlist, member-3 got "Waitlist is full".
