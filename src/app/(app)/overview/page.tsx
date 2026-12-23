"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CashChart, CohortTable, MovementChart, MrrChart, MrrHero, PlanMix } from "@/components/charts";
import { useCan } from "@/components/session";
import { Badge, Card, Load, PageHeader, type Tone } from "@/components/ui";
import { useApi } from "@/lib/api";
import { date, money, num, pct } from "@/lib/format";
import type { AtRisk, Cohorts, Overview } from "@/lib/types";

const SIGNAL: Record<string, [Tone, string, string]> = {
  payment_overdue: ["bad", "Payment overdue", "Ask for a new card"],
  cancel_scheduled: ["warn", "Leaving", "Call before the end date"],
  no_usage: ["warn", "Gone quiet", "Check they are set up"],
  usage_drop: ["warn", "Usage falling", "Ask what changed"],
};

export default function OverviewPage() {
  const allowed = useCan()("analytics:read");
  const [months, setMonths] = useState(12);
  const o = useApi<Overview>(allowed ? `/analytics/overview?months=${months}` : null);
  const c = useApi<Cohorts>(allowed ? `/analytics/cohorts?months=${months}` : null);
  const risk = useApi<AtRisk>(allowed ? "/analytics/at-risk" : null);
  if (!allowed) return <PageHeader title="Overview" sub="Your role does not include analytics. Ask an admin if you need it." />;
  const k = o.data?.kpis;
  return (
    <>
      <PageHeader title="Overview" sub={o.data ? `As of ${date(o.data.asOf)}` : " "}>
        <details className="relative">
          <summary className="btn list-none">Export CSV</summary>
          <div className="absolute right-0 z-10 mt-1 w-48 rounded-md border border-line bg-surface py-1 text-sm shadow-lg">
            {[["customers", "Customers"], ["invoices", "Invoices"], ["mrr-movements", "MRR movements"]].map(([f, l]) => <a key={f} className="block px-4 py-2 hover:bg-plane" href={`/api/v1/exports/${f}`} download>{l}</a>)}
          </div>
        </details>
      </PageHeader>

      <Load q={o} rows={3}>{(d) => (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <MrrHero data={d.series} mrrCents={k!.mrrCents} change={k!.mrrChange30d} asOf={date(d.asOf)} />
          <dl className="card grid grid-cols-2 gap-px overflow-hidden bg-line! md:grid-cols-3">
            <Kpi label="Annual run rate" value={money(k!.arrCents, { whole: true })} note="MRR times 12" />
            <Kpi label="Paying customers" value={num(k!.payingCustomers)} delta={{ good: k!.payingCustomersChange30d >= 0, text: `${k!.payingCustomersChange30d >= 0 ? "Up" : "Down"} ${Math.abs(k!.payingCustomersChange30d)} in 30 days` }} />
            <Kpi label="Average per customer" value={k!.arpaCents === null ? "n/a" : money(k!.arpaCents, { whole: true })} note="MRR per paying customer" />
            <Kpi label="Churn, 30 days" value={pct(k!.churn30d)} note={`${k!.churnedCustomers30d} lost. Before that: ${pct(k!.churnPrev30d)}`} />
            <Kpi label="Net revenue retention" value={pct(k!.nrr12m)} note="Customers from a year ago" />
            <Kpi label="Trial conversion" value={pct(k!.trialConversion90d, 0)} note={`${k!.trialsEnded90d} ended in 90 days`} />
          </dl>
        </div>
      )}</Load>

      <div className="mt-6">
        <Card title="Accounts to contact" note={risk.data ? `${money(risk.data.mrrAtRiskCents, { whole: true })} of MRR is at risk, largest accounts first` : "Largest accounts first"} flush>
          <Load q={risk} empty={(d) => d.items.length === 0 && "No account needs attention right now."}>{(d) => (
            <div className="max-h-96 overflow-auto"><table className="table">
              <thead className="sticky top-0 bg-surface"><tr><th>Customer</th><th>Plan</th><th className="n">MRR</th><th>Why</th><th>Suggested step</th></tr></thead>
              <tbody>{d.items.map((i) => (
                <tr key={i.customerId}>
                  <td><Link className="link" href={`/customers/${i.customerId}`}>{i.name}</Link></td><td>{i.planName}</td><td className="n">{money(i.mrrCents)}</td>
                  <td><div className="space-y-1">{i.signals.map((s) => <div key={s.signal} className="flex flex-wrap items-center gap-2"><Badge tone={SIGNAL[s.signal]![0]}>{SIGNAL[s.signal]![1]}</Badge><span className="text-ink-2">{s.detail}</span></div>)}</div></td>
                  <td>{SIGNAL[i.signals[0]!.signal]![2]}</td>
                </tr>))}</tbody>
            </table></div>
          )}</Load>
        </Card>
      </div>

      <div className="mt-8 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Trends</h2>
        <fieldset className="flex rounded-md border border-line-strong bg-surface p-0.5 text-sm">
          <legend className="sr-only">Period for the charts below</legend>
          {[3, 6, 12].map((m) => (
            <label key={m} className={`cursor-pointer rounded px-3 py-1.5 font-medium has-focus-visible:outline-2 has-focus-visible:outline-accent ${months === m ? "bg-solid text-white" : "text-ink-2 hover:text-ink"}`}>
              <input type="radio" name="months" className="sr-only" checked={months === m} onChange={() => setMonths(m)} />{m} months
            </label>))}
        </fieldset>
      </div>
      <Load q={o}>{(d) => (
        <div className="grid gap-4 lg:grid-cols-2">
          <MrrChart data={d.series} /><MovementChart data={d.series} /><CashChart data={d.series} /><PlanMix data={d.planMix} />
        </div>
      )}</Load>
      <div className="mt-4"><Load q={c}>{(d) => <CohortTable data={d.cohorts} />}</Load></div>
    </>
  );
}

function Kpi({ label, value, note, delta }: { label: string; value: string; note?: ReactNode; delta?: { good: boolean; text: string } | null }) {
  return (
    <div className="bg-surface px-5 py-4">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tracking-tight">{value}</dd>
      {delta && <dd className={`text-sm ${delta.good ? "text-good" : "text-bad"}`}>{delta.text}</dd>}
      {note && <dd className="text-sm text-ink-2">{note}</dd>}
    </div>
  );
}
