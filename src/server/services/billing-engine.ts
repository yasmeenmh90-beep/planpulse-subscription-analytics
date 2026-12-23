import { and, asc, count, eq, gte, isNotNull, lt, lte, ne, or, sql, sum } from "drizzle-orm";
import {
  addDays, addInterval, baseCharge, chargeCard, mrrCents, nextRetry, overage, prorate, remainingFraction,
} from "@/lib/billing-math";
import { getDb, schema, type Tx } from "../db";
import { conflict, invalid, notFound } from "../http/errors";

const { customers, subscriptions, plans, invoices, invoiceLines, payments, billingEvents, mrrMovements, usageRecords } = schema;

export type Customer = typeof customers.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type Plan = typeof plans.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
type LineKind = (typeof invoiceLines.$inferInsert)["kind"];
interface Line { kind: LineKind; description: string; quantity: number; amountCents: number }

/**
 * Concurrency rule: every function that changes a customer's billing state runs in a
 * transaction that first locks the customer row. Two requests, or a request and the
 * scheduled run, therefore take turns per customer and never see half-applied state.
 */
export async function lockCustomer(tx: Tx, id: string, skipLocked = false): Promise<Customer | null> {
  const q = tx.select().from(customers).where(eq(customers.id, id));
  const [row] = await (skipLocked ? q.for("update", { skipLocked: true }) : q.for("update"));
  return row ?? null;
}

async function emit(tx: Tx, type: string, at: Date, ref: { customerId: string; subscriptionId?: string; invoiceId?: string }, data: Record<string, unknown> = {}) {
  await tx.insert(billingEvents).values({ type, occurredAt: at, ...ref, data });
}

async function recordMovement(tx: Tx, sub: Subscription, planId: string, delta: number, at: Date, kind: "start" | "change" | "churn") {
  if (delta === 0) return;
  let type: (typeof mrrMovements.$inferInsert)["type"];
  if (kind === "churn") type = "churn";
  else if (kind === "change") type = delta > 0 ? "expansion" : "contraction";
  else {
    const [prior] = await tx.select({ n: count() }).from(mrrMovements).where(eq(mrrMovements.customerId, sub.customerId));
    type = prior!.n > 0 ? "reactivation" : "new";
  }
  await tx.insert(mrrMovements).values({ customerId: sub.customerId, subscriptionId: sub.id, planId, type, deltaCents: delta, occurredAt: at });
}

async function getPlan(tx: Tx, id: string): Promise<Plan> {
  // FOR SHARE: a plan's price cannot be edited while a transaction is billing against it.
  const [p] = await tx.select().from(plans).where(eq(plans.id, id)).for("share");
  if (!p) throw notFound("Plan");
  return p;
}
export async function liveSubscription(tx: Tx, customerId: string): Promise<Subscription | null> {
  const [s] = await tx.select().from(subscriptions).where(and(eq(subscriptions.customerId, customerId), ne(subscriptions.status, "canceled")));
  return s ?? null;
}
async function patchSub(tx: Tx, id: string, patch: Partial<typeof subscriptions.$inferInsert>): Promise<Subscription> {
  const [s] = await tx.update(subscriptions).set(patch).where(eq(subscriptions.id, id)).returning();
  return s!;
}

export async function usageBetween(tx: Tx, subId: string, from: Date, to: Date): Promise<number> {
  const [r] = await tx.select({ q: sum(usageRecords.quantity).mapWith(Number) }).from(usageRecords)
    .where(and(eq(usageRecords.subscriptionId, subId), gte(usageRecords.occurredAt, from), lt(usageRecords.occurredAt, to)));
  return r?.q ?? 0;
}

async function overageLines(tx: Tx, sub: Subscription, plan: Plan, until: Date): Promise<Line[]> {
  if (sub.status === "trialing") return [];
  const o = overage(plan, await usageBetween(tx, sub.id, sub.currentPeriodStart, until));
  if (o.cents === 0) return [];
  return [{ kind: "overage", description: `${o.units.toLocaleString("en-US")} units over the ${plan.name} allowance, in blocks of 1,000`, quantity: o.blocks, amountCents: o.cents }];
}
const baseLine = (plan: Plan, seats: number): Line => ({
  kind: "base", description: `${plan.name} (${plan.interval === "month" ? "monthly" : "annual"})`, quantity: seats, amountCents: baseCharge(plan, seats),
});

