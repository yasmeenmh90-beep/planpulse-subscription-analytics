import { planPatch } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { updatePlan } from "@/server/services/catalog";

export const PATCH = route({ access: "plans:write", body: planPatch }, ({ ctx, body, params }) => updatePlan(ctx, params.id!, body));
