"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { CARD_LABEL, CustomerForm } from "@/components/customer-form";
import { EventList } from "@/components/event-list";
import { InvoiceTable } from "@/components/invoice-table";
import { useCan } from "@/components/session";
import { CancelForm, ChangeForm, StartForm, UsageForm } from "@/components/subscription-forms";
import { Avatar, Badge, Card, ErrorNote, Load, PageHeader, Status } from "@/components/ui";
import { useAction, useApi } from "@/lib/api";
import { date, money, num, sentence } from "@/lib/format";
import type { BillingEvent, CustomerDetail, InvoiceRow, Paged, UsageRow } from "@/lib/types";

type Dialog = "edit" | "start" | "change" | "cancel" | "usage" | null;

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const q = useApi<CustomerDetail>(`/customers/${id}`);
  const invoices = useApi<Paged<InvoiceRow>>(`/invoices?customerId=${id}&pageSize=10`);
  const events = useApi<Paged<BillingEvent>>(`/billing/events?customerId=${id}&pageSize=12`);
  const usage = useApi<Paged<UsageRow>>(`/usage?customerId=${id}&pageSize=8`);
  const [dialog, setDialog] = useState<Dialog>(null);
  const act = useAction();
  const close = () => setDialog(null);
  return (
    <>
      <p className="mb-3 text-sm"><Link className="link" href="/customers">All customers</Link></p>
      <Load q={q}>{({ customer: c, subscription: s, pastSubscriptions: past, openInvoices }) => (<>
        <PageHeader title={<span className="flex flex-wrap items-center gap-3"><Avatar name={c.name} large />{c.name}<Status value={s?.status ?? (past.length ? "canceled" : "none")} />{s?.cancelAtPeriodEnd && <Badge tone="warn">Leaving on {date(s.currentPeriodEnd)}</Badge>}{c.archivedAt && <Badge tone="quiet">Archived</Badge>}</span>} sub={`${c.email}, ${c.country}. Customer since ${date(c.createdAt)}`}>
          {can("customers:write") && <button className="btn" onClick={() => setDialog("edit")}>Edit</button>}
          {can("customers:write") && !s && <button className="btn" disabled={act.busy} onClick={() => act.run(`/customers/${id}`, { archived: !c.archivedAt }, "PATCH")}>{c.archivedAt ? "Restore" : "Archive"}</button>}
          {can("usage:write") && s && <button className="btn" onClick={() => setDialog("usage")}>Record usage</button>}
          {can("subscriptions:write") && !s && !c.archivedAt && <button className="btn btn-primary" onClick={() => setDialog("start")}>Start subscription</button>}
        </PageHeader>
        <div className="mb-4 empty:hidden"><ErrorNote error={act.error} /></div>
        {openInvoices.n > 0 && <p className="mb-4 rounded-md bg-warn-wash px-4 py-3 text-sm text-warn">{openInvoices.n === 1 ? "1 open invoice" : `${openInvoices.n} open invoices`}, {money(openInvoices.cents)} to collect.</p>}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card title="Subscription" action={s && can("subscriptions:write") && (
            <div className="flex flex-wrap gap-2">
              {s.cancelAtPeriodEnd ? <button className="btn" disabled={act.busy} onClick={() => act.run(`/subscriptions/${s.id}/resume`)}>Keep subscription</button>
                : <><button className="btn" onClick={() => setDialog("change")}>Change plan</button><button className="btn" onClick={() => setDialog("cancel")}>Cancel</button></>}
            </div>)}>
            {!s ? <p className="py-6 text-ink-2">{past.length ? "No live subscription. Past subscriptions are listed below." : "This customer has not subscribed yet."}</p> : (<>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Fact k="Plan" v={`${s.plan.name}, ${s.plan.interval === "month" ? "monthly" : "annual"}`} />
                <Fact k="Seats" v={num(s.seats)} />
                <Fact k="MRR" v={money(s.mrrCents)} />
                <Fact k={s.status === "trialing" ? "Trial ends" : s.cancelAtPeriodEnd ? "Ends" : "Renews"} v={date(s.currentPeriodEnd)} />
              </dl>
              <UsageMeter {...s.usage} trial={s.status === "trialing"} />
            </>)}
          </Card>
          <Card title="Billing details">
            <dl className="space-y-3">
              <Fact k="Simulated card" v={CARD_LABEL[c.card]} /><Fact k="Account credit" v={money(c.creditCents)} /><Fact k="Notes" v={c.notes || "None"} />
            </dl>
          </Card>
        </div>
        {past.length > 0 && <div className="mt-4"><Card title="Past subscriptions" flush><table className="table"><thead><tr><th>Plan</th><th className="n">Seats</th><th>Started</th><th>Ended</th><th>Reason</th></tr></thead>
          <tbody>{past.map((p) => <tr key={p.id}><td>{p.planName}</td><td className="n">{p.seats}</td><td>{date(p.startedAt)}</td><td>{date(p.canceledAt)}</td><td>{sentence(p.cancelReason ?? "other")}</td></tr>)}</tbody></table></Card></div>}
        {dialog === "edit" && <CustomerForm customer={c} onClose={close} />}
        {dialog === "start" && <StartForm customerId={id} returning={past.length > 0} onClose={close} />}
        {dialog === "change" && s && <ChangeForm sub={s} onClose={close} />}
        {dialog === "cancel" && s && <CancelForm sub={s} onClose={close} />}
        {dialog === "usage" && s && <UsageForm customerId={id} onClose={close} />}
      </>)}</Load>
      <div className="mt-4 space-y-4">
        <Card title="Invoices" note={invoices.data && invoices.data.total > 10 ? `Latest 10 of ${invoices.data.total}` : undefined} flush><Load q={invoices} empty={(d) => d.total === 0 && "No invoices yet."}>{(d) => <InvoiceTable items={d.items} />}</Load></Card>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card title="Billing activity" flush><Load q={events} empty={(d) => d.total === 0 && "Nothing has happened yet."}>{(d) => <EventList items={d.items} />}</Load></Card>
          <Card title="Latest usage" flush><Load q={usage} empty={(d) => d.total === 0 && "No usage recorded."}>{(d) => <table className="table"><thead><tr><th>Date</th><th className="n">Units</th></tr></thead><tbody>{d.items.map((u) => <tr key={u.id}><td>{date(u.occurredAt)}</td><td className="n">{num(u.quantity)}</td></tr>)}</tbody></table>}</Load></Card>
        </div>
      </div>
    </>
  );
}

