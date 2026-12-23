import { subscriptionChange } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { change } from "@/server/services/subscriptions";

export const POST = route({ access: "subscriptions:write", body: subscriptionChange }, ({ ctx, body, params }) => change(ctx, params.id!, body));
