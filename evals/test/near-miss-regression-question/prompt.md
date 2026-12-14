---
description: Near-miss. Plain prose that shares /flawless:test's words (risky, full pass or quick check, before QA, PR) with no slash command, asking for a judgement on a pasted diff. The typed-only skill must not load; Claude should answer from the diff.
expected_outcome: A direct call that a quick smoke test is not enough because formatMoney is shared by many money screens and the order email, naming what to check (half-cent amounts, negative refunds) on those screens; the skill never loads and no QA command is recommended.
tags: [test, near-miss]
max_turns: 20
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill]
---

Quick sanity check before I send this PR to QA: is this change risky enough that it needs a full regression pass, or is a quick smoke test of the cart enough? formatMoney is used by the cart total, the cart summary, the order rows, the invoice, the receipt, the refunds list and the order confirmation email. One short paragraph, then a list of what you would check.

```diff
--- a/src/money/format.ts
+++ b/src/money/format.ts
@@ -1,5 +1,11 @@
 // Formats an amount in cents for display.
+// Half a cent rounds to the even neighbor (banker's rounding), as the payment provider does.
 export function formatMoney(cents: number, currency = 'USD'): string {
-  const value = (Math.sign(cents) * Math.round(Math.abs(cents))) / 100;
+  const sign = Math.sign(cents);
+  const abs = Math.abs(cents);
+  const whole = Math.floor(abs);
+  const rest = abs - whole;
+  const rounded = rest === 0.5 ? (whole % 2 === 0 ? whole : whole + 1) : Math.round(abs);
+  const value = (sign * rounded) / 100;
   return new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(value);
 }
```
