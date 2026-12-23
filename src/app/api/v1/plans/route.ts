import { planCreate } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { createPlan, listPlans } from "@/server/services/catalog";

export const GET = route({ access: "plans:read" }, async () => ({ items: await listPlans() }));
export const POST = route({ access: "plans:write", body: planCreate, status: 201 }, ({ ctx, body }) => createPlan(ctx, body));
