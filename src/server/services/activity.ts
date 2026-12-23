import { and, asc, count, desc, eq, ilike, type SQL } from "drizzle-orm";
import type { z } from "zod";
import type { auditQuery, eventQuery, invoiceQuery, usageQuery } from "@/lib/schemas";
import { getDb, schema } from "../db";
import { notFound } from "../http/errors";

const { invoices, invoiceLines, payments, customers, billingEvents, auditLogs, usageRecords, subscriptions } = schema;
type Page = { page: number; pageSize: number };
const window = (q: Page) => [q.pageSize, (q.page - 1) * q.pageSize] as const;

export async function listInvoices(q: z.output<typeof invoiceQuery>) {
  const where = and(q.status && eq(invoices.status, q.status), q.customerId ? eq(invoices.customerId, q.customerId) : undefined);
  const [limit, offset] = window(q);
  const db = getDb();
  const items = await db.select({
    id: invoices.id, number: invoices.number, customerId: invoices.customerId, customerName: customers.name, reason: invoices.reason, status: invoices.status,
    totalCents: invoices.totalCents, issuedAt: invoices.issuedAt, paidAt: invoices.paidAt, nextAttemptAt: invoices.nextAttemptAt, attemptCount: invoices.attemptCount,
  }).from(invoices).innerJoin(customers, eq(customers.id, invoices.customerId)).where(where)
    .orderBy(desc(invoices.issuedAt), desc(invoices.number)).limit(limit).offset(offset);
  const [t] = await db.select({ n: count() }).from(invoices).where(where);
  return { items, page: q.page, pageSize: q.pageSize, total: t!.n };
}

export async function getInvoice(id: string) {
  const db = getDb();
  const [row] = await db.select({ invoice: invoices, customerName: customers.name, customerEmail: customers.email })
    .from(invoices).innerJoin(customers, eq(customers.id, invoices.customerId)).where(eq(invoices.id, id));
  if (!row) throw notFound("Invoice");
  const lines = await db.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id)).orderBy(asc(invoiceLines.position));
  const attempts = await db.select().from(payments).where(eq(payments.invoiceId, id)).orderBy(asc(payments.attemptedAt));
  return { ...row, lines, payments: attempts };
}

export async function listEvents(q: z.output<typeof eventQuery>) {
  const where = and(q.type ? eq(billingEvents.type, q.type) : undefined, q.customerId ? eq(billingEvents.customerId, q.customerId) : undefined);
  const [limit, offset] = window(q);
  const db = getDb();
  const items = await db.select({
    id: billingEvents.id, type: billingEvents.type, occurredAt: billingEvents.occurredAt, data: billingEvents.data,
    customerId: billingEvents.customerId, customerName: customers.name, invoiceId: billingEvents.invoiceId,
  }).from(billingEvents).innerJoin(customers, eq(customers.id, billingEvents.customerId)).where(where)
    .orderBy(desc(billingEvents.occurredAt), desc(billingEvents.seq)).limit(limit).offset(offset);
  const [t] = await db.select({ n: count() }).from(billingEvents).where(where);
  return { items, page: q.page, pageSize: q.pageSize, total: t!.n };
}

export async function listUsage(q: z.output<typeof usageQuery>) {
  const where = q.customerId ? eq(subscriptions.customerId, q.customerId) : undefined;
  const [limit, offset] = window(q);
  const db = getDb();
  const base = () => db.select({
    id: usageRecords.id, quantity: usageRecords.quantity, occurredAt: usageRecords.occurredAt, idempotencyKey: usageRecords.idempotencyKey,
    customerId: customers.id, customerName: customers.name,
  }).from(usageRecords).innerJoin(subscriptions, eq(subscriptions.id, usageRecords.subscriptionId)).innerJoin(customers, eq(customers.id, subscriptions.customerId));
  const items = await base().where(where).orderBy(desc(usageRecords.occurredAt), desc(usageRecords.id)).limit(limit).offset(offset);
  const [t] = await db.select({ n: count() }).from(usageRecords).innerJoin(subscriptions, eq(subscriptions.id, usageRecords.subscriptionId)).where(where);
  return { items, page: q.page, pageSize: q.pageSize, total: t!.n };
}

export async function listAudit(q: z.output<typeof auditQuery>) {
  const where = and(...([
    q.action && eq(auditLogs.action, q.action), q.entityType && eq(auditLogs.entityType, q.entityType), q.entityId && eq(auditLogs.entityId, q.entityId),
    q.actor && ilike(auditLogs.actorEmail, `%${q.actor.replace(/[\\%_]/g, "\\$&")}%`),
  ].filter(Boolean) as SQL[]));
  const [limit, offset] = window(q);
  const db = getDb();
  const items = await db.select().from(auditLogs).where(where).orderBy(desc(auditLogs.at), desc(auditLogs.seq)).limit(limit).offset(offset);
  const [t] = await db.select({ n: count() }).from(auditLogs).where(where);
  return { items, page: q.page, pageSize: q.pageSize, total: t!.n };
}
