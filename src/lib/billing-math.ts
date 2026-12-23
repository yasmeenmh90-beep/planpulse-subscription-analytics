/** Pure billing arithmetic. No I/O, so every rule here is unit-tested directly. */
export type Interval = "month" | "year";
export interface PlanPricing {
  interval: Interval;
  priceCents: number;
  includedUnits: number;
  overagePer1kCents: number;
}

export const DAY_MS = 86_400_000;
export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY_MS);

/**
 * Next period boundary in UTC. Aims for the anchor day and clamps to the end of
 * short months: 31 Jan -> 28 Feb -> 31 Mar.
 */
export function addInterval(from: Date, interval: Interval, anchorDay: number): Date {
  const y = from.getUTCFullYear() + (interval === "year" ? 1 : 0);
  const m = from.getUTCMonth() + (interval === "month" ? 1 : 0);
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(
    y, m, Math.min(anchorDay, lastDay),
    from.getUTCHours(), from.getUTCMinutes(), from.getUTCSeconds(), from.getUTCMilliseconds(),
  ));
}

export const baseCharge = (plan: Pick<PlanPricing, "priceCents">, seats: number) => plan.priceCents * seats;

/** Normalised monthly recurring revenue. Annual plans count as one twelfth. Overage is never included. */
export function mrrCents(plan: Pick<PlanPricing, "priceCents" | "interval">, seats: number): number {
  const total = plan.priceCents * seats;
  return plan.interval === "year" ? Math.round(total / 12) : total;
}

/** Overage is sold in started blocks of 1,000 units. */
export function overage(plan: PlanPricing, units: number): { units: number; blocks: number; cents: number } {
  const over = Math.max(0, units - plan.includedUnits);
  const blocks = Math.ceil(over / 1000);
  return { units: over, blocks, cents: blocks * plan.overagePer1kCents };
}

/** Share of the period still ahead of `at`, between 0 and 1. */
export function remainingFraction(start: Date, end: Date, at: Date): number {
  const f = (end.getTime() - at.getTime()) / (end.getTime() - start.getTime());
  return Math.min(1, Math.max(0, f));
}

export interface ProrationResult { creditCents: number; chargeCents: number }

/** Credit for unused time on the old price and the charge for the same time on the new price. */
export function prorate(oldCharge: number, newCharge: number, fraction: number): ProrationResult {
  return { creditCents: Math.round(oldCharge * fraction), chargeCents: Math.round(newCharge * fraction) };
}

/** Automatic retries happen 3, 5 and 7 days after each failure. The fourth failure ends the subscription. */
export const RETRY_DELAYS_DAYS = [3, 5, 7] as const;
export const MAX_ATTEMPTS = RETRY_DELAYS_DAYS.length + 1;

export function nextRetry(attemptCount: number, failedAt: Date): Date | null {
  const delay = RETRY_DELAYS_DAYS[attemptCount - 1];
  return delay === undefined ? null : addDays(failedAt, delay);
}

export type TestCard = "ok" | "insufficient_funds" | "declined" | "expired";

/**
 * The simulated gateway. Deterministic on purpose: the same card and attempt
 * number always give the same answer, so demos and tests are repeatable.
 */
export function chargeCard(card: TestCard, attempt: number): { ok: true } | { ok: false; code: string } {
  switch (card) {
    case "ok": return { ok: true };
    case "insufficient_funds": return attempt >= 2 ? { ok: true } : { ok: false, code: "insufficient_funds" };
    case "declined": return { ok: false, code: "card_declined" };
    case "expired": return { ok: false, code: "expired_card" };
  }
}
