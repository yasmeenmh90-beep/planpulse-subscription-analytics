import Link from "next/link";
import { Status } from "./ui";
import { date, money } from "@/lib/format";
import type { InvoiceRow } from "@/lib/types";

export const REASON = { cycle: "Subscription period", plan_change: "Plan change", final: "Final usage" } as const;
export function InvoiceTable({ items, showCustomer }: { items: InvoiceRow[]; showCustomer?: boolean }) {
  return (
    <div className="overflow-x-auto"><table className="table">
      <thead><tr><th>Invoice</th>{showCustomer && <th>Customer</th>}<th>For</th><th>Status</th><th className="n">Total</th><th>Issued</th><th>Next retry</th></tr></thead>
      <tbody>{items.map((i) => (
        <tr key={i.id}>
          <td><Link className="link" href={`/invoices/${i.id}`}>{i.number}</Link></td>{showCustomer && <td><Link className="hover:underline" href={`/customers/${i.customerId}`}>{i.customerName}</Link></td>}
          <td>{REASON[i.reason]}</td><td><Status value={i.status} /></td><td className="n">{money(i.totalCents)}</td><td className="whitespace-nowrap">{date(i.issuedAt)}</td><td className="whitespace-nowrap text-ink-2">{i.nextAttemptAt ? date(i.nextAttemptAt) : ""}</td>
        </tr>))}</tbody>
    </table></div>
  );
}
