import { sql, type SQL } from "drizzle-orm";
import { addDays } from "@/lib/billing-math";
import { money } from "@/lib/format";
import { getDb } from "../db";

/**
 * Metric definitions are written out in docs/METRICS.md. Everything about recurring
 * revenue reads the append-only mrr_movements ledger, so any past date can be
 * recomputed and always gives the same answer.
 */
async function rows<T>(q: SQL): Promise<T[]> {
  return (await getDb().execute(q)).rows as T[];
}
const iso = (d: Date) => sql`${d.toISOString()}::timestamptz`;
const ratio = (a: number, b: number) => (b === 0 ? null : a / b);

export function monthStarts(now: Date, months: number): Date[] {
  return Array.from({ length: months }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1 - i), 1)));
}

/** Per-customer MRR at two instants, reduced to the numbers churn and NRR need. */
async function compare(from: Date, to: Date) {
  const [r] = await rows<{ start_mrr: number; end_mrr: number; start_n: number; end_n: number; lost_n: number; kept_mrr: number }>(sql`
    with per as (
      select customer_id,
        coalesce(sum(delta_cents) filter (where occurred_at <= ${iso(from)}), 0) as a, sum(delta_cents) as b
      from mrr_movements where occurred_at <= ${iso(to)} group by customer_id)
    select coalesce(sum(a), 0)::float8 as start_mrr, coalesce(sum(b), 0)::float8 as end_mrr,
      count(*) filter (where a > 0)::int as start_n, count(*) filter (where b > 0)::int as end_n,
      count(*) filter (where a > 0 and b <= 0)::int as lost_n, coalesce(sum(b) filter (where a > 0), 0)::float8 as kept_mrr
    from per`);
  return r!;
}

export async function overview(now: Date, months: number) {
  const starts = monthStarts(now, months);
  const since = starts[0]!;
  const [d30, prev30, y1, movement, opening, cash, mix, trials, usage] = await Promise.all([
    compare(addDays(now, -30), now),
    compare(addDays(now, -60), addDays(now, -30)),
    compare(addDays(now, -365), now),
    rows<{ m: string; type: string; cents: number }>(sql`
      select to_char(occurred_at at time zone 'UTC', 'YYYY-MM') as m, type::text, sum(delta_cents)::float8 as cents
      from mrr_movements where occurred_at >= ${iso(since)} and occurred_at <= ${iso(now)} group by 1, 2`),
    rows<{ cents: number }>(sql`select coalesce(sum(delta_cents), 0)::float8 as cents from mrr_movements where occurred_at < ${iso(since)}`),
    rows<{ m: string; cents: number }>(sql`
      select to_char(paid_at at time zone 'UTC', 'YYYY-MM') as m, sum(total_cents)::float8 as cents
      from invoices where status = 'paid' and paid_at >= ${iso(since)} and paid_at <= ${iso(now)} group by 1`),
    rows<{ name: string; interval: string; customers: number; cents: number }>(sql`
      select p.name, p.interval::text, count(*)::int as customers,
        sum(case when p.interval = 'year' then round(p.price_cents * s.seats / 12.0) else p.price_cents * s.seats end)::float8 as cents
      from subscriptions s join plans p on p.id = s.plan_id where s.status in ('active', 'past_due') group by p.id order by cents desc`),
    rows<{ ended: number; converted: number }>(sql`
      select count(*)::int as ended, count(*) filter (where exists (
        select 1 from billing_events e where e.subscription_id = s.id and e.type = 'subscription.trial_converted'))::int as converted
      from subscriptions s where s.trial_end is not null and coalesce(least(s.canceled_at, s.trial_end), s.trial_end) between ${iso(addDays(now, -90))} and ${iso(now)}`),
    rows<{ m: string; units: number }>(sql`
      select to_char(occurred_at at time zone 'UTC', 'YYYY-MM') as m, sum(quantity)::float8 as units
      from usage_records where occurred_at >= ${iso(since)} and occurred_at <= ${iso(now)} group by 1`),
  ]);

  let running = opening[0]!.cents;
  const series = starts.map((s) => {
    const m = s.toISOString().slice(0, 7);
    const of = (t: string) => movement.find((r) => r.m === m && r.type === t)?.cents ?? 0;
    const row = { month: m, new: of("new"), reactivation: of("reactivation"), expansion: of("expansion"), contraction: of("contraction"), churn: of("churn") };
    running += row.new + row.reactivation + row.expansion + row.contraction + row.churn;
    return { ...row, mrrCents: running, collectedCents: cash.find((r) => r.m === m)?.cents ?? 0, usageUnits: usage.find((r) => r.m === m)?.units ?? 0 };
  });

  return {
    asOf: now, months,
    kpis: {
      mrrCents: d30.end_mrr, mrrChange30d: ratio(d30.end_mrr - d30.start_mrr, d30.start_mrr), arrCents: d30.end_mrr * 12,
      payingCustomers: d30.end_n, payingCustomersChange30d: d30.end_n - d30.start_n, arpaCents: ratio(d30.end_mrr, d30.end_n),
      churn30d: ratio(d30.lost_n, d30.start_n), churnPrev30d: ratio(prev30.lost_n, prev30.start_n), churnedCustomers30d: d30.lost_n,
      nrr12m: ratio(y1.kept_mrr, y1.start_mrr), trialConversion90d: ratio(trials[0]!.converted, trials[0]!.ended), trialsEnded90d: trials[0]!.ended,
    },
    series,
    planMix: mix.map((p) => ({ name: `${p.name} (${p.interval === "year" ? "annual" : "monthly"})`, customers: p.customers, mrrCents: p.cents })),
  };
}

