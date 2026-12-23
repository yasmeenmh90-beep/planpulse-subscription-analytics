import { z } from "zod";
import { ROLES } from "./permissions";

/** Request contracts. Unknown keys are rejected so typos surface as errors instead of being ignored. */
const trimmed = (max: number) => z.string().trim().min(1, "Required").max(max);
const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")).pipe(z.string().max(254));
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const country = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use a two-letter country code, such as US");
const card = z.enum(["ok", "insufficient_funds", "declined", "expired"]);
const password = z.string().min(10, "Use at least 10 characters").max(200);

export const uuidParam = z.uuid();
export const loginBody = z.strictObject({ email, password: z.string().min(1, "Required").max(200) });

export const planCreate = z.strictObject({
  code: z.string().trim().regex(/^[a-z0-9-]{2,40}$/, "Use 2 to 40 lowercase letters, digits or hyphens"),
  name: trimmed(80),
  description: z.string().trim().max(300).default(""),
  interval: z.enum(["month", "year"]),
  priceCents: int(0, 100_000_000),
  includedUnits: int(0, 1_000_000_000),
  overagePer1kCents: int(0, 10_000_000),
  trialDays: int(0, 90).default(0),
});
export const planPatch = z.strictObject({
  name: trimmed(80), description: z.string().trim().max(300), active: z.boolean(),
  priceCents: int(0, 100_000_000), includedUnits: int(0, 1_000_000_000),
  overagePer1kCents: int(0, 10_000_000), trialDays: int(0, 90),
}).partial().refine((v) => Object.keys(v).length > 0, "Send at least one field to change");

export const customerCreate = z.strictObject({
  name: trimmed(120), email, country, card: card.default("ok"), notes: z.string().trim().max(2000).default(""),
});
export const customerPatch = z.strictObject({
  name: trimmed(120), email, country, card, notes: z.string().trim().max(2000), archived: z.boolean(),
}).partial().refine((v) => Object.keys(v).length > 0, "Send at least one field to change");

const page = { page: z.coerce.number().int().min(1).max(100_000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) };
export const customerQuery = z.object({
  ...page,
  q: z.string().trim().max(120).optional(),
  status: z.enum(["trialing", "active", "past_due", "canceled", "none"]).optional(),
  planId: z.uuid().optional(),
  sort: z.enum(["name", "-createdAt", "-mrr"]).default("-createdAt"),
  archived: z.enum(["true", "false"]).default("false"),
});

export const subscriptionCreate = z.strictObject({
  customerId: z.uuid(), planId: z.uuid(), seats: int(1, 10_000).default(1), skipTrial: z.boolean().default(false),
});
export const subscriptionChange = z.strictObject({ planId: z.uuid(), seats: int(1, 10_000) });
export const subscriptionCancel = z.strictObject({
  when: z.enum(["period_end", "now"]),
  reason: z.enum(["too_expensive", "missing_features", "switched_provider", "no_longer_needed", "other"]),
});

export const usageCreate = z.strictObject({
  customerId: z.uuid(),
  quantity: int(1, 100_000_000),
  occurredAt: z.iso.datetime({ offset: true }).optional(),
  idempotencyKey: trimmed(120),
});
export const usageQuery = z.object({ ...page, customerId: z.uuid().optional() });

export const invoiceQuery = z.object({
  ...page, status: z.enum(["open", "paid", "void", "uncollectible"]).optional(), customerId: z.uuid().optional(),
});
export const eventQuery = z.object({ ...page, customerId: z.uuid().optional(), type: z.string().max(60).optional() });
export const clockAdvance = z.strictObject({ days: int(1, 90) });

export const rangeQuery = z.object({ months: z.coerce.number().pipe(z.union([z.literal(3), z.literal(6), z.literal(12)])).default(12) });

export const userCreate = z.strictObject({ email, name: trimmed(80), role: z.enum(ROLES), password });
export const userPatch = z.strictObject({ name: trimmed(80), role: z.enum(ROLES), active: z.boolean(), password })
  .partial().refine((v) => Object.keys(v).length > 0, "Send at least one field to change");

export const auditQuery = z.object({
  ...page, action: z.string().max(60).optional(), entityType: z.string().max(40).optional(), entityId: z.string().max(60).optional(), actor: z.string().trim().max(120).optional(),
});
export const exportName = z.enum(["customers", "invoices", "mrr-movements"]);
