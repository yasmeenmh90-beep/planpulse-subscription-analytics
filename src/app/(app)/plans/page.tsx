"use client";
import { useState } from "react";
import { useCan } from "@/components/session";
import { Badge, ErrorNote, FormActions, formValues, Input, Load, Modal, PageHeader, Select, toCents } from "@/components/ui";
import { useAction, useApi } from "@/lib/api";
import { money, num } from "@/lib/format";
import type { Plan } from "@/lib/types";

export default function PlansPage() {
  const write = useCan()("plans:write");
  const q = useApi<{ items: Plan[] }>("/plans");
  const [edit, setEdit] = useState<Plan | "new" | null>(null);
  const act = useAction();
  return (
    <>
      <PageHeader title="Plans" sub="What you sell. Pricing locks once a customer has subscribed.">{write && <button className="btn btn-primary" onClick={() => setEdit("new")}>Add plan</button>}</PageHeader>
      <div className="mb-4 empty:hidden"><ErrorNote error={act.error} /></div>
      <div className="card overflow-hidden">
        <Load q={q} empty={(d) => d.items.length === 0 && "No plans yet. Add one to start selling."}>{(d) => (
          <div className="overflow-x-auto"><table className="table">
            <thead><tr><th>Plan</th><th className="n">Price per seat</th><th className="n">Included units</th><th className="n">Per extra 1,000</th><th className="n">Trial</th><th className="n">Live</th><th>Status</th>{write && <th><span className="sr-only">Actions</span></th>}</tr></thead>
            <tbody>{d.items.map((p) => (
              <tr key={p.id}>
                <td><span className="font-medium">{p.name}</span><span className="block text-ink-2">{p.description || p.code}</span></td>
                <td className="n">{money(p.priceCents)}<span className="block text-ink-2">{p.interval === "month" ? "a month" : "a year"}</span></td>
                <td className="n">{num(p.includedUnits)}</td><td className="n">{money(p.overagePer1kCents)}</td><td className="n">{p.trialDays ? `${p.trialDays} days` : "None"}</td><td className="n">{p.liveSubscriptions}</td>
                <td><Badge tone={p.active ? "good" : "quiet"}>{p.active ? "On sale" : "Archived"}</Badge></td>
                {write && <td className="whitespace-nowrap text-right"><button className="link mr-4" onClick={() => setEdit(p)}>Edit<span className="sr-only"> {p.name} {p.interval}</span></button><button className="link" disabled={act.busy} onClick={() => act.run(`/plans/${p.id}`, { active: !p.active }, "PATCH")}>{p.active ? "Archive" : "Restore"}<span className="sr-only"> {p.name} {p.interval}</span></button></td>}
              </tr>))}</tbody>
          </table></div>
        )}</Load>
      </div>
      {edit && <PlanForm plan={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function PlanForm({ plan, onClose }: { plan?: Plan; onClose: () => void }) {
  const { run, busy, error } = useAction();
  const f = error?.fields ?? {};
  const locked = plan?.everUsed ?? false;
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    const v = formValues(e);
    const pricing = locked ? {} : { priceCents: toCents(v.price!), includedUnits: v.includedUnits === "" ? NaN : Number(v.includedUnits), overagePer1kCents: toCents(v.overage!) };
    const body = { name: v.name, description: v.description, trialDays: Number(v.trialDays), ...pricing, ...(plan ? {} : { code: v.code, interval: v.interval }) };
    if (await run(plan ? `/plans/${plan.id}` : "/plans", body, plan ? "PATCH" : "POST")) onClose();
  };
  const amount = (key: string) => f[key] && "Enter an amount such as 19 or 19.99";
  return (
    <Modal title={plan ? `Edit ${plan.name}` : "Add plan"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input label="Name" name="name" defaultValue={plan?.name} error={f.name} autoFocus />
        <Input label="Description" name="description" defaultValue={plan?.description} error={f.description} />
        {!plan && <div className="grid gap-4 sm:grid-cols-2"><Input label="Code" name="code" placeholder="team-monthly" hint="Used in exports. Cannot be changed later." error={f.code} /><Select label="Billed" name="interval" error={f.interval}><option value="month">Monthly</option><option value="year">Annually</option></Select></div>}
        {locked && <p className="rounded-md bg-plane px-4 py-3 text-sm">Customers have subscribed to this plan, so its pricing is locked. To change the price, archive it and add a new plan.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Price per seat, USD" name="price" inputMode="decimal" disabled={locked} defaultValue={plan ? plan.priceCents / 100 : ""} error={amount("priceCents")} />
          <Input label="Included units" name="includedUnits" type="number" min={0} disabled={locked} defaultValue={plan?.includedUnits ?? ""} error={f.includedUnits && "Enter a whole number, 0 or more"} />
          <Input label="Per extra 1,000 units, USD" name="overage" inputMode="decimal" disabled={locked} defaultValue={plan ? plan.overagePer1kCents / 100 : ""} error={amount("overagePer1kCents")} />
          <Input label="Trial days" name="trialDays" type="number" min={0} max={90} defaultValue={plan?.trialDays ?? 14} error={f.trialDays} />
        </div>
        <ErrorNote error={error} />
        <FormActions onCancel={onClose} busy={busy} label={plan ? "Save changes" : "Add plan"} />
      </form>
    </Modal>
  );
}