/** Share of each first-payment month still paying at the end of every later calendar month. */
export async function cohorts(now: Date, months: number) {
  const starts = monthStarts(now, months);
  const data = await rows<{ cohort: string; k: number; size: number; kept: number }>(sql`
    with bal as (
      select customer_id, occurred_at, sum(delta_cents) over w as bal, lead(occurred_at) over w as until
      from mrr_movements where occurred_at <= ${iso(now)} window w as (partition by customer_id order by occurred_at, id)),
    first as (select customer_id, date_trunc('month', min(occurred_at) at time zone 'UTC') as cohort from bal where bal > 0 group by 1),
    grid as (
      select f.customer_id, f.cohort, k, least((f.cohort + make_interval(months => k + 1)) at time zone 'UTC' - interval '1 microsecond', ${iso(now)}) as at
      from first f cross join generate_series(0, ${months - 1}::int) k
      where f.cohort >= ${iso(starts[0]!)} at time zone 'UTC' and f.cohort + make_interval(months => k) <= ${iso(now)} at time zone 'UTC')
    select to_char(g.cohort, 'YYYY-MM') as cohort, g.k::int, count(*)::int as size,
      count(b.customer_id)::int as kept
    from grid g
    -- Balance intervals of one customer never overlap, so this matches at most one row per cell.
    -- A join lets Postgres hash on customer_id; the earlier EXISTS form rescanned the ledger for every cell.
    left join bal b on b.customer_id = g.customer_id and b.bal > 0 and b.occurred_at <= g.at and (b.until is null or b.until > g.at)
    group by 1, 2 order by 1, 2`);
  const map = new Map<string, { cohort: string; size: number; kept: number[] }>();
  for (const r of data) {
    if (!map.has(r.cohort)) map.set(r.cohort, { cohort: r.cohort, size: r.size, kept: [] });
    map.get(r.cohort)!.kept[r.k] = r.kept;
  }
  return { asOf: now, cohorts: [...map.values()] };
}

export type RiskSignal = "payment_overdue" | "cancel_scheduled" | "usage_drop" | "no_usage";

