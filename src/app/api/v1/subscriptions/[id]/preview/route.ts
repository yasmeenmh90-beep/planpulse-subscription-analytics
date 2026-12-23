import { subscriptionChange } from "@/lib/schemas";
import { getDb } from "@/server/db";
import { route } from "@/server/http/route";
import { previewChange } from "@/server/services/billing-engine";
import { billingNow } from "@/server/services/clock";

/** What a change would cost right now. Changes nothing about the plan and takes no payment for it. */
export const POST = route({ access: "subscriptions:write", body: subscriptionChange }, ({ body, params }) =>
  getDb().transaction(async (tx) => previewChange(tx, params.id!, body, await billingNow(tx))));
