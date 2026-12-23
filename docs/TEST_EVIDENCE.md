# Test evidence

Recorded on 23 December 2026 with Node.js 22.24 and PostgreSQL 16 on Linux. Raw output is in [`docs/evidence`](evidence).

| Suite | Result | Command |
|---|---|---|
| Unit and integration | 93 passed | `npm test` |
| Browser (Chromium) | 8 passed | `npm run test:e2e` |
| Type check and lint | No errors or warnings | `npm run typecheck`, `npm run lint` |

Integration tests call the real route handlers against a real PostgreSQL database. Nothing is mocked except the payment gateway, which is part of the product.

## Edge cases covered

- **Dates:** starts on the 31st, 29 February, year end, several missed periods.
- **Races:** four overlapping billing runs, five identical usage requests at once, two subscriptions started together.
- **Payments:** the full retry schedule, recovery, manual retry, write-off, void.
- **Changes:** upgrade matches its preview, downgrade credit, monthly to annual, changes refused while overdue or canceling.
- **Usage:** duplicate keys, a key reused for different data, future dates, periods already invoiced.
- **Requests:** malformed JSON, oversized body, unknown fields, invalid IDs, duplicate emails, a foreign origin.
- **Access:** 31 endpoint and method pairs, each called signed out and as all four roles.
- **Analytics:** figures checked against a small case worked out by hand, then reconciled over a generated year. A tampered row is detected.
- **Screens:** automated WCAG 2 A and AA checks (axe) on the sign-in page and seven app pages in light and dark themes, and no sideways scrolling at 390 px. Automated checks do not replace testing with a screen reader, which was not done.

## Benchmark

`npm run bench`, with 1,400 customers, 5,422 invoices and 60,535 usage records. Median of 30 runs in the development container; other machines will differ.

| Query | Before | After |
|---|---|---|
| Retention cohorts | 559 ms | **11.5 ms** |
| Overview, 12 months | 26.7 ms | 26.7 ms |
| Accounts to contact | 45.4 ms | 56.7 ms (unchanged code, normal variation) |
| Customer list by MRR | 3.8 ms | 3.6 ms |
| One customer's events | 1.1 ms | 1.2 ms |

The retention query rescanned the ledger for every cell. A join fixed it. The benchmark also drops the secondary indexes for comparison: they made one customer's events 3 times faster and accounts to contact 1.4 times faster, and made no real difference to the rest at this size.

## Bugs found while testing

| Bug | Found by | Fix |
|---|---|---|
| Plan pricing unlocked again once every customer had moved to another plan | Integration test | The lock also checks revenue history |
| Every endpoint without an ID in its path returned 500 in the real server, while tests passed | Running the production build | Handled the missing value, and made the test helper behave like Next.js |
| The Plans page was wider than a phone screen | Browser test | Contained the hidden labels |
| The retention query was slow | Benchmark | Rewritten as a join |

## Reproducibility

- A clean clone was installed, migrated, seeded, tested and built using the README commands.
- The Docker Compose services were started together: migrations ran, the app reported healthy, the scheduler completed a run, seeding and sign-in worked. In the build sandbox the images needed one extra line to trust its network proxy; the committed `Dockerfile` does not contain it.
- GitHub Actions runs the same checks on every push. The badge in the README shows the latest result.
