import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { schema } from "@/server/db";
import { integrity } from "@/server/services/analytics";
import * as engine from "@/server/services/billing-engine";
import { at, customer, db, invoicesOf, makeCustomer, movementsOf, reset, subs, subscribe, tx } from "./helpers";

let plans: Record<string, engine.Plan>;
beforeEach(async () => { plans = await reset(); });
const starter = () => plans["starter-monthly"]!.id;
const growth = () => plans["growth-monthly"]!.id;

describe("subscribing and renewing", () => {
  it("charges at once without a trial and records new MRR", async () => {
    const c = await makeCustomer();
    const s = await subscribe(c.id, growth(), at("2026-01-31"), 2);
    expect(s).toMatchObject({ status: "active", currentPeriodEnd: at("2026-02-28") });
    expect(await invoicesOf(c.id)).toMatchObject([{ status: "paid", totalCents: 9800, reason: "cycle" }]);
    expect(await movementsOf(c.id)).toMatchObject([{ type: "new", deltaCents: 9800 }]);
  });

  it("catches up several missed periods, each dated when it was due", async () => {
    const c = await makeCustomer();
    await subscribe(c.id, starter(), at("2026-01-31"));
    await engine.runBilling(at("2026-05-01"));
    expect((await invoicesOf(c.id)).map((i) => i.issuedAt.toISOString().slice(0, 10))).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("never bills a period twice, even when runs overlap", async () => {
    const ids = [];
    for (let i = 0; i < 8; i++) { const c = await makeCustomer(); ids.push(c.id); await subscribe(c.id, starter(), at("2026-01-10")); }
    await Promise.all([1, 2, 3, 4].map(() => engine.runBilling(at("2026-02-11"))));
    await engine.runBilling(at("2026-02-11"));
    for (const id of ids) expect(await invoicesOf(id)).toHaveLength(2);
    expect((await integrity()).ok).toBe(true);
  });

  it("bills the first period when a trial ends and counts no MRR before that", async () => {
    const c = await makeCustomer();
    await subscribe(c.id, growth(), at("2026-01-01"), 1, false);
    await engine.runBilling(at("2026-01-14"));
    expect(await movementsOf(c.id)).toHaveLength(0);
    await engine.runBilling(at("2026-01-16"));
    expect((await invoicesOf(c.id))[0]).toMatchObject({ totalCents: 4900, periodStart: at("2026-01-15"), periodEnd: at("2026-02-15") });
    expect(await movementsOf(c.id)).toMatchObject([{ type: "new", occurredAt: at("2026-01-15") }]);
  });

  it("ends a trial canceled early without an invoice, and gives no second trial", async () => {
    const c = await makeCustomer();
    const s = await subscribe(c.id, growth(), at("2026-01-01"), 1, false);
    await tx((t) => engine.cancelSubscription(t, s.id, { when: "period_end", reason: "other" }, at("2026-01-05")));
    await engine.runBilling(at("2026-02-01"));
    expect(await invoicesOf(c.id)).toHaveLength(0);
    expect(await movementsOf(c.id)).toHaveLength(0);
    expect((await subscribe(c.id, growth(), at("2026-02-02"), 1, false)).status).toBe("active");
  });
});

describe("usage", () => {
  const use = (customerId: string, quantity: number, when: string, key: string, now = when) => tx((t) => engine.recordUsage(t, { customerId, quantity, occurredAt: at(when), idempotencyKey: key }, at(now)));

  it("adds overage from the finished period to the next invoice", async () => {
    const c = await makeCustomer();
    await subscribe(c.id, starter(), at("2026-01-01"));
    await use(c.id, 9_000, "2026-01-05", "a");
    await use(c.id, 2_500, "2026-01-20", "b"); // 1,500 over: two started blocks
    await engine.runBilling(at("2026-02-02"));
    expect((await invoicesOf(c.id))[1]!.totalCents).toBe(1900 + 2 * 150);
  });

  it("ignores a repeated key and refuses the same key with other data", async () => {
    const c = await makeCustomer();
    await subscribe(c.id, starter(), at("2026-01-01"));
    expect((await use(c.id, 10, "2026-01-05", "k")).duplicate).toBe(false);
    expect((await use(c.id, 10, "2026-01-05", "k")).duplicate).toBe(true);
    await expect(use(c.id, 11, "2026-01-05", "k")).rejects.toMatchObject({ code: "idempotency_mismatch" });
    expect(await db().select().from(schema.usageRecords)).toHaveLength(1);
  });

  it("counts simultaneous sends of one key once", async () => {
    const c = await makeCustomer();
    await subscribe(c.id, starter(), at("2026-01-01"));
    const r = await Promise.all(Array.from({ length: 5 }, () => use(c.id, 10, "2026-01-05", "same")));
    expect(r.filter((x) => !x.duplicate)).toHaveLength(1);
  });

  it("refuses usage dated in the future or in a period already invoiced", async () => {
    const c = await makeCustomer();
    await subscribe(c.id, starter(), at("2026-01-01"));
    await expect(use(c.id, 5, "2026-01-09", "f", "2026-01-08")).rejects.toMatchObject({ status: 422 });
    await expect(use(c.id, 5, "2026-01-20", "l", "2026-02-03")).rejects.toMatchObject({ status: 422 });
  });
});

describe("failed payments", () => {
  it("retries on days 3, 8 and 15, then writes off and ends the subscription", async () => {
    const c = await makeCustomer("declined");
    expect((await subscribe(c.id, starter(), at("2026-01-01"))).status).toBe("past_due");
    await engine.runBilling(at("2026-01-15"));
    expect((await invoicesOf(c.id))[0]).toMatchObject({ status: "open", attemptCount: 3, nextAttemptAt: at("2026-01-16") });
    await engine.runBilling(at("2026-01-17"));
    expect((await invoicesOf(c.id))[0]).toMatchObject({ status: "uncollectible", attemptCount: 4 });
    expect((await subs(c.id))[0]).toMatchObject({ status: "canceled", cancelReason: "payment_failed", canceledAt: at("2026-01-16") });
    expect((await movementsOf(c.id)).map((m) => m.deltaCents)).toEqual([1900, -1900]);
    expect((await integrity()).ok).toBe(true);
  });

  it("recovers when a retry succeeds", async () => {
    const c = await makeCustomer("insufficient_funds");
    await subscribe(c.id, starter(), at("2026-01-01"));
    await engine.runBilling(at("2026-01-04T12:00:01.000Z"));
    expect((await invoicesOf(c.id))[0]).toMatchObject({ status: "paid", paidAt: at("2026-01-04") });
    expect((await subs(c.id))[0]!.status).toBe("active");
  });

  it("lets a manual retry fail without using up an automatic attempt", async () => {
    const c = await makeCustomer("declined");
    await subscribe(c.id, starter(), at("2026-01-01"));
    const [inv] = await invoicesOf(c.id);
    expect(await tx((t) => engine.retryInvoice(t, inv!.id, at("2026-01-02")))).toMatchObject({ status: "open", attemptCount: 1, nextAttemptAt: at("2026-01-04") });
    await db().update(schema.customers).set({ card: "ok" }).where(eq(schema.customers.id, c.id));
    expect((await tx((t) => engine.retryInvoice(t, inv!.id, at("2026-01-02")))).status).toBe("paid");
    await expect(tx((t) => engine.retryInvoice(t, inv!.id, at("2026-01-02")))).rejects.toMatchObject({ code: "invoice_closed" });
  });

  it("keeps new subscriptions blocked while old invoices are open", async () => {
    const c = await makeCustomer("declined");
    const s = await subscribe(c.id, starter(), at("2026-01-01"));
    await tx((t) => engine.cancelSubscription(t, s.id, { when: "now", reason: "other" }, at("2026-01-02")));
    await expect(subscribe(c.id, starter(), at("2026-01-02"))).rejects.toMatchObject({ code: "open_invoices" });
    const [inv] = await invoicesOf(c.id);
    await tx((t) => engine.voidInvoice(t, inv!.id, at("2026-01-02")));
    expect((await subscribe(c.id, growth(), at("2026-01-02"))).status).toBe("past_due");
    expect((await movementsOf(c.id)).map((m) => m.type)).toEqual(["new", "churn", "reactivation"]);
  });
});

describe("plan changes", () => {
  it("charges the prorated difference on an upgrade, exactly as previewed", async () => {
    const c = await makeCustomer();
    const s = await subscribe(c.id, starter(), at("2026-04-01"));
    const input = { planId: growth(), seats: 1 };
    const quote = await tx((t) => engine.previewChange(t, s.id, input, at("2026-04-16")));
    expect(quote).toMatchObject({ creditCents: 950, chargeCents: 2450, dueNowCents: 1500 });
    await tx((t) => engine.changeSubscription(t, s.id, input, at("2026-04-16")));
    expect((await invoicesOf(c.id))[1]).toMatchObject({ totalCents: quote.dueNowCents, status: "paid", reason: "plan_change" });
    expect((await movementsOf(c.id))[1]).toMatchObject({ type: "expansion", deltaCents: 3000 });
    expect((await customer(c.id)).creditCents).toBe(0);
  });

  it("turns a downgrade into credit that the next invoice uses", async () => {
    const c = await makeCustomer();
    const s = await subscribe(c.id, growth(), at("2026-04-01"));
    await tx((t) => engine.changeSubscription(t, s.id, { planId: starter(), seats: 1 }, at("2026-04-16")));
    expect((await customer(c.id)).creditCents).toBe(1500);
    await engine.runBilling(at("2026-05-02"));
    expect((await invoicesOf(c.id)).at(-1)).toMatchObject({ totalCents: 400, status: "paid" });
    expect((await customer(c.id)).creditCents).toBe(0);
    expect((await integrity()).ok).toBe(true);
  });

  it("starts a new period when moving from monthly to annual", async () => {
    const c = await makeCustomer();
    const s = await subscribe(c.id, growth(), at("2026-04-01"));
    const next = await tx((t) => engine.changeSubscription(t, s.id, { planId: plans["growth-annual"]!.id, seats: 1 }, at("2026-04-16")));
    expect(next).toMatchObject({ currentPeriodStart: at("2026-04-16"), currentPeriodEnd: at("2027-04-16") });
    expect((await invoicesOf(c.id))[1]!.totalCents).toBe(49_000 - 2450);
  });

  it("refuses changes while past due, while canceling, to an archived plan, or to nothing new", async () => {
    const bad = await subscribe((await makeCustomer("declined")).id, starter(), at("2026-04-01"));
    const change = (id: string, planId: string, seats = 1) => tx((t) => engine.changeSubscription(t, id, { planId, seats }, at("2026-04-02")));
    await expect(change(bad.id, growth())).rejects.toMatchObject({ code: "payment_overdue" });
    const ok = await subscribe((await makeCustomer()).id, starter(), at("2026-04-01"));
    await expect(change(ok.id, starter())).rejects.toMatchObject({ status: 422 });
    await db().update(schema.plans).set({ active: false }).where(eq(schema.plans.id, growth()));
    await expect(change(ok.id, growth())).rejects.toMatchObject({ status: 422 });
    await tx((t) => engine.cancelSubscription(t, ok.id, { when: "period_end", reason: "other" }, at("2026-04-02")));
    await expect(change(ok.id, starter(), 5)).rejects.toMatchObject({ code: "cancel_scheduled" });
  });
});

describe("canceling", () => {
  it("keeps MRR until the period ends, and can be withdrawn", async () => {
    const c = await makeCustomer();
    const s = await subscribe(c.id, starter(), at("2026-04-01"));
    const cancel = () => tx((t) => engine.cancelSubscription(t, s.id, { when: "period_end", reason: "too_expensive" }, at("2026-04-05")));
    await cancel();
    await tx((t) => engine.resumeSubscription(t, s.id, at("2026-04-06")));
    await cancel();
    expect(await movementsOf(c.id)).toHaveLength(1);
    await engine.runBilling(at("2026-06-01"));
    expect(await invoicesOf(c.id)).toHaveLength(1);
    expect((await movementsOf(c.id))[1]).toMatchObject({ type: "churn", occurredAt: at("2026-05-01") });
  });

  it("bills outstanding overage in a final invoice", async () => {
    const c = await makeCustomer();
    const s = await subscribe(c.id, starter(), at("2026-04-01"));
    await tx((t) => engine.recordUsage(t, { customerId: c.id, quantity: 12_000, idempotencyKey: "x" }, at("2026-04-03")));
    await tx((t) => engine.cancelSubscription(t, s.id, { when: "now", reason: "other" }, at("2026-04-05")));
    expect((await invoicesOf(c.id))[1]).toMatchObject({ reason: "final", totalCents: 300, status: "paid" });
  });
});

describe("guarantees held by the database", () => {
  it("refuses edits and deletes on append-only tables", async () => {
    const c = await makeCustomer();
    await subscribe(c.id, starter(), at("2026-04-01"));
    for (const t of [schema.mrrMovements, schema.billingEvents, schema.payments, schema.invoiceLines]) {
      await expect(db().delete(t)).rejects.toMatchObject({ cause: { message: expect.stringContaining("append-only") } });
    }
  });
  it("allows one live subscription per customer when two requests race", async () => {
    const c = await makeCustomer();
    const r = await Promise.allSettled([subscribe(c.id, starter(), at("2026-04-01")), subscribe(c.id, growth(), at("2026-04-01"))]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });
});
