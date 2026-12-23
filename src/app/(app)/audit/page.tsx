"use client";
import { useDeferredValue, useState } from "react";
import { useCan } from "@/components/session";
import { Load, PageHeader, Pager } from "@/components/ui";
import { qs, useApi } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { AuditRow, Paged } from "@/lib/types";

const KINDS = ["user", "customer", "subscription", "invoice", "plan", "billing", "export", "system"];

export default function AuditPage() {
  const allowed = useCan()("audit:read");
  const [f, setF] = useState({ entityType: "", actor: "", page: 1 });
  const d = useDeferredValue(f);
  const q = useApi<Paged<AuditRow>>(allowed ? `/audit-logs${qs(d)}` : null);
  if (!allowed) return <PageHeader title="Audit log" sub="Only admins can read the audit log." />;
  return (
    <>
      <PageHeader title="Audit log" sub="Who changed what, and when. Entries cannot be edited or deleted from the app." />
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" type="search" aria-label="Filter by email" placeholder="Filter by email" value={f.actor} onChange={(e) => setF({ ...f, actor: e.target.value, page: 1 })} />
        <select className="input w-auto" aria-label="Record type" value={f.entityType} onChange={(e) => setF({ ...f, entityType: e.target.value, page: 1 })}><option value="">Any record</option>{KINDS.map((k) => <option key={k} value={k}>{k[0]!.toUpperCase() + k.slice(1)}</option>)}</select>
      </div>
      <div className="card overflow-hidden"><Load q={q} rows={8} empty={(x) => x.total === 0 && "No entries match."}>{(x) => (<>
        <ul className="divide-y divide-line text-sm">{x.items.map((a) => (
          <li key={a.id}><details className="group">
            <summary className="flex list-none flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 px-5 py-3 hover:bg-plane">
              <span><span className="font-medium">{a.actorEmail}</span> <span className="text-ink-2">({a.actorRole})</span> {a.summary}</span>
              <time className="tabular-nums text-ink-2" dateTime={a.at}>{dateTime(a.at)}</time>
            </summary>
            <div className="space-y-3 bg-plane px-5 py-4">
              <p className="text-ink-2">Action {a.action}. {a.entityId && `Record ${a.entityId}. `}{a.requestId && `Request ${a.requestId}.`}</p>
              <div className="grid gap-3 lg:grid-cols-2">{([["Before", a.before], ["After", a.after]] as const).filter(([, v]) => v !== null).map(([k, v]) => <div key={k} className="min-w-0"><p className="mb-1 font-medium">{k}</p><pre className="max-h-64 overflow-auto rounded-md border border-line bg-surface p-3 text-xs">{JSON.stringify(v, null, 2)}</pre></div>)}</div>
            </div>
          </details></li>))}</ul>
        <Pager {...x} onPage={(page) => setF({ ...f, page })} /></>)}</Load></div>
    </>
  );
}
