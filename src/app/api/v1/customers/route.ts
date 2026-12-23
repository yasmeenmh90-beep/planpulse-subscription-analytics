import { customerCreate, customerQuery } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { billingNow } from "@/server/services/clock";
import { createCustomer, listCustomers } from "@/server/services/customers";

export const GET = route({ access: "customers:read", query: customerQuery }, ({ query }) => listCustomers(query));
export const POST = route({ access: "customers:write", body: customerCreate, status: 201 }, async ({ ctx, body }) => createCustomer(ctx, body, await billingNow()));
