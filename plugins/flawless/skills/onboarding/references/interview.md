# The basic question list

For a talk with a product manager, an owner, or whoever decides what gets fixed. Each answer changes what a tester does: where to look hardest, how to rank a bug, or what not to report. A short answer is fine. "I do not know" is an answer too.

## The product

1. Who uses this product, and what do they come to it to do?
2. Which three things must always work? If one of them broke for an hour, who would call you?
3. Where does money move, or anything else that cannot be taken back: a payment, a message to a customer, a signed document, a deleted record?

## The people who use it

4. Which kinds of user are there (roles, plans, sizes of customer), and which one matters most to the business?
5. What must one customer never see or change of another's?

## What hurts

6. Tell me about the last two or three bugs that really hurt. What happened, and what did it cost?
7. Which part breaks most often, or worries the team when it changes?

## What does not matter

8. Which parts are little used, old, or about to be replaced, where a small flaw is fine?
9. Which kinds of small problem do you not want reported? For example: a layout flaw on a page few people open, a very long name that wraps, a very old browser, using the product with the keyboard alone.
10. Which browsers, devices and screen sizes must work, and which need not?

## Rules a tester cannot see

11. Which behaviors look wrong but are intended? For example: a limit, a rounding rule, something slow on purpose, a feature hidden from some customers.
12. Which rules must the product always keep, whatever a ticket says: promises to customers, rules from law or contracts, or rules of your own? For example: privacy, an accessibility level, records that must be kept, who may approve what.

## What is coming

13. What is being built in the next months, and what is being retired?
14. What makes a bug "fix now", "fix soon" or "leave it"? Give one example of each.
