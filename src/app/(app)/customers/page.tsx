"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { CustomerForm } from "@/components/customer-form";
import { useCan } from "@/components/session";
import { Avatar, Badge, Load, PageHeader, Pager, Status } from "@/components/ui";
import { qs, useApi } from "@/lib/api";
import { date, money } from "@/lib/format";
import type { CustomerRow, Paged, Plan } from "@/lib/types";

export default function CustomersPage() {
  const router = useRouter();
  const can = useCan();
  const [f, setF] = useState({ q: "", status: "", planId: "", sort: "-createdAt", archived: "false", page: 1 });
  const [adding, setAdding] = useState(false);
  const deferred = useDeferredValue(f);
  const list = useApi<Paged<CustomerRow>>(`/customers${qs(deferred)}`);
  const plans = useApi<{ items: Plan[] }>("/plans");
  const set = (patch: Partial<typeof f>) => setF({ ...f, page: 1, ...patch });
  return (
    <>
      <PageHeader title="Customers" sub="Accounts, their plan and what they pay each month">
        {can("customers:write") && <button className="btn btn-primary" onClick={() => setAdding(true)}>Add customer</button>}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" type="search" aria-label="Search by name or email" placeholder="Search by name or email" value={f.q} onChange={(e) => set({ q: e.target.value })} />
        <select className="input w-auto" aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Any status</option><option value="active">Active</option><option value="trialing">In trial</option><option value="past_due">Past due</option><option value="canceled">Canceled</option><option value="none">No subscription</option>
        </select>
        <select className="input w-auto" aria-label="Plan" value={f.planId} onChange={(e) => set({ planId: e.target.value })}>
          <option value="">Any plan</option>{plans.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.interval === "month" ? "monthly" : "annual"})</option>)}
        </select>
        <select className="input w-auto" aria-label="Sort" value={f.sort} onChange={(e) => set({ sort: e.target.value })}>
          <option value="-createdAt">Newest first</option><option value="-mrr">Highest MRR</option><option value="name">Name</option>
        </select>
        <label className="flex items-center gap-2 px-2 text-sm"><input type="checkbox" checked={f.archived === "true"} onChange={(e) => set({ archived: String(e.target.checked) })} />Archived only</label>
      </div>
      <div className="card overflow-hidden">
        <Load q={list} rows={8} empty={(d) => d.total === 0 && "No customers match. Try a different search or clear the filters."}>{(d) => (<>
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>Customer</th><th>Status</th><th>Plan</th><th className="n">Seats</th><th className="n">MRR</th><th>Added</th></tr></thead>
            <tbody>{d.items.map((c) => (
              <tr key={c.id}>
                <td><span className="flex items-center gap-3"><Avatar name={c.name} /><span><Link className="link" href={`/customers/${c.id}`}>{c.name}</Link><span className="block text-ink-2">{c.email}</span></span></span></td>
                <td><span className="flex flex-wrap gap-1"><Status value={c.status} />{c.cancelAtPeriodEnd && <Badge tone="warn">Leaving</Badge>}</span></td>
                <td>{c.planName ?? "None"}</td><td className="n">{c.seats ?? 0}</td><td className="n">{money(c.mrrCents)}</td><td className="whitespace-nowrap">{date(c.createdAt)}</td>
              </tr>))}</tbody>
          </table></div>
          <Pager {...d} onPage={(page) => setF({ ...f, page })} />
        </>)}</Load>
      </div>
      {adding && <CustomerForm onClose={() => setAdding(false)} onSaved={(c) => router.push(`/customers/${c.id}`)} />}
    </>
  );
}
