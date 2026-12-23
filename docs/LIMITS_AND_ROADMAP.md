# Limits and roadmap

## Known limits

- **Payments are simulated.** No refunds, taxes, invoice PDFs, emails or currencies other than USD.
- **One company per deployment.**
- **Usage is entered by signed-in staff.** There are no API keys for another system to report it.
- **Billing runs customers one at a time.** Fine for thousands, slow for hundreds of thousands.
- **Overage after a mid-period plan change** uses the allowance of the plan in force when the period ends.
- **Canceling after final non-payment** does not bill unpaid overage from that period.
- **Sign-in lockout is per email,** so someone could lock a colleague out for 15 minutes. There is no password reset by email, single sign-on or two-step verification.
- **The content security policy does not restrict scripts.** That needs per-request nonces.
- **Light theme only.** No testing with a screen reader or with real users.
- **`npm audit` reports 4 moderate issues in a development tool** (`drizzle-kit`, through an old `esbuild`). It is not part of the running app. The Docker `tools` image does contain it.

## Roadmap

| Order | Step | Why |
|---|---|---|
| 1 | Connect a payment provider in test mode, with signed webhooks | Replaces the largest simplification |
| 2 | API keys limited to recording usage | Lets the product report its own usage |
| 3 | Run the app as a database role that cannot alter or truncate history | Makes append-only hold against the app itself |
| 4 | Several organisations, separated by row-level security | Needed before serving more than one company |
| 5 | Two-step verification, single sign-on, password reset | Expected for financial data |
| 6 | Error tracking, and an alert when a billing run fails or a data check finds a problem | Problems should reach a person |
| 7 | Backups with a tested restore, and a retention policy for personal data | Governance |

## At ten times the size

Measured at 1,400 customers, the dashboard needs no change. Beyond that, in order: run billing in parallel workers, store monthly MRR totals per customer, partition `usage_records` by month, and add a read replica for analytics.