/** Plain rules rather than a score, so a reviewer can always see why an account is on the list. */
export async function accountsAtRisk(now: Date) {
  const data = await rows<{ id: string; name: string; plan: string; mrr: number; status: string; cancel: boolean; ends: string; recent: number; prior: number; age: number; overdue: number }>(sql`
    select c.id, c.name, p.name as plan, s.status::text, s.cancel_at_period_end as cancel, s.current_period_end as ends,
      (case when p.interval = 'year' then round(p.price_cents * s.seats / 12.0) else p.price_cents * s.seats end)::float8 as mrr,
      coalesce(u.recent, 0)::float8 as recent, coalesce(u.prior, 0)::float8 as prior,
      extract(epoch from ${iso(now)} - s.started_at)::float8 / 86400 as age,
      coalesce((select sum(total_cents) from invoices i where i.subscription_id = s.id and i.status = 'open'), 0)::float8 as overdue
    from subscriptions s join customers c on c.id = s.customer_id join plans p on p.id = s.plan_id
    left join lateral (
      select sum(quantity) filter (where occurred_at > ${iso(addDays(now, -30))}) as recent, sum(quantity) filter (where occurred_at <= ${iso(addDays(now, -30))}) as prior
      from usage_records r where r.subscription_id = s.id and r.occurred_at > ${iso(addDays(now, -60))} and r.occurred_at <= ${iso(now)}) u on true
    where s.status in ('active', 'past_due')`);
  const items = data.flatMap((r) => {
    const signals: { signal: RiskSignal; detail: string }[] = [];
    if (r.status === "past_due") signals.push({ signal: "payment_overdue", detail: `${money(r.overdue)} overdue` });
    if (r.cancel) signals.push({ signal: "cancel_scheduled", detail: `Ends ${new Date(r.ends).toISOString().slice(0, 10)}` });
    // Sixty days of history are needed before a drop means anything.
    if (r.age >= 60 && r.recent === 0) signals.push({ signal: "no_usage", detail: "No usage in 30 days" });
    else if (r.age >= 60 && r.prior > 0 && r.recent <= r.prior * 0.5) signals.push({ signal: "usage_drop", detail: `Usage down ${Math.round((1 - r.recent / r.prior) * 100)}% on the previous 30 days` });
    return signals.length ? [{ customerId: r.id, name: r.name, planName: r.plan, mrrCents: r.mrr, signals }] : [];
  }).sort((a, b) => b.mrrCents - a.mrrCents);
  return { asOf: now, items, mrrAtRiskCents: items.reduce((s, i) => s + i.mrrCents, 0) };
}

/** Independent cross-checks between tables. All of them should report zero problems, always. */
export async function integrity() {
  const checks: [name: string, q: SQL][] = [
    ["MRR ledger matches live subscriptions", sql`
      with l as (select customer_id, sum(delta_cents) as c from mrr_movements group by 1),
      s as (select customer_id, sum(case when p.interval = 'year' then round(p.price_cents * s.seats / 12.0) else p.price_cents * s.seats end) as c
        from subscriptions s join plans p on p.id = s.plan_id where s.status in ('active', 'past_due') group by 1)
      select count(*)::int as n from l full join s using (customer_id) where coalesce(l.c, 0) <> coalesce(s.c, 0)`],
    ["Invoice totals equal their lines", sql`
      select count(*)::int as n from (select i.id from invoices i left join invoice_lines l on l.invoice_id = i.id group by i.id having i.total_cents <> coalesce(sum(l.amount_cents), 0)) x`],
    ["Every paid invoice has exactly one successful payment", sql`
      select count(*)::int as n from (select i.id from invoices i left join payments p on p.invoice_id = i.id and p.status = 'succeeded'
        group by i.id having (i.status = 'paid' and i.total_cents > 0 and count(p.id) <> 1) or (i.status <> 'paid' and count(p.id) > 0)) x`],
    ["Overdue subscriptions have an open invoice", sql`
      select count(*)::int as n from subscriptions s where s.status = 'past_due' and not exists (select 1 from invoices i where i.subscription_id = s.id and i.status = 'open')`],
  ];
  const results = await Promise.all(checks.map(async ([name, q]) => ({ name, problems: (await rows<{ n: number }>(q))[0]!.n })));
  return { ok: results.every((r) => r.problems === 0), checks: results };
}
