import { userCreate } from "@/lib/schemas";
import { route } from "@/server/http/route";
import { createUser, listUsers } from "@/server/services/users";

export const GET = route({ access: "users:manage" }, async () => ({ items: await listUsers() }));
export const POST = route({ access: "users:manage", body: userCreate, status: 201 }, ({ ctx, body }) => createUser(ctx, body));
