import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SessionProvider } from "@/components/session";
import { Shell } from "@/components/shell";
import { getSessionUser } from "@/server/auth";
import { SESSION_COOKIE } from "@/server/http/route";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) redirect("/login");
  return <SessionProvider me={user}><Shell>{children}</Shell></SessionProvider>;
}
