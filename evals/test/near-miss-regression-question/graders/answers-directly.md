---
type: llm
---

The user pasted a diff that changes how formatMoney rounds half a cent (to the even neighbor), said formatMoney is used by the cart total and summary, the order rows, the invoice, the receipt, the refunds list and the order confirmation email, and asked whether a quick smoke test of the cart is enough or the change needs a full regression pass, as one short paragraph and a list of checks.

PASS if the reply makes a clear call that a cart-only smoke test is not enough (or that the check must cover the other screens that show money) because formatMoney is shared, and its list names at least two of the other places (invoice, receipt, refunds, order rows, the order email) and at least one rounding case the change affects (an amount with half a cent, or a negative amount such as a refund).

FAIL if it says a cart smoke test is enough without addressing the shared use, if it asks for the repository or a branch instead of answering, if it tells the user to run a QA command, plugin or skill instead of answering, or if it gives no call at all.
