import { userPatch } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { updateUser } from "@/server/services/users";

export const PATCH = route({ access: "users:manage", body: userPatch }, ({ ctx, body, params }) => updateUser(ctx, params.id!, body));
