/** Shapes returned by the REST API, as JSON (dates arrive as ISO strings). */
import type { TestCard } from "./billing-math";
export type SubStatus = "trialing" | "active" | "past_due" | "canceled";
export type InvoiceStatus = "open" | "paid" | "void" | "uncollectible";
export interface Paged<T> { items: T[]; page: number; pageSize: number; total: number }
export interface Plan { id: string; code: string; name: string; description: string; interval: "month" | "year"; priceCents: number; includedUnits: number; overagePer1kCents: number; trialDays: number; active: boolean; liveSubscriptions: number; everUsed: boolean }
export interface CustomerRow { id: string; name: string; email: string; country: string; createdAt: string; status: SubStatus | null; planName: string | null; seats: number | null; cancelAtPeriodEnd: boolean | null; mrrCents: number }
export interface Customer { id: string; name: string; email: string; country: string; card: TestCard; creditCents: number; notes: string; archivedAt: string | null; createdAt: string }
export interface CustomerDetail {
  customer: Customer;
  openInvoices: { n: number; cents: number };
  subscription: null | {
    id: string; planId: string; status: SubStatus; seats: number; startedAt: string; trialEnd: string | null; currentPeriodStart: string; currentPeriodEnd: string; cancelAtPeriodEnd: boolean;
    plan: Plan; mrrCents: number; usage: { used: number; included: number; overageUnits: number; overageCents: number };
  };
  pastSubscriptions: { id: string; planName: string; seats: number; startedAt: string; canceledAt: string; cancelReason: string | null }[];
}
export interface InvoiceRow { id: string; number: number; customerId: string; customerName: string; reason: "cycle" | "plan_change" | "final"; status: InvoiceStatus; totalCents: number; issuedAt: string; paidAt: string | null; nextAttemptAt: string | null; attemptCount: number }
export interface InvoiceDetail {
  invoice: InvoiceRow & { periodStart: string; periodEnd: string }; customerName: string; customerEmail: string;
  lines: { id: string; kind: string; description: string; quantity: number; amountCents: number }[];
  payments: { id: string; amountCents: number; status: "succeeded" | "failed"; failureCode: string | null; attemptedAt: string }[];
}
export interface BillingEvent { id: string; type: string; occurredAt: string; data: Record<string, unknown>; customerId: string; customerName: string; invoiceId: string | null }
export interface UsageRow { id: string; quantity: number; occurredAt: string; idempotencyKey: string }
export interface Clock { now: string; offsetDays: number; lastRunAt: string | null; testClock: boolean }
export interface SeriesPoint { month: string; new: number; reactivation: number; expansion: number; contraction: number; churn: number; mrrCents: number; collectedCents: number; usageUnits: number }
export interface Overview {
  asOf: string; months: number;
  kpis: { mrrCents: number; mrrChange30d: number | null; arrCents: number; payingCustomers: number; payingCustomersChange30d: number; arpaCents: number | null; churn30d: number | null; churnPrev30d: number | null; churnedCustomers30d: number; nrr12m: number | null; trialConversion90d: number | null; trialsEnded90d: number };
  series: SeriesPoint[]; planMix: { name: string; customers: number; mrrCents: number }[];
}
export interface Cohorts { cohorts: { cohort: string; size: number; kept: number[] }[] }
export interface AtRisk { items: { customerId: string; name: string; planName: string; mrrCents: number; signals: { signal: string; detail: string }[] }[]; mrrAtRiskCents: number }
export interface Integrity { ok: boolean; checks: { name: string; problems: number }[] }
export interface AuditRow { id: string; at: string; actorEmail: string; actorRole: string; action: string; entityType: string; entityId: string | null; summary: string; before: unknown; after: unknown; requestId: string | null }
export interface TeamUser { id: string; email: string; name: string; role: "admin" | "billing" | "support" | "analyst"; active: boolean; createdAt: string }
export interface Quote { creditCents: number; chargeCents: number; balanceCents: number; dueNowCents: number; balanceAfterCents: number; newPeriod: boolean; trialing: boolean; newMrrCents: number }
