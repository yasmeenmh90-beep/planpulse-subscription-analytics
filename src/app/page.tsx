import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { can } from "@/lib/permissions";
import { getSessionUser } from "@/server/auth";
import { SESSION_COOKIE } from "@/server/http/route";

export default async function Home() {
  const user = await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  redirect(!user ? "/login" : can(user.role, "analytics:read") ? "/overview" : "/customers");
}
