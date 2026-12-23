/**
 * Times the dashboard queries at about 10x the demo data, with and without the analytics indexes.
 * Uses its own schema-only copy in a database whose name contains "bench", which it erases.
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const url = new URL(process.env.BENCH_DATABASE_URL ?? process.env.DATABASE_URL!);
if (!process.env.BENCH_DATABASE_URL) url.pathname = "/planpulse_bench";
if (!/bench/.test(url.pathname)) throw new Error("BENCH_DATABASE_URL must name a database containing 'bench'.");
process.env.DATABASE_URL = url.toString();

const INDEXES = ["mrr_movements_time_idx", "mrr_movements_customer_idx", "usage_sub_time_idx", "usage_time_idx", "invoices_paid_idx", "invoices_customer_idx", "invoices_issued_idx", "billing_events_time_idx", "billing_events_customer_idx", "subscriptions_customer_idx"];

async function main() {
  const { closeDb, getDb } = await import("../src/server/db");
  const analytics = await import("../src/server/services/analytics");
  const { listCustomers } = await import("../src/server/services/customers");
  const { listEvents } = await import("../src/server/services/activity");
  const { customerQuery, eventQuery } = await import("../src/lib/schemas");
  const { seedHistory, wipe } = await import("./seed-data");
  const db = getDb();
  const now = new Date("2026-06-30T12:00:00Z");
  await migrate(db, { migrationsFolder: "./drizzle" });
  await wipe();
  const t0 = performance.now();
  await seedHistory({ customers: 1400, days: 425, now });
  console.log(`Generated data in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  await db.execute(sql`analyze`);
  const size = (await db.execute(sql`select (select count(*) from customers) customers, (select count(*) from invoices) invoices, (select count(*) from usage_records) usage, (select count(*) from billing_events) events, (select count(*) from mrr_movements) movements`)).rows[0];
  const [one] = (await db.execute(sql`select customer_id from billing_events group by 1 order by count(*) desc limit 1`)).rows as { customer_id: string }[];

  const queries: Record<string, () => Promise<unknown>> = {
    "Overview (12 months)": () => analytics.overview(now, 12),
    "Retention cohorts": () => analytics.cohorts(now, 12),
    "Accounts to contact": () => analytics.accountsAtRisk(now),
    "Customer list, by MRR": () => listCustomers(customerQuery.parse({ sort: "-mrr" })),
    "One customer's events": () => listEvents(eventQuery.parse({ customerId: one!.customer_id })),
  };
  const measure = async () => {
    const out: Record<string, { median: number; p95: number }> = {};
    for (const [name, run] of Object.entries(queries)) {
      for (let i = 0; i < 3; i++) await run();
      const times: number[] = [];
      for (let i = 0; i < 30; i++) { const s = performance.now(); await run(); times.push(performance.now() - s); }
      times.sort((a, b) => a - b);
      out[name] = { median: times[15]!, p95: times[28]! };
    }
    return out;
  };
  const withIdx = await measure();
  const defs = (await db.execute(sql`select indexname, indexdef from pg_indexes where schemaname = 'public'`)).rows as { indexname: string; indexdef: string }[];
  const targets = defs.filter((d) => INDEXES.includes(d.indexname));
  for (const d of targets) await db.execute(sql.raw(`drop index ${d.indexname}`));
  const without = await measure();
  for (const d of targets) await db.execute(sql.raw(d.indexdef));
  console.log("Rows:", size);
  console.table(Object.fromEntries(Object.keys(queries).map((k) => [k, {
    "no index, median ms": +without[k]!.median.toFixed(1), "indexed, median ms": +withIdx[k]!.median.toFixed(1), "indexed, p95 ms": +withIdx[k]!.p95.toFixed(1), speedup: +(without[k]!.median / withIdx[k]!.median).toFixed(1),
  }])));
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
