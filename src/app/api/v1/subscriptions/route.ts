import { subscriptionCreate } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { start } from "@/server/services/subscriptions";

export const POST = route({ access: "subscriptions:write", body: subscriptionCreate, status: 201 }, ({ ctx, body }) => start(ctx, body));
