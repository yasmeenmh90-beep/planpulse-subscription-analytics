import { asc, eq } from "drizzle-orm";
import type { Role } from "@/lib/permissions";
import type { TestCard } from "@/lib/billing-math";
import { getDb, schema } from "@/server/db";
import { login } from "@/server/auth";
import * as engine from "@/server/services/billing-engine";
import { DEMO_PLANS, DEMO_USERS, seedUsers, wipe } from "../../scripts/seed-data";

export const PASSWORD = "integration-pass-1";
export const at = (s: string) => new Date(s.length === 10 ? `${s}T12:00:00.000Z` : s);
export const db = getDb;

export async function reset() {
  await wipe();
  await seedUsers(PASSWORD);
  const rows = await db().insert(schema.plans).values(DEMO_PLANS).returning();
  return Object.fromEntries(rows.map((p) => [p.code, p])) as Record<string, engine.Plan>;
}
let n = 0;
export async function makeCustomer(card: TestCard = "ok") {
  n++;
  const [c] = await db().insert(schema.customers).values({ name: `Customer ${n}`, email: `c${n}@test.example`, country: "US", card }).returning();
  return c!;
}
export const tx = <T>(fn: (t: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0]) => Promise<T>) => db().transaction(fn);
export const subscribe = (customerId: string, planId: string, when: Date, seats = 1, skipTrial = true) => tx((t) => engine.startSubscription(t, { customerId, planId, seats, skipTrial }, when));
export const invoicesOf = (customerId: string) => db().select().from(schema.invoices).where(eq(schema.invoices.customerId, customerId)).orderBy(asc(schema.invoices.issuedAt), asc(schema.invoices.number));
export const movementsOf = (customerId: string) => db().select().from(schema.mrrMovements).where(eq(schema.mrrMovements.customerId, customerId)).orderBy(asc(schema.mrrMovements.occurredAt));
export const customer = async (id: string) => (await db().select().from(schema.customers).where(eq(schema.customers.id, id)))[0]!;
export const subs = (customerId: string) => db().select().from(schema.subscriptions).where(eq(schema.subscriptions.customerId, customerId)).orderBy(asc(schema.subscriptions.startedAt));

export async function cookieFor(role: Role) {
  const { token } = await login(DEMO_USERS.find((u) => u.role === role)!.email, PASSWORD);
  return `pp_session=${token}`;
}
type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
/** Calls a route handler exactly as Next.js would, including cookies and params. */
export async function call(handler: Handler, o: { method?: string; path?: string; body?: unknown; raw?: string; cookie?: string; headers?: Record<string, string>; id?: string; params?: Record<string, string> } = {}) {
  const res = await handler(
    new Request(`http://localhost:3000${o.path ?? "/api/v1/x"}`, { method: o.method ?? (o.body !== undefined || o.raw !== undefined ? "POST" : "GET"), body: o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)), headers: { ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers } }),
    { params: Promise.resolve((o.params ?? (o.id ? { id: o.id } : undefined)) as Record<string, string>) },
  );
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* CSV or empty */ }
  return { status: res.status, json, text, headers: res.headers };
}
