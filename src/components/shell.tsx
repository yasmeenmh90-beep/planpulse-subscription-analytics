"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api, TOAST, useApi } from "@/lib/api";
import { date } from "@/lib/format";
import { can, ROLE_LABEL, type Permission } from "@/lib/permissions";
import type { Clock } from "@/lib/types";
import { Icon, Logo, type IconName } from "./icons";
import { useMe } from "./session";
import { ThemeToggle } from "./theme";

const NAV: { title: string; items: { href: string; label: string; icon: IconName; needs: Permission }[] }[] = [
  { title: "Revenue", items: [
    { href: "/overview", label: "Overview", icon: "overview", needs: "analytics:read" },
    { href: "/customers", label: "Customers", icon: "customers", needs: "customers:read" },
    { href: "/plans", label: "Plans", icon: "plans", needs: "plans:read" },
  ] },
  { title: "Billing", items: [
    { href: "/invoices", label: "Invoices", icon: "invoices", needs: "invoices:read" },
    { href: "/billing", label: "Billing activity", icon: "billing", needs: "invoices:read" },
  ] },
  { title: "Admin", items: [
    { href: "/team", label: "Team", icon: "team", needs: "users:manage" },
    { href: "/audit", label: "Audit log", icon: "audit", needs: "audit:read" },
  ] },
];

function Toaster() {
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => {
    const show = (e: Event) => setToast({ id: Date.now(), text: (e as CustomEvent<string>).detail });
    window.addEventListener(TOAST, show);
    return () => window.removeEventListener(TOAST, show);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-5 z-30 flex justify-center">
      {toast && <p key={toast.id} className="toast flex items-center gap-2 rounded-lg bg-nav px-4 py-2.5 text-sm font-medium text-white shadow-lg ring-1 ring-white/15"><Icon name="check" />{toast.text}</p>}
    </div>
  );
}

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
      <aside className="border-line bg-nav text-white lg:border-r lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4">
          <span className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            <Logo />
            PlanPulse
          </span>
          <button className="rounded-md border border-white/30 px-3 py-1.5 text-sm lg:hidden" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>Menu</button>
        </div>
        <div id="nav" className={`${open ? "block" : "hidden"} px-3 pb-4 lg:flex lg:flex-1 lg:flex-col`}>
          <nav aria-label="Main" className="space-y-5 lg:mt-2">
            {NAV.map((g) => ({ ...g, items: g.items.filter((n) => can(me.role, n.needs)) })).filter((g) => g.items.length > 0).map((g) => (
              <div key={g.title}>
                <p className="px-3 pb-1 text-xs text-white/60">{g.title}</p>
                {g.items.map((n) => {
                  const on = path.startsWith(n.href);
                  return <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={on ? "page" : undefined}
                    className={`mt-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${on ? "bg-white/14 text-white" : "text-white/75 hover:bg-white/8 hover:text-white"}`}><Icon name={n.icon} />{n.label}</Link>;
                })}
              </div>
            ))}
          </nav>
          <div className="mt-5 border-t border-white/15 pt-3 text-sm lg:mt-auto">
            <ThemeToggle className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-white/75 hover:bg-white/8 hover:text-white" />
            <button onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-white/75 hover:bg-white/8 hover:text-white"><Icon name="signout" />Sign out</button>
            <div className="mt-2 px-3 py-2"><p className="font-medium">{me.name}</p><p className="text-white/70">{ROLE_LABEL[me.role]}</p></div>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        {clock.data && clock.data.offsetDays > 0 && (
          <p className="bg-warn-wash px-6 py-2 text-sm text-warn">Billing time is simulated: {date(clock.data.now)}, {clock.data.offsetDays} days ahead of today.</p>
        )}
        <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
      <Toaster />
    </div>
  );
}
