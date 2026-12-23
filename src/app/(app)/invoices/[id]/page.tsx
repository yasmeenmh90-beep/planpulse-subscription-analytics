"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { REASON } from "@/components/invoice-table";
import { useCan } from "@/components/session";
import { Card, ErrorNote, FormActions, Load, Modal, PageHeader, Status } from "@/components/ui";
import { useAction, useApi } from "@/lib/api";
import { date, dateTime, money, num, sentence } from "@/lib/format";
import type { InvoiceDetail, InvoiceRow } from "@/lib/types";

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const write = useCan()("invoices:write");
  const q = useApi<InvoiceDetail>(`/invoices/${id}`);
  const act = useAction();
  const [voiding, setVoiding] = useState(false);
  const [declined, setDeclined] = useState(false);
  const retry = async () => { setDeclined(false); const r = await act.run<InvoiceRow>(`/invoices/${id}/pay`); setDeclined(r?.status === "open"); };
  return (
    <>
      <p className="mb-3 text-sm"><Link className="link" href="/invoices">All invoices</Link></p>
      <Load q={q}>{({ invoice: i, customerName, customerEmail, lines, payments }) => (<>
        <PageHeader title={<span className="flex items-center gap-3">Invoice {i.number}<Status value={i.status} /></span>} sub={<><Link className="link" href={`/customers/${i.customerId}`}>{customerName}</Link>, {customerEmail}</>}>
          {write && i.status === "open" && <><button className="btn" onClick={() => setVoiding(true)}>Void invoice</button><button className="btn btn-primary" disabled={act.busy} onClick={retry}>{act.busy ? "Working…" : "Retry payment"}</button></>}
        </PageHeader>
        <div className="mb-4 space-y-2 empty:hidden">
          {!voiding && act.error && <ErrorNote error={act.error} />}
          {declined && <p role="status" className="rounded-md bg-warn-wash px-4 py-3 text-sm text-warn">The card was declined again. The automatic retry schedule has not changed.</p>}
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card title={REASON[i.reason]} note={`${date(i.periodStart)} to ${date(i.periodEnd)}`} flush>
            <table className="table"><thead><tr><th>Item</th><th className="n">Quantity</th><th className="n">Amount</th></tr></thead>
              <tbody>{lines.map((l) => <tr key={l.id}><td>{l.description}</td><td className="n">{num(l.quantity)}</td><td className="n">{money(l.amountCents)}</td></tr>)}
                <tr><td className="font-semibold" colSpan={2}>Total</td><td className="n font-semibold">{money(i.totalCents)}</td></tr></tbody></table>
          </Card>
          <Card title="Payment attempts" note={i.nextAttemptAt ? `Next automatic retry on ${date(i.nextAttemptAt)}` : undefined}>
            {payments.length === 0 ? <p className="text-ink-2">{i.totalCents === 0 ? "Covered by account credit, so nothing was charged." : "None yet."}</p> : (
              <ul className="space-y-3 text-sm">{payments.map((p) => <li key={p.id} className="flex items-start justify-between gap-3"><span>{dateTime(p.attemptedAt)}{p.failureCode && <span className="block text-ink-2">{sentence(p.failureCode)}</span>}</span><Status value={p.status} /></li>)}</ul>)}
          </Card>
        </div>
        {voiding && (
          <Modal title={`Void invoice ${i.number}?`} onClose={() => { setVoiding(false); act.reset(); }}>
            <form onSubmit={async (e) => { e.preventDefault(); if (await act.run(`/invoices/${id}/void`)) setVoiding(false); }}>
              <p>{money(i.totalCents)} will no longer be collected and this cannot be undone. Any credit used on the invoice goes back to the customer.</p>
              <div className="mt-4 empty:hidden"><ErrorNote error={act.error} /></div>
              <FormActions onCancel={() => setVoiding(false)} busy={act.busy} danger label="Void invoice" />
            </form>
          </Modal>)}
      </>)}</Load>
    </>
  );
}
