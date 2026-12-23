# API

Base path `/api/v1`. JSON in and out, except CSV exports. Money is in integer cents and dates are ISO 8601 in UTC. Sign in to receive a session cookie.

Roles: **A** admin, **B** billing, **S** support, **N** analyst.

| Method and path | Roles | Purpose |
|---|---|---|
| `POST /auth/login` | public | `{ email, password }` |
| `POST /auth/logout`, `GET /auth/me` | any | End the session; current user and permissions |
| `GET /health` | public | Database check |
| `GET /customers` | A B S N | `q`, `status`, `planId`, `sort` (`name`, `-createdAt`, `-mrr`), `archived`, `page`, `pageSize` |
| `POST /customers`, `PATCH /customers/:id` | A B S | `name`, `email`, `country`, `card`, `notes`. PATCH also takes `archived` |
| `GET /customers/:id` | A B S N | Customer, live subscription, usage and history |
| `GET /plans` | A B S N | All plans |
| `POST /plans`, `PATCH /plans/:id` | A | Pricing fields return 409 once the plan has been used |
| `POST /subscriptions` | A B | `{ customerId, planId, seats, skipTrial }` |
| `POST /subscriptions/:id/preview` | A B | `{ planId, seats }`. Cost of a change, without making it |
| `POST /subscriptions/:id/change` | A B | Same body. Makes the change |
| `POST /subscriptions/:id/cancel` | A B | `{ when: "period_end" or "now", reason }` |
| `POST /subscriptions/:id/resume` | A B | Withdraw a scheduled cancellation |
| `GET /usage` | A B S N | `customerId`, `page`, `pageSize` |
| `POST /usage` | A S | `{ customerId, quantity, idempotencyKey, occurredAt? }`. 201 if new, 200 if already stored |
| `GET /invoices`, `GET /invoices/:id` | A B S N | List takes `status`, `customerId`, paging |
| `POST /invoices/:id/pay` | A B | Retry the card. Returns 200 even if declined, so check `status` |
| `POST /invoices/:id/void` | A B | Stop collecting |
| `GET /billing/events` | A B S N | `type`, `customerId`, paging |
| `POST /billing/run` | A B, scheduler | Run due billing. The scheduler sends `Authorization: Bearer <CRON_SECRET>` |
| `GET /billing/clock` | any | Billing date and last run |
| `POST /billing/clock` | A B | `{ days }`. 409 unless `BILLING_TEST_CLOCK=true` |
| `GET /analytics/overview`, `GET /analytics/cohorts` | A B N | `months`: 3, 6 or 12 |
| `GET /analytics/at-risk` | A B N | Accounts to contact |
| `GET /analytics/integrity` | A B | Cross-table checks |
| `GET /exports/:name` | A B N | CSV: `customers`, `invoices`, `mrr-movements` |
| `GET /audit-logs` | A | `action`, `entityType`, `entityId`, `actor`, paging |
| `GET /users`, `POST /users`, `PATCH /users/:id` | A | Team members |

## Errors

```json
{
  "error": {
    "code": "validation_failed",
    "message": "Check the highlighted fields and try again.",
    "fields": { "email": "Enter a valid email address" },
    "requestId": "5e31b1de-fa87-4f98-9a98-59bc8fa51d82"
  }
}
```

| Status | Meaning |
|---|---|
| 400, 413, 422 | Malformed JSON, body too large, invalid values |
| 401, 403 | Not signed in; role not allowed, or a request from another site |
| 404 | No such record |
| 409 | The request is valid but conflicts with current state, such as `already_subscribed`, `payment_overdue` or `plan_in_use` |
| 429 | Too many failed sign-ins |
| 500, 503 | Unexpected failure; database unreachable |

The request ID also appears in the `X-Request-Id` header, the server log and the audit log.

## Example

```bash
# With Docker, use port 3100 instead of 3000.
curl -c cookies.txt -H "Content-Type: application/json" -d '{"email":"analyst@planpulse.example","password":"PlanPulse-demo-1"}' http://localhost:3000/api/v1/auth/login
```

```bash
curl -b cookies.txt "http://localhost:3000/api/v1/analytics/overview?months=3"
```