async function grantCredit(tx: Tx, customerId: string, cents: number) {
  if (cents > 0) await tx.update(customers).set({ creditCents: sql`${customers.creditCents} + ${cents}` }).where(eq(customers.id, customerId));
}

/** Creates an invoice, spends account credit first, then charges the simulated card for what is left. */
async function issueInvoice(tx: Tx, sub: Subscription, reason: Invoice["reason"], lines: Line[], start: Date, end: Date, at: Date): Promise<Invoice> {
  const subtotal = lines.reduce((s, l) => s + l.amountCents, 0);
  const [cust] = await tx.select({ credit: customers.creditCents }).from(customers).where(eq(customers.id, sub.customerId));
  const used = Math.min(cust!.credit, subtotal);
  if (used > 0) {
    await tx.update(customers).set({ creditCents: sql`${customers.creditCents} - ${used}` }).where(eq(customers.id, sub.customerId));
    lines = [...lines, { kind: "credit", description: "Account credit applied", quantity: 1, amountCents: -used }];
  }
  const total = subtotal - used;
  const [inv] = await tx.insert(invoices).values({
    customerId: sub.customerId, subscriptionId: sub.id, reason, periodStart: start, periodEnd: end, issuedAt: at, totalCents: total,
    status: total === 0 ? "paid" : "open", paidAt: total === 0 ? at : null,
  }).returning();
  if (lines.length) await tx.insert(invoiceLines).values(lines.map((l, i) => ({ ...l, invoiceId: inv!.id, position: i })));
  await emit(tx, "invoice.created", at, { customerId: sub.customerId, subscriptionId: sub.id, invoiceId: inv!.id }, { number: inv!.number, totalCents: total, reason });
  return total === 0 ? inv! : attemptPayment(tx, inv!, at, "auto");
}

/**
 * One charge attempt. Automatic failures schedule the next retry and, after the last one,
 * write the invoice off and end the subscription. A failed manual retry leaves that schedule alone.
 */
export async function attemptPayment(tx: Tx, inv: Invoice, at: Date, mode: "auto" | "manual"): Promise<Invoice> {
  const [cust] = await tx.select({ card: customers.card }).from(customers).where(eq(customers.id, inv.customerId));
  const [tries] = await tx.select({ n: count() }).from(payments).where(eq(payments.invoiceId, inv.id));
  const result = chargeCard(cust!.card, tries!.n + 1);
  await tx.insert(payments).values({
    invoiceId: inv.id, amountCents: inv.totalCents, attemptedAt: at,
    status: result.ok ? "succeeded" : "failed", failureCode: result.ok ? null : result.code,
  });
  const ref = { customerId: inv.customerId, subscriptionId: inv.subscriptionId, invoiceId: inv.id };
  const save = async (patch: Partial<typeof invoices.$inferInsert>) =>
    (await tx.update(invoices).set(patch).where(eq(invoices.id, inv.id)).returning())[0]!;

  if (result.ok) {
    const paid = await save({ status: "paid", paidAt: at, nextAttemptAt: null, attemptCount: inv.attemptCount + (mode === "auto" ? 1 : 0) });
    await emit(tx, "invoice.paid", at, ref, { number: inv.number, totalCents: inv.totalCents });
    await clearPastDue(tx, inv.subscriptionId, at);
    return paid;
  }
  if (mode === "manual") {
    await emit(tx, "invoice.payment_failed", at, ref, { number: inv.number, code: result.code, manual: true });
    return inv;
  }
  const attemptCount = inv.attemptCount + 1;
  const retryAt = nextRetry(attemptCount, at);
  await emit(tx, "invoice.payment_failed", at, ref, { number: inv.number, code: result.code, attempt: attemptCount, nextAttemptAt: retryAt?.toISOString() ?? null });
  const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.id, inv.subscriptionId));
  if (retryAt) {
    if (sub!.status === "active") {
      await patchSub(tx, sub!.id, { status: "past_due" });
      await emit(tx, "subscription.past_due", at, { customerId: inv.customerId, subscriptionId: sub!.id });
    }
    return save({ attemptCount, nextAttemptAt: retryAt });
  }
  const written = await save({ attemptCount, nextAttemptAt: null, status: "uncollectible" });
  await emit(tx, "invoice.uncollectible", at, ref, { number: inv.number, totalCents: inv.totalCents });
  if (sub!.status !== "canceled") await endSubscription(tx, sub!, await getPlan(tx, sub!.planId), at, "payment_failed");
  return written;
}

