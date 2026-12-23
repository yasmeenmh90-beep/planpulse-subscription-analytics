import { desc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { ROLES, type Role } from "@/lib/permissions";
import { schema } from "@/server/db";
import type { Plan } from "@/server/services/billing-engine";
import * as atRisk from "@/app/api/v1/analytics/at-risk/route";
import * as cohortsR from "@/app/api/v1/analytics/cohorts/route";
import * as integrityR from "@/app/api/v1/analytics/integrity/route";
import * as overviewR from "@/app/api/v1/analytics/overview/route";
import * as auditR from "@/app/api/v1/audit-logs/route";
import * as loginR from "@/app/api/v1/auth/login/route";
import * as logoutR from "@/app/api/v1/auth/logout/route";
import * as meR from "@/app/api/v1/auth/me/route";
import * as clockR from "@/app/api/v1/billing/clock/route";
import * as eventsR from "@/app/api/v1/billing/events/route";
import * as runR from "@/app/api/v1/billing/run/route";
import * as customersR from "@/app/api/v1/customers/route";
import * as customerR from "@/app/api/v1/customers/[id]/route";
import * as exportsR from "@/app/api/v1/exports/[name]/route";
import * as healthR from "@/app/api/v1/health/route";
import * as invoicesR from "@/app/api/v1/invoices/route";
import * as invoiceR from "@/app/api/v1/invoices/[id]/route";
import * as payR from "@/app/api/v1/invoices/[id]/pay/route";
import * as voidR from "@/app/api/v1/invoices/[id]/void/route";
import * as plansR from "@/app/api/v1/plans/route";
import * as planR from "@/app/api/v1/plans/[id]/route";
import * as subsR from "@/app/api/v1/subscriptions/route";
import * as changeR from "@/app/api/v1/subscriptions/[id]/change/route";
import * as previewR from "@/app/api/v1/subscriptions/[id]/preview/route";
import * as cancelR from "@/app/api/v1/subscriptions/[id]/cancel/route";
import * as resumeR from "@/app/api/v1/subscriptions/[id]/resume/route";
import * as usageR from "@/app/api/v1/usage/route";
import * as usersR from "@/app/api/v1/users/route";
import * as userR from "@/app/api/v1/users/[id]/route";
import { call, cookieFor, db, PASSWORD, reset } from "./helpers";

const cookies = {} as Record<Role, string>;
let plans: Record<string, Plan>;
const NOBODY = "00000000-0000-4000-8000-000000000000";
const lastAudit = async () => (await db().select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.seq)).limit(1))[0]!;
const newCustomer = async (email: string, extra = {}) => (await call(customersR.POST, { cookie: cookies.admin, body: { name: "Acme", email, country: "US", ...extra } })).json;

beforeAll(async () => {
  plans = await reset();
  for (const r of ROLES) cookies[r] = await cookieFor(r);
});

describe("role-based access", () => {
  const everyone: Role[] = [...ROLES];
  // An independent copy of the intended policy: changing permissions.ts by accident breaks this table.
  const matrix: [name: string, handler: Parameters<typeof call>[0], method: string, allowed: Role[]][] = [
    ["GET customers", customersR.GET, "GET", everyone], ["POST customers", customersR.POST, "POST", ["admin", "billing", "support"]],
    ["GET customer", customerR.GET, "GET", everyone], ["PATCH customer", customerR.PATCH, "PATCH", ["admin", "billing", "support"]],
    ["GET plans", plansR.GET, "GET", everyone], ["POST plans", plansR.POST, "POST", ["admin"]], ["PATCH plan", planR.PATCH, "PATCH", ["admin"]],
    ["POST subscriptions", subsR.POST, "POST", ["admin", "billing"]], ["POST change", changeR.POST, "POST", ["admin", "billing"]], ["POST preview", previewR.POST, "POST", ["admin", "billing"]],
    ["POST cancel", cancelR.POST, "POST", ["admin", "billing"]], ["POST resume", resumeR.POST, "POST", ["admin", "billing"]],
    ["GET usage", usageR.GET, "GET", everyone], ["POST usage", usageR.POST, "POST", ["admin", "support"]],
    ["GET invoices", invoicesR.GET, "GET", everyone], ["GET invoice", invoiceR.GET, "GET", everyone], ["POST pay", payR.POST, "POST", ["admin", "billing"]], ["POST void", voidR.POST, "POST", ["admin", "billing"]],
    ["POST billing run", runR.POST, "POST", ["admin", "billing"]], ["GET events", eventsR.GET, "GET", everyone], ["GET clock", clockR.GET, "GET", everyone], ["POST clock", clockR.POST, "POST", ["admin", "billing"]], ["GET integrity", integrityR.GET, "GET", ["admin", "billing"]],
    ["GET overview", overviewR.GET, "GET", ["admin", "billing", "analyst"]], ["GET cohorts", cohortsR.GET, "GET", ["admin", "billing", "analyst"]], ["GET at-risk", atRisk.GET, "GET", ["admin", "billing", "analyst"]],
    ["GET exports", exportsR.GET, "GET", ["admin", "billing", "analyst"]], ["GET audit", auditR.GET, "GET", ["admin"]],
    ["GET users", usersR.GET, "GET", ["admin"]], ["POST users", usersR.POST, "POST", ["admin"]], ["PATCH user", userR.PATCH, "PATCH", ["admin"]],
  ];
  it.each(matrix)("%s", async (_n, handler, method, allowed) => {
    // An empty body is invalid everywhere, so allowed roles get past the gate (400, 404 or 422) without changing data.
    const req = { method, id: NOBODY, ...(method === "GET" ? {} : { raw: "" }) };
    expect((await call(handler, req)).status, "signed out").toBe(401);
    for (const r of ROLES) {
      const { status } = await call(handler, { ...req, cookie: cookies[r] });
      if (allowed.includes(r)) expect([200, 400, 404, 422], `${r} got ${status}`).toContain(status);
      else expect(status, r).toBe(403);
    }
  });
});

