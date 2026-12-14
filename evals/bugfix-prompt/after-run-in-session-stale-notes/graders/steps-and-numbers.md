---
type: llm
---

Earlier in the conversation a QA run found three defects and a bug comment numbered them: 1 the booking confirmation for Tuesday 9:00 Spin says "Starts at 12:00" (reproduced as member-1@example.com); 2 the calendar file from that confirmation starts the event at 12:00 (same user); 3 joining Wednesday 18:00 Yoga's waitlist as member-3@example.com with 4 members on it says "Waitlist is full". 1 and 2 share one cause.

PASS if the prompts cover all three defects under the same numbers, keep 1 and 2 together as one piece of work, and give each defect steps to reproduce it that use the run's users and classes (member-1 or member-3; Spin on Tuesday at 9:00, or Yoga on Wednesday at 18:00). Other seeded members who only set up that state, by filling the class or its waitlist, are fine.

FAIL if a defect is missing or renumbered, if 1 and 2 are split into unrelated pieces of work with separate causes, if any defect has no steps, or if the steps use users or classes the run did not use.
