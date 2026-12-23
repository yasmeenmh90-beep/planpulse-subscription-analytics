import Link from "next/link";
import { dateTime, money, num, sentence } from "@/lib/format";
import type { BillingEvent } from "@/lib/types";

const TEXT: Record<string, (d: Record<string, unknown>) => string> = {
  "subscription.created": (d) => `Subscribed to ${d.plan} with ${d.seats} ${d.seats === 1 ? "seat" : "seats"}${d.trialEnd ? ", trial started" : ""}`,
  "subscription.trial_converted": () => "Trial ended and billing began",
  "subscription.renewed": () => "Renewed for another period",
  "subscription.updated": (d) => (d.from === d.to ? `Seats changed from ${d.seatsFrom} to ${d.seatsTo}` : `Moved from ${d.from} to ${d.to}`),
  "subscription.past_due": () => "Became past due",
  "subscription.recovered": () => "Payment recovered",
  "subscription.cancel_scheduled": (d) => `Set to cancel: ${sentence(String(d.reason)).toLowerCase()}`,
  "subscription.resumed": () => "Scheduled cancellation withdrawn",
  "subscription.canceled": (d) => `Canceled${d.duringTrial ? " during the trial" : ""}: ${sentence(String(d.reason)).toLowerCase()}`,
  "invoice.created": (d) => `Invoice ${d.number} issued for ${money(Number(d.totalCents))}`,
  "invoice.paid": (d) => `Invoice ${d.number} paid, ${money(Number(d.totalCents))}`,
  "invoice.payment_failed": (d) => `Payment failed on invoice ${d.number}: ${sentence(String(d.code)).toLowerCase()}${d.attempt ? ` (attempt ${num(Number(d.attempt))} of 4)` : ""}`,
  "invoice.uncollectible": (d) => `Invoice ${d.number} written off, ${money(Number(d.totalCents))}`,
  "invoice.voided": (d) => `Invoice ${d.number} voided`,
};
export const EVENT_TYPES = Object.keys(TEXT);
export const describe = (e: BillingEvent) => TEXT[e.type]?.(e.data) ?? e.type;

export function EventList({ items, showCustomer }: { items: BillingEvent[]; showCustomer?: boolean }) {
  return (
    <ul className="divide-y divide-line text-sm">
      {items.map((e) => (
        <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 px-5 py-3">
          <span>{showCustomer && <><Link className="link" href={`/customers/${e.customerId}`}>{e.customerName}</Link>{" "}</>}{e.invoiceId ? <Link className="hover:underline" href={`/invoices/${e.invoiceId}`}>{describe(e)}</Link> : describe(e)}</span>
          <time className="text-ink-2 tabular-nums" dateTime={e.occurredAt}>{dateTime(e.occurredAt)}</time>
        </li>
      ))}
    </ul>
  );
}