/** past_due ends once nothing is left to collect for the subscription. */
export async function clearPastDue(tx: Tx, subId: string, at: Date) {
  const [open] = await tx.select({ n: count() }).from(invoices).where(and(eq(invoices.subscriptionId, subId), eq(invoices.status, "open")));
  if (open!.n > 0) return;
  const [sub] = await tx.update(subscriptions).set({ status: "active" })
    .where(and(eq(subscriptions.id, subId), eq(subscriptions.status, "past_due"))).returning();
  if (sub) await emit(tx, "subscription.recovered", at, { customerId: sub.customerId, subscriptionId: sub.id });
}

async function endSubscription(tx: Tx, sub: Subscription, plan: Plan, at: Date, reason: string): Promise<Subscription> {
  const ended = await patchSub(tx, sub.id, { status: "canceled", canceledAt: at, cancelReason: reason, cancelAtPeriodEnd: false });
  if (sub.status !== "trialing") await recordMovement(tx, sub, plan.id, -mrrCents(plan, sub.seats), at, "churn");
  await emit(tx, "subscription.canceled", at, { customerId: sub.customerId, subscriptionId: sub.id }, { reason, duringTrial: sub.status === "trialing" });
  return ended;
}

/** The current period has ended: finish the subscription, or bill the next period and any overage from this one. */
async function rollPeriod(tx: Tx, sub: Subscription) {
  const at = sub.currentPeriodEnd;
  const plan = await getPlan(tx, sub.planId);
  const extra = await overageLines(tx, sub, plan, at);
  if (sub.cancelAtPeriodEnd) {
    await endSubscription(tx, sub, plan, at, sub.cancelReason ?? "other");
    if (extra.length) await issueInvoice(tx, sub, "final", extra, sub.currentPeriodStart, at, at);
    return;
  }
  const end = addInterval(at, plan.interval, sub.anchorDay);
  const wasTrial = sub.status === "trialing";
  const next = await patchSub(tx, sub.id, { currentPeriodStart: at, currentPeriodEnd: end, ...(wasTrial ? { status: "active" as const } : {}) });
  if (wasTrial) {
    await recordMovement(tx, sub, plan.id, mrrCents(plan, sub.seats), at, "start");
    await emit(tx, "subscription.trial_converted", at, { customerId: sub.customerId, subscriptionId: sub.id });
  } else {
    await emit(tx, "subscription.renewed", at, { customerId: sub.customerId, subscriptionId: sub.id });
  }
  await issueInvoice(tx, next, "cycle", [baseLine(plan, sub.seats), ...extra], at, end, at);
}

/** Replays everything due for one customer up to `asOf`, oldest first, each step dated when it was due. */
export async function catchUp(tx: Tx, customerId: string, asOf: Date): Promise<number> {
  for (let steps = 0; ; steps++) {
    if (steps > 2000) throw new Error(`Billing did not settle for customer ${customerId}`);
    const sub = await liveSubscription(tx, customerId);
    const [retry] = await tx.select().from(invoices)
      .where(and(eq(invoices.customerId, customerId), eq(invoices.status, "open"), lte(invoices.nextAttemptAt, asOf)))
      .orderBy(asc(invoices.nextAttemptAt)).limit(1);
    const periodDue = sub && sub.currentPeriodEnd <= asOf ? sub.currentPeriodEnd : null;
    if (retry && (!periodDue || retry.nextAttemptAt! <= periodDue)) await attemptPayment(tx, retry, retry.nextAttemptAt!, "auto");
    else if (periodDue) await rollPeriod(tx, sub!);
    else return steps;
  }
}

export interface RunResult { asOf: Date; customersProcessed: number; steps: number; skipped: number; failures: { customerId: string; error: string }[] }

