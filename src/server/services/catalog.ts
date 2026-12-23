import { asc, count, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { planCreate, planPatch } from "@/lib/schemas";
import { getDb, schema } from "../db";
import { audit, type Ctx } from "../audit";
import { conflict, notFound } from "../http/errors";

const { plans, subscriptions, mrrMovements } = schema;
const PRICING = ["priceCents", "includedUnits", "overagePer1kCents"] as const;

export async function listPlans() {
  return getDb().select({
    id: plans.id, code: plans.code, name: plans.name, description: plans.description, interval: plans.interval,
    priceCents: plans.priceCents, includedUnits: plans.includedUnits, overagePer1kCents: plans.overagePer1kCents,
    trialDays: plans.trialDays, active: plans.active,
    liveSubscriptions: sql<number>`count(${subscriptions.id}) filter (where ${subscriptions.status} <> 'canceled')`.mapWith(Number),
    everUsed: sql<boolean>`count(${subscriptions.id}) > 0 or exists (select 1 from mrr_movements m where m.plan_id = ${plans.id})`,
  }).from(plans).leftJoin(subscriptions, eq(subscriptions.planId, plans.id)).groupBy(plans.id)
    .orderBy(sql`${plans.active} desc`, asc(plans.interval), asc(plans.priceCents));
}

export async function createPlan(ctx: Ctx, input: z.output<typeof planCreate>) {
  return getDb().transaction(async (tx) => {
    const [p] = await tx.insert(plans).values(input).returning();
    await audit(tx, ctx, { action: "plan.created", entityType: "plan", entityId: p!.id, summary: `Created plan ${p!.name}`, after: p });
    return p!;
  });
}

/** Pricing is frozen once anyone has subscribed, so past invoices and MRR always match the plan they came from. */
export async function updatePlan(ctx: Ctx, id: string, patch: z.output<typeof planPatch>) {
  return getDb().transaction(async (tx) => {
    const [before] = await tx.select().from(plans).where(eq(plans.id, id)).for("update");
    if (!before) throw notFound("Plan");
    if (PRICING.some((k) => patch[k] !== undefined && patch[k] !== before[k])) {
      const [used] = await tx.select({ n: count() }).from(subscriptions).where(eq(subscriptions.planId, id));
      // Customers who have since moved to another plan still have revenue history on this one.
      const [past] = await tx.select({ n: count() }).from(mrrMovements).where(eq(mrrMovements.planId, id));
      if (used!.n + past!.n > 0) throw conflict("plan_in_use", "Pricing is locked because customers have subscribed to this plan. Archive it and create a new plan instead.");
    }
    const [after] = await tx.update(plans).set(patch).where(eq(plans.id, id)).returning();
    const action = patch.active === false && before.active ? "plan.archived" : "plan.updated";
    await audit(tx, ctx, { action, entityType: "plan", entityId: id, summary: `${action === "plan.archived" ? "Archived" : "Updated"} plan ${after!.name}`, before, after });
    return after!;
  });
}