const Fact = ({ k, v }: { k: string; v: string }) => <div><dt className="text-sm text-ink-2">{k}</dt><dd className="font-medium break-words">{v}</dd></div>;

function UsageMeter({ used, included, overageUnits, overageCents, trial }: { used: number; included: number; overageUnits: number; overageCents: number; trial: boolean }) {
  const share = included ? used / included : used > 0 ? 1 : 0;
  const color = share >= 1 ? "#dc3c3d" : share >= 0.8 ? "#fbb315" : "var(--s-new)";
  const track = share >= 1 ? "var(--bad-wash)" : share >= 0.8 ? "var(--warn-wash)" : "var(--meter)";
  return (
    <div className="mt-6">
      <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">Usage this period</span><span className="tabular-nums text-ink-2">{num(used)} of {num(included)} units</span></div>
      <div role="meter" aria-label="Usage this period" aria-valuemin={0} aria-valuemax={included} aria-valuenow={Math.min(used, included)} className="mt-2 h-2.5 overflow-hidden rounded-full" style={{ background: track }}><div className="h-full rounded-full" style={{ width: `${Math.min(100, share * 100)}%`, background: color }} /></div>
      <p className="mt-2 text-sm text-ink-2">{overageUnits > 0 ? trial ? `${num(overageUnits)} units over. Usage is free during the trial.` : `${num(overageUnits)} units over, ${money(overageCents)} so far on the next invoice.` : share >= 0.8 ? "Close to the allowance. A larger plan may suit them." : "Within the allowance."}</p>
    </div>
  );
}
