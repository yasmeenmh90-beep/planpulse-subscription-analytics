import { eq, ne, sql } from "drizzle-orm";
import { addDays } from "../src/lib/billing-math";
import { hashPassword } from "../src/server/auth";
import { getDb, schema } from "../src/server/db";
import { cancelSubscription, changeSubscription, liveSubscription, runBilling, startSubscription } from "../src/server/services/billing-engine";


/** Small seeded generator (mulberry32) so every seed run produces the same story. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Alder", "Brightwater", "Copperline", "Dovetail", "Eastgate", "Fernhill", "Greyfriars", "Harborview", "Ironbridge", "Juniper", "Kestrel", "Larkspur", "Millrace", "Northwind", "Oakhurst", "Pinecrest", "Quarry", "Redwood", "Saltmarsh", "Thornbury"];
const SECOND = ["Logistics", "Health", "Studios", "Analytics", "Foods", "Robotics", "Legal", "Travel", "Energy", "Education"];
const COUNTRIES = ["US", "US", "US", "GB", "IN", "IN", "DE", "CA", "AU", "SG", "FR", "NL"];

export const DEMO_USERS = [
  { email: "admin@planpulse.example", name: "Asha Verma", role: "admin" },
  { email: "billing@planpulse.example", name: "Daniel Okoye", role: "billing" },
  { email: "support@planpulse.example", name: "Mei Tanaka", role: "support" },
  { email: "analyst@planpulse.example", name: "Lucas Moreau", role: "analyst" },
] as const;

export const DEMO_PLANS = [
  { code: "starter-monthly", name: "Starter", description: "For small teams getting set up", interval: "month", priceCents: 1900, includedUnits: 10_000, overagePer1kCents: 150, trialDays: 14 },
  { code: "growth-monthly", name: "Growth", description: "For teams with steady usage", interval: "month", priceCents: 4900, includedUnits: 50_000, overagePer1kCents: 100, trialDays: 14 },
  { code: "scale-monthly", name: "Scale", description: "For high-volume workloads", interval: "month", priceCents: 9900, includedUnits: 200_000, overagePer1kCents: 60, trialDays: 0 },
  { code: "growth-annual", name: "Growth", description: "Growth, paid yearly, two months free", interval: "year", priceCents: 49000, includedUnits: 600_000, overagePer1kCents: 100, trialDays: 14 },
  { code: "scale-annual", name: "Scale", description: "Scale, paid yearly, two months free", interval: "year", priceCents: 99000, includedUnits: 2_400_000, overagePer1kCents: 60, trialDays: 0 },
] satisfies (typeof schema.plans.$inferInsert)[];

export async function wipe() {
  await getDb().execute(sql`truncate users, sessions, login_attempts, plans, customers, subscriptions, usage_records, invoices, invoice_lines, payments, billing_events, mrr_movements, audit_logs restart identity cascade`);
  await getDb().execute(sql`update billing_clock set offset_days = 0, last_run_at = null`);
}

export async function seedUsers(password: string) {
  const passwordHash = await hashPassword(password);
  await getDb().insert(schema.users).values(DEMO_USERS.map((u) => ({ ...u, passwordHash })));
}

/**
 * Builds history by driving the real billing engine through simulated days. Nothing is
 * written straight into invoices or the MRR ledger, so demo data obeys the same rules as live data.
 */
