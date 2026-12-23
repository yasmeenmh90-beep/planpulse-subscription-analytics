import { usageCreate, usageQuery } from "@/lib/schemas";
import { audit } from "@/server/audit";
import { getDb } from "@/server/db";
import { route } from "@/server/http/route";
import { listUsage } from "@/server/services/activity";
import { recordUsage } from "@/server/services/billing-engine";
import { billingNow } from "@/server/services/clock";

export const GET = route({ access: "usage:read", query: usageQuery }, ({ query }) => listUsage(query));
/** 201 for a new record, 200 when the idempotency key was already stored. */
export const POST = route({ access: "usage:write", body: usageCreate }, async ({ ctx, body }) => {
  const out = await getDb().transaction(async (tx) => {
    const r = await recordUsage(tx, { ...body, occurredAt: body.occurredAt ? new Date(body.occurredAt) : undefined }, await billingNow(tx));
    if (!r.duplicate) await audit(tx, ctx, { action: "usage.recorded", entityType: "customer", entityId: body.customerId, summary: `Recorded ${body.quantity} usage units`, after: r.record });
    return r;
  });
  return Response.json(out, { status: out.duplicate ? 200 : 201 });
});
