"use client";
import { useState } from "react";
import { EVENT_TYPES, EventList } from "@/components/event-list";
import { useCan } from "@/components/session";
import { Badge, Card, ErrorNote, Load, PageHeader, Pager } from "@/components/ui";
import { qs, useAction, useApi } from "@/lib/api";
import { date, dateTime, sentence } from "@/lib/format";
import type { BillingEvent, Clock, Integrity, Paged } from "@/lib/types";

interface RunResult { asOf: string; customersProcessed: number; steps: number; failures: unknown[] }

export default function BillingPage() {
  const run = useCan()("billing:run");
  const [f, setF] = useState({ type: "", page: 1 });
  const events = useApi<Paged<BillingEvent>>(`/billing/events${qs(f)}`);
  const clock = useApi<Clock>("/billing/clock");
  const integrity = useApi<Integrity>(run ? "/analytics/integrity" : null);
  const act = useAction();
  const [last, setLast] = useState<RunResult | null>(null);
  const go = async (path: string, body?: unknown) => setLast(await act.run<RunResult>(path, body));
  return (
    <>
      <PageHeader title="Billing activity" sub="Renewals, charges, retries and cancellations as they happen" />
      {run && (
        <div className="mb-4 grid items-start gap-4 lg:grid-cols-2">
          <Card title="Billing run" note="Charges renewals and retries that are due. Running it twice is harmless.">
            <Load q={clock} rows={2}>{(c) => (<>
              <dl className="mb-4 grid grid-cols-2 gap-4 text-sm"><div><dt className="text-ink-2">Billing date</dt><dd className="font-medium">{date(c.now)}</dd></div><div><dt className="text-ink-2">Last run</dt><dd className="font-medium">{c.lastRunAt ? dateTime(c.lastRunAt) : "Never"}</dd></div></dl>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-primary" disabled={act.busy} onClick={() => go("/billing/run")}>{act.busy ? "Working…" : "Run billing now"}</button>
                {c.testClock && [7, 30].map((d) => <button key={d} className="btn" disabled={act.busy} onClick={() => go("/billing/clock", { days: d })}>Skip ahead {d} days</button>)}
              </div>
              {c.testClock && <p className="mt-3 text-sm text-ink-2">Skipping ahead moves the simulated billing date. It cannot be moved back without reseeding.</p>}
            </>)}</Load>
            <div className="mt-4 empty:hidden" role="status">
              <ErrorNote error={act.error} />
              {last && !act.error && <p className="rounded-md bg-good-wash px-4 py-3 text-sm text-good">{last.customersProcessed === 0 ? "Nothing was due." : `Processed ${last.customersProcessed} customers in ${last.steps} steps, up to ${date(last.asOf)}.`}{last.failures.length > 0 && ` ${last.failures.length} failed. Check the server log.`}</p>}
            </div>
          </Card>
          <Card title="Data checks" note="Compares tables that must always agree">
            <Load q={integrity}>{(d) => <ul className="space-y-2.5 text-sm">{d.checks.map((c) => <li key={c.name} className="flex justify-between gap-4"><span>{c.name}</span><Badge tone={c.problems ? "bad" : "good"}>{c.problems ? `${c.problems} problems` : "Passed"}</Badge></li>)}</ul>}</Load>
          </Card>
        </div>)}
      <Card title="Events" flush action={
        <select className="input w-auto py-1.5" aria-label="Event type" value={f.type} onChange={(e) => setF({ type: e.target.value, page: 1 })}><option value="">All events</option>{EVENT_TYPES.map((t) => <option key={t} value={t}>{sentence(t.replace(".", " "))}</option>)}</select>}>
        <Load q={events} rows={8} empty={(d) => d.total === 0 && "No events of this type."}>{(d) => <><EventList items={d.items} showCustomer /><Pager {...d} onPage={(page) => setF({ ...f, page })} /></>}</Load>
      </Card>
    </>
  );
}
