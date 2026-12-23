# PlanPulse

Subscription analytics for revenue operations. PlanPulse manages plans, customers, usage and simulated billing, then shows what recurring revenue is doing and which accounts need a call.

Built as the Arrowstack Full Stack Development capstone, Project 3: Subscription Analytics SaaS MVP.

![Overview page](docs/screenshots/02-overview.png)

## What it does

- **Billing engine:** trials, monthly and annual plans, seats, usage overage, prorated changes, account credit, failed-payment retries and cancellation. The payment gateway is simulated and no card data is stored.
- **Analytics:** MRR and what moved it, churn, net revenue retention, trial conversion, cash collected, retention by cohort, and a list of accounts to contact with the reason for each.
- **Control:** four roles enforced by the API, an audit log the database refuses to edit, and data checks that compare tables which must agree.

Stack: Next.js 16 (App Router, Node.js runtime), React 19, TypeScript, PostgreSQL 16, Drizzle ORM, Zod, Recharts, Tailwind CSS, Vitest, Playwright.

## Run it

### With Docker

```bash
docker compose up --build -d
```

```bash
docker compose run --rm migrate npm run db:seed
```

Open http://localhost:3000.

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