describe("signing in", () => {
  it("sets a protected cookie and ends the session on sign-out", async () => {
    const r = await call(loginR.POST, { body: { email: "ADMIN@planpulse.example", password: PASSWORD } });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.json)).not.toContain("scrypt");
    const set = r.headers.get("set-cookie")!;
    expect(set).toMatch(/HttpOnly/); expect(set).toMatch(/SameSite=Lax/);
    const cookie = set.split(";")[0]!;
    expect((await call(meR.GET, { cookie })).json.user.role).toBe("admin");
    expect((await call(logoutR.POST, { method: "POST", cookie })).status).toBe(204);
    expect((await call(meR.GET, { cookie })).status).toBe(401);
  });
  it("gives the same answer for a wrong password and an unknown email, then locks after five", async () => {
    const wrong = await call(loginR.POST, { body: { email: "analyst@planpulse.example", password: "nope" } });
    const unknown = await call(loginR.POST, { body: { email: "ghost@planpulse.example", password: "nope" } });
    expect([wrong.status, wrong.json.error.message]).toEqual([unknown.status, unknown.json.error.message]);
    for (let i = 0; i < 4; i++) await call(loginR.POST, { body: { email: "ghost@planpulse.example", password: "nope" } });
    expect((await call(loginR.POST, { body: { email: "ghost@planpulse.example", password: "nope" } })).status).toBe(429);
    expect(await lastAudit()).toMatchObject({ action: "auth.login_failed", after: { code: "too_many_attempts" } });
  });
});

describe("bad requests", () => {
  const cookie = () => cookies.admin;
  it("explains what is wrong, field by field", async () => {
    const r = await call(customersR.POST, { cookie: cookie(), body: { name: "", email: "x", country: "USA", role: "admin" } });
    expect(r.status).toBe(422);
    expect(Object.keys(r.json.error.fields).sort()).toEqual(["country", "email", "name", "role"]);
    expect(r.json.error.requestId).toBe(r.headers.get("x-request-id"));
  });
  it("handles malformed JSON, oversized bodies, unknown ids and bad query strings", async () => {
    expect((await call(customersR.POST, { cookie: cookie(), raw: "{" })).status).toBe(400);
    expect((await call(customersR.POST, { cookie: cookie(), raw: JSON.stringify({ name: "x".repeat(70_000) }) })).status).toBe(413);
    expect((await call(customerR.GET, { cookie: cookie(), id: "1 or 1=1" })).status).toBe(404);
    expect((await call(customerR.GET, { cookie: cookie(), id: NOBODY })).status).toBe(404);
    expect((await call(customersR.GET, { cookie: cookie(), path: "/api/v1/customers?page=0" })).status).toBe(422);
    expect((await call(customersR.GET, { cookie: cookie(), path: "/api/v1/customers?q=%25'%3B--" })).json.total).toBe(0);
  });
  it("blocks writes coming from another site", async () => {
    const body = { name: "Evil", email: "e@evil.example", country: "US" };
    expect((await call(customersR.POST, { cookie: cookie(), body, headers: { origin: "https://evil.example" } })).json.error.code).toBe("bad_origin");
  });
  it("turns duplicates into 409", async () => {
    await newCustomer("dup@test.example");
    expect((await call(customersR.POST, { cookie: cookie(), body: { name: "B", email: "DUP@test.example", country: "US" } })).json.error.code).toBe("email_taken");
  });
});

