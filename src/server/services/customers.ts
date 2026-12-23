import { and, asc, count, desc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { mrrCents, overage } from "@/lib/billing-math";
import type { customerCreate, customerPatch, customerQuery } from "@/lib/schemas";
import { getDb, schema } from "../db";
import { audit, type Ctx } from "../audit";
import { conflict, notFound } from "../http/errors";
import { liveSubscription, lockCustomer, usageBetween } from "./billing-engine";

const { customers, subscriptions, plans, invoices } = schema;

/** SQL twin of mrrCents() in lib/billing-math. An integration test keeps the two in agreement. */
export const mrrSql = sql<number>`case when ${subscriptions.status} in ('active','past_due') then
  case when ${plans.interval} = 'year' then round(${plans.priceCents} * ${subscriptions.seats} / 12.0) else ${plans.priceCents} * ${subscriptions.seats} end
  else 0 end`.mapWith(Number);

const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

export async function listCustomers(q: z.output<typeof customerQuery>) {
  const db = getDb();
  // The most recent subscription represents the customer, live ones first.
  const latest = db.selectDistinctOn([subscriptions.customerId], {
    customerId: subscriptions.customerId, status: subscriptions.status, planId: subscriptions.planId,
    seats: subscriptions.seats, cancelAtPeriodEnd: subscriptions.cancelAtPeriodEnd,
    planName: sql<string>`${plans.name}`.as("plan_name"), mrr: sql<number>`${mrrSql}`.as("mrr"),
  }).from(subscriptions).innerJoin(plans, eq(plans.id, subscriptions.planId))
    .orderBy(subscriptions.customerId, sql`(${subscriptions.status} = 'canceled')`, desc(subscriptions.startedAt)).as("latest");

  const where: (SQL | undefined)[] = [q.archived === "true" ? isNotNull(customers.archivedAt) : isNull(customers.archivedAt)];
  if (q.q) { const like = `%${escapeLike(q.q)}%`; where.push(or(ilike(customers.name, like), ilike(customers.email, like))); }
  if (q.status === "none") where.push(isNull(latest.customerId));
  else if (q.status) where.push(eq(latest.status, q.status));
  if (q.planId) where.push(eq(latest.planId, q.planId));
  const order = { name: asc(sql`lower(${customers.name})`), "-createdAt": desc(customers.createdAt), "-mrr": sql`${latest.mrr} desc nulls last` }[q.sort];

  const items = await db.select({
    id: customers.id, name: customers.name, email: customers.email, country: customers.country, createdAt: customers.createdAt,
    status: latest.status, planName: latest.planName, seats: latest.seats, cancelAtPeriodEnd: latest.cancelAtPeriodEnd,
    mrrCents: sql<number>`coalesce(${latest.mrr}, 0)`.mapWith(Number),
  }).from(customers).leftJoin(latest, eq(latest.customerId, customers.id)).where(and(...where))
    .orderBy(order, asc(customers.id)).limit(q.pageSize).offset((q.page - 1) * q.pageSize);
  const [t] = await db.select({ n: count() }).from(customers).leftJoin(latest, eq(latest.customerId, customers.id)).where(and(...where));
  return { items, page: q.page, pageSize: q.pageSize, total: t!.n };
}

export async function getCustomer(id: string, now: Date) {
  const db = getDb();
  const [customer] = await db.select().from(customers).where(eq(customers.id, id));
  if (!customer) throw notFound("Customer");
  const history = await db.select({ sub: subscriptions, plan: plans }).from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId)).where(eq(subscriptions.customerId, id)).orderBy(desc(subscriptions.startedAt));
  const live = history.find((h) => h.sub.status !== "canceled");
  let current = null;
  if (live) {
    const { sub, plan } = live;
    const used = await usageBetween(db, sub.id, sub.currentPeriodStart, now < sub.currentPeriodEnd ? now : sub.currentPeriodEnd);
    const o = overage(plan, used);
    current = {
      ...sub, plan, mrrCents: sub.status === "trialing" ? 0 : mrrCents(plan, sub.seats),
      usage: { used, included: plan.includedUnits, overageUnits: o.units, overageCents: sub.status === "trialing" ? 0 : o.cents },
    };
  }
  const [open] = await db.select({ n: count(), cents: sql<number>`coalesce(sum(${invoices.totalCents}), 0)`.mapWith(Number) })
    .from(invoices).where(and(eq(invoices.customerId, id), eq(invoices.status, "open")));
  return {
    customer, subscription: current, openInvoices: open!,
    pastSubscriptions: history.filter((h) => h.sub.status === "canceled").map(({ sub, plan }) => ({
      id: sub.id, planName: plan.name, seats: sub.seats, startedAt: sub.startedAt, canceledAt: sub.canceledAt, cancelReason: sub.cancelReason,
    })),
  };
}

export async function createCustomer(ctx: Ctx, input: z.output<typeof customerCreate>, at: Date) {
  return getDb().transaction(async (tx) => {
    const [c] = await tx.insert(customers).values({ ...input, createdAt: at }).returning();
    await audit(tx, ctx, { action: "customer.created", entityType: "customer", entityId: c!.id, summary: `Added customer ${c!.name}`, after: c });
    return c!;
  });
}

export async function updateCustomer(ctx: Ctx, id: string, { archived, ...patch }: z.output<typeof customerPatch>, at: Date) {
  return getDb().transaction(async (tx) => {
    const before = await lockCustomer(tx, id);
    if (!before) throw notFound("Customer");
    if (archived && (await liveSubscription(tx, id))) throw conflict("has_subscription", "Cancel the live subscription before archiving this customer.");
    const archivedAt = archived === undefined ? before.archivedAt : archived ? (before.archivedAt ?? at) : null;
    const [after] = await tx.update(customers).set({ ...patch, archivedAt }).where(eq(customers.id, id)).returning();
    const verb = archived === true ? "archived" : archived === false && before.archivedAt ? "restored" : "updated";
    await audit(tx, ctx, { action: `customer.${verb}`, entityType: "customer", entityId: id, summary: `${verb[0]!.toUpperCase()}${verb.slice(1)} customer ${after!.name}`, before, after });
    return after!;
  });
}