/** Safe to run as often as you like, including in parallel. A failure for one customer never blocks the others. */
export async function runBilling(asOf: Date): Promise<RunResult> {
  const db = getDb();
  const due = await db.selectDistinct({ id: customers.id }).from(customers)
    .leftJoin(subscriptions, and(eq(subscriptions.customerId, customers.id), ne(subscriptions.status, "canceled")))
    .leftJoin(invoices, and(eq(invoices.customerId, customers.id), eq(invoices.status, "open"), isNotNull(invoices.nextAttemptAt)))
    .where(or(lte(subscriptions.currentPeriodEnd, asOf), lte(invoices.nextAttemptAt, asOf)));
  const result: RunResult = { asOf, customersProcessed: 0, steps: 0, skipped: 0, failures: [] };
  for (const { id } of due) {
    try {
      const steps = await db.transaction(async (tx) => ((await lockCustomer(tx, id, true)) ? catchUp(tx, id, asOf) : null));
      if (steps === null) result.skipped++;
      else { result.customersProcessed++; result.steps += steps; }
    } catch (err) {
      console.error(JSON.stringify({ level: "error", msg: "billing failed for customer", customerId: id, err: String(err) }));
      result.failures.push({ customerId: id, error: "Billing failed for this customer. See the server log." });
    }
  }
  return result;
}

export async function startSubscription(tx: Tx, input: { customerId: string; planId: string; seats: number; skipTrial: boolean }, at: Date): Promise<Subscription> {
  const cust = await lockCustomer(tx, input.customerId);
  if (!cust) throw notFound("Customer");
  if (cust.archivedAt) throw conflict("customer_archived", "Restore this customer before starting a subscription.");
  await catchUp(tx, cust.id, at);
  if (await liveSubscription(tx, cust.id)) throw conflict("already_subscribed", "This customer already has a live subscription.");
  const [open] = await tx.select({ n: count() }).from(invoices).where(and(eq(invoices.customerId, cust.id), eq(invoices.status, "open")));
  if (open!.n > 0) throw conflict("open_invoices", "Collect or void this customer's open invoices first.");
  const plan = await getPlan(tx, input.planId);
  if (!plan.active) throw invalid("This plan is archived and cannot be sold.", { planId: "Choose an active plan" });
  // One trial per customer: someone who has subscribed before starts paying straight away.
  const [before] = await tx.select({ n: count() }).from(subscriptions).where(eq(subscriptions.customerId, cust.id));
  const trial = !input.skipTrial && plan.trialDays > 0 && before!.n === 0;
  const trialEnd = trial ? addDays(at, plan.trialDays) : null;
  const anchorDay = (trialEnd ?? at).getUTCDate();
  const [sub] = await tx.insert(subscriptions).values({
    customerId: cust.id, planId: plan.id, seats: input.seats, status: trial ? "trialing" : "active", startedAt: at, trialEnd, anchorDay,
    currentPeriodStart: at, currentPeriodEnd: trialEnd ?? addInterval(at, plan.interval, anchorDay),
  }).returning();
  await emit(tx, "subscription.created", at, { customerId: cust.id, subscriptionId: sub!.id }, { plan: plan.code, seats: input.seats, trialEnd: trialEnd?.toISOString() ?? null });
  if (!trial) {
    await recordMovement(tx, sub!, plan.id, mrrCents(plan, input.seats), at, "start");
    await issueInvoice(tx, sub!, "cycle", [baseLine(plan, input.seats)], at, sub!.currentPeriodEnd, at);
  }
  return reload(tx, sub!.id);
}

/** Loads a subscription for editing: locks its customer and settles anything already due. */
export async function openForChange(tx: Tx, subId: string, at: Date): Promise<Subscription> {
  const [ref] = await tx.select({ customerId: subscriptions.customerId }).from(subscriptions).where(eq(subscriptions.id, subId));
  if (!ref) throw notFound("Subscription");
  await lockCustomer(tx, ref.customerId);
  await catchUp(tx, ref.customerId, at);
  const sub = await reload(tx, subId);
  if (sub.status === "canceled") throw conflict("subscription_ended", "This subscription has already ended.");
  return sub;
}

export interface ChangeQuote { creditCents: number; lines: Line[]; chargeCents: number; balanceCents: number; dueNowCents: number; balanceAfterCents: number; newPeriod: boolean }

