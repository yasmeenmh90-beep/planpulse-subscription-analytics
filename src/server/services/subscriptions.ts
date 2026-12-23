import type { z } from "zod";
import type { subscriptionCancel, subscriptionChange, subscriptionCreate } from "@/lib/schemas";
import { audit, type Ctx } from "../audit";
import { getDb, type Tx } from "../db";
import * as engine from "./billing-engine";
import { billingNow } from "./clock";

/** Thin audited wrappers: billing rules live in billing-engine, the who-did-it record lives here. */
async function audited<T extends { id: string }>(ctx: Ctx, action: string, entityType: string, summary: string, input: unknown, work: (tx: Tx, now: Date) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    const result = await work(tx, await billingNow(tx));
    await audit(tx, ctx, { action, entityType, entityId: result.id, summary, before: input ? { request: input } : null, after: result });
    return result;
  });
}

export const start = (ctx: Ctx, body: z.output<typeof subscriptionCreate>) =>
  audited(ctx, "subscription.created", "subscription", "Started a subscription", body, (tx, now) => engine.startSubscription(tx, body, now));
export const change = (ctx: Ctx, id: string, body: z.output<typeof subscriptionChange>) =>
  audited(ctx, "subscription.changed", "subscription", "Changed plan or seats", body, (tx, now) => engine.changeSubscription(tx, id, body, now));
export const cancel = (ctx: Ctx, id: string, body: z.output<typeof subscriptionCancel>) =>
  audited(ctx, "subscription.canceled", "subscription", body.when === "now" ? "Canceled a subscription immediately" : "Scheduled a cancellation", body, (tx, now) => engine.cancelSubscription(tx, id, body, now));
export const resume = (ctx: Ctx, id: string) =>
  audited(ctx, "subscription.resumed", "subscription", "Withdrew a scheduled cancellation", null, (tx, now) => engine.resumeSubscription(tx, id, now));
export const payInvoice = (ctx: Ctx, id: string) =>
  audited(ctx, "invoice.retried", "invoice", "Retried payment on an invoice", null, (tx, now) => engine.retryInvoice(tx, id, now));
export const voidInvoice = (ctx: Ctx, id: string) =>
  audited(ctx, "invoice.voided", "invoice", "Voided an invoice", null, (tx, now) => engine.voidInvoice(tx, id, now));
