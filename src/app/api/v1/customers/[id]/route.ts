import { customerPatch } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { billingNow } from "@/server/services/clock";
import { getCustomer, updateCustomer } from "@/server/services/customers";

export const GET = route({ access: "customers:read" }, async ({ params }) => getCustomer(params.id!, await billingNow()));
export const PATCH = route({ access: "customers:write", body: customerPatch }, async ({ ctx, body, params }) => updateCustomer(ctx, params.id!, body, await billingNow()));
