import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { can, PERMISSIONS, ROLES, type Permission } from "@/lib/permissions";
import { customerCreate, planPatch, usageCreate } from "@/lib/schemas";

describe("permissions", () => {
  it("gives admins everything and analysts nothing that writes", () => {
    for (const p of Object.keys(PERMISSIONS) as Permission[]) {
      expect(can("admin", p)).toBe(true);
      if (/:(write|manage|run)$/.test(p)) expect(can("analyst", p), p).toBe(false);
    }
  });
  it("keeps team and audit access to admins", () => {
    expect(ROLES.filter((r) => can(r, "users:manage"))).toEqual(["admin"]);
    expect(ROLES.filter((r) => can(r, "audit:read"))).toEqual(["admin"]);
  });
});

describe("CSV", () => {
  it("quotes separators and quotes", () => {
    expect(toCsv(["a", "b"], [['x,"y"', null]])).toBe('a,b\r\n"x,""y""",\r\n');
  });
  it("neutralises spreadsheet formulas but leaves negative numbers alone", () => {
    expect(toCsv(["a", "b"], [['=HYPERLINK("http://x")', -5]])).toBe('a,b\r\n"\'=HYPERLINK(""http://x"")",-5\r\n');
  });
});

describe("request schemas", () => {
  it("normalises email and country", () => {
    expect(customerCreate.parse({ name: " Acme ", email: " Ops@Acme.Example ", country: "us" })).toMatchObject({ name: "Acme", email: "ops@acme.example", country: "US", card: "ok" });
  });
  it("rejects unknown fields, empty patches and bad quantities", () => {
    expect(customerCreate.safeParse({ name: "A", email: "a@b.co", country: "US", creditCents: 999 }).success).toBe(false);
    expect(planPatch.safeParse({}).success).toBe(false);
    for (const quantity of [0, -1, 1.5, "5"]) expect(usageCreate.safeParse({ customerId: crypto.randomUUID(), quantity, idempotencyKey: "k" }).success).toBe(false);
  });
});
