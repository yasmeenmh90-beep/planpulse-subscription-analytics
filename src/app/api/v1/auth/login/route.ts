import { loginBody } from "@/lib/schemas";
import { audit } from "@/server/audit";
import { login } from "@/server/auth";
import { getDb } from "@/server/db";
import { env } from "@/server/env";
import { AppError } from "@/server/http/errors";
import { route, SESSION_COOKIE } from "@/server/http/route";

export const POST = route({ access: "public", body: loginBody }, async ({ body, ctx }) => {
  try {
    const { token, expiresAt, user } = await login(body.email, body.password);
    await audit(getDb(), { ...ctx, actor: user }, { action: "auth.login", entityType: "user", entityId: user.id, summary: `${user.name} signed in` });
    const res = Response.json({ user });
    res.headers.append("Set-Cookie", `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${env().COOKIE_SECURE ? "; Secure" : ""}`);
    return res;
  } catch (err) {
    if (err instanceof AppError) {
      await audit(getDb(), ctx, { action: "auth.login_failed", entityType: "user", summary: `Failed sign-in for ${body.email}`, after: { code: err.code } });
    }
    throw err;
  }
});
