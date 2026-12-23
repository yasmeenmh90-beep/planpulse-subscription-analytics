# Requirements

## Problem

Small subscription businesses keep plans, invoices and usage in different places. Recurring revenue is assembled by hand, and lost accounts are noticed after they leave.

| | |
|---|---|
| **Primary stakeholder** | Head of revenue operations at a small B2B SaaS company |
| **Other users** | Billing manager, support agent, administrator |
| **Decision enabled** | Which accounts to contact this week to protect recurring revenue |
| **Benefit to measure** | MRR at risk that is recovered before the subscription ends. The app shows the amount at risk; the recovery rate has to be measured in real use |

## Inputs, outputs and constraints

- **Inputs:** plans, customers, subscription actions, usage records, the passing of time.
- **Outputs:** invoices, payment attempts, billing events, MRR movements, dashboard figures, CSV exports, audit records.
- **Constraints:** no real payments or card data, US dollars only, UTC dates, one company per deployment.

**In scope:** everything in the README. **Out of scope:** taxes, refunds, multiple currencies, email, a customer-facing portal, several companies in one deployment.

## Success measures

| # | Measure | Result | Evidence |
|---|---|---|---|
| S1 | MRR agrees to the cent between ledger, plan mix, customer list and formula | Met | `analytics.test.ts`, "agrees on MRR" |
| S2 | A billing period is invoiced once even when four runs overlap | Met | `billing-engine.test.ts`, "never bills a period twice" |
| S3 | Each role is refused everything outside its permissions | Met on 31 endpoint and method pairs | `api.test.ts`, "role-based access" |
| S4 | Dashboard queries take under 200 ms at 10x demo data | Met, slowest median 57 ms | [Benchmark](TEST_EVIDENCE.md#benchmark) |
| S5 | A mentor can run it from the README alone | Met in a clean checkout and in Docker, by the author. An independent run is still worth doing | [Test evidence](TEST_EVIDENCE.md#reproducibility) |

## Brief mapped to evidence

| Brief requirement | Status | Where |
|---|---|---|
| Role-based access | Done | `src/lib/permissions.ts`, enforced in `src/server/http/route.ts` |
| REST API integration | Done | `src/app/api/v1`, used by every page. See [API](API.md) |
| Relational database with migrations | Done | `drizzle/`, `src/server/db/schema.ts` |
| Validation and error handling | Done | `src/lib/schemas.ts`, `src/server/http/errors.ts` |
| Audit-friendly activity records | Done | `src/server/audit.ts`, triggers in `drizzle/0001_append_only_guards.sql`, Audit log page |
| Deployment-ready configuration | Done, not deployed publicly | `Dockerfile`, `docker-compose.yml`, `.env.example`, `.github/workflows/ci.yml` |
| Charts and simulated billing | Done | `src/components/charts.tsx`, `src/server/services/billing-engine.ts` |
| Realistic edge cases | Done | [Test evidence](TEST_EVIDENCE.md#edge-cases-covered) |
| Validation step with retained evidence | Done | [Test evidence](TEST_EVIDENCE.md), `docs/evidence/` |
| Limitations and next improvements | Done | [Limits and roadmap](LIMITS_AND_ROADMAP.md) |
| Presentation or demo | Done | `PlanPulse-presentation.pptx`, demo script in the [user guide](USER_GUIDE.md) |
| Version control | Done | Git history |
| Dated work log | Done | [Work log](WORK_LOG.md) |
| Mentor review (week 3) | **Not done** | Needs your mentor |

## Advanced challenges

| Challenge | Status |
|---|---|
| Measurement with a before and after comparison | Done: retention query, 559 ms to 11.5 ms |
| Additional role and realistic edge cases | Done: four roles, retries, credits, late usage, races |
| Automate a repetitive step | Done: hourly billing run in Docker Compose. The time it saves was not measured |
| Production-readiness roadmap | Done: [Limits and roadmap](LIMITS_AND_ROADMAP.md) |
