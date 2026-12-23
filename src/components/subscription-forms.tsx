"use client";
import { useState } from "react";
import { ErrorNote, FormActions, formValues, Input, Modal, Select } from "./ui";
import { useAction, useApi, type ApiError } from "@/lib/api";
import { api } from "@/lib/api";
import { date, money } from "@/lib/format";
import type { CustomerDetail, Plan, Quote } from "@/lib/types";
import useSWR from "swr";

const planLabel = (p: Plan) => `${p.name}, ${money(p.priceCents)} per seat ${p.interval === "month" ? "a month" : "a year"}`;
type Sub = NonNullable<CustomerDetail["subscription"]>;

export function StartForm({ customerId, returning, onClose }: { customerId: string; returning: boolean; onClose: () => void }) {
  const plans = useApi<{ items: Plan[] }>("/plans");
  const { run, busy, error } = useAction();
  const active = plans.data?.items.filter((p) => p.active) ?? [];
  const [planId, setPlanId] = useState("");
  const [skip, setSkip] = useState(false);
  const plan = active.find((p) => p.id === planId) ?? active[0];
  const trial = !returning && !skip && !!plan && plan.trialDays > 0;
  return (
    <Modal title="Start subscription" onClose={onClose}>
      <form className="space-y-4" noValidate onSubmit={async (e) => { const v = formValues(e); if (await run("/subscriptions", { customerId, planId: plan?.id ?? "", seats: Number(v.seats), skipTrial: skip })) onClose(); }}>
        <Select label="Plan" value={plan?.id ?? ""} onChange={(e) => setPlanId(e.target.value)} error={error?.fields.planId}>{active.map((p) => <option key={p.id} value={p.id}>{planLabel(p)}</option>)}</Select>
        <Input label="Seats" name="seats" type="number" min={1} defaultValue={1} error={error?.fields.seats} />
        {plan && plan.trialDays > 0 && !returning && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} />Skip the {plan.trialDays}-day trial</label>}
        <p className="rounded-md bg-plane px-4 py-3 text-sm">{trial ? `Free for ${plan!.trialDays} days, then the card is charged.` : "The card is charged as soon as you start."}{returning && " Trials are for first-time customers only."}</p>
        <ErrorNote error={error} />
        <FormActions onCancel={onClose} busy={busy} disabled={!plan} label="Start subscription" />
      </form>
    </Modal>
  );
}

export function ChangeForm({ sub, onClose }: { sub: Sub; onClose: () => void }) {
  const plans = useApi<{ items: Plan[] }>("/plans");
  const { run, busy, error } = useAction();
  const [planId, setPlanId] = useState(sub.planId);
  const [seats, setSeats] = useState(String(sub.seats));
  const n = Number(seats);
  const changed = (planId !== sub.planId || n !== sub.seats) && Number.isInteger(n) && n > 0;
  const quote = useSWR<Quote, ApiError>(changed ? ["preview", sub.id, planId, n] : null, () => api<Quote>(`/subscriptions/${sub.id}/preview`, { method: "POST", body: { planId, seats: n } }), { shouldRetryOnError: false, revalidateOnFocus: false });
  const q = changed ? quote.data : undefined;
  return (
    <Modal title="Change plan or seats" onClose={onClose}>
      <form className="space-y-4" noValidate onSubmit={async (e) => { e.preventDefault(); if (await run(`/subscriptions/${sub.id}/change`, { planId, seats: n })) onClose(); }}>
        <Select label="Plan" value={planId} onChange={(e) => setPlanId(e.target.value)} error={error?.fields.planId}>
          {plans.data?.items.filter((p) => p.active || p.id === sub.planId).map((p) => <option key={p.id} value={p.id}>{planLabel(p)}</option>)}
        </Select>
        <Input label="Seats" type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} error={error?.fields.seats} />
        <div className="min-h-32 rounded-md bg-plane px-4 py-3 text-sm" aria-live="polite">
          {!changed ? <p className="text-ink-2">Choose a different plan or number of seats to see the cost.</p>
            : quote.error ? <p className="text-bad">{quote.error.message}</p>
            : !q ? <p className="text-ink-2">Working out the cost…</p>
            : q.trialing ? <p>No charge now. The new plan starts being billed when the trial ends on {date(sub.currentPeriodEnd)}.</p>
            : (<dl className="space-y-1">
                <Line k="New price for the time left" v={money(q.chargeCents)} />
                <Line k="Credit for unused time" v={`-${money(q.creditCents)}`} />
                {q.balanceCents > 0 && <Line k="Existing account credit" v={`-${money(q.balanceCents)}`} />}
                <Line k="Charged today" v={money(q.dueNowCents)} strong />
                {q.balanceAfterCents > 0 && <Line k="Account credit left over" v={money(q.balanceAfterCents)} />}
                <Line k="New MRR" v={money(q.newMrrCents)} />
                {q.newPeriod && <p className="pt-1 text-ink-2">Switching between monthly and annual starts a new billing period today.</p>}
              </dl>)}
        </div>
        <ErrorNote error={error} />
        <FormActions onCancel={onClose} busy={busy} disabled={!q} label="Confirm change" />
      </form>
    </Modal>
  );
}
const Line = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => <div className={`flex justify-between gap-4 ${strong ? "border-t border-line-strong pt-1 font-semibold" : ""}`}><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>;

export function CancelForm({ sub, onClose }: { sub: Sub; onClose: () => void }) {
  const { run, busy, error } = useAction();
  const [when, setWhen] = useState<"period_end" | "now">("period_end");
  return (
    <Modal title="Cancel subscription" onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => { const v = formValues(e); if (await run(`/subscriptions/${sub.id}/cancel`, { when, reason: v.reason })) onClose(); }}>
        <Select label="When" value={when} onChange={(e) => setWhen(e.target.value as typeof when)}>
          <option value="period_end">At the end of the period, {date(sub.currentPeriodEnd)}</option><option value="now">Right now, without a refund</option>
        </Select>
        <Select label="Reason" name="reason" defaultValue="other">
          <option value="too_expensive">Too expensive</option><option value="missing_features">Missing features</option><option value="switched_provider">Switched provider</option><option value="no_longer_needed">No longer needed</option><option value="other">Other</option>
        </Select>
        {sub.usage.overageCents > 0 && <p className="text-sm text-ink-2">Usage over the allowance will be billed in a final invoice.</p>}
        <ErrorNote error={error} />
        <FormActions onCancel={onClose} busy={busy} danger label="Cancel subscription" />
      </form>
    </Modal>
  );
}

export function UsageForm({ customerId, onClose }: { customerId: string; onClose: () => void }) {
  const { run, busy, error } = useAction();
  // One key per opened form: a double click or a retry after a timeout cannot count twice.
  const [key] = useState(() => `manual-${crypto.randomUUID()}`);
  return (
    <Modal title="Record usage" onClose={onClose}>
      <form className="space-y-4" noValidate onSubmit={async (e) => { const v = formValues(e); if (await run("/usage", { customerId, quantity: Number(v.quantity), idempotencyKey: key })) onClose(); }}>
        <Input label="Units used" name="quantity" type="number" min={1} hint="Counted towards the current billing period" error={error?.fields.quantity} autoFocus />
        <ErrorNote error={error} />
        <FormActions onCancel={onClose} busy={busy} label="Record usage" />
      </form>
    </Modal>
  );
}
