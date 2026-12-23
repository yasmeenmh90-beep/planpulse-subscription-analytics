# PlanPulse

[![CI](https://github.com/yasmeenmh90-beep/planpulse-subscription-analytics/actions/workflows/ci.yml/badge.svg)](https://github.com/yasmeenmh90-beep/planpulse-subscription-analytics/actions/workflows/ci.yml)

**Know who to call before they cancel.** PlanPulse runs billing for a subscription business, tracks its recurring revenue, and lists the accounts that need attention, with the reason for each.

![Overview: recurring revenue and the accounts to contact](docs/screenshots/02-overview.png)

Next.js 16 · React 19 · TypeScript · PostgreSQL 16 · Drizzle ORM · Zod · Recharts · Tailwind CSS · Vitest · Playwright · Docker

## The problem

Small subscription companies keep plans, invoices and usage in different places. Revenue is added up by hand, and lost customers are noticed after they leave. PlanPulse gives the head of revenue one place to see what changed and who to contact this week.

## Highlights

- **A real billing engine.** Trials, monthly and annual plans, seats, usage overage, prorated changes, account credit, payment retries and cancellation. A late or repeated run never bills a period twice.
- **Revenue figures you can check.** Every change in monthly recurring revenue (MRR) goes into an append-only ledger, and the total agrees to the cent across four separate calculations.
- **Four roles, enforced by the API.** 31 endpoint and method pairs are tested signed out and as every role.
- **An audit log the database protects.** Triggers refuse edits and deletes.
- **Measured, then improved.** The retention query went from 559 ms to 11.5 ms at ten times the demo data.
- **101 automated tests,** including accessibility checks in light and dark themes.

Payments are simulated. No card details are stored.

## Screens

| | |
|---|---|
| ![Dark theme](docs/screenshots/12-overview-dark.png) Dark theme | ![Trends](docs/screenshots/03-trends.png) What moved revenue |
| ![Customer page](docs/screenshots/06-customer.png) One customer: plan, usage, invoices | ![Plan change](docs/screenshots/07-plan-change-preview.png) The exact charge, shown before confirming |
| ![Billing activity](docs/screenshots/09-billing.png) Billing runs and data checks | ![Retention](docs/screenshots/04-retention.png) Retention by first paid month |

## How it fits together

```mermaid
flowchart LR
  UI["React pages"] --> API["REST API<br/>session, role, validation"]
  Cron["Hourly scheduler"] --> Engine["Billing engine"]
  API --> Engine
  API --> Analytics["Analytics"]
  Engine --> DB[("PostgreSQL")]
  Analytics --> DB
```

The reasoning behind each choice is in [Architecture](docs/ARCHITECTURE.md).

## Run it

```bash
git clone https://github.com/yasmeenmh90-beep/planpulse-subscription-analytics.git
```

```bash
cd planpulse-subscription-analytics
```

### With Docker

```bash
docker compose up --build -d
```

```bash
docker compose run --rm migrate npm run db:seed
```

Open http://localhost:3100. If that port is taken, choose another: `APP_PORT=3200 docker compose up -d`.

### With Node.js

You need Node.js 20.9 or newer (22 recommended) and PostgreSQL 16.

1. Create the databases. Run this as a PostgreSQL superuser:

   ```bash
   psql -U postgres -c "create role planpulse login password 'planpulse'" -c "create database planpulse owner planpulse" -c "create database planpulse_test owner planpulse" -c "create database planpulse_e2e owner planpulse"
   ```

2. Install and configure:

   ```bash
   npm ci
   ```

   ```bash
   cp .env.example .env
   ```

3. Create the tables and load demo data (about 10 seconds):

   ```bash
   npm run db:setup
   ```

4. Start it:

   ```bash
   npm run dev
   ```

   Open http://localhost:3000.

### Sign in

The password is `SEED_PASSWORD` from `.env`, which is `PlanPulse-demo-1` unless you change it.

| Email | Role | Can do |
|---|---|---|
| admin@planpulse.example | Admin | Everything, including plans, team and the audit log |
| billing@planpulse.example | Billing manager | Subscriptions, invoices, billing runs, analytics |
| support@planpulse.example | Support agent | Customer details and usage. No analytics |
| analyst@planpulse.example | Analyst | Read-only, plus analytics and exports |

## Commands

| Command | Purpose |
|---|---|
| `npm run check` | Type check, lint, unit and integration tests |
| `npm run test:e2e` | Production build, then browser tests. First time: `npx playwright install chromium` |
| `npm run db:seed -- --reset` | **Erases all data** and reloads the demo |
| `npm run db:generate` | Create a migration after editing `src/server/db/schema.ts` |
| `npm run billing:run` | Run due billing once, for use from cron |
| `npm run admin:create` | Create the first admin from `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` |
| `npm run bench` | Time the dashboard queries at 10x data. Needs a `planpulse_bench` database |

The test suites erase the databases they use. They refuse any database whose name does not contain `test` or `e2e`.

## Deploy

1. Provide PostgreSQL and set the variables in `.env.example`. For anything public: `COOKIE_SECURE=true`, `BILLING_TEST_CLOCK=false`, `SHOW_DEMO_LOGINS=false`, and `APP_ORIGIN` set to the exact public address.
2. Run `npm run db:migrate`, then `npm run admin:create`. Do not seed.
3. Run `npm run build` and `npm start`, or build the Docker `app` target.
4. Run billing at least once a day, using either `npm run billing:run` or the endpoint:

   ```bash
   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-host/api/v1/billing/run
   ```

`GET /api/v1/health` returns 200 when the app can reach its database.

## Find your way around

```
drizzle/                 SQL migrations
scripts/                 migrate, seed, billing run, benchmark
src/app/(app)/           pages
src/app/api/v1/          REST endpoints, one small file each
src/lib/                 rules shared by server and browser: permissions, billing arithmetic, request schemas
src/server/services/     billing engine, analytics and the rest of the business logic
tests/                   unit, integration, e2e
docs/                    see below
```

| Document | Read it for |
|---|---|
| [Requirements](docs/REQUIREMENTS.md) | Stakeholder, scope, success measures, and each brief requirement mapped to evidence |
| [Architecture](docs/ARCHITECTURE.md) | Structure, data model, billing rules, decisions and trade-offs |
| [Metrics](docs/METRICS.md) | How every figure is defined |
| [API](docs/API.md) | Endpoints, access and errors |
| [Test evidence](docs/TEST_EVIDENCE.md) | What was tested, results, benchmark, bugs found |
| [User guide](docs/USER_GUIDE.md) | Everyday tasks and a ten-minute demo script |
| [Limits and roadmap](docs/LIMITS_AND_ROADMAP.md) | Known gaps and what production needs |
| [Viva notes](docs/VIVA_NOTES.md) | Starting points for the interview questions |
| [Presentation](docs/PlanPulse-presentation.pptx) | Ten slides with speaker notes |

## Troubleshooting

- **"This request came from another site"**: `APP_ORIGIN` must match the address in the browser, port included.
- **Sign-in succeeds but returns to the sign-in page**: `COOKIE_SECURE=true` needs HTTPS. Set it to `false` for plain HTTP on a local network.
- **"Too many failed sign-ins"**: wait 15 minutes, or reseed the demo.

## Limits

This is an MVP. It has no real payments, refunds or taxes, and serves one company per deployment. The full list and the plan for production are in [Limits and roadmap](docs/LIMITS_AND_ROADMAP.md).

Built for the Arrowstack Full Stack Development internship, Project 3. Developed with help from Claude Code.
