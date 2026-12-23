import { describe, expect, it } from "vitest";
import { addDays, addInterval, chargeCard, mrrCents, nextRetry, overage, prorate, remainingFraction } from "@/lib/billing-math";

const d = (s: string) => new Date(`${s}T09:30:00.000Z`);
const plan = { interval: "month" as const, priceCents: 4900, includedUnits: 50_000, overagePer1kCents: 100 };

describe("billing periods", () => {
  it("returns to the anchor day after a short month", () => {
    const feb = addInterval(d("2026-01-31"), "month", 31);
    expect(feb).toEqual(d("2026-02-28"));
    expect(addInterval(feb, "month", 31)).toEqual(d("2026-03-31"));
  });
  it("uses 29 February in leap years and crosses the year end", () => {
    expect(addInterval(d("2028-01-30"), "month", 30)).toEqual(d("2028-02-29"));
    expect(addInterval(d("2026-12-15"), "month", 15)).toEqual(d("2027-01-15"));
  });
  it("moves a 29 February annual start to the 28th in common years", () => {
    expect(addInterval(d("2028-02-29"), "year", 29)).toEqual(d("2029-02-28"));
  });
});

describe("MRR", () => {
  it("counts seats, and one twelfth of an annual price", () => {
    expect(mrrCents(plan, 3)).toBe(14_700);
    expect(mrrCents({ priceCents: 49_000, interval: "year" }, 1)).toBe(4083);
  });
});

describe("overage", () => {
  it.each([[0, 0], [50_000, 0], [50_001, 100], [51_000, 100], [51_001, 200]])("%i units cost %i cents", (units, cents) => {
    expect(overage(plan, units).cents).toBe(cents);
  });
});

describe("proration", () => {
  it("credits and charges the same share of the period", () => {
    const f = remainingFraction(d("2026-04-01"), d("2026-05-01"), d("2026-04-16"));
    expect(f).toBe(0.5);
    expect(prorate(1900, 4900, f)).toEqual({ creditCents: 950, chargeCents: 2450 });
  });
  it("clamps outside the period", () => {
    expect(remainingFraction(d("2026-04-01"), d("2026-05-01"), d("2026-05-02"))).toBe(0);
    expect(remainingFraction(d("2026-04-01"), d("2026-05-01"), d("2026-03-01"))).toBe(1);
  });
});

describe("payment retries", () => {
  it("waits 3, 5 then 7 days and stops after the fourth failure", () => {
    const t = d("2026-04-01");
    expect([1, 2, 3].map((n) => nextRetry(n, t))).toEqual([addDays(t, 3), addDays(t, 5), addDays(t, 7)]);
    expect(nextRetry(4, t)).toBeNull();
  });
  it("answers the same way every time for each card", () => {
    expect(chargeCard("ok", 1).ok).toBe(true);
    expect([1, 2].map((n) => chargeCard("insufficient_funds", n).ok)).toEqual([false, true]);
    expect(chargeCard("declined", 9)).toEqual({ ok: false, code: "card_declined" });
    expect(chargeCard("expired", 1)).toEqual({ ok: false, code: "expired_card" });
  });
});