/** Prices a change without writing anything. The preview and the change itself both use this, so they cannot disagree. */
async function quoteChange(tx: Tx, sub: Subscription, from: Plan, to: Plan, seats: number, at: Date): Promise<ChangeQuote> {
  const [cust] = await tx.select({ balance: customers.creditCents }).from(customers).where(eq(customers.id, sub.customerId));
  const balanceCents = cust!.balance;
  const newPeriod = from.interval !== to.interval;
  let creditCents = 0;
  let lines: Line[] = [];
  if (sub.status !== "trialing") {
    const p = prorate(baseCharge(from, sub.seats), baseCharge(to, seats), remainingFraction(sub.currentPeriodStart, sub.currentPeriodEnd, at));
    creditCents = p.creditCents;
    // Moving between monthly and annual closes the old period today and starts a fresh one.
    if (newPeriod) lines = [baseLine(to, seats), ...(await overageLines(tx, sub, from, at))];
    else if (p.chargeCents > 0) lines = [{ kind: "proration", description: `${to.name} for the rest of the current period`, quantity: seats, amountCents: p.chargeCents }];
  }
  const chargeCents = lines.reduce((s, l) => s + l.amountCents, 0);
  const available = balanceCents + creditCents;
  return { creditCents, lines, chargeCents, balanceCents, dueNowCents: Math.max(0, chargeCents - available), balanceAfterCents: Math.max(0, available - chargeCents), newPeriod };
}

async function prepareChange(tx: Tx, subId: string, input: { planId: string; seats: number }, at: Date) {
  const sub = await openForChange(tx, subId, at);
  if (sub.planId === input.planId && sub.seats === input.seats) throw invalid("Nothing to change: the plan and seats are the same.");
  if (sub.status === "past_due") throw conflict("payment_overdue", "Settle the overdue invoice before changing the plan.");
  if (sub.cancelAtPeriodEnd) throw conflict("cancel_scheduled", "This subscription is set to cancel. Resume it before changing the plan.");
  const from = await getPlan(tx, sub.planId);
  const to = await getPlan(tx, input.planId);
  if (!to.active && to.id !== from.id) throw invalid("This plan is archived and cannot be sold.", { planId: "Choose an active plan" });
  return { sub, from, to, quote: await quoteChange(tx, sub, from, to, input.seats, at) };
}

export async function previewChange(tx: Tx, subId: string, input: { planId: string; seats: number }, at: Date) {
  const { sub, to, quote } = await prepareChange(tx, subId, input, at);
  return { ...quote, trialing: sub.status === "trialing", newMrrCents: mrrCents(to, input.seats) };
}

/** Changes plan or seats now. Unused time becomes account credit; the new price is charged for the time left. */
export async function changeSubscription(tx: Tx, subId: string, input: { planId: string; seats: number }, at: Date): Promise<Subscription> {
  const { sub, from, to, quote } = await prepareChange(tx, subId, input, at);
  const ref = { customerId: sub.customerId, subscriptionId: sub.id };
  const patch: Partial<typeof subscriptions.$inferInsert> = { planId: to.id, seats: input.seats };
  if (sub.status !== "trialing") {
    await recordMovement(tx, sub, to.id, mrrCents(to, input.seats) - mrrCents(from, sub.seats), at, "change");
    await grantCredit(tx, sub.customerId, quote.creditCents);
    if (quote.newPeriod) {
      const anchorDay = at.getUTCDate();
      Object.assign(patch, { anchorDay, currentPeriodStart: at, currentPeriodEnd: addInterval(at, to.interval, anchorDay) });
    }
  }
  const next = await patchSub(tx, sub.id, patch);
  await emit(tx, "subscription.updated", at, ref, { from: from.code, to: to.code, seatsFrom: sub.seats, seatsTo: input.seats, creditCents: quote.creditCents });
  if (quote.lines.length) await issueInvoice(tx, next, "plan_change", quote.lines, at, next.currentPeriodEnd, at);
  return reload(tx, sub.id);
}

export async function cancelSubscription(tx: Tx, subId: string, input: { when: "period_end" | "now"; reason: string }, at: Date): Promise<Subscription> {
  const sub = await openForChange(tx, subId, at);
  if (input.when === "period_end") {
    if (sub.cancelAtPeriodEnd) throw conflict("cancel_scheduled", "This subscription is already set to cancel.");
    const next = await patchSub(tx, sub.id, { cancelAtPeriodEnd: true, cancelReason: input.reason });
    await emit(tx, "subscription.cancel_scheduled", at, { customerId: sub.customerId, subscriptionId: sub.id }, { reason: input.reason, endsAt: sub.currentPeriodEnd.toISOString() });
    return next;
  }
  const plan = await getPlan(tx, sub.planId);
  const extra = await overageLines(tx, sub, plan, at);
  await endSubscription(tx, sub, plan, at, input.reason);
  if (extra.length) await issueInvoice(tx, sub, "final", extra, sub.currentPeriodStart, at, at);
  return reload(tx, sub.id);
}

