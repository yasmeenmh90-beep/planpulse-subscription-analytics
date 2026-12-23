import { asc, desc, eq } from "drizzle-orm";
import { toCsv } from "@/lib/csv";
import { getDb, schema } from "../db";
import { mrrSql } from "./customers";

const { customers, subscriptions, plans, invoices, mrrMovements } = schema;
const dollars = (c: number) => (c / 100).toFixed(2);
const numeric = (c: number) => Number(dollars(c));

export async function buildExport(name: "customers" | "invoices" | "mrr-movements"): Promise<{ csv: string; rows: number }> {
  const db = getDb();
  if (name === "customers") {
    const data = await db.select({ c: customers, s: subscriptions, plan: plans.name, mrr: mrrSql }).from(customers)
      .leftJoin(subscriptions, eq(subscriptions.customerId, customers.id)).leftJoin(plans, eq(plans.id, subscriptions.planId))
      .orderBy(asc(customers.name), desc(subscriptions.startedAt));
    return out(["customer", "email", "country", "customer_since", "plan", "seats", "subscription_status", "started_at", "canceled_at", "mrr_usd"],
      data.map(({ c, s, plan, mrr }) => [c.name, c.email, c.country, c.createdAt.toISOString(), plan, s?.seats ?? null, s?.status ?? "none", s?.startedAt.toISOString() ?? null, s?.canceledAt?.toISOString() ?? null, numeric(mrr)]));
  }
  if (name === "invoices") {
    const data = await db.select({ i: invoices, name: customers.name }).from(invoices).innerJoin(customers, eq(customers.id, invoices.customerId)).orderBy(asc(invoices.number));
    return out(["invoice", "customer", "reason", "status", "period_start", "period_end", "issued_at", "paid_at", "total_usd"],
      data.map(({ i, name: n }) => [i.number, n, i.reason, i.status, i.periodStart.toISOString(), i.periodEnd.toISOString(), i.issuedAt.toISOString(), i.paidAt?.toISOString() ?? null, numeric(i.totalCents)]));
  }
  const data = await db.select({ m: mrrMovements, name: customers.name, plan: plans.name }).from(mrrMovements)
    .innerJoin(customers, eq(customers.id, mrrMovements.customerId)).innerJoin(plans, eq(plans.id, mrrMovements.planId)).orderBy(asc(mrrMovements.occurredAt));
  return out(["occurred_at", "customer", "plan", "type", "delta_usd"], data.map(({ m, name: n, plan }) => [m.occurredAt.toISOString(), n, plan, m.type, numeric(m.deltaCents)]));
}
function out(headers: string[], data: (string | number | null)[][]) { return { csv: toCsv(headers, data), rows: data.length }; }
