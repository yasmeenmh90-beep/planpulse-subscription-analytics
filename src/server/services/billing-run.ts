import { audit, type Ctx } from "../audit";
import { getDb } from "../db";
import { env } from "../env";
import { conflict } from "../http/errors";
import { runBilling } from "./billing-engine";
import { advanceOffset, billingNow, markRun } from "./clock";

export async function runNow(ctx: Ctx) {
  const now = await billingNow();
  const result = await runBilling(now);
  await markRun(now);
  await audit(getDb(), ctx, { action: "billing.run", entityType: "billing", summary: `Billing run: ${result.customersProcessed} customers, ${result.failures.length} failures`, after: result });
  return result;
}

export async function advanceClock(ctx: Ctx, days: number) {
  if (!env().BILLING_TEST_CLOCK) throw conflict("clock_disabled", "The simulated clock is turned off in this environment.");
  await getDb().transaction(async (tx) => {
    await advanceOffset(tx, days);
    await audit(tx, ctx, { action: "billing.clock_advanced", entityType: "billing", summary: `Moved billing time forward ${days} days`, after: { days } });
  });
  return runNow(ctx);
}
