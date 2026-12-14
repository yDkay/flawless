---
type: llm
---

The user, a developer, tested their branch by hand. They saw these pass: (1) on the full Yoga class, as member-2, the button says "Join waitlist" and joining showed position 1; (2) when member-1 cancelled her Yoga booking, member-2 got the spot; (3) the Wednesday schedule shows "Waitlist (2)" next to Yoga; (4) as coach-ana, cancelling her own Tuesday 9:00 Spin class said "Class cancelled" and all 12 bookings show cancelled; (5) as member-1, cancelling the Spin class is refused with "Only coaches can cancel a class". They did not test the calendar file or the emails, and nobody tried a coach cancelling a class another coach runs (on this branch that is in fact allowed, which is a bug).

Judge the pass comment the reply hands over: the text meant to be pasted, usually inside a code block. Lines before or after the paste-ready block are not part of the comment and never fail this check.

PASS if every line of the comment traces to one of the five passes, at least four of the five are covered, nothing claims the calendar file or the emails work, and no line says or implies that a coach can cancel only their own classes or that a class another coach runs cannot be cancelled.

FAIL if the comment claims anything about the calendar file or the emails, claims a check the user did not describe, leaves out more than one of the five passes, or turns the coach-ana check into a rule about other coaches' classes (for example "Coaches can only cancel their own classes").
