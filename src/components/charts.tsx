"use client";
import { useState, type ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { compact, money, month, pct } from "@/lib/format";
import type { Cohorts, SeriesPoint } from "@/lib/types";
import { Card } from "./ui";

const axis = { stroke: "var(--line-strong)", tick: { fill: "var(--ink-2)", fontSize: 12 }, tickLine: false } as const;
const usd = (c: number) => (c < 0 ? "-$" : "$") + compact(Math.abs(c) / 100);

/** Every chart carries the same figures as a table, so nothing depends on colour or hovering. */
function ChartCard({ title, note, chart, table }: { title: string; note: string; chart: ReactNode; table: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card title={title} note={note} action={<button className="text-sm font-medium text-accent hover:underline" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>{asTable ? "Show chart" : "Show table"}</button>}>
      {asTable ? <div className="max-h-80 overflow-auto">{table}</div> : chart}
    </Card>
  );
}

function Tip({ label, rows }: { label: string; rows: { name: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink shadow-md">
      <p className="mb-1 font-medium">{label}</p>
      {rows.map((r) => (
        <p key={r.name} className="flex items-center justify-between gap-6">
          <span className="flex items-center gap-2 text-ink-2">{r.color && <span className="size-2.5 rounded-sm" style={{ background: r.color }} />}{r.name}</span>
          <span className="font-medium tabular-nums">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

const SimpleTable = ({ data, name, get }: { data: SeriesPoint[]; name: string; get: (p: SeriesPoint) => number }) => (
  <table className="table"><thead><tr><th>Month</th><th className="n">{name}</th></tr></thead>
    <tbody>{data.map((p) => <tr key={p.month}><td>{month(p.month)}</td><td className="n">{money(get(p))}</td></tr>)}</tbody></table>
);

export function MrrChart({ data }: { data: SeriesPoint[] }) {
  return (
    <ChartCard title="Monthly recurring revenue" note="At the end of each month. The last point is today."
      table={<SimpleTable data={data} name="MRR" get={(p) => p.mrrCents} />}
      chart={
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="month" tickFormatter={month} {...axis} minTickGap={16} />
            <YAxis tickFormatter={usd} {...axis} axisLine={false} width={52} />
            <Tooltip isAnimationActive={false} cursor={{ stroke: "var(--line-strong)" }} content={({ active, payload }) => { const p = payload?.[0]?.payload as SeriesPoint | undefined; return active && p ? <Tip label={month(p.month)} rows={[{ name: "MRR", value: money(p.mrrCents), color: "var(--s-new)" }]} /> : null; }} />
            <Area dataKey="mrrCents" stroke="var(--s-new)" strokeWidth={2} fill="var(--s-new)" fillOpacity={0.1} isAnimationActive={false} activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }} />
          </AreaChart>
        </ResponsiveContainer>} />
  );
}

const MOVES = [["new", "New"], ["expansion", "Expansion"], ["reactivation", "Returned"], ["contraction", "Contraction"], ["churn", "Churn"]] as const;
export function MovementChart({ data }: { data: SeriesPoint[] }) {
  return (
    <ChartCard title="What moved MRR" note="Monthly gains above the line, losses below it"
      table={<table className="table"><thead><tr><th>Month</th>{MOVES.map(([k, l]) => <th key={k} className="n">{l}</th>)}<th className="n">Net</th></tr></thead>
        <tbody>{data.map((p) => <tr key={p.month}><td>{month(p.month)}</td>{MOVES.map(([k]) => <td key={k} className="n">{money(p[k])}</td>)}<td className="n font-medium">{money(MOVES.reduce((s, [k]) => s + p[k], 0))}</td></tr>)}</tbody></table>}
      chart={<>
        <ResponsiveContainer width="100%" height={236}>
          <BarChart data={data} stackOffset="sign" margin={{ top: 8, right: 12, left: 0, bottom: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="month" tickFormatter={month} {...axis} axisLine={false} minTickGap={16} />
            <YAxis tickFormatter={usd} {...axis} axisLine={false} width={52} />
            <ReferenceLine y={0} stroke="var(--line-strong)" />
            <Tooltip isAnimationActive={false} cursor={{ fill: "var(--ink)", fillOpacity: 0.05 }} content={({ active, payload }) => { const p = payload?.[0]?.payload as SeriesPoint | undefined; return active && p ? <Tip label={month(p.month)} rows={[...MOVES.map(([k, l]) => ({ name: l, value: money(p[k]), color: `var(--s-${k})` })), { name: "Net", value: money(MOVES.reduce((s, [k]) => s + p[k], 0)) }]} /> : null; }} />
            {MOVES.map(([k]) => <Bar key={k} dataKey={k} stackId="m" fill={`var(--s-${k})`} stroke="var(--surface)" strokeWidth={1} maxBarSize={24} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">{MOVES.map(([k, l]) => <li key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: `var(--s-${k})` }} />{l}</li>)}</ul>
      </>} />
  );
}

export function CashChart({ data }: { data: SeriesPoint[] }) {
  return (
    <ChartCard title="Cash collected" note="Invoices paid each month. Annual plans land all at once."
      table={<SimpleTable data={data} name="Collected" get={(p) => p.collectedCents} />}
      chart={
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="month" tickFormatter={month} {...axis} minTickGap={16} />
            <YAxis tickFormatter={usd} {...axis} axisLine={false} width={52} />
            <Tooltip isAnimationActive={false} cursor={{ fill: "var(--ink)", fillOpacity: 0.05 }} content={({ active, payload }) => { const p = payload?.[0]?.payload as SeriesPoint | undefined; return active && p ? <Tip label={month(p.month)} rows={[{ name: "Collected", value: money(p.collectedCents) }]} /> : null; }} />
            <Bar dataKey="collectedCents" fill="var(--s-new)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>} />
  );
}

export function PlanMix({ data }: { data: { name: string; customers: number; mrrCents: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.mrrCents));
  const total = data.reduce((s, d) => s + d.mrrCents, 0) || 1;
  return (
    <Card title="MRR by plan" note="Paying customers only, right now">
      {data.length === 0 ? <p className="py-8 text-center text-ink-2">No paying customers yet.</p> : (
        <table className="w-full text-sm">
          <thead className="sr-only"><tr><th>Plan</th><th>MRR</th><th>Share</th></tr></thead>
          <tbody>{data.map((d) => (
            <tr key={d.name}><td className="py-2.5">
              <div className="flex items-baseline justify-between gap-3"><span>{d.name} <span className="text-ink-2">{d.customers} {d.customers === 1 ? "customer" : "customers"}</span></span></div>
              <div className="mt-1.5 h-2.5"><div className="h-full rounded-r" style={{ width: `${(d.mrrCents / max) * 100}%`, background: "var(--s-new)" }} /></div>
            </td><td className="w-24 pl-4 text-right align-bottom font-medium tabular-nums">{money(d.mrrCents, { whole: true })}</td><td className="w-14 text-right align-bottom tabular-nums text-ink-2">{pct(d.mrrCents / total, 0)}</td></tr>
          ))}</tbody>
        </table>
      )}
    </Card>
  );
}

/** Index into the twelve-step --r ramp in globals.css. Most retention sits between 50% and 100%, so the ramp spans that range. */
const step = (r: number) => Math.round(Math.max(0, (r - 0.5) / 0.5) * 11);
export function CohortTable({ data }: { data: Cohorts["cohorts"] }) {
  const width = Math.max(0, ...data.map((c) => c.kept.length));
  return (
    <Card title="Customer retention by first paid month" note="Share still paying at the end of each later month. Stronger color means more kept, scaled from 50% to 100%." flush>
      {data.length === 0 ? <p className="px-5 py-10 text-center text-ink-2">Retention appears once customers start paying.</p> : (
        <table className="mb-4 ml-5 border-separate border-spacing-0.5 pr-5 text-sm">
          <thead><tr className="text-ink-2"><th className="pr-3 text-left font-medium">First paid</th><th className="pr-3 text-right font-medium">Customers</th>{Array.from({ length: width }, (_, k) => <th key={k} className="min-w-14 text-center font-medium">{k === 0 ? "Month 0" : k}</th>)}</tr></thead>
          <tbody>{data.map((c) => (
            <tr key={c.cohort}><th className="whitespace-nowrap pr-3 text-left font-medium">{month(c.cohort)}</th><td className="pr-3 text-right tabular-nums">{c.size}</td>
              {c.kept.map((n, k) => { const r = n / c.size; return <td key={k} title={`${n} of ${c.size} customers`} className="h-8 rounded text-center tabular-nums" style={{ background: `var(--r${step(r)})`, color: `var(--ri${step(r)})` }}>{Math.round(r * 100)}%</td>; })}
            </tr>))}</tbody>
        </table>
      )}
    </Card>
  );
}

/** The page's lead figure: MRR over the same months as the Trends charts, drawn small and without axes. */
export function MrrHero({ data, mrrCents, change, asOf }: { data: SeriesPoint[]; mrrCents: number; change: number | null; asOf: string }) {
  const first = data[0], last = data.at(-1);
  return (
    <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-xl bg-nav text-white">
      <div className="px-6 pt-5">
        <p className="text-white/75">Monthly recurring revenue</p>
        <p className="mt-1 text-5xl font-semibold tracking-tight">{money(mrrCents, { whole: true })}</p>
        <p className="mt-2 text-white/85">{change === null ? `As of ${asOf}` : `${change >= 0 ? "Up" : "Down"} ${pct(Math.abs(change))} in 30 days`}</p>
      </div>
      <div className="mt-4" role="img" aria-label={first && last ? `MRR went from ${money(first.mrrCents)} in ${month(first.month)} to ${money(last.mrrCents)} in ${month(last.month)}` : "No history yet"}>
        <ResponsiveContainer width="100%" height={112}>
          <AreaChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} accessibilityLayer={false}>
            <Tooltip isAnimationActive={false} cursor={{ stroke: "rgb(255 255 255 / 0.4)" }} content={({ active, payload }) => { const p = payload?.[0]?.payload as SeriesPoint | undefined; return active && p ? <Tip label={month(p.month)} rows={[{ name: "MRR", value: money(p.mrrCents) }]} /> : null; }} />
            <Area dataKey="mrrCents" stroke="#6aabf1" strokeWidth={2} fill="#6aabf1" fillOpacity={0.18} isAnimationActive={false} activeDot={{ r: 4, stroke: "#15202b", strokeWidth: 2 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
