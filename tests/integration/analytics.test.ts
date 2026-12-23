import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { schema } from "@/server/db";
import { mrrCents } from "@/lib/billing-math";
import { accountsAtRisk, cohorts, integrity, overview } from "@/server/services/analytics";
import * as engine from "@/server/services/billing-engine";
import { listCustomers } from "@/server/services/customers";
import { customerQuery } from "@/lib/schemas";
import { seedHistory, wipe } from "../../scripts/seed-data";
import { at, db, makeCustomer, reset, subscribe, tx } from "./helpers";

describe("figures worked out by hand", () => {
  // A pays 49 throughout. B pays 19 and leaves on 1 Mar. C starts at 19 on 10 Feb and moves to 49 on 10 Mar. D fails payment.
  let ids: string[] = [];
  const now = at("2026-03-20");
  beforeAll(async () => {
    const plans = await reset();
    const [a, b, c, d] = [await makeCustomer(), await makeCustomer(), await makeCustomer(), await makeCustomer("ok")];
    ids = [a.id, b.id, c.id, d.id];
    const S = plans["starter-monthly"]!.id, G = plans["growth-monthly"]!.id;
    await subscribe(a.id, G, at("2026-01-05"));
    const sb = await subscribe(b.id, S, at("2026-02-01"));
    await tx((t) => engine.cancelSubscription(t, sb.id, { when: "period_end", reason: "other" }, at("2026-02-03")));
    const sc = await subscribe(c.id, S, at("2026-02-10"));
    await tx((t) => engine.changeSubscription(t, sc.id, { planId: G, seats: 1 }, at("2026-03-10")));
    await subscribe(d.id, S, at("2026-02-15"));
    await db().update(schema.customers).set({ card: "declined" }).where(sql`id = ${d.id}`);
    await engine.runBilling(now);
  });

  it("reports MRR, churn and customers", async () => {
    const o = await overview(now, 3);
    // Now: A 49 + C 49 + D 19 (overdue still counts) = 117. Thirty days ago (18 Feb): 49 + 19 + 19 + 19 = 106.
    expect(o.kpis).toMatchObject({ mrrCents: 11_700, arrCents: 140_400, payingCustomers: 3, payingCustomersChange30d: -1, churn30d: 1 / 4, churnedCustomers30d: 1 });
    expect(o.kpis.mrrChange30d).toBeCloseTo(11 / 106);
    expect(o.kpis.nrr12m).toBeNull(); // nobody was paying a year ago
    expect(o.series.map((s) => s.mrrCents)).toEqual([4900, 10_600, 11_700]);
    expect(o.series[2]).toMatchObject({ month: "2026-03", new: 0, expansion: 3000, churn: -1900 });
  });
  it("tracks retention per cohort", async () => {
    expect((await cohorts(now, 3)).cohorts).toEqual([{ cohort: "2026-01", size: 1, kept: [1, 1, 1] }, { cohort: "2026-02", size: 3, kept: [3, 2] }]);
  });
  it("lists the overdue account with its reason", async () => {
    const r = await accountsAtRisk(now);
    const d = r.items.find((i) => i.customerId === ids[3]);
    expect(d?.signals).toEqual([{ signal: "payment_overdue", detail: "$19.00 overdue" }]);
    expect(r.items.find((i) => i.customerId === ids[1])).toBeUndefined();
  });
  it("gives the same answer for a past date after later changes", async () => {
    expect((await overview(at("2026-02-18"), 3)).kpis.mrrCents).toBe(10_600);
  });
});

describe("a generated year of business", () => {
  const now = at("2026-06-30");
  beforeAll(async () => { await wipe(); await seedHistory({ customers: 80, days: 365, now, seed: 7 }); });

  it("passes every cross-table check", async () => {
    expect(await integrity()).toMatchObject({ ok: true });
  });
  it("agrees on MRR across the ledger, the plan mix, the customer list and the formula", async () => {
    const o = await overview(now, 12);
    const rows = await db().select({ s: schema.subscriptions, p: schema.plans }).from(schema.subscriptions).innerJoin(schema.plans, sql`${schema.plans.id} = ${schema.subscriptions.planId}`);
    const formula = rows.filter((r) => ["active", "past_due"].includes(r.s.status)).reduce((n, r) => n + mrrCents(r.p, r.s.seats), 0);
    const listed = (await listCustomers(customerQuery.parse({ pageSize: 100 }))).items.reduce((n, c) => n + c.mrrCents, 0);
    expect(formula).toBeGreaterThan(0);
    expect(o.kpis.mrrCents).toBe(formula);
    expect(o.series.at(-1)!.mrrCents).toBe(formula);
    expect(o.planMix.reduce((n, p) => n + p.mrrCents, 0)).toBe(formula);
    expect(listed).toBe(formula);
  });
  it("detects tampering", async () => {
    await db().execute(sql`update subscriptions set seats = seats + 1 where id = (select id from subscriptions where status = 'active' limit 1)`);
    const r = await integrity();
    expect(r.ok).toBe(false);
    expect(r.checks[0]!.problems).toBe(1);
  });
});
