"use client";
import { useState } from "react";
import { useAction } from "@/lib/api";
import { ROLE_LABEL, ROLE_SUMMARY, ROLES } from "@/lib/permissions";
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
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <h1 className="text-3xl font-semibold tracking-tight">PlanPulse</h1>
        <p className="mt-1 text-ink-2">See what recurring revenue is doing, and which accounts need a call.</p>
        <form onSubmit={submit} className="card mt-6 space-y-4 p-6">
          <Input label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} error={error?.fields.email} />
          <Input label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <ErrorNote error={error} />
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        {demo && (
          <section className="mt-6">
            <h2 className="text-sm font-medium">Demo accounts</h2>
            <p className="text-sm text-ink-2">Choose a role to fill in its email. The password is the one set in SEED_PASSWORD.</p>
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
              {ROLES.map((r) => (
                <li key={r}>
                  <button type="button" onClick={() => setEmail(`${r}@planpulse.example`)} className="w-full px-4 py-2.5 text-left hover:bg-plane">
                    <span className="block text-sm font-medium">{ROLE_LABEL[r]}</span>
                    <span className="block text-sm text-ink-2">{ROLE_SUMMARY[r]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
