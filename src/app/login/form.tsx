"use client";
import { useState } from "react";
import { useAction } from "@/lib/api";
import { ROLE_LABEL, ROLE_SUMMARY, ROLES } from "@/lib/permissions";
import { Logo } from "@/components/icons";
import { ThemeToggle } from "@/components/theme";
import { ErrorNote, Input } from "@/components/ui";

export function LoginForm({ demo }: { demo: boolean }) {
  const { run, busy, error } = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // A full page load on purpose: it drops every cached response from the previous session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (await run("/auth/login", { email, password })) window.location.assign("/");
  };
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="flex flex-col justify-between gap-10 bg-nav px-6 py-8 text-white sm:px-12 lg:py-12">
        <p className="flex items-center gap-2.5 text-lg font-semibold"><Logo />PlanPulse</p>
        <div className="max-w-lg">
          <h1 className="text-4xl font-semibold tracking-tight lg:text-5xl">Know who to call before they cancel</h1>
          <p className="mt-4 text-lg text-white/80">PlanPulse bills your subscriptions, tracks recurring revenue, and lists the accounts that need attention, with the reason for each.</p>
        </div>
        <p className="hidden text-sm text-white/70 lg:block">Payments are simulated. No card details are stored.</p>
      </section>
      <section className="flex flex-col justify-center px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
            <ThemeToggle className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm text-ink-2 hover:text-ink" />
          </div>
          <form onSubmit={submit} className="mt-6 space-y-4">
            <Input label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} error={error?.fields.email} />
            <Input label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <ErrorNote error={error} />
            <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          </form>
          {demo && (
            <div className="mt-8">
              <h3 className="font-medium">Demo accounts</h3>
              <p className="text-sm text-ink-2">Choose a role to fill in its email. The password is the one set in SEED_PASSWORD.</p>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {ROLES.map((r) => {
                  const on = email === `${r}@planpulse.example`;
                  return (
                    <li key={r}>
                      <button type="button" aria-pressed={on} onClick={() => setEmail(`${r}@planpulse.example`)} className={`flex h-full w-full flex-col rounded-lg border px-4 py-3 text-left transition-colors ${on ? "border-accent bg-accent-wash" : "border-line bg-surface hover:border-line-strong"}`}>
                        <span className="block text-sm font-medium">{ROLE_LABEL[r]}</span>
                        <span className="block text-sm text-ink-2">{ROLE_SUMMARY[r]}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
