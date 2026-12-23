# Architecture

```mermaid
flowchart LR
  UI["React pages"] -->|JSON over HTTPS| R["route() wrapper<br/>origin, session, permission,<br/>validation, errors, log"]
  Cron["Scheduler"] --> E
  R --> S["Services<br/>customers, plans, users"]
  R --> E["Billing engine"]
  R --> A["Analytics"]
  S --> DB[("PostgreSQL")]
  E --> DB
  A --> DB
```

One Next.js application serves the pages and the API. Pages load and change data only through `/api/v1`, so anything the UI can do is available to another client.

Every endpoint goes through `route()` in `src/server/http/route.ts`. Each endpoint has to declare who may call it, because the option is required by the type.

## Data model

```mermaid
erDiagram
  users ||--o{ sessions : has
  customers ||--o{ subscriptions : has
  plans ||--o{ subscriptions : prices
  subscriptions ||--o{ usage_records : records
  subscriptions ||--o{ invoices : bills
  invoices ||--|{ invoice_lines : contains
  invoices ||--o{ payments : attempts
  subscriptions ||--o{ mrr_movements : changes
  customers ||--o{ billing_events : logs
```

Also: `audit_logs`, `login_attempts` and the single-row `billing_clock`.

Rules held by the database, not only by code:

- one live subscription per customer, and one regular invoice per subscription period (partial unique indexes);
- one usage record per idempotency key per subscription;
- no negative prices, totals or credit;
- `audit_logs`, `billing_events`, `mrr_movements`, `payments` and `invoice_lines` reject `UPDATE` and `DELETE`.

The triggers do not stop `TRUNCATE` or a database owner removing them. In production, run the app as a role that does not own the tables.

## Billing rules

| Situation | Rule |
|---|---|
| Renewal | Base price is charged in advance. Overage from the finished period is added |
| Overage | Sold in started blocks of 1,000 units above the allowance, which covers the whole subscription |
| Month ends | A subscription started on the 31st renews on the last day of short months, then returns to the 31st |
| Trial | One per customer. Usage is free, and MRR starts when billing starts |
| Plan or seat change | Immediate. Unused time becomes credit, and the new price is charged for the time left |
| Monthly to annual, or back | Same, but the old period closes and a new one starts today |
| Credit | Used automatically by the next invoice |
| Failed payment | Retried after 3, 5 and 7 more days. The fourth failure writes off the invoice and ends the subscription |
| Manual retry | Does not use up an automatic attempt |
| Cancel now | No refund. Outstanding overage is billed in a final invoice |
| Late usage | Accepted while its billing period is open, refused after |

## How billing stays correct

1. Every billing change locks the customer row first, so changes to one customer happen one at a time.
2. It then calls `catchUp()`, which replays anything already due, oldest first, dated when it was due. A late or missed run gives the same result as a punctual one.
3. The change, events, MRR movement and audit record commit together or not at all.
4. A failure for one customer is reported and does not stop the others.

## Decisions

| Decision | Why | Cost |
|---|---|---|
| Append-only MRR ledger | Any past figure can be recomputed, and there is a second source to check against | Every billing path must record its movement |
| Pricing locks once a plan is used | Old invoices and MRR always match their plan | A price change means a new plan |
| Deterministic fake gateway | Demos and tests repeat exactly | It does not imitate real decline rates |
| Demo data comes from the real engine | The seed is also a 14-month test of the engine | Seeding takes seconds, not milliseconds |
| Simulated billing clock | A month of retries can be shown in a minute | It must be off in production, which is the default |
| Database sessions, not JWT | Deactivating someone or changing their role signs them out at once | One extra query per request |
| One Next.js app, not separate services | One deployment and shared types | API and UI scale together |
| Drizzle with SQL migrations | Migrations are readable SQL and can hold triggers | Less automation than some ORMs |

## Security

- Passwords use scrypt with a random salt. Session tokens are random, and only their SHA-256 hash is stored.
- Cookies are `HttpOnly` and `SameSite=Lax`, and `Secure` in production. Writes with a foreign `Origin` are refused.
- Five failed sign-ins lock an email for 15 minutes. Unknown emails and wrong passwords give the same answer.
- Requests are validated strictly and limited to 64 KB. Queries are parameterised.
- Unexpected errors return a request ID and no detail. The detail goes to the server log.
- CSV text that a spreadsheet would treat as a formula is neutralised.