export async function seedHistory(opts: { customers: number; days: number; now: Date; seed?: number }) {
  const db = getDb();
  const rand = rng(opts.seed ?? 42);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;
  const between = (a: number, b: number) => a + rand() * (b - a);
  const start = addDays(opts.now, -opts.days);
  const planRows = await db.insert(schema.plans).values(DEMO_PLANS.map((p) => ({ ...p, createdAt: start }))).returning();
  const plan = Object.fromEntries(planRows.map((p) => [p.code, p]));

  type Action = { at: Date; run: () => Promise<void> };
  const actions: Action[] = [];
  const appetite = new Map<string, { level: number; growth: number; dropsAt: number }>();
  const live = async (customerId: string) => liveSubscription(db, customerId);
  const setCard = (id: string, card: "ok" | "expired" | "declined") => db.update(schema.customers).set({ card }).where(eq(schema.customers.id, id)).then(() => {});
  const guard = (at: Date, run: () => Promise<void>) => { if (at < opts.now) actions.push({ at, run }); };

  for (let i = 0; i < opts.customers; i++) {
    // The exponent skews sign-ups towards recent months: a business that is growing.
    const joined = addDays(start, Math.pow((i + rand()) / opts.customers, 0.7) * (opts.days - 2));
    const batch = Math.floor(i / 200);
    const name = `${FIRST[(i * 7) % 20]} ${SECOND[(i + Math.floor(i / 20)) % 10]}${batch ? ` ${batch + 1}` : ""}`;
    const slug = name.toLowerCase().replace(/ /g, "-");
    const [c] = await db.insert(schema.customers).values({ name, email: `accounts@${slug}.example`, country: pick(COUNTRIES), createdAt: joined, card: rand() < 0.08 ? "insufficient_funds" : "ok" }).returning();
    const id = c!.id;
    const r = rand();
    const code = r < 0.4 ? "starter-monthly" : r < 0.72 ? "growth-monthly" : r < 0.84 ? "scale-monthly" : r < 0.95 ? "growth-annual" : "scale-annual";
    const seats = Math.ceil(between(1, code.startsWith("scale") ? 12 : 7));
    const day = (n: number) => addDays(joined, n);
    appetite.set(id, { level: between(0.25, 0.95), growth: between(-0.0005, 0.002), dropsAt: rand() < 0.12 ? opts.now.getTime() - between(24, 32) * 86_400_000 : Infinity });

    if (i % 23 === 11) continue; // a few leads never subscribe
    guard(day(0.1), async () => { await db.transaction((tx) => startSubscription(tx, { customerId: id, planId: plan[code]!.id, seats, skipTrial: false }, day(0.1))); });

    if (plan[code]!.trialDays > 0 && rand() < 0.2) {
      const at = day(between(3, 12));
      guard(at, async () => { const s = await live(id); if (s) await db.transaction((tx) => cancelSubscription(tx, s.id, { when: "period_end", reason: pick(["missing_features", "no_longer_needed"]) }, at)); });
      continue;
    }
    if (rand() < 0.4) {
      const at = day(between(35, 220));
      const add = Math.ceil(between(1, 5));
      guard(at, async () => { const s = await live(id); if (s && s.status === "active" && !s.cancelAtPeriodEnd) await db.transaction((tx) => changeSubscription(tx, s.id, { planId: s.planId, seats: s.seats + add }, at)); });
    }
    if (code === "starter-monthly" && rand() < 0.35) {
      const at = day(between(40, 200));
      guard(at, async () => { const s = await live(id); if (s && s.status === "active" && !s.cancelAtPeriodEnd) await db.transaction((tx) => changeSubscription(tx, s.id, { planId: plan["growth-monthly"]!.id, seats: s.seats }, at)); });
    }
    if (rand() < 0.14) {
      const at = day(between(60, 260));
      guard(at, async () => { const s = await live(id); if (s && s.status === "active" && !s.cancelAtPeriodEnd && s.seats > 1) await db.transaction((tx) => changeSubscription(tx, s.id, { planId: s.planId, seats: Math.max(1, Math.floor(s.seats / 2)) }, at)); });
    }
    if (rand() < 0.1) {
      const at = day(between(30, 250));
      const recovers = rand() < 0.5;
      guard(at, () => setCard(id, "expired"));
      if (recovers) guard(addDays(at, 34), () => setCard(id, "ok"));
    }
    if (rand() < 0.3) {
      const at = day(between(45, 260));
      guard(at, async () => { const s = await live(id); if (s && !s.cancelAtPeriodEnd) await db.transaction((tx) => cancelSubscription(tx, s.id, { when: "period_end", reason: pick(["too_expensive", "switched_provider", "missing_features", "no_longer_needed"]) }, at)); });
      if (rand() < 0.45) {
        const back = addDays(at, between(50, 110));
        guard(back, async () => { if (!(await live(id))) { await setCard(id, "ok"); await db.transaction((tx) => startSubscription(tx, { customerId: id, planId: plan["growth-monthly"]!.id, seats, skipTrial: true }, back)); } });
      }
    }
    // A handful of cards stop working shortly before "today", so the demo opens with live dunning cases.
    if (i % 13 === 5) guard(addDays(opts.now, -26), () => setCard(id, "declined"));
  }
  actions.sort((a, b) => a.at.getTime() - b.at.getTime());

  let next = 0;
  for (let d = 0; d <= opts.days; d++) {
    const today = d === opts.days ? opts.now : addDays(start, d);
    while (next < actions.length && actions[next]!.at <= today) {
      const a = actions[next++]!;
      try { await a.run(); } catch (e) { if (!(e as { status?: number }).status) throw e; /* a rule said no, as it would in life */ }
    }
    const run = await runBilling(today);
    if (run.failures.length) throw new Error(`Seeding hit ${run.failures.length} billing failures`);
    if (d % 3 === 0) await recordDay(today);
  }

  async function recordDay(at: Date) {
    const subs = await db.select({ s: schema.subscriptions, p: schema.plans }).from(schema.subscriptions)
      .innerJoin(schema.plans, eq(schema.plans.id, schema.subscriptions.planId)).where(ne(schema.subscriptions.status, "canceled")).orderBy(schema.subscriptions.startedAt);
    const values = subs.flatMap(({ s, p }) => {
      const a = appetite.get(s.customerId)!;
      const perRecord = p.includedUnits / (p.interval === "year" ? 122 : 10);
      const age = (at.getTime() - s.startedAt.getTime()) / 86_400_000;
      const quantity = Math.round(perRecord * a.level * (1 + a.growth * age) * between(0.7, 1.3) * (at.getTime() > a.dropsAt ? 0.2 : 1));
      return quantity > 0 && at < s.currentPeriodEnd ? [{ subscriptionId: s.id, quantity, occurredAt: at, idempotencyKey: `seed-${at.toISOString().slice(0, 10)}`, createdAt: at }] : [];
    });
    if (values.length) await db.insert(schema.usageRecords).values(values);
  }
  await db.update(schema.billingClock).set({ lastRunAt: opts.now });
}
