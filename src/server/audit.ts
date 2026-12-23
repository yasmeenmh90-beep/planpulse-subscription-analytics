import { schema, type Tx } from "./db";
import type { Actor } from "./auth";

export interface Ctx { actor: Actor; requestId: string }

/** Call inside the same transaction as the change, so a change without its record cannot commit. */
export async function audit(tx: Tx, ctx: Ctx, entry: {
  action: string; entityType: string; entityId?: string | null; summary: string; before?: unknown; after?: unknown;
}) {
  await tx.insert(schema.auditLogs).values({
    actorId: ctx.actor.id, actorEmail: ctx.actor.email, actorRole: ctx.actor.role, requestId: ctx.requestId,
    action: entry.action, entityType: entry.entityType, entityId: entry.entityId ?? null, summary: entry.summary,
    before: entry.before ?? null, after: entry.after ?? null,
  });
}
