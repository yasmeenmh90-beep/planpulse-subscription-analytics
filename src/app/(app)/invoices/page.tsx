"use client";
import { useState } from "react";
import { InvoiceTable } from "@/components/invoice-table";
import { Load, PageHeader, Pager } from "@/components/ui";
import { qs, useApi } from "@/lib/api";
import type { InvoiceRow, Paged } from "@/lib/types";

export default function InvoicesPage() {
  const [f, setF] = useState({ status: "", page: 1 });
  const q = useApi<Paged<InvoiceRow>>(`/invoices${qs(f)}`);
  return (
    <>
      <PageHeader title="Invoices" sub="Failed payments are retried after 3, 5 and 7 days, then written off.">
        <select className="input w-auto" aria-label="Status" value={f.status} onChange={(e) => setF({ status: e.target.value, page: 1 })}>
          <option value="">Any status</option><option value="open">Open</option><option value="paid">Paid</option><option value="uncollectible">Uncollectible</option><option value="void">Void</option>
        </select>
      </PageHeader>
      <div className="card overflow-hidden"><Load q={q} rows={8} empty={(d) => d.total === 0 && "No invoices with this status."}>{(d) => <><InvoiceTable items={d.items} showCustomer /><Pager {...d} onPage={(page) => setF({ ...f, page })} /></>}</Load></div>
    </>
  );
}
