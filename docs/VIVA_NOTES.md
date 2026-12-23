# Viva notes

Starting points, not a script. Read the code each answer names so you can defend it, and put the answers in your own words.

**What problem does it solve, and how is success defined?**
A revenue lead needs to know which accounts to contact before they leave. Success has five measures in [Requirements](REQUIREMENTS.md#success-measures). The key one is that MRR agrees to the cent across four calculations.

**Which decision mattered most?**
The append-only MRR ledger. It makes past figures stable and gives an independent check. The cost is that every billing path must write to it. See `recordMovement` in `billing-engine.ts`.

**How was correctness validated?**
A small case worked out by hand, then a generated year reconciled across tables, then a tampered row to prove the check can fail.

**What edge cases and risks were found?**
Double billing when runs overlap, months of different lengths, repeated usage requests, price changes that would rewrite history. The best story is the plan-pricing bug in [Test evidence](TEST_EVIDENCE.md#bugs-found-while-testing).

**What changes at 10x?**
It was measured. One query took 559 ms and now takes 11.5 ms. Billing in parallel comes next, and the per-customer locks already allow it.

**How would you explain it to someone non-technical?**
It is a till and a dashboard for a subscription business. It charges customers on time, chases failed payments, and tells you each week who might be about to leave.

**Questions to expect**
- Why lock the customer row and not the subscription? Credit, invoices and the one-subscription rule belong to the customer.
- Why both an audit log and billing events? One records what people did, the other what billing did.
- Why can preview and charge differ by a cent? Time passes between them, and proration depends on the exact moment.
- What did AI tools contribute? Answer this honestly and follow your programme's rules on disclosure.