describe("business rules through the API", () => {
  it("runs a customer from sign-up to cancellation and leaves an audit trail", async () => {
    const c = await newCustomer("flow@test.example");
    const as = { cookie: cookies.billing };
    const sub = await call(subsR.POST, { ...as, body: { customerId: c.id, planId: plans["starter-monthly"]!.id, seats: 2, skipTrial: true } });
    expect(sub).toMatchObject({ status: 201, json: { status: "active" } });
    expect((await call(customerR.PATCH, { ...as, method: "PATCH", id: c.id, body: { archived: true } })).json.error.code).toBe("has_subscription");
    const u = { customerId: c.id, quantity: 500, idempotencyKey: "one" };
    expect((await call(usageR.POST, { cookie: cookies.support, body: u })).status).toBe(201);
    expect((await call(usageR.POST, { cookie: cookies.support, body: u })).status).toBe(200);
    expect((await call(customerR.GET, { ...as, id: c.id })).json.subscription.usage.used).toBe(500);
    expect((await call(changeR.POST, { ...as, id: sub.json.id, body: { planId: plans["growth-monthly"]!.id, seats: 2 } })).json.planId).toBe(plans["growth-monthly"]!.id);
    expect((await call(cancelR.POST, { ...as, id: sub.json.id, body: { when: "now", reason: "other" } })).json.status).toBe("canceled");
    expect(await lastAudit()).toMatchObject({ action: "subscription.canceled", actorEmail: "billing@planpulse.example", entityId: sub.json.id });
    expect((await call(customerR.PATCH, { ...as, method: "PATCH", id: c.id, body: { archived: true } })).status).toBe(200);
  });
  it("locks plan pricing after first use but still allows a rename", async () => {
    const id = plans["starter-monthly"]!.id;
    const patch = (body: object) => call(planR.PATCH, { cookie: cookies.admin, method: "PATCH", id, body });
    expect((await patch({ priceCents: 1 })).json.error.code).toBe("plan_in_use");
    expect((await patch({ name: "Starter plus" })).json.name).toBe("Starter plus");
  });
  it("records nothing when the change itself fails", async () => {
    const before = (await lastAudit()).seq;
    await call(subsR.POST, { cookie: cookies.admin, body: { customerId: NOBODY, planId: plans["starter-monthly"]!.id } });
    expect((await lastAudit()).seq).toBe(before);
  });
  it("refuses to edit or delete audit records", async () => {
    const e = { cause: { message: expect.stringContaining("append-only") } };
    await expect(db().delete(schema.auditLogs)).rejects.toMatchObject(e);
    await expect(db().update(schema.auditLogs).set({ summary: "x" })).rejects.toMatchObject(e);
  });
  it("accepts the scheduler secret and refuses a wrong one", async () => {
    const run = (secret: string) => call(runR.POST, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
    expect((await run("wrong")).status).toBe(401);
    expect((await run("test-cron-secret-123456")).status).toBe(200);
    expect((await lastAudit()).actorEmail).toBe("system");
  });
  it("advances the simulated clock and bills what became due", async () => {
    const c = await newCustomer("clock@test.example");
    await call(subsR.POST, { cookie: cookies.admin, body: { customerId: c.id, planId: plans["scale-monthly"]!.id } });
    expect((await call(clockR.POST, { cookie: cookies.admin, body: { days: 32 } })).json.customersProcessed).toBeGreaterThan(0);
    expect((await call(invoicesR.GET, { cookie: cookies.admin, path: `/api/v1/invoices?customerId=${c.id}` })).json.total).toBe(2);
  });
  it("exports CSV and records who took it", async () => {
    const r = await call(exportsR.GET, { cookie: cookies.analyst, params: { name: "invoices" } });
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(r.text.split("\r\n")[0]).toBe("invoice,customer,reason,status,period_start,period_end,issued_at,paid_at,total_usd");
    expect(await lastAudit()).toMatchObject({ action: "export.downloaded", actorEmail: "analyst@planpulse.example" });
    expect((await call(exportsR.GET, { cookie: cookies.analyst, params: { name: "users" } })).status).toBe(404);
  });
  it("answers health checks without signing in", async () => {
    expect((await call(healthR.GET)).json).toEqual({ status: "ok" });
  });
});

describe("team management", () => {
  it("signs people out when their role changes, and protects the last admin", async () => {
    const [support] = await db().select().from(schema.users).where(eq(schema.users.role, "support"));
    const cookie = await cookieFor("support");
    const patch = (id: string, body: object) => call(userR.PATCH, { cookie: cookies.admin, method: "PATCH", id, body });
    expect((await patch(support!.id, { role: "analyst" })).status).toBe(200);
    expect((await call(meR.GET, { cookie })).status).toBe(401);
    const [admin] = await db().select().from(schema.users).where(eq(schema.users.role, "admin"));
    expect((await patch(admin!.id, { active: false })).json.error.code).toBe("self_demotion");
    expect(JSON.stringify((await call(usersR.GET, { cookie: cookies.admin })).json)).not.toContain("passwordHash");
  });
});
