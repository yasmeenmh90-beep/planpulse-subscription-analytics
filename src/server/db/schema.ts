import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

/**
 * All money is stored as integer cents. All timestamps are timestamptz (UTC).
 * Enum values are part of the public API; treat renames as breaking changes.
 */
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const cents = (name: string) => bigint(name, { mode: "number" });
const id = () => uuid("id").primaryKey().defaultRandom();

export const roleEnum = pgEnum("role", ["admin", "billing", "support", "analyst"]);
export const intervalEnum = pgEnum("plan_interval", ["month", "year"]);
export const subscriptionStatusEnum = pgEnum("subscription_status", ["trialing", "active", "past_due", "canceled"]);
export const invoiceStatusEnum = pgEnum("invoice_status", ["open", "paid", "void", "uncollectible"]);
export const invoiceReasonEnum = pgEnum("invoice_reason", ["cycle", "plan_change", "final"]);
export const lineKindEnum = pgEnum("invoice_line_kind", ["base", "overage", "proration", "credit"]);
export const paymentStatusEnum = pgEnum("payment_status", ["succeeded", "failed"]);
export const cardEnum = pgEnum("test_card", ["ok", "insufficient_funds", "declined", "expired"]);
export const movementEnum = pgEnum("mrr_movement_type", ["new", "expansion", "contraction", "churn", "reactivation"]);

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("users_email_key").on(sql`lower(${t.email})`)]);

