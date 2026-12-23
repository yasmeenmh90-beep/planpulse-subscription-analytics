import { audit } from "@/server/audit";
import { logout } from "@/server/auth";
import { getDb } from "@/server/db";
import { readCookie, route, SESSION_COOKIE } from "@/server/http/route";

export const POST = route({ access: "signed-in" }, async ({ req, ctx, user }) => {
  await logout(readCookie(req, SESSION_COOKIE)!);
  await audit(getDb(), ctx, { action: "auth.logout", entityType: "user", entityId: user.id, summary: `${user.name} signed out` });
  const res = new Response(null, { status: 204 });
  res.headers.append("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return res;
});
