import { route } from "@/server/http/route";
import { resume } from "@/server/services/subscriptions";

export const POST = route({ access: "subscriptions:write" }, ({ ctx, params }) => resume(ctx, params.id!));
