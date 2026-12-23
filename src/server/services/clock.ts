import { eq, sql } from "drizzle-orm";
import { addDays } from "@/lib/billing-math";
import { getDb, schema, type Tx } from "../db";
import { env } from "../env";

/** Billing time: the server clock, plus the simulated offset when the test clock is enabled. */
export async function billingNow(tx: Tx = getDb()): Promise<Date> {
  if (!env().BILLING_TEST_CLOCK) return new Date();
  const [row] = await tx.select({ d: schema.billingClock.offsetDays }).from(schema.billingClock);
  return addDays(new Date(), row?.d ?? 0);
}

export async function clockStatus() {
  const db = getDb();
  const [row] = await db.select().from(schema.billingClock);
  return { now: await billingNow(db), offsetDays: row?.offsetDays ?? 0, lastRunAt: row?.lastRunAt ?? null, testClock: env().BILLING_TEST_CLOCK };
}

export async function advanceOffset(tx: Tx, days: number) {
  await tx.update(schema.billingClock).set({ offsetDays: sql`${schema.billingClock.offsetDays} + ${days}` }).where(eq(schema.billingClock.id, 1));
}
export async function markRun(at: Date) {
  await getDb().update(schema.billingClock).set({ lastRunAt: at }).where(eq(schema.billingClock.id, 1));
}
