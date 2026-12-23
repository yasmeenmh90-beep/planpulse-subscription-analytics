"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api, useApi } from "@/lib/api";
import { date } from "@/lib/format";
import { can, ROLE_LABEL, type Permission } from "@/lib/permissions";
import type { Clock } from "@/lib/types";
import { useMe } from "./session";

const NAV: { href: string; label: string; needs: Permission }[] = [
  { href: "/overview", label: "Overview", needs: "analytics:read" },
  { href: "/customers", label: "Customers", needs: "customers:read" },
  { href: "/plans", label: "Plans", needs: "plans:read" },
  { href: "/invoices", label: "Invoices", needs: "invoices:read" },
  { href: "/billing", label: "Billing activity", needs: "invoices:read" },
  { href: "/team", label: "Team", needs: "users:manage" },
  { href: "/audit", label: "Audit log", needs: "audit:read" },
];

export function Shell({ children }: { children: ReactNode }) {
  const me = useMe();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const clock = useApi<Clock>("/billing/clock");
  // A full page load on purpose: it drops every cached response from the previous session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const signOut = async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); window.location.assign("/login"); };
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-surface focus:p-3">Skip to content</a>
      <aside className="bg-nav text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex items-center justify-between px-5 py-4">
          <span className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            <svg viewBox="0 0 32 32" className="size-7" aria-hidden><rect width="32" height="32" rx="7" fill="#338ced" /><path d="M6 18h5l3-9 5 14 3-9h4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            PlanPulse
          </span>
          <button className="rounded-md border border-white/30 px-3 py-1.5 text-sm lg:hidden" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>Menu</button>
        </div>
        <div id="nav" className={`${open ? "block" : "hidden"} px-3 pb-4 lg:flex lg:flex-1 lg:flex-col`}>
          <nav aria-label="Main" className="space-y-0.5">
            {NAV.filter((n) => can(me.role, n.needs)).map((n) => {
              const on = path.startsWith(n.href);
              return <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={on ? "page" : undefined}
                className={`block rounded-md px-3 py-2 text-sm font-medium ${on ? "bg-white/14 text-white" : "text-white/75 hover:bg-white/8 hover:text-white"}`}>{n.label}</Link>;
            })}
          </nav>
          <div className="mt-4 border-t border-white/15 px-3 pt-4 text-sm lg:mt-auto">
            <p className="font-medium">{me.name}</p>
            <p className="text-white/70">{ROLE_LABEL[me.role]}</p>
            <button onClick={signOut} className="mt-2 text-white/75 underline underline-offset-4 hover:text-white">Sign out</button>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        {clock.data && clock.data.offsetDays > 0 && (
          <p className="bg-warn-wash px-6 py-2 text-sm text-warn">Billing time is simulated: {date(clock.data.now)}, {clock.data.offsetDays} days ahead of today.</p>
        )}
        <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