export async function resumeSubscription(tx: Tx, subId: string, at: Date): Promise<Subscription> {
  const sub = await openForChange(tx, subId, at);
  if (!sub.cancelAtPeriodEnd) throw conflict("not_canceling", "This subscription is not set to cancel.");
  await emit(tx, "subscription.resumed", at, { customerId: sub.customerId, subscriptionId: sub.id });
  return patchSub(tx, sub.id, { cancelAtPeriodEnd: false, cancelReason: null });
}

async function openInvoice(tx: Tx, invoiceId: string, at: Date): Promise<Invoice> {
  const find = async () => (await tx.select().from(invoices).where(eq(invoices.id, invoiceId)))[0];
  const ref = await find();
  if (!ref) throw notFound("Invoice");
  await lockCustomer(tx, ref.customerId);
  await catchUp(tx, ref.customerId, at);
  const inv = (await find())!;
  if (inv.status !== "open") throw conflict("invoice_closed", `This invoice is already ${inv.status}.`);
  return inv;
}
export async function retryInvoice(tx: Tx, invoiceId: string, at: Date): Promise<Invoice> {
  return attemptPayment(tx, await openInvoice(tx, invoiceId, at), at, "manual");
}
export async function voidInvoice(tx: Tx, invoiceId: string, at: Date): Promise<Invoice> {
  const inv = await openInvoice(tx, invoiceId, at);
  const [v] = await tx.update(invoices).set({ status: "void", nextAttemptAt: null }).where(eq(invoices.id, inv.id)).returning();
  await emit(tx, "invoice.voided", at, { customerId: inv.customerId, subscriptionId: inv.subscriptionId, invoiceId: inv.id }, { number: inv.number, totalCents: inv.totalCents });
  // Credit spent on a voided invoice goes back to the customer.
  const [spent] = await tx.select({ c: sum(invoiceLines.amountCents).mapWith(Number) }).from(invoiceLines)
    .where(and(eq(invoiceLines.invoiceId, inv.id), eq(invoiceLines.kind, "credit")));
  await grantCredit(tx, inv.customerId, -(spent?.c ?? 0));
  await clearPastDue(tx, inv.subscriptionId, at);
  return v!;
}

/** Usage may be reported late, but only while the period it belongs to is still open. */
export async function recordUsage(tx: Tx, input: { customerId: string; quantity: number; occurredAt?: Date; idempotencyKey: string }, now: Date) {
  const cust = await lockCustomer(tx, input.customerId);
  if (!cust) throw notFound("Customer");
  await catchUp(tx, cust.id, now);
  const sub = await liveSubscription(tx, cust.id);
  if (!sub) throw conflict("no_subscription", "This customer has no live subscription to record usage against.");
  const [existing] = await tx.select().from(usageRecords)
    .where(and(eq(usageRecords.subscriptionId, sub.id), eq(usageRecords.idempotencyKey, input.idempotencyKey)));
  const at = input.occurredAt ?? now;
  if (existing) {
    if (existing.quantity !== input.quantity || (input.occurredAt && existing.occurredAt.getTime() !== at.getTime())) {
      throw conflict("idempotency_mismatch", "This key was already used for a different usage record.");
    }
    return { record: existing, duplicate: true };
  }
  if (at > now) throw invalid("Usage cannot be dated in the future.", { occurredAt: "Must not be in the future" });
  if (at < sub.currentPeriodStart) throw invalid("That billing period has already been invoiced.", { occurredAt: "Must fall in the current billing period" });
  const [record] = await tx.insert(usageRecords).values({ subscriptionId: sub.id, quantity: input.quantity, occurredAt: at, idempotencyKey: input.idempotencyKey }).returning();
  return { record: record!, duplicate: false };
}

async function reload(tx: Tx, id: string): Promise<Subscription> {
  return (await tx.select().from(subscriptions).where(eq(subscriptions.id, id)))[0]!;
}