export const sessions = pgTable("sessions", {
  /** SHA-256 of the cookie token, so a leaked table cannot be replayed. */
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const loginAttempts = pgTable("login_attempts", {
  id: id(),
  email: text("email").notNull(),
  at: ts("at").notNull().defaultNow(),
}, (t) => [index("login_attempts_email_at_idx").on(t.email, t.at)]);

export const plans = pgTable("plans", {
  id: id(),
  code: text("code").notNull().unique("plans_code_key"),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  interval: intervalEnum("interval").notNull(),
  /** Price per seat, per interval. */
  priceCents: cents("price_cents").notNull(),
  /** Usage units included per billing period for the whole subscription. */
  includedUnits: integer("included_units").notNull(),
  /** Price of each started block of 1,000 units above the allowance. */
  overagePer1kCents: cents("overage_per_1k_cents").notNull(),
  trialDays: integer("trial_days").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [
  check("plans_amounts_nonneg", sql`${t.priceCents} >= 0 and ${t.includedUnits} >= 0 and ${t.overagePer1kCents} >= 0 and ${t.trialDays} >= 0`),
]);

export const customers = pgTable("customers", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  country: text("country").notNull(),
  /** Simulated payment method. Decides how the fake gateway answers. No card data is stored. */
  card: cardEnum("card").notNull().default("ok"),
  /** Account credit from downgrades; consumed by later invoices. */
  creditCents: cents("credit_cents").notNull().default(0),
  notes: text("notes").notNull().default(""),
  archivedAt: ts("archived_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("customers_email_key").on(sql`lower(${t.email})`),
  index("customers_created_idx").on(t.createdAt),
  check("customers_credit_nonneg", sql`${t.creditCents} >= 0`),
]);

export const subscriptions = pgTable("subscriptions", {
  id: id(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  planId: uuid("plan_id").notNull().references(() => plans.id),
  status: subscriptionStatusEnum("status").notNull(),
  seats: integer("seats").notNull(),
  startedAt: ts("started_at").notNull(),
  /** Day of month renewals aim for, so a 31 January start returns to the 31st after February. */
  anchorDay: integer("anchor_day").notNull(),
  trialEnd: ts("trial_end"),
  currentPeriodStart: ts("current_period_start").notNull(),
  currentPeriodEnd: ts("current_period_end").notNull(),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  canceledAt: ts("canceled_at"),
  cancelReason: text("cancel_reason"),
}, (t) => [
  uniqueIndex("subscriptions_one_live_per_customer").on(t.customerId).where(sql`${t.status} <> 'canceled'`),
  index("subscriptions_customer_idx").on(t.customerId),
  index("subscriptions_due_idx").on(t.currentPeriodEnd).where(sql`${t.status} <> 'canceled'`),
  check("subscriptions_seats_positive", sql`${t.seats} > 0`),
  check("subscriptions_period_order", sql`${t.currentPeriodEnd} > ${t.currentPeriodStart}`),
]);

export const usageRecords = pgTable("usage_records", {
  id: id(),
  subscriptionId: uuid("subscription_id").notNull().references(() => subscriptions.id),
  quantity: integer("quantity").notNull(),
  occurredAt: ts("occurred_at").notNull(),
  /** Caller-supplied key. Re-sending the same key never double counts. */
  idempotencyKey: text("idempotency_key").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("usage_idempotency_key").on(t.subscriptionId, t.idempotencyKey),
  index("usage_sub_time_idx").on(t.subscriptionId, t.occurredAt),
  index("usage_time_idx").on(t.occurredAt),
  check("usage_quantity_positive", sql`${t.quantity} > 0`),
]);

export const invoices = pgTable("invoices", {
  id: id(),
  number: integer("number").notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  subscriptionId: uuid("subscription_id").notNull().references(() => subscriptions.id),
  reason: invoiceReasonEnum("reason").notNull(),
  status: invoiceStatusEnum("status").notNull(),
  periodStart: ts("period_start").notNull(),
  periodEnd: ts("period_end").notNull(),
  totalCents: cents("total_cents").notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
  nextAttemptAt: ts("next_attempt_at"),
  issuedAt: ts("issued_at").notNull(),
  paidAt: ts("paid_at"),
}, (t) => [
  uniqueIndex("invoices_number_key").on(t.number),
  /** Database-level guarantee that a billing period is invoiced once, however often the job runs. */
  uniqueIndex("invoices_one_per_cycle").on(t.subscriptionId, t.periodStart).where(sql`${t.reason} = 'cycle'`),
  index("invoices_customer_idx").on(t.customerId, t.issuedAt),
  index("invoices_issued_idx").on(t.issuedAt),
  index("invoices_paid_idx").on(t.paidAt),
  index("invoices_retry_idx").on(t.nextAttemptAt).where(sql`${t.status} = 'open'`),
  check("invoices_total_nonneg", sql`${t.totalCents} >= 0`),
]);

export const invoiceLines = pgTable("invoice_lines", {
  id: id(),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id),
  position: integer("position").notNull(),
  kind: lineKindEnum("kind").notNull(),
  description: text("description").notNull(),
  quantity: integer("quantity").notNull(),
  amountCents: cents("amount_cents").notNull(),
}, (t) => [index("invoice_lines_invoice_idx").on(t.invoiceId)]);

export const payments = pgTable("payments", {
  id: id(),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id),
  amountCents: cents("amount_cents").notNull(),
  status: paymentStatusEnum("status").notNull(),
  failureCode: text("failure_code"),
  attemptedAt: ts("attempted_at").notNull(),
}, (t) => [index("payments_invoice_idx").on(t.invoiceId)]);

/** Append-only feed of what the billing engine did, shaped like a payment provider's webhook events. */
export const billingEvents = pgTable("billing_events", {
  id: id(),
  seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
  type: text("type").notNull(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  subscriptionId: uuid("subscription_id").references(() => subscriptions.id),
  invoiceId: uuid("invoice_id").references(() => invoices.id),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  occurredAt: ts("occurred_at").notNull(),
}, (t) => [
  index("billing_events_time_idx").on(t.occurredAt, t.seq),
  index("billing_events_customer_idx").on(t.customerId, t.occurredAt),
]);

/** Append-only ledger. MRR at any instant is the sum of deltas up to that instant. */
export const mrrMovements = pgTable("mrr_movements", {
  id: id(),
  customerId: uuid("customer_id").notNull().references(() => customers.id),
  subscriptionId: uuid("subscription_id").notNull().references(() => subscriptions.id),
  planId: uuid("plan_id").notNull().references(() => plans.id),
  type: movementEnum("type").notNull(),
  deltaCents: cents("delta_cents").notNull(),
  occurredAt: ts("occurred_at").notNull(),
}, (t) => [
  index("mrr_movements_time_idx").on(t.occurredAt),
  index("mrr_movements_customer_idx").on(t.customerId, t.occurredAt),
]);

/** Who did what in the app. UPDATE and DELETE are rejected by a trigger (see migration 0001). */
export const auditLogs = pgTable("audit_logs", {
  id: id(),
  seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
  at: ts("at").notNull().defaultNow(),
  actorId: uuid("actor_id"),
  /** Copied at write time so the record still reads correctly after a user is renamed. */
  actorEmail: text("actor_email").notNull(),
  actorRole: text("actor_role").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  summary: text("summary").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  requestId: text("request_id"),
}, (t) => [
  index("audit_logs_at_idx").on(t.at, t.seq),
  index("audit_logs_entity_idx").on(t.entityType, t.entityId),
]);

/** Single row. Lets a demo move billing time forward without touching the server clock. */
export const billingClock = pgTable("billing_clock", {
  id: integer("id").primaryKey().default(1),
  offsetDays: integer("offset_days").notNull().default(0),
  lastRunAt: ts("last_run_at"),
}, (t) => [check("billing_clock_single_row", sql`${t.id} = 1`), check("billing_clock_forward_only", sql`${t.offsetDays} >= 0`)]);
