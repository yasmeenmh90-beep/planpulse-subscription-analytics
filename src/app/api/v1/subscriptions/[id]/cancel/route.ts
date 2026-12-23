import { subscriptionCancel } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { cancel } from "@/server/services/subscriptions";

export const POST = route({ access: "subscriptions:write", body: subscriptionCancel }, ({ ctx, body, params }) => cancel(ctx, params.id!, body));
