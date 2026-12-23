import type { Metadata } from "next";
import { connection } from "next/server";
import { env } from "@/server/env";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };
export default async function LoginPage() {
  await connection();
  return <LoginForm demo={env().SHOW_DEMO_LOGINS} />;
}
