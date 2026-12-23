import { can, PERMISSIONS, type Permission } from "@/lib/permissions";
import { route } from "@/server/http/route";

export const GET = route({ access: "signed-in" }, async ({ user }) => ({
  user, permissions: (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(user.role, p)),
}));
